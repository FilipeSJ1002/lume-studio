/**
 * Operações de seleção compartilhadas entre o editor 2D e o 3D:
 * arrastar em grupo, pontos conectados, caixa de seleção, conectar, apagar e duplicar.
 */
import { type Vec2, v, dist, sub } from '../core/geometry';
import type { Store, PointRef } from '../core/store';
import { type Shape, outline, toWorld } from '../core/scene';
import type { Command } from '../core/commands';

const key = (r: PointRef) => `${r.id}:${r.i}`;
export const pointWorld = (store: Store, r: PointRef) => { const s = store.find(r.id)!; return toWorld(s, s.points[r.i]); };

/** Pontos de outras formas que estão exatamente no mesmo lugar: andam juntos (conexão). */
export function linkedRefs(store: Store, refs: PointRef[]): PointRef[] {
  // só conecta com pontos do mesmo andar
  const out = new Map(refs.map(r => [key(r), r]));
  for (const r of refs) {
    const p = pointWorld(store, r), lvl = store.find(r.id)!.level;
    for (const s of store.scene.shapes) {
      if (s.kind !== 'poly' || s.level !== lvl) continue;
      s.points.forEach((_, i) => { const q = { id: s.id, i }; if (!out.has(key(q)) && dist(toWorld(s, s.points[i]), p) < 1e-3) out.set(key(q), q); });
    }
  }
  return [...out.values()];
}

/** Vértice mais próximo (fora dos excluídos), para o ímã de conexão. */
export function nearestVertex(store: Store, p: Vec2, exclude: Set<string>, tol: number, filter: (s: Shape) => boolean = () => true) {
  let best: { ref: PointRef; p: Vec2 } | null = null, bd = tol;
  for (const s of store.scene.shapes) {
    if (s.kind !== 'poly' || !filter(s)) continue;
    s.points.forEach((lp, i) => {
      if (exclude.has(`${s.id}:${i}`)) return;
      const w = toWorld(s, lp), d = dist(w, p);
      if (d < bd) { bd = d; best = { ref: { id: s.id, i }, p: w }; }
    });
  }
  return best as { ref: PointRef; p: Vec2 } | null;
}

/** Arrasto de vários pontos ao mesmo tempo, com ímã nos vértices de outras formas. */
export class PointsDrag {
  readonly refs: PointRef[];
  private grabStart: Vec2;
  private applied = v(0, 0);
  private excluded: Set<string>;
  private level: string;
  snapHit: Vec2 | null = null;

  constructor(private store: Store, grabbed: PointRef, selected: PointRef[]) {
    this.refs = linkedRefs(store, selected);
    this.excluded = new Set(this.refs.map(key));
    this.grabStart = pointWorld(store, grabbed);
    this.level = store.find(grabbed.id)!.level;
    store.beginGesture();
  }
  /** `target` = onde o ponto agarrado deveria ir (já com grade, se houver). `snapTol` em metros. */
  update(target: Vec2, snapTol: number) {
    const hit = nearestVertex(this.store, target, this.excluded, snapTol, s => s.level === this.level && this.store.editable3D(s));
    this.snapHit = hit?.p ?? null;
    const want = sub(hit ? hit.p : target, this.grabStart);
    const dx = want.x - this.applied.x, dy = want.y - this.applied.y;
    if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return;
    this.store.exec({ cmd: 'movePoints', points: this.refs.map(r => [r.id, r.i]), dx, dy });
    this.applied = want;
  }
  end() { this.snapHit = null; this.store.endGesture(); }
}

/** Arrasto de várias formas ao mesmo tempo. */
export class ShapesDrag {
  private applied = v(0, 0);
  constructor(private store: Store, private ids: string[], private start: Vec2) { store.beginGesture(); }
  update(target: Vec2) {
    const want = sub(target, this.start), dx = want.x - this.applied.x, dy = want.y - this.applied.y;
    if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return;
    this.store.exec(this.ids.map(id => ({ cmd: 'move', id, dx, dy }) as Command));
    this.applied = want;
  }
  end() { this.store.endGesture(); }
}

export interface Rect { x0: number; y0: number; x1: number; y1: number }
const inRect = (p: Vec2, r: Rect) => p.x >= Math.min(r.x0, r.x1) && p.x <= Math.max(r.x0, r.x1) && p.y >= Math.min(r.y0, r.y1) && p.y <= Math.max(r.y0, r.y1);

/**
 * Caixa de seleção. `project` leva um ponto do plano (de uma forma) para a tela.
 * Seleciona as formas que tocam a caixa e os vértices que estão dentro dela.
 */
export function marqueeSelect(store: Store, r: Rect, project: (p: Vec2, s: Shape) => Vec2, additive: boolean, filter: (s: Shape) => boolean = () => true) {
  const ids: string[] = [], pts: PointRef[] = [];
  for (const s of store.scene.shapes) {
    if (!filter(s)) continue;
    if (outline(s, 8).some(p => inRect(project(p, s), r))) ids.push(s.id);
    if (s.kind === 'poly') s.points.forEach((lp, i) => { if (inRect(project(toWorld(s, lp), s), r)) pts.push({ id: s.id, i }); });
  }
  if (additive) {
    const k = new Set(store.points.map(key));
    store.select([...store.selection, ...ids], [...store.points, ...pts.filter(p => !k.has(key(p)))]);
  } else store.select(ids, pts);
  return { shapes: ids.length, points: pts.length };
}

/** O que dá para fazer com os pontos selecionados agora. */
export function connectInfo(store: Store) {
  const p = store.points;
  if (p.length !== 2 || p[0].id === p[1].id) return null;
  const isEnd = (r: PointRef) => { const s = store.find(r.id)!; return !s.closed && (r.i === 0 || r.i === s.points.length - 1); };
  return { canMerge: isEnd(p[0]) && isEnd(p[1]) };
}

export function connectSelected(store: Store, merge: boolean) {
  const [a, b] = store.points;
  const [id] = store.exec({ cmd: 'connect', from: [a.id, a.i], to: [b.id, b.i], merge });
  if (merge) store.select(id); else store.select(store.selection, [b]);
}

export function deleteSelection(store: Store) {
  if (store.openingSel) { store.exec({ cmd: 'removeOpening', id: store.openingSel }); return; }
  if (store.points.length) {
    store.exec({ cmd: 'removePoints', points: store.points.map(p => [p.id, p.i]) });
    store.select(store.selection, []);
  } else if (store.selection.length) store.exec(store.selection.map(id => ({ cmd: 'remove', id }) as Command));
}

export function duplicateSelection(store: Store) {
  if (!store.selection.length) return;
  const ids = store.exec(store.selection.map(id => ({ cmd: 'duplicate', id }) as Command));
  store.select(ids.filter((x): x is string => !!x));
}
