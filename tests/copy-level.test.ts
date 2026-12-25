import { describe, it, expect } from 'vitest';
import { Store } from '../src/core/store';
import { orientedBox } from '../src/core/geometry';
import { findTemplate } from '../src/core/templates';

describe('copiar andar e medidas', () => {
  it('copia o andar para cima com portas, móveis e grupos novos; telhado sobe junto', () => {
    const st = new Store();
    const [w] = st.exec({ cmd: 'wall', points: [[0, 0], [8, 0], [8, 6], [0, 6]], closed: true, height: 3 });
    st.exec([{ cmd: 'addOpening', wall: w!, kind: 'window', at: [4, 0] }, { cmd: 'place', prefab: 'bed', at: [4, 3] }, { cmd: 'roof', ids: [w!] }]);
    const [L2] = st.exec({ cmd: 'copyLevel', count: 3 });
    const sc = st.scene;
    expect(sc.levels.map(l => l.elevation)).toEqual([0, 3, 6, 9]);
    expect(sc.levels.find(l => l.id === L2)!.elevation).toBe(3);
    const roof = sc.shapes.filter(s => s.name === 'telhado');
    expect(roof.length).toBe(1); expect(roof[0].level).toBe(sc.levels[3].id);
    const wallsPer = sc.levels.map(l => sc.shapes.filter(s => s.level === l.id && s.mode === 'walls').length);
    expect(wallsPer).toEqual([1, 1, 1, 1]);
    const ids = sc.shapes.map(s => s.id), ops = sc.shapes.flatMap(s => s.openings.map(o => o.id));
    expect(new Set(ids).size).toBe(ids.length); expect(new Set(ops).size).toBe(4);
    const bedGroups = new Set(sc.shapes.filter(s => s.prefab === 'bed').map(s => s.group));
    expect(bedGroups.size).toBe(4);
    st.undo(); expect(st.scene.levels.length).toBe(1); expect(st.scene.shapes.find(s => s.name === 'telhado')!.level).toBe('L1');
  });

  it('copiar o térreo do sobrado usa a distância até o andar de cima', () => {
    const st = new Store();
    st.beginGesture(); findTemplate('twostory')!.build(c => st.exec(c)); st.endGesture();
    st.exec({ cmd: 'copyLevel', id: st.scene.levels[0].id });
    expect(st.scene.levels.map(l => l.elevation)).toEqual([0, 2.8, 5.6]);
    expect(st.scene.shapes.find(s => s.name === 'telhado')!.level).toBe(st.scene.levels[2].id);
  });

  it('andar vazio avisa; medidas do menor retângulo', () => {
    const st = new Store();
    expect(() => st.exec({ cmd: 'copyLevel' })).toThrow(/vazio/);
    const a = (30 * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const r = [[0, 0], [4, 0], [4, 3], [0, 3]].map(([x, y]) => ({ x: x * c - y * s, y: x * s + y * c }));
    const b = orientedBox(r);
    expect(b.w).toBeCloseTo(3, 6); expect(b.l).toBeCloseTo(4, 6);
  });
});

describe('copiar andar com jardim', () => {
  it('copia só a construção, não o gramado, a cerca e as árvores', () => {
    const st = new Store();
    st.beginGesture(); findTemplate('home')!.build(c => st.exec(c)); st.endGesture();
    const [up] = st.exec({ cmd: 'copyLevel' });
    const top = st.scene.shapes.filter(s => s.level === up);
    expect(top.some(s => s.name === 'gramado' || s.prefab === 'fence' || s.prefab === 'tree' || s.name === 'calçada')).toBe(false);
    expect(top.some(s => s.prefab === 'bed')).toBe(true);
    expect(top.filter(s => s.mode === 'walls').length).toBeGreaterThan(0);
  });
});
