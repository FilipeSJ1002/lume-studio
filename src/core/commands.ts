/**
 * Sistema de comandos: a única forma de alterar a cena.
 * A interface, a API para IA e (futuramente) a colaboração usam os mesmos comandos.
 */
import { type Vec2, v, add, mul, dist, lerp, pointInPoly, segDist, offsetClosed, signedArea, clipHalfPlane, centroid, hipDepth, convexHull } from './geometry';
import { type Scene, type Shape, type MaterialKind, type Profile, type Opening, type OpeningKind, MATERIALS, PROFILES, OPENING_DEFAULTS, isWall, findOpening, openingPlacement, createShape, toLocal, toWorld, worldPoints, clone, normalizeScene, bounds, outline, topAt, MATERIAL_COLORS } from './scene';
import { type TerrainGrid, type SculptMode, SCULPT_MODES, createGrid, sculpt as sculptGrid, MAX_CELLS, gridPoint, paint as paintGrid, PAINT_IDS, PAINT_LAYERS, type PaintLayer } from './terrain';
import { findPrefab, PREFABS } from './prefabs';
import { detectRooms } from './rooms';
import { recognize, type RecognizeOptions } from './recognize';
import { PATH_KINDS, type PathKind } from './tool-sets';

export type XY = [number, number] | Vec2;
const P = (a: XY): Vec2 => (Array.isArray(a) ? v(a[0], a[1]) : v(a.x, a.y));

export interface StyleProps {
  name?: string; color?: string; thickness?: number; height?: number; elevation?: number; rotation?: number; scale?: number; mode?: 'solid' | 'walls';
  level?: string; material?: MaterialKind; variation?: number; wear?: number;
  profile?: Profile; steps?: number; dir?: number; glow?: number; room?: boolean;
}

export type Command =
  | ({ cmd: 'add'; shape: 'poly'; points: XY[]; closed?: boolean; curves?: [number, XY][]; openings?: OpeningInit[]; terrain?: TerrainGrid } & StyleProps)
  | ({ cmd: 'add'; shape: 'circle'; center: XY; radius: number } & StyleProps)
  | ({ cmd: 'rect'; x: number; y: number; w: number; h: number } & StyleProps)
  | ({ cmd: 'wall'; points: XY[]; closed?: boolean; openings?: OpeningInit[] } & StyleProps)
  | ({ cmd: 'sketch'; points: XY[] } & StyleProps)
  | ({ cmd: 'update'; id: string } & StyleProps)
  | { cmd: 'move'; id: string; dx?: number; dy?: number }
  | { cmd: 'movePoint'; id: string; index: number; to: XY }
  | { cmd: 'insertPoint'; id: string; after: number; at: XY }
  | { cmd: 'removePoint'; id: string; index: number }
  | { cmd: 'bend'; id: string; segment: number; control: XY | null }
  | { cmd: 'setRadius'; id: string; radius: number }
  | { cmd: 'duplicate'; id: string; dx?: number; dy?: number }
  | { cmd: 'movePoints'; points: [string, number][]; dx: number; dy: number }
  | { cmd: 'removePoints'; points: [string, number][] }
  | { cmd: 'connect'; from: [string, number]; to: [string, number]; merge?: boolean }
  | ({ cmd: 'addOpening'; wall: string } & OpeningInit)
  | ({ cmd: 'updateOpening'; id: string } & Partial<OpeningInit>)
  | { cmd: 'removeOpening'; id: string }
  | { cmd: 'addLevel'; name?: string; elevation?: number }
  | { cmd: 'copyLevel'; id?: string; count?: number; gap?: number; roof?: 'move' | 'copy' | 'keep'; all?: boolean }
  | { cmd: 'updateLevel'; id: string; name?: string; elevation?: number; visible?: boolean; locked?: boolean }
  | { cmd: 'removeLevel'; id: string }
  | { cmd: 'group'; ids: string[] }
  | { cmd: 'ungroup'; ids: string[] }
  | ({ cmd: 'roof'; ids?: string[]; points?: XY[]; style?: 'gable' | 'hip' | 'shed' | 'flat'; overhang?: number; slope?: number } & StyleProps)
  | { cmd: 'paint'; id: string; layer: PaintLayer; at?: XY; points?: XY[]; radius?: number; amount?: number }
  | { cmd: 'path'; points: XY[]; width?: number; kind?: PathKind; closed?: boolean; level?: string; name?: string }
  | { cmd: 'brush'; points: XY[]; prefabs: string[]; radius?: number; density?: number; spacing?: number; seed?: number; level?: string }
  | { cmd: 'erase'; points: XY[]; radius?: number; prefabs?: string[]; level?: string }
  | { cmd: 'copyStyle'; from: string; ids: string[] }
  | { cmd: 'scatter'; prefabs: string[]; count: number; on?: string; area?: [number, number, number, number]; path?: XY[]; radius?: number; seed?: number; spacing?: number; scaleMin?: number; scaleMax?: number; level?: string }
  | { cmd: 'place'; prefab?: string; shapes?: Shape[]; at?: XY; rotation?: number; scale?: number; group?: boolean | 'keep'; level?: string; onTop?: boolean; carve?: boolean; against?: boolean | number }
  | { cmd: 'along'; prefab: string; path?: string; points?: XY[]; spacing?: number; sides?: 'center' | 'both' | 'left' | 'right'; offset?: number; align?: boolean; level?: string }
  | ({ cmd: 'floor'; ids: string[] } & StyleProps)
  | ({ cmd: 'rooms'; level?: string; names?: { at: XY; name: string; material?: MaterialKind; color?: string }[] } & StyleProps)
  | { cmd: 'stairs'; at: XY; dir?: number; width?: number; level?: string; to?: string; riser?: number; tread?: number; cut?: boolean; railing?: boolean; name?: string }
  | ({ cmd: 'ceiling'; level?: string } & StyleProps)
  | { cmd: 'lights'; level?: string; prefab?: string }
  | { cmd: 'label'; at: XY; text: string; size?: number; color?: string; level?: string }
  | { cmd: 'flatten'; ids: string[]; blend?: number; to?: number; move?: boolean }
  | ({ cmd: 'slab'; points: XY[]; level?: string; railing?: boolean } & StyleProps)
  | { cmd: 'water'; points: XY[]; closed?: boolean; width?: number; smooth?: boolean; level?: string; name?: string }
  | { cmd: 'againstWall'; ids: string[]; gap?: number; maxDist?: number }
  | { cmd: 'array'; ids: string[]; count: number; dx?: number; dy?: number; rotate?: number }
  | { cmd: 'mirror'; ids: string[]; axis: 'x' | 'y'; about?: number }
  | ({ cmd: 'terrain'; x: number; y: number; w: number; h: number; cell?: number; hills?: number; seed?: number; size?: number } & StyleProps)
  | { cmd: 'sculpt'; id: string; at?: XY; radius?: number; amount: number; mode?: SculptMode; target?: number; seed?: number; size?: number }
  | { cmd: 'setEnv'; time?: number; sky?: boolean; fog?: number }
  | { cmd: 'remove'; id: string }
  | { cmd: 'clear' };

export interface OpeningInit { kind?: OpeningKind; at: XY; width?: number; height?: number; sill?: number }

const STYLE_KEYS = ['name', 'color', 'thickness', 'height', 'elevation', 'rotation', 'scale', 'mode', 'level', 'material', 'variation', 'wear', 'profile', 'steps', 'dir', 'glow', 'room'] as const;
function pickStyle(o: StyleProps): StyleProps {
  const r: Record<string, unknown> = {};
  for (const k of STYLE_KEYS) if (o[k] !== undefined) r[k] = o[k];
  return r as StyleProps;
}
function validateStyle(s: StyleProps, scene?: Scene) {
  if (s.profile !== undefined && !PROFILES.includes(s.profile)) throw new Error(`perfil inválido: ${s.profile} (use ${PROFILES.join(', ')})`);
  if (s.steps !== undefined && !(Number.isInteger(s.steps) && s.steps >= 2 && s.steps <= 100)) throw new Error('steps deve ser inteiro entre 2 e 100');
  if (s.dir !== undefined) s.dir = ((Math.round(s.dir / 90) * 90) % 360 + 360) % 360;
  if (s.material !== undefined && !(MATERIALS as readonly string[]).includes(s.material)) throw new Error(`material inválido: ${s.material} (use ${MATERIALS.join(', ')})`);
  for (const k of ['variation', 'wear', 'glow'] as const) if (s[k] !== undefined && !(s[k]! >= 0 && s[k]! <= 1)) throw new Error(`${k} deve estar entre 0 e 1`);
  if (s.level !== undefined && scene && !scene.levels.some(l => l.id === s.level)) throw new Error('andar não encontrado: ' + s.level);
  if (s.color !== undefined && !/^#[0-9a-f]{6}$/i.test(s.color)) throw new Error('cor inválida (use #rrggbb): ' + s.color);
  if (s.room !== undefined && typeof s.room !== 'boolean') throw new Error('room deve ser true ou false');
  if (s.mode !== undefined && s.mode !== 'solid' && s.mode !== 'walls') throw new Error("mode deve ser 'solid' ou 'walls'");
  for (const k of ['thickness', 'height', 'scale'] as const)
    if (s[k] !== undefined && !(s[k]! > 0)) throw new Error(`${k} deve ser > 0`);
}

export interface ExecContext {
  recognize: Partial<RecognizeOptions>;
  /** Andar ativo: onde formas novas são criadas. */ level?: string;
  /** Recebe os ids de todas as formas criadas (inclusive peças e cópias). */ created?: string[];
}

/** Aplica um comando na cena (muta). Retorna o id afetado. */
/** Laje ou piso de um andar: forma fechada, bloco plano, perto do nível do andar. */
const isSlab = (s: Shape) => s.closed && s.mode === 'solid' && s.profile === 'flat' && !s.terrain && s.elevation < 0.5 && s.kind === 'poly';

/** Footprints das escadas/rampas de outros andares que chegam ao andar `lv` (para não cobrir o vão). */
/** Teto de um cômodo: o topo mais baixo das paredes em volta dele. */
function roomTop(pts: Vec2[], walls: Shape[]) {
  const around = walls.filter(w => { const o = outline(w, 8), k = w.closed ? o.length : o.length - 1;
    for (let i = 0; i < k; i++) for (const p of pts) if (segDist(p, o[i], o[(i + 1) % o.length]) < w.thickness + 0.1) return true; return false; });
  return around.length ? Math.min(...around.map(w => w.elevation + w.height)) : Math.max(...walls.map(w => w.elevation + w.height), 2.6);
}
/** Um ponto que está mesmo dentro do polígono (cômodo em L não contém o próprio centro). */
function insidePoint(pts: Vec2[]): Vec2 {
  const c0 = v(pts.reduce((t, p) => t + p.x, 0) / pts.length, pts.reduce((t, p) => t + p.y, 0) / pts.length);
  if (pointInPoly(c0, pts)) return c0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 2) % pts.length], m = v((a.x + b.x) / 2, (a.y + b.y) / 2); if (pointInPoly(m, pts)) return m; }
  return c0;
}
/** Suaviza um traço (cantos viram curvas) mantendo as pontas de um traço aberto. */
function chaikin(pts: Vec2[], closed: boolean, it: number): Vec2[] {
  let p = pts;
  for (let k = 0; k < it; k++) {
    const out: Vec2[] = closed ? [] : [p[0]], n = p.length, m = closed ? n : n - 1;
    for (let i = 0; i < m; i++) { const a = p[i], b = p[(i + 1) % n]; out.push(lerp(a, b, 0.25), lerp(a, b, 0.75)); }
    if (!closed) out.push(p[n - 1]);
    p = out;
  }
  return p;
}
/** O ponto fica a menos de R do traço (ou do ponto único)? */
function nearPath(p: Vec2, pts: Vec2[], R: number) {
  if (pts.length === 1) return dist(p, pts[0]) < R;
  for (let i = 1; i < pts.length; i++) if (segDist(p, pts[i - 1], pts[i]) < R) return true;
  return false;
}

