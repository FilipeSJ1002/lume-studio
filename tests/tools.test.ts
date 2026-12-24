import { describe, it, expect } from 'vitest';
import { Store } from '../src/core/store';

describe('ferramentas: caminho, pincel de natureza, borracha e conta-gotas', () => {
  it('caminho fora do terreno vira faixa de piso com a largura pedida', () => {
    const st = new Store();
    const [id] = st.exec({ cmd: 'path', points: [[0, 0], [10, 0], [10, 6]], width: 2, kind: 'asphalt' });
    const s = st.find(id!)!;
    expect(s.thickness).toBe(2); expect(s.height).toBeLessThan(0.1); expect(s.material).toBe('concrete'); expect(s.name).toBe('caminho');
    // porta não vai parar num caminho
    expect(() => st.exec({ cmd: 'rooms' })).toThrow();
  });

  it('caminho de terra sobre o terreno vira pintura do solo', () => {
    const st = new Store();
    const [t] = st.exec({ cmd: 'terrain', x: -10, y: -10, w: 20, h: 20, cell: 1 });
    const n = st.scene.shapes.length;
    const [id] = st.exec({ cmd: 'path', points: [[-5, 0], [5, 0]], width: 2, kind: 'dirt' });
    expect(id).toBe(t); expect(st.scene.shapes.length).toBe(n);
    const g = st.find(t!)!.terrain!;
    expect(g.pw!.some(w => w > 0.5)).toBe(true);
  });

  it('pincel planta peças dentro da faixa, sem encostar; borracha apaga só elas', () => {
    const st = new Store();
    st.exec({ cmd: 'rect', x: 0, y: -1, w: 2, h: 2, height: 3, name: 'casinha' });
    st.exec({ cmd: 'brush', points: [[-20, 0], [20, 0]], prefabs: ['tree', 'pine'], radius: 4, density: 0.8, seed: 3 });
    const inst = new Map<string, { x: number; y: number }[]>();
    for (const s of st.scene.shapes) if (s.prefab) inst.set(s.group || s.id, [...(inst.get(s.group || s.id) ?? []), s]);
    expect(inst.size).toBeGreaterThan(8);
    const centers = [...inst.values()].map(l => ({ x: l.reduce((t, s) => t + s.x, 0) / l.length, y: l.reduce((t, s) => t + s.y, 0) / l.length }));
    expect(centers.every(c => Math.abs(c.y) < 4.01 && c.x > -24 && c.x < 24)).toBe(true);
    expect(centers.every(c => !(c.x > -0.5 && c.x < 2.5 && c.y > -1.5 && c.y < 1.5))).toBe(true); // desvia da casinha
    st.exec({ cmd: 'erase', points: [[-30, 0], [30, 0]], radius: 6 });
    expect(st.scene.shapes.filter(s => s.prefab).length).toBe(0);
    expect(st.scene.shapes.some(s => s.name === 'casinha')).toBe(true);
    st.undo(); expect(st.scene.shapes.filter(s => s.prefab).length).toBeGreaterThan(8);
  });

  it('borracha sem nada por perto avisa', () => {
    const st = new Store();
    expect(() => st.exec({ cmd: 'erase', points: [[0, 0]], radius: 2 })).toThrow(/nenhuma peça/);
  });

  it('conta-gotas copia material, cor, variação e desgaste', () => {
    const st = new Store();
    const [a] = st.exec({ cmd: 'rect', x: 0, y: 0, w: 1, h: 1, material: 'brick', color: '#aa3322', variation: 0.8, wear: 0.5 });
    const [b] = st.exec({ cmd: 'rect', x: 3, y: 0, w: 1, h: 1, height: 2 });
    st.exec({ cmd: 'copyStyle', from: a!, ids: [b!] });
    const s = st.find(b!)!;
    expect([s.material, s.color, s.variation, s.wear, s.height]).toEqual(['brick', '#aa3322', 0.8, 0.5, 2]);
  });

  it('peças da biblioteca guardam de onde vieram', () => {
    const st = new Store();
    st.exec({ cmd: 'place', prefab: 'bush', at: [0, 0] });
    expect(st.scene.shapes.every(s => s.prefab === 'bush')).toBe(true);
  });
});
