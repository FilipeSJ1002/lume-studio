/**
 * Sistema de comandos: a única forma de alterar a cena.
 * A interface, a API para IA e (futuramente) a colaboração usam os mesmos comandos.
 */
import { type Vec2, v } from './geometry';
import { type Scene, type Shape, createShape, toLocal, toWorld, worldPoints, clone } from './scene';
import { recognize, type RecognizeOptions } from './recognize';

export type XY = [number, number] | Vec2;
const P = (a: XY): Vec2 => (Array.isArray(a) ? v(a[0], a[1]) : v(a.x, a.y));

export interface StyleProps {
  name?: string; color?: string; thickness?: number; height?: number; elevation?: number; rotation?: number; scale?: number; mode?: 'solid' | 'walls';
}

export type Command =
  | ({ cmd: 'add'; shape: 'poly'; points: XY[]; closed?: boolean; curves?: [number, XY][] } & StyleProps)
  | ({ cmd: 'add'; shape: 'circle'; center: XY; radius: number } & StyleProps)
  | ({ cmd: 'rect'; x: number; y: number; w: number; h: number } & StyleProps)
  | ({ cmd: 'wall'; points: XY[]; closed?: boolean } & StyleProps)
  | ({ cmd: 'sketch'; points: XY[] } & StyleProps)
  | ({ cmd: 'update'; id: string } & StyleProps)
  | { cmd: 'move'; id: string; dx?: number; dy?: number }
  | { cmd: 'movePoint'; id: string; index: number; to: XY }
  | { cmd: 'insertPoint'; id: string; after: number; at: XY }
  | { cmd: 'removePoint'; id: string; index: number }
  | { cmd: 'bend'; id: string; segment: number; control: XY | null }
  | { cmd: 'setRadius'; id: string; radius: number }
  | { cmd: 'duplicate'; id: string; dx?: number; dy?: number }
  | { cmd: 'remove'; id: string }
  | { cmd: 'clear' };

const STYLE_KEYS = ['name', 'color', 'thickness', 'height', 'elevation', 'rotation', 'scale', 'mode'] as const;
function pickStyle(o: StyleProps): StyleProps {
  const r: Record<string, unknown> = {};
  for (const k of STYLE_KEYS) if (o[k] !== undefined) r[k] = o[k];
  return r as StyleProps;
}
function validateStyle(s: StyleProps) {
  if (s.color !== undefined && !/^#[0-9a-f]{6}$/i.test(s.color)) throw new Error('cor inválida (use #rrggbb): ' + s.color);
  if (s.mode !== undefined && s.mode !== 'solid' && s.mode !== 'walls') throw new Error("mode deve ser 'solid' ou 'walls'");
  for (const k of ['thickness', 'height', 'scale'] as const)
    if (s[k] !== undefined && !(s[k]! > 0)) throw new Error(`${k} deve ser > 0`);
}

export interface ExecContext { recognize: Partial<RecognizeOptions> }

/** Aplica um comando na cena (muta). Retorna o id afetado. */
export function apply(scene: Scene, c: Command, ctx: ExecContext = { recognize: {} }): string | null {
  const find = (id: string) => {
    const s = scene.shapes.find(x => x.id === id);
    if (!s) throw new Error('forma não encontrada: ' + id);
    return s;
  };
  const poly = (id: string) => {
    const s = find(id);
    if (s.kind !== 'poly') throw new Error('comando só vale para linhas/polígonos');
    return s;
  };
  const push = (s: Shape) => { scene.shapes.push(s); return s.id; };

  switch (c.cmd) {
    case 'add': {
      const st = pickStyle(c); validateStyle(st);
      if (c.shape === 'circle') return push(createShape(scene, { kind: 'circle', center: P(c.center), radius: c.radius, ...st }));
      const ctrl: (Vec2 | null)[] = [];
      c.curves?.forEach(([i, p]) => (ctrl[i] = P(p)));
      return push(createShape(scene, { kind: 'poly', points: c.points.map(P), closed: !!c.closed, ctrl, ...st }));
    }
    case 'rect': {
      const st = pickStyle(c); validateStyle(st);
      const { x, y, w, h } = c;
      return push(createShape(scene, { kind: 'poly', closed: true, points: [v(x, y), v(x + w, y), v(x + w, y + h), v(x, y + h)], ...st }));
    }
    case 'wall': {
      const st = pickStyle(c); validateStyle(st);
      // parede: polígono tratado como contorno (closed=false visualmente vira parede; closed=true vira cômodo com paredes)
      return push(createShape(scene, { kind: 'poly', points: c.points.map(P), closed: !!c.closed, mode: 'walls', height: 2.5, ...st }));
    }
    case 'sketch': {
      const st = pickStyle(c); validateStyle(st);
      const r = recognize(c.points.map(P), ctx.recognize);
      if (!r) return null;
      return push(r.kind === 'circle'
        ? createShape(scene, { kind: 'circle', center: r.center, radius: r.radius, ...st })
        : createShape(scene, { kind: 'poly', points: r.points, closed: r.closed, ...st }));
    }
    case 'update': { const s = find(c.id); const st = pickStyle(c); validateStyle(st); Object.assign(s, st); return s.id; }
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
      return push(s);
    }
    case 'remove': find(c.id); scene.shapes = scene.shapes.filter(s => s.id !== c.id); return c.id;
    case 'clear': scene.shapes = []; return null;
    default: throw new Error('comando desconhecido: ' + (c as { cmd: string }).cmd);
  }
}
function checkIndex(s: Shape, i: number) {
  if (!Number.isInteger(i) || i < 0 || i >= s.points.length) throw new Error(`índice de ponto inválido: ${i}`);
}

// ---------- formato de troca (JSON estável, em coordenadas do mundo) ----------
const r3 = (n: number) => Math.round(n * 1000) / 1000;
export function exportShape(s: Shape) {
  const base = { id: s.id, name: s.name, mode: s.mode, color: s.color, thickness: s.thickness, height: s.height, elevation: s.elevation, rotation: s.rotation, scale: s.scale };
  if (s.kind === 'circle') return { ...base, shape: 'circle' as const, center: [r3(s.x), r3(s.y)], radius: s.radius };
  const curves = s.ctrl.map((c, i) => (c ? [i, [r3(toWorld(s, c).x), r3(toWorld(s, c).y)]] : null)).filter(Boolean);
  return {
    ...base, shape: 'poly' as const, closed: s.closed,
    points: worldPoints(s).map(p => [r3(p.x), r3(p.y)]),
    ...(curves.length ? { curves } : {}),
  };
}
export const exportScene = (scene: Scene) => ({ format: 'forma-scene', version: 2, units: 'metros', shapes: scene.shapes.map(exportShape) });