function stairHoles(scene: Scene, lv: string): Vec2[][] {
  const L = scene.levels.find(l => l.id === lv); if (!L) return [];
  return scene.shapes.filter(s => (s.profile === 'stairs' || s.profile === 'ramp') && s.level !== lv && s.closed)
    .filter(s => { const b = scene.levels.find(l => l.id === s.level); return !!b && Math.abs(b.elevation + s.elevation + s.height - L.elevation) < 0.35; })
    .map(s => outline(s, 8));
}

/**
 * Abre um vão retangular (o contorno da escada) numa laje: a laje vira até 4 pedaços em volta do vão,
 * cortados pelos eixos da escada. Só corta se o vão encosta mesmo na laje.
 */
function cutHole(scene: Scene, slab: Shape, hole: Vec2[], ctx: ExecContext) {
  const pts = outline(slab, 16);
  if (!hole.some(p => pointInPoly(p, pts)) && !pts.some(p => pointInPoly(p, hole))) return;
  const e1 = sub2(hole[1], hole[0]), e2 = sub2(hole[3], hole[0]), L1 = Math.hypot(e1.x, e1.y), L2 = Math.hypot(e2.x, e2.y);
  const u = v(e1.x / L1, e1.y / L1), n = v(e2.x / L2, e2.y / L2), du = (p: Vec2) => p.x * u.x + p.y * u.y, dn = (p: Vec2) => p.x * n.x + p.y * n.y;
  const u0 = du(hole[0]), u1 = u0 + L1, n0 = dn(hole[0]), n1 = n0 + L2;
  const neg = (d: Vec2) => v(-d.x, -d.y);
  const mid = clipHalfPlane(clipHalfPlane(pts, u, u0), neg(u), -u1);
  const pieces = [
    clipHalfPlane(pts, neg(u), -u0), clipHalfPlane(pts, u, u1),
    clipHalfPlane(mid, neg(n), -n0), clipHalfPlane(mid, n, n1),
  ].filter(p => p.length >= 3 && Math.abs(signedArea(p)) > 0.01);
  const idx = scene.shapes.indexOf(slab); if (idx < 0) return;
  scene.shapes.splice(idx, 1);
  const biggest = Math.max(...pieces.map(p => Math.abs(signedArea(p)))), group = slab.group || 'g' + scene.nextId++;
  for (const p of pieces) {
    const s = clone(slab); s.id = 's' + scene.nextId++; s.rotation = 0; s.scale = 1; s.ctrl = [];
    const c0 = v(p.reduce((t, q) => t + q.x, 0) / p.length, p.reduce((t, q) => t + q.y, 0) / p.length);
    s.x = c0.x; s.y = c0.y; s.points = p.map(q => v(q.x - c0.x, q.y - c0.y)); s.ctrl = s.points.map(() => null);
    s.room = slab.room && Math.abs(signedArea(p)) === biggest; // nome/área fica no pedaço maior (somando os irmãos)
    s.group = group;
    scene.shapes.splice(idx, 0, s); ctx.created?.push(s.id);
  }
}
const sub2 = (a: Vec2, b: Vec2) => v(a.x - b.x, a.y - b.y);

/**
 * Encosta um conjunto (móvel) na parede mais próxima: gira para que as costas (lado −y das peças)
 * fiquem viradas para a parede e desliza até a face dela. Devolve false se não há parede perto.
 */
