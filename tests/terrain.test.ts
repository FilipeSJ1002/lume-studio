import { describe, it, expect } from 'vitest';
import { Store } from '../src/core/store';
import { sampleLocal, createGrid, hills } from '../src/core/terrain';
import { toLocal, topAt } from '../src/core/scene';
import { parseProject } from '../src/core/project';
import { buildGeometry } from '../src/view3d/mesh-builder';
import { v } from '../src/core/geometry';

const mk = () => { const st = new Store(); const [id] = st.exec({ cmd: 'terrain', x: 0, y: 0, w: 20, h: 10, cell: 1 }); return { st, s: st.find(id!)! }; };

describe('terreno', () => {
  it('cria grade do tamanho pedido, centrada, com material de terreno', () => {
    const { s } = mk();
    expect(s.terrain!.nx).toBe(20); expect(s.terrain!.ny).toBe(10);
    expect(s.terrain!.h.length).toBe(21 * 11);
    expect(s.x).toBeCloseTo(10); expect(s.y).toBeCloseTo(5);
    expect(s.material).toBe('ground');
  });
  it('sculpt sobe com queda suave e respeita o raio', () => {
    const { st, s } = mk();
    st.exec({ cmd: 'sculpt', id: s.id, at: [10, 5], radius: 3, amount: 1 });
    const t = st.find(s.id)!;
    expect(topAt(t, v(10, 5)) - t.height).toBeCloseTo(1, 3);
    const mid = topAt(t, v(11.5, 5)) - t.height;
    expect(mid).toBeGreaterThan(0.2); expect(mid).toBeLessThan(0.9);
    expect(topAt(t, v(15, 5)) - t.height).toBe(0);
  });
  it('descer não fura a base; aplanar e suavizar funcionam', () => {
    const { st, s } = mk();
    st.exec({ cmd: 'sculpt', id: s.id, at: [10, 5], radius: 4, amount: 50, mode: 'lower' });
    expect(Math.min(...st.find(s.id)!.terrain!.h)).toBeGreaterThanOrEqual(-s.height + 0.02 - 1e-9);
    st.exec({ cmd: 'sculpt', id: s.id, amount: 1, mode: 'flatten', target: 0 });
    expect(st.find(s.id)!.terrain!.h.every(h => Math.abs(h) < 1e-9)).toBe(true);
    st.exec({ cmd: 'sculpt', id: s.id, at: [10, 5], radius: 1, amount: 2 });
    const peak = Math.max(...st.find(s.id)!.terrain!.h);
    st.exec({ cmd: 'sculpt', id: s.id, amount: 1, mode: 'smooth' });
    expect(Math.max(...st.find(s.id)!.terrain!.h)).toBeLessThan(peak);
  });
  it('morros são determinísticos pela semente', () => {
    const a = new Store(), b = new Store();
    a.exec({ cmd: 'terrain', x: 0, y: 0, w: 10, h: 10, hills: 2, seed: 7 });
    b.exec({ cmd: 'terrain', x: 0, y: 0, w: 10, h: 10, hills: 2, seed: 7 });
    expect(a.scene.shapes[0].terrain!.h).toEqual(b.scene.shapes[0].terrain!.h);
    expect(Math.max(...a.scene.shapes[0].terrain!.h.map(Math.abs))).toBeGreaterThan(0.1);
    expect(Math.abs(hills(3.3, 1.2, 5, 1))).toBeLessThanOrEqual(1);
  });
  it('pontos do terreno não são editáveis; sculpt só em terreno', () => {
    const { st, s } = mk();
    expect(() => st.exec({ cmd: 'movePoint', id: s.id, index: 0, to: [0, 0] })).toThrow(/terreno/);
    st.exec({ cmd: 'rect', x: 0, y: 0, w: 1, h: 1 });
    expect(() => st.exec({ cmd: 'sculpt', id: st.scene.shapes[1].id, amount: 1 })).toThrow(/terrenos/);
    expect(() => createGrid(1000, 1000, 0.5)).toThrow(/grande/);
  });
  it('peças assentam no relevo', () => {
    const { st, s } = mk();
    st.exec({ cmd: 'sculpt', id: s.id, at: [5, 5], radius: 3, amount: 2 });
    st.exec({ cmd: 'place', prefab: 'tree', at: [5, 5] });
    const trunk = st.scene.shapes.find(x => x.name === 'tronco')!;
    expect(trunk.elevation).toBeCloseTo(s.height + 2, 2);
  });
  it('gira junto com a forma e sobrevive ao formato de troca e ao espelho', () => {
    const { st, s } = mk();
    st.exec([{ cmd: 'sculpt', id: s.id, at: [4, 5], radius: 2, amount: 1.5 }, { cmd: 'update', id: s.id, rotation: 90 }]);
    const t = st.find(s.id)!, peak = t.terrain!.h.indexOf(Math.max(...t.terrain!.h));
    expect(peak).toBeGreaterThan(0);
    const sc = parseProject(st.toJSON()), r = sc.shapes[0];
    expect(r.terrain!.h).toEqual(t.terrain!.h);
    expect(r.rotation).toBe(90);
    const w = v(10, 1); // ponto qualquer no mundo
    expect(topAt(r, w)).toBeCloseTo(topAt(t, w), 6);
    const before = topAt(t, v(10, 5 - 6 * 0 - 1));
    st.exec({ cmd: 'mirror', ids: [s.id], axis: 'y', about: 5 });
    expect(topAt(st.find(s.id)!, v(10, 5 + 1))).toBeCloseTo(before, 6);
    expect(sampleLocal(t.terrain!, toLocal(t, v(10, 5)))).toBeGreaterThanOrEqual(0);
  });
  it('gera malha com topo, laterais e fundo, sem arestas', () => {
    const { st, s } = mk();
    st.exec({ cmd: 'sculpt', id: s.id, at: [10, 5], radius: 3, amount: 2 });
    const b = buildGeometry(st.find(s.id)!);
    b.geo.computeBoundingBox();
    expect(b.geo.boundingBox!.max.y).toBeCloseTo(s.height + 2, 2);
    expect(b.geo.boundingBox!.min.y).toBe(0);
    expect(b.edges.getAttribute('position')).toBeUndefined();
    const n = b.geo.getAttribute('normal');
    let up = 0; for (let i = 0; i < n.count; i++) if (n.getY(i) > 0.5) up++;
    expect(up).toBeGreaterThan(20 * 10 * 6 * 0.8); // a maior parte do topo virada para cima
  });
});
