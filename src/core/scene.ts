import { type Vec2, v, add, sub, mul, centroid, quad, dist } from './geometry';
import { type TerrainGrid, sampleLocal } from './terrain';

export type ShapeKind = 'poly' | 'circle';
export const MATERIALS = ['flat', 'concrete', 'brick', 'stone', 'wood', 'tiles', 'metal', 'ground', 'water'] as const;
export type MaterialKind = typeof MATERIALS[number];
/** Cor natural de cada material (usada quando nenhuma cor é indicada). */
export const MATERIAL_COLORS: Record<MaterialKind, string> = {
  flat: '#e6e8ea', concrete: '#9a9a96', brick: '#a5532f', stone: '#8b867c', wood: '#9b6b43', tiles: '#d9d6cf', metal: '#8e979e', ground: '#6f7d45', water: '#2f6f8f',
};

/** Andar / camada. Formas de um andar ficam apoiadas na elevação dele. */
export interface Level {
  id: string;
  name: string;
  elevation: number; // altura do piso do andar (m)
  visible: boolean;
  locked: boolean;
}

/** Uma forma da cena. Pontos ficam em coordenadas locais (relativas a x,y). */
export interface Shape {
  id: string;
  name: string;
  kind: ShapeKind;
  closed: boolean;
  /** Pontos locais (poly). */
  points: Vec2[];
  /** Controle de curva por segmento i (ponto i → i+1). null = reta. */
  ctrl: (Vec2 | null)[];
  radius: number;
  x: number; y: number;
  rotation: number; // graus
  scale: number;
  color: string;
  thickness: number; // espessura da linha/parede (m)
  height: number;    // altura 3D (m)
  elevation: number; // base 3D (m)
  /** Formas fechadas: bloco maciço ou só as paredes do contorno. */
  mode: 'solid' | 'walls';
  /** Andar ao qual a forma pertence. */
  level: string;
  /** Acabamento da superfície. */
  material: MaterialKind;
  /** Variação de pigmento (0 = uniforme, 1 = bem irregular). */
  variation: number;
  /** Desgaste/sujeira (0 = novo, 1 = bem gasto). */
  wear: number;
  /** Portas e janelas (só em paredes). */
  openings: Opening[];
  /** Formas fechadas maciças: plano, escada, rampa ou telhado de duas águas. */
  profile: Profile;
  /** Número de degraus (escada). */
  steps: number;
  /** Direção da subida/cumeeira em graus (0, 90, 180, 270), somada à rotação. */
  dir: number;
  /** Cômodo: a planta mostra o nome e a área (m²). */
  room: boolean;
  /** Brilho próprio 0..1 (lâmpadas, lava, telas). À noite, as que brilham iluminam em volta. */
  glow: number;
  /** Grupo: formas com o mesmo id de grupo são selecionadas e movidas juntas ('' = sem grupo). */
  group: string;
  /** Terreno com relevo (grade de alturas); null para formas comuns. */
  terrain: TerrainGrid | null;
  /** Peça da biblioteca de onde a forma veio (ex.: 'tree'), para o pincel de natureza achar e apagar. */
  prefab?: string;
  /** Texto/etiqueta da planta: o nome é o texto e o raio, a altura da letra (m). Não aparece no 3D. */
  note?: boolean;
}

export type Profile = 'flat' | 'stairs' | 'ramp' | 'roof' | 'hip' | 'cone' | 'dome' | 'sphere';
export const PROFILES: readonly Profile[] = ['flat', 'stairs', 'ramp', 'roof', 'hip', 'cone', 'dome', 'sphere'];
/** Perfis que fazem sentido para cada tipo de forma (os outros viram bloco). */
export const PROFILES_POLY: readonly Profile[] = ['flat', 'stairs', 'ramp', 'roof', 'hip', 'cone'];
export const PROFILES_CIRCLE: readonly Profile[] = ['flat', 'cone', 'dome', 'sphere'];
export const profilesFor = (s: { kind: ShapeKind }) => (s.kind === 'circle' ? PROFILES_CIRCLE : PROFILES_POLY);
export type OpeningKind = 'door' | 'window';
/** Abertura numa parede. `at` fica em coordenadas locais da forma (anda junto com ela). */
export interface Opening { id: string; kind: OpeningKind; at: Vec2; width: number; height: number; sill: number }
export const OPENING_DEFAULTS: Record<OpeningKind, { width: number; height: number; sill: number }> = {
  door: { width: 0.9, height: 2.1, sill: 0 },
  window: { width: 1.2, height: 1.1, sill: 1.0 },
};

/** Ambiente da vista 3D: hora do dia (0–24), céu realista e névoa (0..1). */
export interface Env { time: number; sky: boolean; fog: number }
export const defaultEnv = (): Env => ({ time: 15, sky: true, fog: 0.25 });
export interface Scene { shapes: Shape[]; levels: Level[]; nextId: number; env: Env }