function pushAgainstWall(scene: Scene, src: Shape[], gap: number, maxDist: number): boolean {
  const mine = new Set(src.map(s => s.id)), lv = src[0].level;
  const b = bounds(src)!, c0 = v((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2);
  let best: { q: Vec2; n: Vec2; t: number; d: number } | null = null;
  for (const w of scene.shapes) {
    if (mine.has(w.id) || w.level !== lv || !isWall(w) || w.terrain || w.height < 1) continue;
    const o = outline(w, 12), m = w.closed ? o.length : o.length - 1;
    for (let i = 0; i < m; i++) {
      const a = o[i], e = o[(i + 1) % o.length], dx = e.x - a.x, dy = e.y - a.y, l2 = dx * dx + dy * dy;
      if (l2 < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((c0.x - a.x) * dx + (c0.y - a.y) * dy) / l2)), q = v(a.x + dx * t, a.y + dy * t);
      const d = Math.hypot(q.x - c0.x, q.y - c0.y);
      if (d < 1e-6 || d > maxDist || (best && d >= best.d)) continue;
      const L = Math.sqrt(l2); let n = v(-dy / L, dx / L);
      if (n.x * (q.x - c0.x) + n.y * (q.y - c0.y) < 0) n = v(-n.x, -n.y); // aponta do móvel para a parede
      best = { q, n, t: w.thickness, d };
    }
  }
  if (!best) return false;
  const { q, n } = best;
  // gira em volta do centro: costas (−y local) para n
  // giro do conjunto: o mais comum entre as peças (uma peça girada à parte não manda no móvel)
  const votes = new Map<number, number>(); src.forEach(s => votes.set(Math.round(s.rotation), (votes.get(Math.round(s.rotation)) ?? 0) + 1));
  const cur = [...votes].sort((x, y) => y[1] - x[1])[0][0];
  let delta = (Math.atan2(n.x, -n.y) * 180) / Math.PI - cur;
  delta = ((((delta + 180) % 360) + 360) % 360) - 180;
  const a = (delta * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
  for (const s of src) {
    const x = s.x - c0.x, y = s.y - c0.y;
    s.x = c0.x + x * cs - y * sn; s.y = c0.y + x * sn + y * cs;
    s.rotation = Math.round((s.rotation + delta) * 100) / 100;
  }
  // desliza até a face da parede
  const far = Math.max(...src.flatMap(s => outline(s, 12).map(p => p.x * n.x + p.y * n.y)));
  const k = q.x * n.x + q.y * n.y - best.t / 2 - gap - far;
  for (const s of src) { s.x += n.x * k; s.y += n.y * k; }
  return true;
}

export function apply(scene: Scene, c: Command, ctx: ExecContext = { recognize: {} }): string | null {
  const find = (id: string) => {
    const s = scene.shapes.find(x => x.id === id);
    if (!s) throw new Error('forma não encontrada: ' + id);
    return s;
  };
  const poly = (id: string) => {
    const s = find(id);
    if (s.kind !== 'poly') throw new Error('comando só vale para linhas/polígonos');
    if (s.terrain) throw new Error('terreno não tem pontos editáveis: use sculpt para o relevo, ou update/move');
    return s;
  };
  const push = (s: Shape) => { scene.shapes.push(s); ctx.created?.push(s.id); return s.id; };
  /** Estilo de uma forma nova: vai para o andar ativo se nenhum for indicado. */
  const newStyle = (o: StyleProps) => {
    const st = pickStyle(o);
    if (st.level === undefined && ctx.level && scene.levels.some(l => l.id === ctx.level)) st.level = ctx.level;
    validateStyle(st, scene);
    return st;
  };
  const newId = (p: string) => p + scene.nextId++;
  const putOpening = (s: Shape, o: OpeningInit, id = newId('o')) => {
    if (!isWall(s)) throw new Error('portas e janelas só vão em paredes (linhas ou formas no modo paredes)');
    const kind = o.kind ?? 'door';
    if (kind !== 'door' && kind !== 'window') throw new Error("kind deve ser 'door' ou 'window'");
    const d = OPENING_DEFAULTS[kind], op: Opening = { id, kind, at: v(0, 0), width: o.width ?? d.width, height: o.height ?? d.height, sill: o.sill ?? d.sill };
    validateOpening(op);
    op.at = toLocal(s, P(o.at));
    const pl = openingPlacement(s, op)!;
    if (pl.d > s.thickness / 2 + 1) throw new Error('o ponto da abertura está longe da parede');
    op.at = toLocal(s, pl.pos); // gruda na linha da parede
    s.openings.push(op);
    return id;
  };

  switch (c.cmd) {
    case 'add': {
      const st = newStyle(c);
      if (c.shape === 'circle') return push(createShape(scene, { kind: 'circle', center: P(c.center), radius: c.radius, ...st }));
      const ctrl: (Vec2 | null)[] = [];
      c.curves?.forEach(([i, p]) => (ctrl[i] = P(p)));
      const s = createShape(scene, { kind: 'poly', points: c.points.map(P), closed: !!c.closed, ctrl, ...st });
      c.openings?.forEach(o => putOpening(s, o));
      if (c.terrain) s.terrain = checkGrid(c.terrain);
      return push(s);
    }
    case 'rect': {
      const st = newStyle(c);
      const { x, y, w, h } = c;
      return push(createShape(scene, { kind: 'poly', closed: true, points: [v(x, y), v(x + w, y), v(x + w, y + h), v(x, y + h)], ...st }));
    }
    case 'wall': {
      const st = newStyle(c);
      // parede: polígono tratado como contorno (closed=false visualmente vira parede; closed=true vira cômodo com paredes)
      const s = createShape(scene, { kind: 'poly', points: c.points.map(P), closed: !!c.closed, mode: 'walls', height: 2.5, ...st });
      c.openings?.forEach(o => putOpening(s, o));
      return push(s);
    }
    case 'sketch': {
      const st = newStyle(c);
      const r = recognize(c.points.map(P), ctx.recognize);
      if (!r) return null;
      return push(r.kind === 'circle'
        ? createShape(scene, { kind: 'circle', center: r.center, radius: r.radius, ...st })
        : createShape(scene, { kind: 'poly', points: r.points, closed: r.closed, ...st }));
    }
    case 'update': { const s = find(c.id); const st = pickStyle(c); validateStyle(st, scene); Object.assign(s, st); return s.id; }
    case 'move': { const s = find(c.id); s.x += c.dx ?? 0; s.y += c.dy ?? 0; return s.id; }
    case 'movePoint': { const s = poly(c.id); checkIndex(s, c.index); s.points[c.index] = toLocal(s, P(c.to)); return s.id; }
    case 'insertPoint': {
      const s = poly(c.id); checkIndex(s, c.after);
      s.points.splice(c.after + 1, 0, toLocal(s, P(c.at)));
      s.ctrl[c.after] = null; s.ctrl.splice(c.after + 1, 0, null);
      return s.id;
    }
    case 'removePoint': {
      const s = poly(c.id); checkIndex(s, c.index);
      if (s.points.length <= (s.closed ? 3 : 2)) throw new Error('mínimo de pontos atingido');
      s.points.splice(c.index, 1); s.ctrl.splice(c.index, 1);
      if (c.index > 0) s.ctrl[c.index - 1] = null;
      return s.id;
    }
    case 'bend': {
      const s = poly(c.id);
      while (s.ctrl.length < s.points.length) s.ctrl.push(null);
      s.ctrl[c.segment] = c.control ? toLocal(s, P(c.control)) : null;
      return s.id;
    }
    case 'setRadius': { const s = find(c.id); s.radius = Math.max(0.05, c.radius / s.scale); return s.id; }
    case 'duplicate': {
      const s = clone(find(c.id)); s.id = 's' + scene.nextId++; s.x += c.dx ?? 1; s.y += c.dy ?? 1;
      s.openings.forEach(o => (o.id = newId('o')));
      return push(s);
    }
    case 'movePoints': {
      const d = v(c.dx, c.dy);
      for (const [id, i] of c.points) { const s = poly(id); checkIndex(s, i); s.points[i] = toLocal(s, add(toWorld(s, s.points[i]), d)); }
      return c.points[0]?.[0] ?? null;
    }
    case 'removePoints': {
      // remove do maior índice para o menor, por forma
      const byShape = new Map<string, number[]>();
      for (const [id, i] of c.points) byShape.set(id, [...(byShape.get(id) ?? []), i]);
      for (const [id, idx] of byShape) {
        const s = poly(id);
        const sorted = [...new Set(idx)].sort((a, b) => b - a);
        if (s.points.length - sorted.length < (s.closed ? 3 : 2)) {
          scene.shapes = scene.shapes.filter(x => x.id !== id); // sobraria pouco: apaga a forma
          continue;
        }
        for (const i of sorted) { checkIndex(s, i); s.points.splice(i, 1); s.ctrl.splice(i, 1); if (i > 0) s.ctrl[i - 1] = null; }
      }
      return null;
    }
    case 'connect': return connect(scene, c.from, c.to, !!c.merge);
    case 'addOpening': return putOpening(find(c.wall), c);
    case 'updateOpening': {
      const f = findOpening(scene, c.id); if (!f) throw new Error('abertura não encontrada: ' + c.id);
      const o = f.opening;
      if (c.kind !== undefined && c.kind !== o.kind) {
        if (c.kind !== 'door' && c.kind !== 'window') throw new Error("kind deve ser 'door' ou 'window'");
        o.kind = c.kind; Object.assign(o, OPENING_DEFAULTS[c.kind], { width: o.width }); // troca tipo mantendo a largura
      }
      if (c.width !== undefined) o.width = c.width;
      if (c.height !== undefined) o.height = c.height;
      if (c.sill !== undefined) o.sill = c.sill;
      validateOpening(o);
      if (c.at !== undefined) { const t = { ...o, at: toLocal(f.shape, P(c.at)) }; o.at = toLocal(f.shape, openingPlacement(f.shape, t)!.pos); }
      return o.id;
    }
    case 'removeOpening': {
      const f = findOpening(scene, c.id); if (!f) throw new Error('abertura não encontrada: ' + c.id);
      f.shape.openings = f.shape.openings.filter(o => o.id !== c.id); return c.id;
    }
    case 'addLevel': {
      let n = scene.levels.length + 1, id = 'L' + n;
      while (scene.levels.some(l => l.id === id)) id = 'L' + ++n;
      const top = Math.max(...scene.levels.map(l => l.elevation));
      scene.levels.push({ id, name: c.name ?? `Andar ${scene.levels.length}`, elevation: c.elevation ?? top + 3, visible: true, locked: false });
      return id;
    }
    case 'copyLevel': {
      // copia um andar para cima (uma ou várias vezes, para fazer prédios); o telhado do topo sobe junto
      const src = scene.levels.find(l => l.id === (c.id ?? ctx.level ?? scene.levels[0].id));
      if (!src) throw new Error('andar não encontrado: ' + c.id);
      const count = c.count ?? 1, roofMode = c.roof ?? 'move';
      if (!(Number.isInteger(count) && count >= 1 && count <= 30)) throw new Error('count deve ser inteiro entre 1 e 30');
      const isRoof = (s: Shape) => s.profile === 'roof' || s.profile === 'hip' || ['telhado', 'laje de cobertura', 'platibanda'].includes(s.name);
      let mine = scene.shapes.filter(s => s.level === src.id && !s.terrain && (roofMode === 'copy' || !isRoof(s)));
      if (!mine.length) throw new Error('o andar está vazio');
      // havendo paredes, copia só a construção (o que fica dentro delas): jardim, cerca e rua ficam no chão
      const walls0 = mine.filter(s => isWall(s) && s.height >= 1);
      if (walls0.length && c.all !== true) {
        const hull = offsetClosed(convexHull(walls0.flatMap(w => outline(w, 8))), Math.max(...walls0.map(w => w.thickness)) / 2 + 0.3);
        mine = mine.filter(s => walls0.includes(s) || outline(s, 8).every(p => pointInPoly(p, hull)));
      }
      const sorted = [...scene.levels].sort((a, b) => a.elevation - b.elevation), next = sorted.find(l => l.elevation > src.elevation + 0.01);
      const walls = mine.filter(s => isWall(s) && s.height >= 1);
      const gap = c.gap ?? (next ? next.elevation - src.elevation : walls.length ? Math.max(...walls.map(w => w.elevation + w.height)) : 3);
      if (!(gap >= 1 && gap <= 20)) throw new Error('gap (pé-direito) deve estar entre 1 e 20 m');
      const top = sorted[sorted.length - 1], made: string[] = [];
      for (let k = 1; k <= count; k++) {
        let n = scene.levels.length + 1, id = 'L' + n;
        while (scene.levels.some(l => l.id === id)) id = 'L' + ++n;
        scene.levels.push({ id, name: `Andar ${scene.levels.length}`, elevation: Math.round((top.elevation + gap * k) * 1000) / 1000, visible: true, locked: false });
        const groups = new Map<string, string>();
        for (const s of mine) {
          const cp = clone(s); cp.id = newId('s'); cp.level = id;
          cp.openings.forEach(o => (o.id = newId('o')));
          if (s.group) cp.group = groups.get(s.group) ?? groups.set(s.group, newId('g')).get(s.group)!;
          scene.shapes.push(cp); ctx.created?.push(cp.id);
        }
        made.push(id);
      }
      if (roofMode === 'move') for (const s of scene.shapes) if (s.level === top.id && isRoof(s)) s.level = made[made.length - 1];
      return made[0];
    }
    case 'updateLevel': {
      const l = scene.levels.find(x => x.id === c.id);
      if (!l) throw new Error('andar não encontrado: ' + c.id);
      if (c.name !== undefined) l.name = c.name;
      if (c.elevation !== undefined) l.elevation = c.elevation;
      if (c.visible !== undefined) l.visible = c.visible;
      if (c.locked !== undefined) l.locked = c.locked;
      return l.id;
    }
    case 'removeLevel': {
      if (!scene.levels.some(l => l.id === c.id)) throw new Error('andar não encontrado: ' + c.id);
      if (scene.levels.length === 1) throw new Error('o projeto precisa de pelo menos um andar');
      scene.levels = scene.levels.filter(l => l.id !== c.id);
      scene.shapes = scene.shapes.filter(s => s.level !== c.id);
      return c.id;
    }
    case 'group': {
      const list = uniq(c.ids).map(find);
      if (list.length < 2) throw new Error('agrupe pelo menos 2 formas');
      const g = newId('g'); list.forEach(s => (s.group = g)); return g;
    }
    case 'ungroup': {
      const gs = new Set(uniq(c.ids).map(id => find(id).group).filter(Boolean));
      scene.shapes.forEach(s => { if (gs.has(s.group)) s.group = ''; });
      return c.ids[0] ?? null;
    }
    case 'place': {
      const level = c.level ?? ctx.level;
      if (level !== undefined && !scene.levels.some(l => l.id === level)) throw new Error('andar não encontrado: ' + level);
      const sub: ExecContext = { ...ctx, level, created: [] }, made: Shape[] = [];
      if (c.prefab !== undefined) {
        const def = findPrefab(c.prefab);
        if (!def) throw new Error(`peça desconhecida: ${c.prefab} (use ${PREFABS.map(p => p.id).join(', ')})`);
        for (const pc of def.commands) apply(scene, pc, sub);
        made.push(...sub.created!.map(find));
        made.forEach(s => (s.prefab = def.id));
      } else if (Array.isArray(c.shapes) && c.shapes.length) {
        const regroup = new Map<string, string>();
        for (const raw of normalizeScene({ shapes: clone(c.shapes), levels: scene.levels }).shapes) {
          const og = raw.group;
          raw.id = newId('s'); raw.group = c.group === 'keep' && og ? (regroup.get(og) ?? regroup.set(og, newId('g')).get(og)!) : '';
          raw.level = level ?? scene.levels[0].id;
          raw.openings.forEach(o => (o.id = newId('o')));
          validateStyle(pickStyle(raw as StyleProps), scene);
          scene.shapes.push(raw); made.push(raw);
        }
      } else throw new Error('place precisa de prefab (nome da peça) ou shapes');
      const at = c.at ? P(c.at) : v(0, 0), rot = c.rotation ?? 0, k = c.scale ?? 1;
      if (!(k > 0)) throw new Error('scale deve ser > 0');
      const a = (rot * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
      for (const s of made) {
        const x = s.x * k, y = s.y * k;
        s.x = at.x + x * cs - y * sn; s.y = at.y + x * sn + y * cs;
        s.rotation = s.rotation + rot; s.scale *= k;
        s.height *= k; s.elevation *= k; s.thickness *= k;
        s.openings.forEach(o => { o.width *= k; o.height *= k; o.sill *= k; });
        if (s.terrain && k !== 1) s.terrain.h = s.terrain.h.map(h => h * k);
        ctx.created?.push(s.id);
      }
      // assenta a peça sobre o piso que estiver embaixo (terreno, laje, plataforma)
      if (c.onTop !== false && c.at) {
        const mine = new Set(made.map(s => s.id)), lv = made[0]?.level;
        const top = Math.max(0, ...scene.shapes
          .filter(s => !mine.has(s.id) && s.level === lv && s.closed && s.mode === 'solid' && s.profile === 'flat' && pointInPoly(at, outline(s, 12)))
          .map(s => topAt(s, at)));
        if (top > 0) made.forEach(s => (s.elevation += top));
      }
      if (c.against) pushAgainstWall(scene, made, 0.02, typeof c.against === 'number' ? c.against : 2.5); // móvel encostado na parede mais próxima, se houver
      // água cava o terreno embaixo (leito de lago/rio), com margem suave
      if (c.carve !== false) for (const w of made.filter(s => s.material === 'water')) carveUnder(scene, w);
      if (c.group !== false && c.group !== 'keep' && made.length > 1) { const g = newId('g'); made.forEach(s => (s.group = g)); }
      return made[0]?.id ?? null;
    }
    case 'scatter': {
      // espalha peças ao acaso (determinístico pela semente) numa área ou sobre uma forma fechada (ex.: terreno),
      // desviando de construções, água e caminhos e mantendo distância mínima entre elas
      const names = Array.isArray(c.prefabs) ? c.prefabs : [];
      if (!names.length) throw new Error('scatter precisa de prefabs: ["pine", "tree", ...]');
      names.forEach(n => { if (!findPrefab(n)) throw new Error(`peça desconhecida: ${n}`); });
      if (!(Number.isInteger(c.count) && c.count >= 1 && c.count <= 400)) throw new Error('count deve ser inteiro entre 1 e 400');
      let region: Vec2[], level = c.level ?? ctx.level, host: Shape | null = null, inside: ((p: Vec2) => boolean) | null = null;
      if (c.on) {
        host = find(c.on);
        if (!host.closed) throw new Error('scatter on: precisa de forma fechada (terreno, gramado...)');
        region = outline(host, 12); level = host.level;
      } else if (c.area) { const [x, y, w, h] = c.area; region = [v(x, y), v(x + w, y), v(x + w, y + h), v(x, y + h)]; }
      else if (c.path?.length) { // faixa em volta de um traço (pincel)
        const R = c.radius ?? 4, ps = c.path.map(P);
        const xs0 = ps.map(p => p.x), ys0 = ps.map(p => p.y), [ax, bx, ay, by] = [Math.min(...xs0) - R, Math.max(...xs0) + R, Math.min(...ys0) - R, Math.max(...ys0) + R];
        region = [v(ax, ay), v(bx, ay), v(bx, by), v(ax, by)];
        inside = p => nearPath(p, ps, R);
      } else throw new Error('scatter precisa de on (id), area [x, y, w, h] ou path');
      const lv = level ?? scene.levels[0].id, spacing = c.spacing ?? 1.6;
      const smin = c.scaleMin ?? 0.8, smax = c.scaleMax ?? 1.25;
      if (!(smin > 0 && smax >= smin)) throw new Error('scaleMin/scaleMax inválidos');
      const obstacles = scene.shapes.filter(s => s.level === lv && s !== host && !s.terrain && !s.note);
      const grounds = scene.shapes.filter(s => s.level === lv && s.terrain);
      const groundTop = (p: Vec2) => Math.max(-Infinity, ...grounds.filter(t => pointInPoly(p, outline(t, 4))).map(t => topAt(t, p)));
      // caminho pintado (terra, areia, pedra, neve) também é obstáculo: árvore não nasce na trilha
      const onPath = (p: Vec2) => grounds.some(t => {
        const g = t.terrain!; if (!g.pw) return false;
        const q = toLocal(t, p), i = Math.round(q.x / g.cell + g.nx / 2), j = Math.round(q.y / g.cell + g.ny / 2);
        if (i < 0 || j < 0 || i > g.nx || j > g.ny) return false;
        const k = j * (g.nx + 1) + i; return g.pw[k] > 0.35 && g.pl![k] !== 4; // 4 = grama
      });
      const blocked = (p: Vec2) => onPath(p) || obstacles.some(s => {
        const o = outline(s, 12);
        // forma que fica por baixo do terreno (mar em volta de uma ilha) não bloqueia
        if (s.closed && pointInPoly(p, o)) return groundTop(p) <= s.elevation + s.height;
        const pad = s.thickness / 2 + 0.6;
        for (let i = 0; i < o.length - (s.closed ? 0 : 1); i++) if (segDist(p, o[i], o[(i + 1) % o.length]) < pad) return true;
        return false;
      });
      const xs = region.map(p => p.x), ys = region.map(p => p.y), x0 = Math.min(...xs), y0 = Math.min(...ys), dw = Math.max(...xs) - x0, dh = Math.max(...ys) - y0;
      let seed = (c.seed ?? 1) * 2654435761 >>> 0;
      const rnd = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      const pts: Vec2[] = [];
      for (let tries = 0; pts.length < c.count && tries < c.count * 40; tries++) {
        const p = v(x0 + rnd() * dw, y0 + rnd() * dh);
        if (!(inside ? inside(p) : pointInPoly(p, region)) || blocked(p) || pts.some(q => Math.hypot(q.x - p.x, q.y - p.y) < spacing)) continue;
        pts.push(p);
      }
      if (!pts.length) throw new Error('não coube nenhuma peça (área ocupada ou spacing grande demais)');
      let first: string | null = null;
      for (const p of pts) {
        const id = apply(scene, { cmd: 'place', prefab: names[Math.floor(rnd() * names.length)], at: [p.x, p.y], rotation: Math.round(rnd() * 360), scale: Math.round((smin + rnd() * (smax - smin)) * 100) / 100, level: lv, carve: false }, ctx);
        first ??= id;
      }
      return first;
    }
    case 'path': {
      // caminho/estrada: sobre um terreno vira pintura do solo; fora dele, uma faixa de piso com a largura dada
      const pts = (c.points ?? []).map(P);
      if (pts.length < 2) throw new Error('path precisa de pelo menos 2 pontos');
      const W = c.width ?? 1.4, kind = c.kind ?? 'stone', K = PATH_KINDS[kind];
      if (!K) throw new Error(`kind inválido (use ${Object.keys(PATH_KINDS).join(', ')})`);
      if (!(W >= 0.3 && W <= 30)) throw new Error('width deve estar entre 0,3 e 30 m');
      const lv = c.level ?? ctx.level ?? scene.levels[0].id;
      // sobre o terreno se a maior parte do traçado (amostrado a cada ~0,5 m) estiver nele
      const samples: Vec2[] = [pts[0]];
      for (let i = 1; i < pts.length; i++) { const n = Math.max(1, Math.ceil(dist(pts[i - 1], pts[i]) / 0.5)); for (let k = 1; k <= n; k++) samples.push(lerp(pts[i - 1], pts[i], k / n)); }
      const terr = scene.shapes.filter(s => s.level === lv && s.terrain).map(s => { const o = outline(s, 4); return { s, k: samples.filter(p => pointInPoly(p, o)).length }; })
        .sort((a, b) => b.k - a.k).find(x => x.k >= samples.length * 0.5)?.s;
      if (terr && K.paint) {
        apply(scene, { cmd: 'paint', id: terr.id, layer: K.paint, points: pts.map(p => [p.x, p.y] as XY), radius: W / 2, amount: 1 }, ctx);
        return terr.id;
      }
      const ground = terr ? Math.max(...pts.map(p => topAt(terr, p))) : 0;
      return apply(scene, { cmd: 'wall', points: pts.map(p => [p.x, p.y] as XY), closed: !!c.closed, level: lv, thickness: W, height: K.height,
        elevation: ground, material: K.material, color: K.color, variation: 0.45, name: c.name ?? 'caminho' } as Command, ctx);
    }
    case 'brush': {
      // pincel de natureza: espalha peças numa faixa em volta do traço, sem encostar umas nas outras
      const pts = (c.points ?? []).map(P);
      if (!pts.length) throw new Error('brush precisa de points');
      const R = c.radius ?? 4, spacing = c.spacing ?? 2.2, dens = c.density ?? 0.6;
      if (!(R >= 0.5 && R <= 30)) throw new Error('radius deve estar entre 0,5 e 30 m');
      if (!(dens > 0 && dens <= 1)) throw new Error('density deve estar entre 0 e 1');
      let len = 0; for (let i = 1; i < pts.length; i++) len += dist(pts[i - 1], pts[i]);
      const area = len * 2 * R + Math.PI * R * R;
      const count = Math.max(1, Math.min(400, Math.round((area / (spacing * spacing)) * dens * 0.75)));
      return apply(scene, { cmd: 'scatter', prefabs: c.prefabs, count, path: pts.map(p => [p.x, p.y] as XY), radius: R, spacing, seed: c.seed ?? 1, level: c.level }, ctx);
    }
    case 'erase': {
      // borracha de peças: apaga as peças da biblioteca (árvores, pedras...) cujo centro fica perto do traço
      const pts = (c.points ?? []).map(P), R = c.radius ?? 3, lv = c.level ?? ctx.level ?? scene.levels[0].id;
      if (!pts.length) throw new Error('erase precisa de points');
      const groups = new Map<string, Shape[]>();
      for (const s of scene.shapes) if (s.level === lv && s.prefab && (!c.prefabs || c.prefabs.includes(s.prefab))) {
        const k = s.group || s.id; groups.set(k, [...(groups.get(k) ?? []), s]);
      }
      const gone = new Set<string>();
      for (const list of groups.values()) {
        const cx = list.reduce((t, s) => t + s.x, 0) / list.length, cy = list.reduce((t, s) => t + s.y, 0) / list.length;
        if (nearPath(v(cx, cy), pts, R)) list.forEach(s => gone.add(s.id));
      }
      if (!gone.size) throw new Error('nenhuma peça para apagar aqui');
      scene.shapes = scene.shapes.filter(s => !gone.has(s.id));
      return null;
    }
    case 'copyStyle': {
      // conta-gotas: copia material, cor, variação, desgaste e brilho de uma forma para outras
      const src = find(c.from), ids = uniq(c.ids).map(find);
      for (const s of ids) {
        if (s.terrain || s === src) continue;
        s.material = src.material; s.color = src.color; s.variation = src.variation; s.wear = src.wear; s.glow = src.glow;
      }
      return ids[0]?.id ?? src.id;
    }
    case 'along': {
      // peças ao longo de um caminho (linha desenhada ou lista de pontos): cerca, postes, árvores na rua
      if (!findPrefab(c.prefab)) throw new Error(`peça desconhecida: ${c.prefab}`);
      let pts: Vec2[], closed = false, level = c.level ?? ctx.level, width = 0;
      if (c.path) { const s = find(c.path); pts = outline(s, 16); closed = s.closed; level = c.level ?? s.level; width = s.thickness; }
      else if (Array.isArray(c.points) && c.points.length >= 2) pts = c.points.map(P);
      else throw new Error('along precisa de path (id de uma linha) ou points [[x,y], ...]');
      if (closed) pts = [...pts, pts[0]];
      const spacing = c.spacing ?? (c.prefab === 'fence' ? 4 : c.prefab === 'wallStone' ? 6 : 6);
      if (!(spacing >= 0.3)) throw new Error('spacing deve ser ≥ 0,3 m');
      const sides = c.sides ?? 'center', off = c.offset ?? (sides === 'center' ? 0 : width / 2 + 1);
      const segs = pts.slice(1).map((b, i) => ({ a: pts[i], b, L: dist(pts[i], b) })).filter(s => s.L > 1e-6);
      // trecho a trecho: cada reta (ou curva suave) recebe peças iguais, sem atravessar os cantos
      const runs: typeof segs[] = [];
      for (const sg of segs) {
        const last = runs[runs.length - 1]?.at(-1);
        const turn = last ? Math.abs(Math.atan2((last.b.x - last.a.x) * (sg.b.y - sg.a.y) - (last.b.y - last.a.y) * (sg.b.x - sg.a.x), (last.b.x - last.a.x) * (sg.b.x - sg.a.x) + (last.b.y - last.a.y) * (sg.b.y - sg.a.y))) : Infinity;
        if (turn < (25 * Math.PI) / 180) runs[runs.length - 1].push(sg); else runs.push([sg]);
      }
      const runLen = runs.map(r => r.reduce((t, sg) => t + sg.L, 0)), per = runLen.map(L => Math.max(1, Math.round(L / spacing)));
      if (per.reduce((t, n) => t + n, 0) * (sides === 'both' ? 2 : 1) > 400) throw new Error('peças demais (máx. 400): aumente spacing');
      const sgn = sides === 'both' ? [1, -1] : sides === 'left' ? [1] : sides === 'right' ? [-1] : [0];
      let first: string | null = null;
      runs.forEach((run, r) => {
        for (let k = 0; k < per[r]; k++) {
          let d = (runLen[r] * (k + 0.5)) / per[r], i = 0;
          while (i < run.length - 1 && d > run[i].L) { d -= run[i].L; i++; }
          const { a, b, L } = run[i], t = v((b.x - a.x) / L, (b.y - a.y) / L), nrm = v(-t.y, t.x), at = lerp(a, b, Math.min(1, d / L));
          const rot = c.align === false ? 0 : Math.round((Math.atan2(t.y, t.x) * 180) / Math.PI * 10) / 10;
          for (const g of sgn) {
            const p = add(at, mul(nrm, g * off));
            const id = apply(scene, { cmd: 'place', prefab: c.prefab, at: [p.x, p.y], rotation: rot, level, carve: false }, ctx);
            first ??= id;
          }
        }
      });
      return first;
    }
    case 'array': {
      const src = uniq(c.ids).map(find);
      if (!src.length) throw new Error('array precisa de ids');
      if (!(Number.isInteger(c.count) && c.count >= 2 && c.count <= 200)) throw new Error('count deve ser inteiro entre 2 e 200');
      const dx = c.dx ?? 0, dy = c.dy ?? 0, rot = c.rotate ?? 0;
      if (!dx && !dy && !rot) throw new Error('indique dx, dy ou rotate');
      const b = bounds(src)!, cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
      let last: string | null = null;
      for (let i = 1; i < c.count; i++) {
        const g = src.length > 1 ? newId('g') : '';
        const a = (rot * i * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
        for (const s0 of src) {
          const s = clone(s0); s.id = newId('s'); s.group = g; s.openings.forEach(o => (o.id = newId('o')));
          // gira em volta do centro do conjunto e desloca
          const px = s.x - cx, py = s.y - cy;
          s.x = cx + px * cs - py * sn + dx * i; s.y = cy + px * sn + py * cs + dy * i; s.rotation += rot * i;
          last = push(s);
        }
      }
      return last;
    }
    case 'mirror': {
      const list = uniq(c.ids).map(find);
      if (!list.length) throw new Error('mirror precisa de ids');
      if (c.axis !== 'x' && c.axis !== 'y') throw new Error("axis deve ser 'x' (espelha esquerda↔direita) ou 'y' (frente↔trás)");
      const b = bounds(list)!, about = c.about ?? (c.axis === 'x' ? (b.minX + b.maxX) / 2 : (b.minY + b.maxY) / 2);
      const fx = c.axis === 'x';
      const flip = (p: { x: number; y: number }) => (fx ? v(-p.x, p.y) : v(p.x, -p.y));
      for (const s of list) {
        // espelhar depois de girar = girar ao contrário depois de espelhar (no local)
        if (fx) s.x = 2 * about - s.x; else s.y = 2 * about - s.y;
        s.rotation = -s.rotation;
        s.dir = (((fx ? 180 - s.dir : -s.dir) % 360) + 360) % 360;
        s.points = s.points.map(flip);
        s.ctrl = s.ctrl.map(p => (p ? flip(p) : null));
        s.openings.forEach(o => (o.at = flip(o.at)));
        if (s.terrain) {
          const t = s.terrain, h = t.h.slice();
          for (let j = 0; j <= t.ny; j++) for (let i = 0; i <= t.nx; i++)
            t.h[j * (t.nx + 1) + i] = fx ? h[j * (t.nx + 1) + (t.nx - i)] : h[(t.ny - j) * (t.nx + 1) + i];
          for (const key of ['pl', 'pw'] as const) {
            const src = t[key]; if (!src) continue; const out = src.slice();
            for (let j = 0; j <= t.ny; j++) for (let i = 0; i <= t.nx; i++)
              out[j * (t.nx + 1) + i] = fx ? src[j * (t.nx + 1) + (t.nx - i)] : src[(t.ny - j) * (t.nx + 1) + i];
            t[key] = out;
          }
        }
      }
      return list[0].id;
    }
    case 'terrain': {
      if (!(c.w > 0 && c.h > 0)) throw new Error('w e h devem ser > 0');
      const grid = createGrid(c.w, c.h, c.cell ?? 1), W = grid.nx * grid.cell, H = grid.ny * grid.cell;
      const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
      const st = newStyle({ material: 'ground', height: 0.3, variation: 0.6, name: 'terreno', ...c });
      if (!st.color) st.color = MATERIAL_COLORS[st.material ?? 'ground'];
      const s = createShape(scene, { kind: 'poly', closed: true, points: [v(cx - W / 2, cy - H / 2), v(cx + W / 2, cy - H / 2), v(cx + W / 2, cy + H / 2), v(cx - W / 2, cy + H / 2)], ...st });
      s.terrain = grid;
      if (c.hills) sculptGrid(grid, { at: v(0, 0), radius: 0, amount: c.hills, mode: 'noise', seed: c.seed, size: c.size }, -s.height + 0.02);
      return push(s);
    }
    case 'sculpt': {
      const s = find(c.id);
      if (!s.terrain) throw new Error('sculpt só vale para terrenos (crie com o comando terrain)');
      const mode = c.mode ?? 'raise';
      if (!SCULPT_MODES.includes(mode)) throw new Error(`mode inválido (use ${SCULPT_MODES.join(', ')})`);
      if (!Number.isFinite(c.amount)) throw new Error('amount deve ser um número');
      sculptGrid(s.terrain, { at: c.at ? toLocal(s, P(c.at)) : v(0, 0), radius: c.at ? (c.radius ?? 3) / s.scale : 0, amount: c.amount, mode, target: c.target, seed: c.seed, size: c.size }, -s.height + 0.02);
      return s.id;
    }
    case 'stairs': {
      // escada que liga um andar ao de cima: altura exata, degraus confortáveis e vão aberto na laje
      const lv = c.level ?? ctx.level ?? scene.levels[0].id, low = scene.levels.find(l => l.id === lv);
      if (!low) throw new Error('andar não encontrado: ' + lv);
      const up = c.to ? scene.levels.find(l => l.id === c.to) : [...scene.levels].filter(l => l.elevation > low.elevation + 0.5).sort((a, b) => a.elevation - b.elevation)[0];
      if (!up) throw new Error('não há andar acima (crie um com addLevel)');
      const gap = up.elevation - low.elevation;
      if (!(gap > 0.5 && gap < 12)) throw new Error('distância entre os andares deve estar entre 0,5 e 12 m');
      const riser = c.riser ?? 0.18, tread = c.tread ?? 0.28, W = c.width ?? 1;
      if (!(riser >= 0.1 && riser <= 0.3 && tread >= 0.15 && tread <= 0.6 && W >= 0.5 && W <= 5)) throw new Error('riser 0,1–0,3, tread 0,15–0,6 e width 0,5–5 m');
      const steps = Math.max(2, Math.round(gap / riser)), L = steps * tread, at = P(c.at);
      const dir = (((Math.round((c.dir ?? 0) / 90) * 90) % 360) + 360) % 360, a = (dir * Math.PI) / 180;
      const u = v(Math.cos(a), Math.sin(a)), n = v(-u.y, u.x);
      const corner = (su: number, sn: number) => add(at, add(mul(u, (su * L) / 2), mul(n, (sn * W) / 2)));
      const foot = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
      const id = apply(scene, { cmd: 'add', shape: 'poly', closed: true, points: foot.map(p => [p.x, p.y] as XY), level: lv, height: gap, steps, dir,
        profile: 'stairs', material: 'wood', color: '#8d6a48', variation: 0.4, name: c.name ?? 'escada' }, ctx)!;
      if (c.cut !== false) for (const s of [...scene.shapes]) if (s.level === up.id && isSlab(s)) cutHole(scene, s, foot, ctx);
      if (c.railing !== false && c.cut !== false) {
        // guarda-corpo em volta do vão (lados e começo da escada), menos onde já há parede e na chegada
        const upWalls = scene.shapes.filter(s => s.level === up.id && isWall(s) && s.height >= 1);
        const nearWall = (p: Vec2) => upWalls.some(w => { const o = outline(w, 8), k = w.closed ? o.length : o.length - 1;
          for (let i = 0; i < k; i++) if (segDist(p, o[i], o[(i + 1) % o.length]) < w.thickness / 2 + 0.25) return true; return false; });
        const floorTop = Math.max(0, ...scene.shapes.filter(s => s.level === up.id && isSlab(s)).map(s => s.elevation + s.height));
        const t = 0.06, out = (p: Vec2, d: Vec2) => add(p, mul(d, t / 2));
        const sides: [Vec2, Vec2, Vec2][] = [[corner(-1, -1), corner(1, -1), mul(n, -1)], [corner(-1, 1), corner(1, 1), n], [corner(-1, -1), corner(-1, 1), mul(u, -1)]];
        for (const [p, q, d] of sides) {
          const m = v((p.x + q.x) / 2, (p.y + q.y) / 2);
          if (nearWall(out(m, mul(d, 4)))) continue;
          const a2 = out(p, d), b2 = out(q, d);
          apply(scene, { cmd: 'wall', points: [[a2.x, a2.y], [b2.x, b2.y]], level: up.id, height: 0.95, thickness: t, elevation: floorTop,
            material: 'wood', color: '#5b4330', name: 'guarda-corpo' } as Command, ctx);
        }
      }
      return id;
    }
    case 'ceiling': {
      // forro: placa fina no alto das paredes de cada cômodo do andar, com o vão das escadas que sobem dali
      const lv = c.level ?? ctx.level ?? scene.levels[0].id;
      const rooms = scene.shapes.filter(s => s.level === lv && s.room && s.closed);
      if (!rooms.length) throw new Error('nenhum cômodo neste andar (use rooms antes)');
      const walls = scene.shapes.filter(s => s.level === lv && isWall(s) && !s.terrain && s.height >= 1);
      const holes = scene.shapes.filter(s => s.level === lv && (s.profile === 'stairs' || s.profile === 'ramp') && s.closed).map(s => outline(s, 8));
      const made: string[] = [];
      for (const r of rooms) {
        const pts = outline(r, 16), c0 = centroid(pts);
        if (scene.shapes.some(x => x.level === lv && x.name === 'forro' && pointInPoly(c0, outline(x, 12)))) continue;
        const around = walls.filter(w => { const o = outline(w, 8), k = w.closed ? o.length : o.length - 1;
          for (let i = 0; i < k; i++) for (const p of pts) if (segDist(p, o[i], o[(i + 1) % o.length]) < w.thickness + 0.1) return true; return false; });
        const top = roomTop(pts, walls);
        const th = c.height ?? 0.04; void around;
        const id = apply(scene, { cmd: 'add', shape: 'poly', closed: true, points: pts.map(p => [p.x, p.y] as XY), level: lv, mode: 'solid',
          material: c.material ?? 'flat', color: c.color ?? '#f1eee8', variation: 0.1, wear: 0, height: th, elevation: c.elevation ?? top - th, name: 'forro' }, ctx)!;
        made.push(id);
        for (const h of holes) { const s = find(id); if (s && h.some(p => pointInPoly(p, pts)) ) cutHole(scene, s, h, ctx); }
      }
      if (!made.length) throw new Error('os cômodos deste andar já têm forro');
      return scene.shapes.find(x => (ctx.created ?? []).includes(x.id) && x.name === 'forro')?.id ?? made[0];
    }
    case 'label': {
      // texto solto na planta (nome de área, aviso, rua); só aparece na planta e na impressão
      const text = String(c.text ?? '').trim();
      if (!text) throw new Error('label precisa de text');
      if (text.length > 120) throw new Error('text deve ter até 120 caracteres');
      const size = c.size ?? 0.6;
      if (!(size >= 0.1 && size <= 20)) throw new Error('size deve estar entre 0,1 e 20 m');
      const id = apply(scene, { cmd: 'add', shape: 'circle', center: c.at, radius: size, height: 0.01, level: c.level, color: c.color ?? '#e8f5ec', name: text }, ctx)!;
      find(id).note = true;
      return id;
    }
    case 'flatten': {
      // nivela o terreno embaixo das formas (casa, estrada, praça) com transição suave, e assenta as formas nele
      const src = uniq(c.ids).map(find).filter(s => !s.terrain && !s.note);
      if (!src.length) throw new Error('flatten precisa de ids de formas (não terrenos)');
      const lv = src[0].level, blend = c.blend ?? 2.5;
      if (!(blend >= 0 && blend <= 30)) throw new Error('blend deve estar entre 0 e 30 m');
      const foot = src.map(s => ({ s, o: outline(s, 12) }));
      const away = (p: Vec2) => Math.max(0, Math.min(...foot.map(({ s, o }) => {
        if (s.closed && pointInPoly(p, o)) return 0;
        let d = Infinity; const k = s.closed ? o.length : o.length - 1;
        for (let i = 0; i < k; i++) d = Math.min(d, segDist(p, o[i], o[(i + 1) % o.length]));
        return d - (s.mode === 'walls' || !s.closed ? s.thickness / 2 : 0) - 0.3;
      })));
      const terrs = scene.shapes.filter(t => t.terrain && t.level === lv && foot.some(({ o }) => o.some(p => pointInPoly(p, outline(t, 4)))));
      if (!terrs.length) throw new Error('nenhum terreno embaixo dessas formas');
      let target = c.to;
      if (target === undefined) { // altura média do chão embaixo
        const hs: number[] = [];
        for (const t of terrs) { const g = t.terrain!; for (let j = 0; j <= g.ny; j++) for (let i = 0; i <= g.nx; i++) { const p = toWorld(t, gridPoint(g, i, j)); if (away(p) === 0) hs.push(topAt(t, p)); } }
        if (!hs.length) for (const { o } of foot) for (const p of o) { const t = terrs.find(t => pointInPoly(p, outline(t, 4))); if (t) hs.push(topAt(t, p)); }
        target = hs.reduce((a, b) => a + b, 0) / Math.max(1, hs.length);
      }
      target = Math.round(target * 100) / 100;
      for (const t of terrs) {
        const g = t.terrain!, want = target - (t.elevation + t.height);
        for (let j = 0; j <= g.ny; j++) for (let i = 0; i <= g.nx; i++) {
          const d = away(toWorld(t, gridPoint(g, i, j))); if (d > blend) continue;
          const k = j * (g.nx + 1) + i, w = blend ? (d / blend) ** 2 * (3 - 2 * (d / blend)) : 1;
          g.h[k] = Math.max(-t.height + 0.02, Math.round((want + (g.h[k] - want) * (d === 0 ? 0 : w)) * 1000) / 1000);
        }
      }
      if (c.move !== false) { const low = Math.min(...src.map(s => s.elevation)), dz = target - low; src.forEach(s => (s.elevation = Math.round((s.elevation + dz) * 1000) / 1000)); }
      return src[0].id;
    }
    case 'lights': {
      // uma luminária no teto de cada cômodo do andar (acendem sozinhas quando escurece)
      const lv = c.level ?? ctx.level ?? scene.levels[0].id, pf = c.prefab ?? 'ceilingLamp';
      if (!findPrefab(pf)) throw new Error('peça desconhecida: ' + pf);
      const rooms = scene.shapes.filter(s => s.level === lv && s.room && s.closed);
      if (!rooms.length) throw new Error('nenhum cômodo neste andar (use rooms antes)');
      const walls = scene.shapes.filter(s => s.level === lv && isWall(s) && !s.terrain && s.height >= 1);
      let first: string | null = null;
      for (const r of rooms) {
        const pts = outline(r, 16);
        if (scene.shapes.some(x => x.level === lv && x.prefab === pf && pointInPoly(v(x.x, x.y), pts))) continue;
        const at = insidePoint(pts), top = roomTop(pts, walls);
        const sub: ExecContext = { ...ctx, created: [] };
        const id = apply(scene, { cmd: 'place', prefab: pf, at: [at.x, at.y], level: lv, onTop: false }, sub);
        const made = sub.created!.map(find), hi = Math.max(...made.map(s => s.elevation + s.height));
        made.forEach(s => (s.elevation += top - hi - 0.06)); // pendurada logo abaixo do teto (e do forro)
        ctx.created?.push(...sub.created!);
        first ??= id;
      }
      if (!first) throw new Error('os cômodos deste andar já têm luminária');
      return first;
    }
    case 'slab': {
      // laje, varanda ou deck: piso fechado; no alto (andar de cima) ganha guarda-corpo onde não há parede
      const pts = (c.points ?? []).map(P);
      if (pts.length < 3) throw new Error('slab precisa de pelo menos 3 pontos');
      const lv = c.level ?? ctx.level ?? scene.levels[0].id, L = scene.levels.find(l => l.id === lv);
      if (!L) throw new Error('andar não encontrado: ' + lv);
      const h = c.height ?? 0.12, el = c.elevation ?? 0, high = L.elevation + el > 0.5;
      const id = apply(scene, { cmd: 'add', shape: 'poly', closed: true, points: pts.map(p => [p.x, p.y] as XY), level: lv, mode: 'solid', height: h, elevation: el,
        material: c.material ?? 'concrete', color: c.color ?? '#bdb8ae', variation: c.variation ?? 0.35, name: c.name ?? (high ? 'varanda' : 'laje') }, ctx)!;
      for (const hole of stairHoles(scene, lv)) if (hole.some(p => pointInPoly(p, pts))) { const s = find(id); if (s) cutHole(scene, s, hole, ctx); }
      if (c.railing ?? high) {
        const walls = scene.shapes.filter(s => s.level === lv && isWall(s) && !s.terrain && s.height >= 1);
        const t = 0.06, inner = offsetClosed(pts, -t / 2), n = pts.length;
        const nearWall = (p: Vec2) => walls.some(w => { const o = outline(w, 8), k = w.closed ? o.length : o.length - 1;
          for (let i = 0; i < k; i++) if (segDist(p, o[i], o[(i + 1) % o.length]) < w.thickness / 2 + 0.2) return true; return false; });
        const free = pts.map((p, i) => { const q = pts[(i + 1) % n]; return ![0.25, 0.5, 0.75].every(k => nearWall(lerp(p, q, k))); });
        const rail = (ps: Vec2[], closed: boolean) => apply(scene, { cmd: 'wall', points: ps.map(p => [p.x, p.y] as XY), closed, level: lv, height: 0.95, thickness: t,
          elevation: el + h, material: 'metal', color: '#2f3336', name: 'guarda-corpo' } as Command, ctx);
        if (free.every(Boolean)) rail(inner, true);
        else {
          const start = free.findIndex(f => !f);
          let run: Vec2[] = [];
          for (let k = 1; k <= n; k++) {
            const i = (start + k) % n;
            if (free[i]) { if (!run.length) run.push(inner[i]); run.push(inner[(i + 1) % n]); }
            else if (run.length) { rail(run, false); run = []; }
          }
          if (run.length) rail(run, false);
        }
      }
      return id;
    }
    case 'water': {
      // lago (traço fechado) ou rio (traço aberto, com largura), suavizados; cavam o terreno embaixo
      let pts = (c.points ?? []).map(P);
      if (pts.length < (c.closed ? 3 : 2)) throw new Error('water precisa de pontos (3 para lago, 2 para rio)');
      if (c.smooth !== false) pts = chaikin(pts, !!c.closed, 2);
      const lv = c.level ?? ctx.level ?? scene.levels[0].id, W = c.width ?? 3;
      if (!(W >= 0.5 && W <= 60)) throw new Error('width deve estar entre 0,5 e 60 m');
      const terr = scene.shapes.find(s => s.level === lv && s.terrain && pts.some(p => pointInPoly(p, outline(s, 4))));
      const bank = terr ? Math.min(...pts.filter(p => pointInPoly(p, outline(terr, 4))).map(p => topAt(terr, p))) : 0;
      // o terreno não cava abaixo do próprio fundo: a água fica sempre um pouco acima dele
      const el = terr ? Math.max(bank - 0.15, terr.elevation + 0.06) : -0.02;
      const xy = pts.map(p => [p.x, p.y] as XY);
      let id: string | null;
      if (c.closed) {
        if (terr) apply(scene, { cmd: 'paint', id: terr.id, layer: 'sand', points: [...xy, xy[0]], radius: 1.2, amount: 0.9 }, ctx);
        else apply(scene, { cmd: 'add', shape: 'poly', closed: true, points: offsetClosed(pts, 0.8).map(p => [p.x, p.y] as XY), level: lv, height: 0.06, material: 'ground', color: '#b9a57a', variation: 0.5, thickness: 0.02, name: 'margem' }, ctx);
        id = apply(scene, { cmd: 'add', shape: 'poly', closed: true, points: xy, level: lv, height: 0.1, elevation: el, material: 'water', color: '#2f6f8f', variation: 0.5, thickness: 0.02, name: c.name ?? 'lago' }, ctx);
      } else id = apply(scene, { cmd: 'add', shape: 'poly', closed: false, points: xy, level: lv, height: 0.08, elevation: el, thickness: W, mode: 'walls', material: 'water', color: '#2f6f8f', variation: 0.5, name: c.name ?? 'rio' }, ctx);
      carveUnder(scene, find(id!));
      return id;
    }
    case 'againstWall': {
      const src = uniq(c.ids).map(find);
      if (!src.length) throw new Error('againstWall precisa de ids');
      if (!pushAgainstWall(scene, src, c.gap ?? 0.02, c.maxDist ?? 4)) throw new Error('nenhuma parede perto (até ' + (c.maxDist ?? 4) + ' m)');
      return src[0].id;
    }
    case 'rooms': {
      // acha os cômodos fechados pelas paredes do andar (com divisórias) e cria o piso de cada um
      const lv = c.level ?? ctx.level ?? scene.levels[0].id;
      const walls = scene.shapes.filter(s => s.level === lv && isWall(s) && !s.terrain && s.height >= 1);
      if (!walls.length) throw new Error('nenhuma parede neste andar');
      const faces = detectRooms(walls);
      if (!faces.length) throw new Error('nenhum cômodo fechado: as paredes precisam se encontrar');
      const inside = (pts: Vec2[]) => { // um ponto que está mesmo dentro (cômodo em L não contém o próprio centro)
        const c0 = v(pts.reduce((t, p) => t + p.x, 0) / pts.length, pts.reduce((t, p) => t + p.y, 0) / pts.length);
        if (pointInPoly(c0, pts)) return c0;
        for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 2) % pts.length], m = v((a.x + b.x) / 2, (a.y + b.y) / 2); if (pointInPoly(m, pts)) return m; }
        return c0;
      };
      const base = Math.min(...walls.map(w => w.elevation));
      // andar de cima: o piso fica sobre a laje
      const slabTop = (p: Vec2) => Math.max(0, ...scene.shapes.filter(x => x.level === lv && isSlab(x) && !x.room && pointInPoly(p, outline(x, 12))).map(x => x.elevation + x.height));
      let n = scene.shapes.filter(s => s.level === lv && s.room).length, first: string | null = null;
      for (const f of faces.sort((a, b) => b.area - a.area)) {
        const p = inside(f.points);
        const taken = scene.shapes.some(s => s.level === lv && s.room && s.closed && s.mode === 'solid' && pointInPoly(p, outline(s, 12)));
        if (taken) continue; // já tem piso: rodar de novo não duplica
        const pts = offsetClosed(f.points, -f.thickness / 2);
        if (Math.abs(signedArea(pts)) < 0.5) continue;
        const st: StyleProps = { material: 'wood', color: '#a8794e', variation: 0.5, height: 0.06, name: `Cômodo ${++n}`, ...pickStyle(c) };
        const id = apply(scene, { cmd: 'add', shape: 'poly', closed: true, points: pts.map(q => [q.x, q.y] as XY), ...st,
          mode: 'solid', profile: 'flat', elevation: st.elevation ?? Math.max(base, slabTop(p)), level: lv, rotation: 0, scale: 1, room: true }, ctx)!;
        // contorno de paredes que já mostrava nome e área: passa a vez para o piso
        for (const w of walls) if (w.room && w.closed && pointInPoly(p, outline(w, 12))) { if (!st.name || /^Cômodo \d+$/.test(st.name)) find(id).name = w.name || find(id).name; w.room = false; }
        first ??= id;
      }
      if (!first) throw new Error('todos os cômodos já têm piso');
      // piso de cima não tapa o vão da escada que sobe até aqui
      const made = new Set(ctx.created ?? []);
      for (const h of stairHoles(scene, lv)) for (const x of scene.shapes.filter(x => x.level === lv && isSlab(x) && (made.has(x.id) || !x.room))) cutHole(scene, x, h, ctx);
      // nomes por posição: { at: [x, y], name: 'Sala', material?: 'tiles' }
      for (const nm of c.names ?? []) {
        const mine = (x: Shape) => (ctx.created ?? []).includes(x.id) && x.level === lv && isSlab(x) && /^Cômodo \d+$/.test(x.name); // pisos novos (e pedaços), ainda sem nome
        const at = P(nm.at), r = scene.shapes.find(x => mine(x) && pointInPoly(at, outline(x, 12)))
          ?? scene.shapes.find(x => x.level === lv && x.room && pointInPoly(at, outline(x, 12)));
        if (!r) continue;
        const group = scene.shapes.filter(x => mine(x) && x.name === r.name); // pedaços do mesmo piso (cortado pelo vão)
        for (const x of new Set([r, ...group])) {
          x.name = nm.name;
          if (nm.material) { if (!MATERIALS.includes(nm.material)) throw new Error('material inválido: ' + nm.material); x.material = nm.material; x.color = nm.color ?? MATERIAL_COLORS[nm.material] ?? x.color; }
          else if (nm.color) x.color = nm.color;
        }
      }
      return scene.shapes.find(x => (ctx.created ?? []).includes(x.id) && x.room)?.id ?? first;
    }
    case 'floor': {
      // piso por dentro de cada cômodo de paredes fechado (ocupa a área útil, sem entrar nas paredes)
      const bases = uniq(c.ids).map(find).filter(s => s.closed && s.mode === 'walls' && !s.terrain);
      if (!bases.length) throw new Error('floor precisa de paredes fechadas (cômodo desenhado com a ferramenta Parede)');
      let first: string | null = null;
      for (const b of bases) {
        const pts = offsetClosed(outline(b, 16), -b.thickness / 2);
        if (pts.length < 3 || Math.abs(signedArea(pts)) < 0.05) continue;
        const st: StyleProps = { material: 'wood', color: '#a8794e', variation: 0.5, height: 0.06, name: b.name || 'Cômodo', ...pickStyle(c) };
        const id = apply(scene, { cmd: 'add', shape: 'poly', closed: true, points: pts.map(p => [p.x, p.y] as XY), ...st,
          mode: 'solid', profile: 'flat', elevation: st.elevation ?? b.elevation, level: b.level, rotation: 0, scale: 1, room: true }, ctx)!;
        const r = find(id);
        if (b.rotation) { const w = r.points.map(p => toWorld(r, p)); r.rotation = b.rotation; r.points = w.map(p => toLocal(r, p)); }
        if (b.group) r.group = b.group;
        b.room = false; // o nome e a área passam para o piso
        first ??= id;
      }
      if (!first) throw new Error('cômodo pequeno demais para piso');
      return first;
    }
    case 'roof': {
      // telhado sobre a casa (maior contorno fechado entre os ids) ou sobre um contorno desenhado (points):
      // duas águas, quatro águas, uma água ou plano com platibanda
      const style = c.style ?? 'gable';
      if (!['gable', 'hip', 'shed', 'flat'].includes(style)) throw new Error('style inválido (use gable, hip, shed ou flat)');
      const over = c.overhang ?? (style === 'flat' ? 0.1 : 0.4), slope = c.slope ?? (style === 'shed' ? 15 : 30);
      if (!(over >= 0 && over <= 3)) throw new Error('overhang deve estar entre 0 e 3 m');
      if (!(slope >= 5 && slope <= 70)) throw new Error('slope deve estar entre 5 e 70 graus');
      let pts: Vec2[], rot = 0, lv: string, top: number, group = '';
      if (c.points?.length) {
        const raw = c.points.map(P);
        if (raw.length < 3) throw new Error('roof precisa de pelo menos 3 pontos');
        lv = c.level ?? ctx.level ?? scene.levels[0].id;
        pts = offsetClosed(raw, over);
        let best = 0; // eixo do telhado: a beirada mais comprida
        raw.forEach((p, i) => { const q = raw[(i + 1) % raw.length], L = dist(p, q); if (L > best) { best = L; rot = Math.round((Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI * 10) / 10; } });
        const near = offsetClosed(raw, 0.3), walls = scene.shapes.filter(s => s.level === lv && isWall(s) && !s.terrain && s.height >= 1 && outline(s, 8).some(q => pointInPoly(q, near)));
        top = walls.length ? Math.max(...walls.map(w => w.elevation + w.height)) : 2.8;
      } else {
        const src = uniq(c.ids ?? []).map(find), base = src.filter(s => s.closed && !s.terrain)
          .sort((a, b) => Math.abs(signedArea(outline(b, 12))) - Math.abs(signedArea(outline(a, 12))))[0];
        if (!base) throw new Error('roof precisa de points ou de um contorno fechado (paredes da casa) entre os ids');
        pts = offsetClosed(outline(base, 12), (base.mode === 'walls' ? base.thickness / 2 : 0) + over);
        rot = base.rotation; lv = base.level; group = base.group;
        top = Math.max(...src.filter(s => s.level === base.level).map(s => s.elevation + s.height));
      }
      const a = (rot * Math.PI) / 180, u = v(Math.cos(a), Math.sin(a)), n = v(-u.y, u.x);
      const ext = (d: Vec2) => { const k = pts.map(p => p.x * d.x + p.y * d.y); return Math.max(...k) - Math.min(...k); };
      const along = ext(u) >= ext(n), across = along ? ext(n) : ext(u), tan = Math.tan((slope * Math.PI) / 180);
      const r2 = (x: number) => Math.round(x * 100) / 100;
      let profile: Profile = 'roof', dir = along ? 0 : 90, height = r2((across / 2) * tan);
      if (style === 'hip') { if (hipDepth(pts) > 0) { profile = 'hip'; height = r2(hipDepth(pts) * tan); } }
      if (style === 'shed') { profile = 'ramp'; dir = along ? 90 : 0; height = r2(across * tan); }
      if (style === 'flat') { profile = 'flat'; height = 0.15; }
      const st: StyleProps = style === 'flat'
        ? { material: 'concrete', color: '#a7a39b', variation: 0.3, thickness: 0.05, name: 'laje de cobertura', ...pickStyle(c) }
        : { material: 'tiles', color: '#9b3a2a', variation: 0.4, thickness: 0.05, name: 'telhado', ...pickStyle(c) };
      const id = apply(scene, { cmd: 'add', shape: 'poly', closed: true, points: pts.map(p => [p.x, p.y] as XY), ...st,
        profile, dir, height: st.height ?? height, elevation: st.elevation ?? top, level: lv, mode: 'solid', rotation: 0, scale: 1 }, ctx)!;
      const r = find(id);
      if (rot) { const w = r.points.map(p => toWorld(r, p)); r.rotation = rot; r.points = w.map(p => toLocal(r, p)); }
      if (style === 'flat') { // platibanda: mureta em volta da laje, escondendo a cobertura
        const pid = apply(scene, { cmd: 'wall', points: offsetClosed(pts, -0.075).map(p => [p.x, p.y] as XY), closed: true, level: lv, thickness: 0.15, height: 0.6,
          elevation: r.elevation + r.height, material: 'flat', color: '#e9e4da', name: 'platibanda' } as Command, ctx)!;
        if (!group) group = newId('g');
        find(pid).group = group;
      }
      if (group) r.group = group;
      return id;
    }
    case 'paint': {
      const s = find(c.id);
      if (!s.terrain) throw new Error('paint só vale para terrenos');
      if (!PAINT_IDS.includes(c.layer)) throw new Error(`layer inválida (use ${PAINT_IDS.join(', ')})`);
      const amount = c.amount ?? 1, r = (c.radius ?? 1.5) / s.scale;
      if (!(r > 0)) throw new Error('radius deve ser > 0');
      if (c.points?.length) {
        // caminho: pinceladas ao longo da linha
        const pts = c.points.map(p => toLocal(s, P(p))), step = Math.max(0.05, r * 0.35);
        if (pts.length === 1) paintGrid(s.terrain, { at: pts[0], radius: r, layer: c.layer, amount });
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i], b = pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step));
          for (let k = i ? 1 : 0; k <= n; k++) paintGrid(s.terrain, { at: v(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n), radius: r, layer: c.layer, amount: amount * 0.5 });
        }
      } else paintGrid(s.terrain, { at: c.at ? toLocal(s, P(c.at)) : v(0, 0), radius: c.at ? r : 0, layer: c.layer, amount });
      return s.id;
    }
    case 'setEnv': {
      if (c.time !== undefined && !(c.time >= 0 && c.time <= 24)) throw new Error('time deve estar entre 0 e 24 (horas)');
      if (c.fog !== undefined && !(c.fog >= 0 && c.fog <= 1)) throw new Error('fog deve estar entre 0 e 1');
      if (c.time !== undefined) scene.env.time = c.time;
      if (c.sky !== undefined) scene.env.sky = !!c.sky;
      if (c.fog !== undefined) scene.env.fog = c.fog;
      return null;
    }
    case 'remove': find(c.id); scene.shapes = scene.shapes.filter(s => s.id !== c.id); return c.id;
    case 'clear': scene.shapes = []; return null;
    default: throw new Error('comando desconhecido: ' + (c as { cmd: string }).cmd);
  }
}
/**
 * Conecta o ponto `from` ao ponto `to` (move `from` até `to`).
 * Com merge, se os dois forem pontas de linhas abertas de formas diferentes, vira uma linha só.
 */
