import { type Vec2, v, add, sub, mul, centroid, quad, dist } from './geometry';

export type ShapeKind = 'poly' | 'circle';
export const MATERIALS = ['flat', 'concrete', 'brick', 'stone', 'wood', 'tiles', 'metal', 'ground'] as const;
export type MaterialKind = typeof MATERIALS[number];
/** Cor natural de cada material (usada quando nenhuma cor é indicada). */
export const MATERIAL_COLORS: Record<MaterialKind, string> = {
  flat: '#e6e8ea', concrete: '#9a9a96', brick: '#a5532f', stone: '#8b867c', wood: '#9b6b43', tiles: '#d9d6cf', metal: '#8e979e', ground: '#6f7d45',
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
}

export interface Scene { shapes: Shape[]; levels: Level[]; nextId: number }

export const defaultLevel = (): Level => ({ id: 'L1', name: 'Térreo', elevation: 0, visible: true, locked: false });
export const emptyScene = (): Scene => ({ shapes: [], levels: [defaultLevel()], nextId: 1 });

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
    ctrl: s.ctrl ?? s.points.map(() => null),
  })) as Shape[];
  return { shapes, levels, nextId: raw.nextId ?? shapes.length + 1 };
}

export const levelOf = (scene: Scene, s: Shape) => scene.levels.find(l => l.id === s.level) ?? scene.levels[0];
/** Altura real da base da forma (andar + elevação própria). */
export const baseY = (scene: Scene, s: Shape) => levelOf(scene, s).elevation + s.elevation;

export const DEFAULT_STYLE = { color: '#3ddc84', thickness: 0.15, height: 2.5, elevation: 0 };

export interface ShapeInit {
  kind: ShapeKind; points?: Vec2[]; closed?: boolean; ctrl?: (Vec2 | null)[];
  center?: Vec2; radius?: number;
  name?: string; color?: string; thickness?: number; height?: number; elevation?: number; rotation?: number; scale?: number; mode?: 'solid' | 'walls';
  level?: string; material?: MaterialKind; variation?: number; wear?: number;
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