export const defaultLevel = (): Level => ({ id: 'L1', name: 'Térreo', elevation: 0, visible: true, locked: false });
export const emptyScene = (): Scene => ({ shapes: [], levels: [defaultLevel()], nextId: 1, env: defaultEnv() });

/** Atualiza cenas antigas para o formato atual (andares, materiais). */
export function normalizeScene(raw: Partial<Scene>): Scene {
  const levels = raw.levels?.length ? raw.levels : [defaultLevel()];
  const ids = new Set(levels.map(l => l.id));
  const shapes = (raw.shapes ?? []).map(s => ({
    ...s,
    mode: s.mode ?? 'solid',
    level: s.level && ids.has(s.level) ? s.level : levels[0].id,
    material: s.material ?? 'flat',
    variation: s.variation ?? 0.35,
    wear: s.wear ?? 0,
    openings: s.openings ?? [], profile: s.profile ?? 'flat', steps: s.steps ?? 12, dir: s.dir ?? 0, group: s.group ?? '', terrain: s.terrain ?? null, glow: s.glow ?? 0, room: !!s.room,
    ctrl: s.ctrl ?? s.points.map(() => null),
  })) as Shape[];
  return { shapes, levels, nextId: raw.nextId ?? shapes.length + 1, env: { ...defaultEnv(), ...(raw.env ?? {}) } };
}

export const levelOf = (scene: Scene, s: Shape) => scene.levels.find(l => l.id === s.level) ?? scene.levels[0];
/** Altura real da base da forma (andar + elevação própria). */
/** Paredes aceitam portas e janelas. */
export const isWall = (s: Shape) => s.kind === 'poly' && (!s.closed || s.mode === 'walls');

/** Onde a abertura fica na parede: segmento, ponto no mundo, direção da parede e comprimento disponível. */
export function openingPlacement(s: Shape, o: Opening) {
  const p = toWorld(s, o.at), w = worldPoints(s);
  let best: { segment: number; pos: Vec2; tangent: Vec2; d: number; t: number; length: number } | null = null;
  for (let i = 0; i < segmentCount(s); i++) {
    const a = w[i], b = w[(i + 1) % w.length], c = ctrlWorld(s, i), n = c ? 32 : 1;
    for (let k = 0; k < n; k++) {
      const p0 = c ? quad(a, c, b, k / n) : a, p1 = c ? quad(a, c, b, (k + 1) / n) : b;
      const ab = sub(p1, p0), l2 = ab.x * ab.x + ab.y * ab.y || 1;
      const t = Math.max(0, Math.min(1, ((p.x - p0.x) * ab.x + (p.y - p0.y) * ab.y) / l2));
      const q = add(p0, mul(ab, t)), d = dist(p, q);
      if (!best || d < best.d) { const L = Math.sqrt(l2); best = { segment: i, pos: q, tangent: v(ab.x / L, ab.y / L), d, t: (k + t) / n, length: 0 }; }
    }
  }
  if (best) best.length = segmentLength(s, best.segment);
  return best;
}
export const findOpening = (scene: Scene, id: string) => {
  for (const s of scene.shapes) { const o = s.openings.find(x => x.id === id); if (o) return { shape: s, opening: o }; }
  return null;
};

export const baseY = (scene: Scene, s: Shape) => levelOf(scene, s).elevation + s.elevation;
/** Altura do topo da forma num ponto do mundo, relativa ao andar (considera o relevo do terreno). */
export const topAt = (s: Shape, p: Vec2) => s.elevation + s.height + (s.terrain ? sampleLocal(s.terrain, toLocal(s, p)) : 0);

/**
 * Área útil de um cômodo (m²): contorno de paredes desconta meia parede; piso cortado por um vão
 * de escada soma os pedaços irmãos (mesmo grupo e nome).
 */
export function roomArea(scene: Scene, s: Shape): number {
  const one = (x: Shape) => {
    const o = outline(x, 16); let A = 0, per = 0;
    for (let i = 0; i < o.length; i++) { const a = o[i], b = o[(i + 1) % o.length]; A += a.x * b.y - b.x * a.y; per += Math.hypot(b.x - a.x, b.y - a.y); }
    A = Math.abs(A) / 2; return Math.max(0, x.mode === 'walls' ? A - (per * x.thickness) / 2 : A);
  };
  let A = one(s);
  if (s.group) for (const x of scene.shapes) if (x !== s && !x.room && x.group === s.group && x.level === s.level && x.name === s.name && x.closed && x.mode === 'solid') A += one(x);
  return A;
}

export const DEFAULT_STYLE = { color: '#3ddc84', thickness: 0.15, height: 2.5, elevation: 0 };