function connect(scene: Scene, from: [string, number], to: [string, number], merge: boolean): string {
  const A = scene.shapes.find(s => s.id === from[0]), B = scene.shapes.find(s => s.id === to[0]);
  if (!A || !B) throw new Error('forma não encontrada');
  if (A.kind !== 'poly' || B.kind !== 'poly') throw new Error('conexão só entre linhas/polígonos');
  if (A.terrain || B.terrain) throw new Error('terreno não tem pontos editáveis');
  checkIndex(A, from[1]); checkIndex(B, to[1]);
  A.points[from[1]] = toLocal(A, toWorld(B, B.points[to[1]]));
  const isEnd = (s: Shape, i: number) => !s.closed && (i === 0 || i === s.points.length - 1);
  if (!merge || A.id === B.id || !isEnd(A, from[1]) || !isEnd(B, to[1])) return A.id;

  // linhas em coordenadas do mundo, com curvas, orientadas para A terminar e B começar no ponto de junção
  const worldLine = (s: Shape, reverse: boolean) => {
    const pts = worldPoints(s), ctrl = s.ctrl.slice(0, pts.length - 1).map(c => (c ? toWorld(s, c) : null));
    return reverse ? { pts: pts.reverse(), ctrl: ctrl.reverse() } : { pts, ctrl };
  };
  const a = worldLine(A, from[1] === 0), b = worldLine(B, to[1] !== 0);
  const pts = [...a.pts, ...b.pts.slice(1)], ctrl = [...a.ctrl, ...b.ctrl];
  let closed = false;
  if (pts.length > 3 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 1e-6) { pts.pop(); closed = true; }
  const merged = createShape(scene, {
    kind: 'poly', points: pts, ctrl, closed, name: B.name || A.name, color: B.color, thickness: B.thickness,
    height: B.height, elevation: B.elevation, mode: closed ? 'walls' : B.mode,
  });
  merged.id = B.id;
  for (const src of [A, B]) for (const o of src.openings) merged.openings.push({ ...o, at: toLocal(merged, toWorld(src, o.at)) });
  const at = scene.shapes.indexOf(B);
  scene.shapes = scene.shapes.filter(s => s !== A && s !== B);
  scene.shapes.splice(Math.min(at, scene.shapes.length), 0, merged);
  return merged.id;
}
function validateOpening(o: Opening) {
  if (!(o.width > 0.1 && o.width < 20)) throw new Error('largura da abertura deve estar entre 0,1 e 20 m');
  if (!(o.height > 0.1 && o.height < 20)) throw new Error('altura da abertura deve estar entre 0,1 e 20 m');
  if (!(o.sill >= 0)) throw new Error('peitoril (sill) não pode ser negativo');
}
/** Rebaixa os terrenos do mesmo andar sob uma forma de água, até um pouco abaixo da superfície dela. */
function carveUnder(scene: Scene, w: Shape) {
  const out = outline(w, 12), half = w.closed ? 0 : w.thickness / 2, bank = 2;
  const dist = (p: Vec2) => {
    if (w.closed && pointInPoly(p, out)) return 0;
    let d = Infinity;
    for (let i = 0; i < out.length - (w.closed ? 0 : 1); i++) d = Math.min(d, segDist(p, out[i], out[(i + 1) % out.length]));
    return Math.max(0, d - half);
  };
  for (const t of scene.shapes) {
    if (!t.terrain || t.level !== w.level) continue;
    const g = t.terrain, target = w.elevation - 0.12 - (t.elevation + t.height);
    for (let j = 0; j <= g.ny; j++) for (let i = 0; i <= g.nx; i++) {
      const d = dist(toWorld(t, gridPoint(g, i, j))); if (d > bank) continue;
      const k = j * (g.nx + 1) + i, want = d <= 0 ? target : target + (g.h[k] - target) * (d / bank) ** 2;
      g.h[k] = Math.max(-t.height + 0.02, Math.min(g.h[k], Math.round(want * 1000) / 1000));
    }
  }
}
function checkGrid(t: TerrainGrid): TerrainGrid {
  const ok = t && t.cell >= 0.1 && Number.isInteger(t.nx) && Number.isInteger(t.ny) && t.nx > 0 && t.ny > 0 && t.nx * t.ny <= MAX_CELLS
    && Array.isArray(t.h) && t.h.length === (t.nx + 1) * (t.ny + 1) && t.h.every(Number.isFinite);
  if (!ok) throw new Error('terrain inválido: precisa de cell, nx, ny e h com (nx+1)*(ny+1) alturas');
  const n = t.h.length, okPaint = Array.isArray(t.pl) && Array.isArray(t.pw) && t.pl.length === n && t.pw.length === n
    && t.pl.every(l => Number.isInteger(l) && l >= 0 && l < PAINT_LAYERS.length) && t.pw.every(w => w >= 0 && w <= 1);
  return { cell: t.cell, nx: t.nx, ny: t.ny, h: [...t.h], ...(okPaint ? { pl: [...t.pl!], pw: [...t.pw!] } : {}) };
}
const uniq = (ids: string[]) => { if (!Array.isArray(ids)) throw new Error('ids deve ser uma lista'); return [...new Set(ids)]; };
function checkIndex(s: Shape, i: number) {
  if (!Number.isInteger(i) || i < 0 || i >= s.points.length) throw new Error(`índice de ponto inválido: ${i}`);
}

