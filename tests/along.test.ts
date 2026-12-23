import { describe, it, expect } from 'vitest';
import { Store } from '../src/core/store';

const groups = (st: Store) => new Set(st.lastCreated.map(id => st.find(id)!.group || id));

describe('along: peças ao longo de um caminho', () => {
  it('cerca segue a linha, girada na direção de cada trecho', () => {
    const st = new Store();
    const [line] = st.exec({ cmd: 'wall', points: [[0, 0], [12, 0], [12, 8]] });
    st.exec({ cmd: 'along', path: line!, prefab: 'fence' });
    expect(groups(st).size).toBe(5); // 20 m / 4 m
    const rots = [...groups(st)].map(g => st.scene.shapes.find(s => (s.group || s.id) === g)!.rotation);
    expect(rots.filter(r => Math.abs(r) < 0.01).length).toBe(3);
    expect(rots.filter(r => Math.abs(r - 90) < 0.01).length).toBe(2);
  });

  it('postes dos dois lados ficam afastados da rua e em um só passo de desfazer', () => {
    const st = new Store();
    const [road] = st.exec({ cmd: 'wall', points: [[0, 0], [30, 0]], thickness: 6 });
    const before = st.scene.shapes.length;
    st.exec({ cmd: 'along', path: road!, prefab: 'lamp', spacing: 10, sides: 'both' });
    const bases = st.scene.shapes.slice(before).filter(s => s.name === 'base');
    expect(bases.length).toBe(6);
    expect(bases.every(s => Math.abs(Math.abs(s.y) - 4) < 0.01)).toBe(true); // 3 m (meia rua) + 1 m
    st.undo();
    expect(st.scene.shapes.length).toBe(before);
  });

  it('aceita pontos soltos e recusa peça desconhecida', () => {
    const st = new Store();
    st.exec({ cmd: 'along', points: [[0, 0], [0, 12]], prefab: 'tree', spacing: 6 });
    expect(groups(st).size).toBe(2);
    expect(() => st.exec({ cmd: 'along', points: [[0, 0], [5, 0]], prefab: 'nada' })).toThrow();
  });
});

describe('along em curva', () => {
  it('curva suave conta como um trecho só (não põe uma peça por pedacinho)', () => {
    const st = new Store();
    const [line] = st.exec({ cmd: 'wall', points: [[0, 0], [20, 0]] });
    st.exec({ cmd: 'bend', id: line!, segment: 0, control: [10, 6] });
    st.exec({ cmd: 'along', path: line!, prefab: 'pine', spacing: 4 });
    const n = groups(st).size;
    expect(n).toBeGreaterThanOrEqual(5); expect(n).toBeLessThanOrEqual(7); // ~23 m de arco
  });
});

describe('floor: piso automático do cômodo', () => {
  it('ocupa a área útil por dentro das paredes e leva o nome do cômodo', async () => {
    const { outline } = await import('../src/core/scene');
    const { signedArea } = await import('../src/core/geometry');
    const st = new Store();
    const [w] = st.exec({ cmd: 'wall', points: [[0, 0], [5, 0], [5, 4], [0, 4]], closed: true, thickness: 0.2 });
    st.exec({ cmd: 'update', id: w!, name: 'Quarto', room: true });
    const [f] = st.exec({ cmd: 'floor', ids: [w!] });
    const s = st.find(f!)!;
    expect(Math.abs(signedArea(outline(s, 4)))).toBeCloseTo(4.8 * 3.8, 1);
    expect(s.room).toBe(true); expect(s.name).toBe('Quarto'); expect(st.find(w!)!.room).toBe(false);
    expect(() => st.exec({ cmd: 'floor', ids: [f!] })).toThrow();
  });
});