export interface ShapeInit {
  kind: ShapeKind; points?: Vec2[]; closed?: boolean; ctrl?: (Vec2 | null)[];
  center?: Vec2; radius?: number;
  name?: string; color?: string; thickness?: number; height?: number; elevation?: number; rotation?: number; scale?: number; mode?: 'solid' | 'walls';
  level?: string; material?: MaterialKind; variation?: number; wear?: number;
  profile?: Profile; steps?: number; dir?: number; glow?: number; room?: boolean;
}

export function createShape(scene: Scene, o: ShapeInit): Shape {
  const s: Shape = {
    id: 's' + scene.nextId++, name: o.name ?? '', kind: o.kind, closed: !!o.closed,
    points: [], ctrl: [], radius: 0, x: 0, y: 0,
    rotation: o.rotation ?? 0, scale: o.scale ?? 1,
    color: o.color ?? (o.material && o.material !== 'flat' ? MATERIAL_COLORS[o.material] : DEFAULT_STYLE.color), thickness: o.thickness ?? DEFAULT_STYLE.thickness,
    height: o.height ?? (o.closed || o.kind === 'circle' ? 0.2 : DEFAULT_STYLE.height),
    elevation: o.elevation ?? 0, mode: o.mode ?? 'solid',
    level: o.level ?? scene.levels[0].id, material: o.material ?? 'flat', variation: o.variation ?? 0.35, wear: o.wear ?? 0,
    openings: [], profile: o.profile ?? 'flat', steps: o.steps ?? 12, dir: o.dir ?? 0, group: '', terrain: null, glow: o.glow ?? 0, room: !!o.room,
  };
  if (o.kind === 'circle') {
    if (!o.center || !o.radius) throw new Error('círculo precisa de center e radius');
    s.x = o.center.x; s.y = o.center.y; s.radius = o.radius; s.closed = true;
  } else {
    if (!o.points || o.points.length < 2) throw new Error('polígono precisa de 2+ pontos');
    const c = centroid(o.points);
    s.x = c.x; s.y = c.y;
    s.points = o.points.map(p => sub(p, c));
    s.ctrl = s.points.map((_, i) => (o.ctrl?.[i] ? sub(o.ctrl[i]!, c) : null));
  }
  return s;
}

// ---- transformações ----
export function toWorld(s: Shape, p: Vec2): Vec2 {
  const r = (s.rotation * Math.PI) / 180, c = Math.cos(r), n = Math.sin(r), q = mul(p, s.scale);
  return v(s.x + q.x * c - q.y * n, s.y + q.x * n + q.y * c);
}
export function toLocal(s: Shape, p: Vec2): Vec2 {
  const r = (-s.rotation * Math.PI) / 180, c = Math.cos(r), n = Math.sin(r), q = sub(p, v(s.x, s.y));
  return mul(v(q.x * c - q.y * n, q.x * n + q.y * c), 1 / s.scale);
}
export const worldPoints = (s: Shape) => s.points.map(p => toWorld(s, p));
export const segmentCount = (s: Shape) => (s.closed ? s.points.length : s.points.length - 1);
export const ctrlWorld = (s: Shape, i: number) => (s.ctrl[i] ? toWorld(s, s.ctrl[i]!) : null);

export function segmentMid(s: Shape, i: number): Vec2 {
  const w = worldPoints(s), a = w[i], b = w[(i + 1) % w.length], c = ctrlWorld(s, i);
  return c ? quad(a, c, b, 0.5) : mul(add(a, b), 0.5);
}

/** Contorno amostrado em coordenadas do mundo (curvas viram vários pontos). */
export function outline(s: Shape, curveSteps = 16): Vec2[] {
  if (s.kind === 'circle') {
    const r = s.radius * s.scale, n = 48;
    return Array.from({ length: n }, (_, i) => v(s.x + Math.cos((i / n) * Math.PI * 2) * r, s.y + Math.sin((i / n) * Math.PI * 2) * r));
  }
  const w = worldPoints(s), out = [w[0]];
  for (let i = 0; i < segmentCount(s); i++) {
    const a = w[i], b = w[(i + 1) % w.length], c = ctrlWorld(s, i);
    if (c) for (let k = 1; k <= curveSteps; k++) out.push(quad(a, c, b, k / curveSteps));
    else out.push(b);
  }
  if (s.closed) out.pop();
  return out;
}

export function segmentLength(s: Shape, i: number): number {
  const w = worldPoints(s), a = w[i], b = w[(i + 1) % w.length], c = ctrlWorld(s, i);
  if (!c) return dist(a, b);
  let L = 0, pr = a;
  for (let k = 1; k <= 32; k++) { const q = quad(a, c, b, k / 32); L += dist(pr, q); pr = q; }
  return L;
}

export function bounds(shapes: Shape[]) {
  const pts = shapes.flatMap(s => outline(s));
  if (!pts.length) return null;
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

export const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o));