// ---------- formato de troca (JSON estável, em coordenadas do mundo) ----------
const r3 = (n: number) => Math.round(n * 1000) / 1000;
export function exportShape(s: Shape) {
  const base = { id: s.id, name: s.name, level: s.level, ...(s.group ? { group: s.group } : {}), ...(s.glow ? { glow: s.glow } : {}), ...(s.room ? { room: true } : {}), ...(s.prefab ? { prefab: s.prefab } : {}), ...(s.note ? { note: true } : {}), profile: s.profile, steps: s.steps, dir: s.dir, mode: s.mode, material: s.material, variation: s.variation, wear: s.wear, color: s.color, thickness: s.thickness, height: s.height, elevation: s.elevation, rotation: s.rotation, scale: s.scale };
  if (s.kind === 'circle') return { ...base, shape: 'circle' as const, center: [r3(s.x), r3(s.y)], radius: s.radius };
  const curves = s.ctrl.map((c, i) => (c ? [i, [r3(toWorld(s, c).x), r3(toWorld(s, c).y)]] : null)).filter(Boolean);
  return {
    ...base, shape: 'poly' as const, closed: s.closed,
    points: worldPoints(s).map(p => [r3(p.x), r3(p.y)]),
    ...(curves.length ? { curves } : {}),
    ...(s.terrain ? { terrain: s.terrain } : {}),
    ...(s.openings.length ? { openings: s.openings.map(o => ({ id: o.id, kind: o.kind, at: [r3(toWorld(s, o.at).x), r3(toWorld(s, o.at).y)], width: o.width, height: o.height, sill: o.sill })) } : {}),
  };
}
export const exportScene = (scene: Scene) => ({ format: 'lume-scene', version: 4, units: 'metros', env: scene.env, levels: scene.levels, shapes: scene.shapes.map(exportShape) });
