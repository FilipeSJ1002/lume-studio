import { describe, it, expect, beforeEach } from 'vitest';
import { Store } from '../src/core/store';
import { PointsDrag, ShapesDrag, linkedRefs, marqueeSelect, connectInfo, connectSelected, deleteSelection } from '../src/editor/selection-ops';
import { v } from '../src/core/geometry';

let st: Store;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const pts = (id: string): any => st.toJSON().shapes.find(s => s.id === id)!;
beforeEach(() => { st = new Store(); });

describe('seleção múltipla', () => {
  it('select, toggle e togglePoint', () => {
    const [a, b] = st.exec([{ cmd: 'rect', x: 0, y: 0, w: 1, h: 1 }, { cmd: 'rect', x: 3, y: 0, w: 1, h: 1 }]) as string[];
    st.select(a); st.toggle(b);
    expect(st.selection).toEqual([a, b]);
    st.toggle(a);
    expect(st.selection).toEqual([b]);
    st.togglePoint({ id: a, i: 2 });
    expect(st.selection).toEqual([b, a]);
    expect(st.isPointSelected(a, 2)).toBe(true);
  });

  it('seleção é limpa quando a forma some', () => {
    const [a] = st.exec({ cmd: 'rect', x: 0, y: 0, w: 1, h: 1 }) as string[];
    st.select(a, [{ id: a, i: 0 }]);
    st.exec({ cmd: 'remove', id: a });
    expect(st.selection).toEqual([]);
    expect(st.points).toEqual([]);
  });

  it('caixa de seleção pega formas e pontos dentro', () => {
    st.exec([{ cmd: 'rect', x: 0, y: 0, w: 2, h: 2 }, { cmd: 'rect', x: 10, y: 0, w: 2, h: 2 }]);
    const n = marqueeSelect(st, { x0: -1, y0: -1, x1: 1, y1: 3 }, p => p, false);
    expect(n).toEqual({ shapes: 1, points: 2 });
    marqueeSelect(st, { x0: 9, y0: -1, x1: 13, y1: 3 }, p => p, true);
    expect(st.selection).toHaveLength(2);
    expect(st.points).toHaveLength(6);
  });

  it('arrastar várias formas juntas gera um único desfazer', () => {
    const ids = st.exec([{ cmd: 'rect', x: 0, y: 0, w: 1, h: 1 }, { cmd: 'rect', x: 3, y: 0, w: 1, h: 1 }]) as string[];
    const d = new ShapesDrag(st, ids, v(0, 0));
    d.update(v(1, 0)); d.update(v(2, 1)); d.end();
    expect(pts(ids[0]).points[0]).toEqual([2, 1]);
    expect(pts(ids[1]).points[0]).toEqual([5, 1]);
    st.undo();
    expect(pts(ids[1]).points[0]).toEqual([3, 0]);
  });
});

describe('conexão de pontos', () => {
  it('arrastar ponto até outro gruda (ímã) e depois andam juntos', () => {
    const [a, b] = st.exec([
      { cmd: 'add', shape: 'poly', points: [[0, 0], [4, 0]] },
      { cmd: 'add', shape: 'poly', points: [[6, 0], [6, 4]] },
    ]) as string[];
    const d = new PointsDrag(st, { id: a, i: 1 }, [{ id: a, i: 1 }]);
    d.update(v(5.8, 0.1), 0.5);
    expect(d.snapHit).toEqual({ x: 6, y: 0 });
    d.end();
    expect(pts(a).points[1]).toEqual([6, 0]);
    // agora estão conectados: mover um leva o outro
    expect(linkedRefs(st, [{ id: b, i: 0 }])).toHaveLength(2);
    const d2 = new PointsDrag(st, { id: b, i: 0 }, [{ id: b, i: 0 }]);
    d2.update(v(7, 1), 0); d2.end();
    expect(pts(a).points[1]).toEqual([7, 1]);
    expect(pts(b).points[0]).toEqual([7, 1]);
  });

  it('vários pontos selecionados se movem juntos', () => {
    const [a] = st.exec({ cmd: 'rect', x: 0, y: 0, w: 4, h: 2 }) as string[];
    st.select(a, [{ id: a, i: 1 }, { id: a, i: 2 }]);
    const d = new PointsDrag(st, { id: a, i: 1 }, st.points);
    d.update(v(6, 0), 0); d.end();
    expect(pts(a).points).toEqual([[0, 0], [6, 0], [6, 2], [0, 2]]);
  });

  it('connect simples e connect com merge (une linhas)', () => {
    const [a, b] = st.exec([
      { cmd: 'add', shape: 'poly', points: [[0, 0], [4, 0]], color: '#ff5d6c' },
      { cmd: 'add', shape: 'poly', points: [[5, 1], [5, 5]] },
    ]) as string[];
    st.select([a, b], [{ id: a, i: 1 }, { id: b, i: 0 }]);
    expect(connectInfo(st)).toEqual({ canMerge: true });
    connectSelected(st, true);
    expect(st.scene.shapes).toHaveLength(1);
    expect(pts(b).points).toEqual([[0, 0], [5, 1], [5, 5]]);
    expect(st.selection).toEqual([b]);
  });

  it('merge que fecha o contorno vira forma fechada', () => {
    const [a, b] = st.exec([
      { cmd: 'add', shape: 'poly', points: [[0, 0], [4, 0], [4, 4]] },
      { cmd: 'add', shape: 'poly', points: [[4, 4], [0, 4], [0, 0]] },
    ]) as string[];
    st.exec({ cmd: 'connect', from: [a, 2], to: [b, 0], merge: true });
    expect(pts(b)).toMatchObject({ closed: true, points: [[0, 0], [4, 0], [4, 4], [0, 4]] });
  });

  it('apagar pontos selecionados; se sobrar pouco, apaga a forma', () => {
    const [a, b] = st.exec([{ cmd: 'rect', x: 0, y: 0, w: 4, h: 2 }, { cmd: 'add', shape: 'poly', points: [[0, 5], [3, 5]] }]) as string[];
    st.select([a, b], [{ id: a, i: 0 }, { id: b, i: 1 }]);
    deleteSelection(st);
    expect(pts(a).points).toHaveLength(3);
    expect(st.find(b)).toBeNull();
  });
});
