import { describe, it, expect } from 'vitest';
import { Store } from '../src/core/store';
import { hipFaces, hipDepth, signedArea } from '../src/core/geometry';
import { buildGeometry } from '../src/view3d/mesh-builder';
import { topAt } from '../src/core/scene';

describe('telhados, textos e nivelar terreno', () => {
  it('quatro águas: 4 panos cobrindo o retângulo, cumeeira na metade do lado menor', () => {
    const r = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 6 }, { x: 0, y: 6 }];
    const f = hipFaces(r)!;
    expect(f.length).toBe(4);
    expect(f.reduce((t, x) => t + Math.abs(signedArea(x.face)), 0)).toBeCloseTo(60, 6);
    expect(hipDepth(r)).toBeCloseTo(3, 6);
    expect(hipFaces([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 2, y: 2 }, { x: 0, y: 4 }])).toBeNull(); // em L/V não é convexo
  });

  it('roof com points e estilos; o telhado nasce no alto das paredes', () => {
    const st = new Store();
    st.exec({ cmd: 'wall', points: [[0, 0], [10, 0], [10, 6], [0, 6]], closed: true, height: 3 });
    const pts: [number, number][] = [[-0.075, -0.075], [10.075, -0.075], [10.075, 6.075], [-0.075, 6.075]];
    const [h] = st.exec({ cmd: 'roof', points: pts, style: 'hip', slope: 30, overhang: 0.4 });
    const H = st.find(h!)!;
    expect(H.profile).toBe('hip'); expect(H.elevation).toBe(3);
    expect(H.height).toBeCloseTo(Math.round((6.15 / 2 + 0.4) * Math.tan(Math.PI / 6) * 100) / 100, 2);
    const g = buildGeometry(H).geo; g.computeBoundingBox();
    expect(g.boundingBox!.max.y).toBeCloseTo(H.height, 3);
    const [sh] = st.exec({ cmd: 'roof', points: pts, style: 'shed' });
    expect(st.find(sh!)!.profile).toBe('ramp');
    const [fl] = st.exec({ cmd: 'roof', points: pts, style: 'flat' });
    const F = st.find(fl!)!;
    expect(F.profile).toBe('flat');
    const par = st.scene.shapes.find(s => s.name === 'platibanda')!;
    expect(par.group).toBe(F.group); expect(par.elevation).toBeCloseTo(3.15, 5);
  });

  it('texto: cria, não vira 3D nem atrapalha o pincel', () => {
    const st = new Store();
    const [id] = st.exec({ cmd: 'label', at: [2, 3], text: 'Jardim', size: 1 });
    const s = st.find(id!)!;
    expect(s.note).toBe(true); expect(s.name).toBe('Jardim'); expect(s.radius).toBe(1);
    expect(() => st.exec({ cmd: 'label', at: [0, 0], text: '  ' })).toThrow(/text/);
    st.exec({ cmd: 'brush', points: [[2, 3]], prefabs: ['bush'], radius: 2, density: 1, seed: 2 });
    expect(st.scene.shapes.some(x => x.prefab === 'bush')).toBe(true);
  });

  it('nivelar: chão plano embaixo da casa, transição suave e casa assentada', () => {
    const st = new Store();
    const [t] = st.exec({ cmd: 'terrain', x: -15, y: -15, w: 30, h: 30, cell: 0.5, hills: 3, seed: 9 });
    const [house] = st.exec({ cmd: 'rect', x: -3, y: -2, w: 6, h: 4, height: 3 });
    st.exec({ cmd: 'flatten', ids: [house!] });
    const T = st.find(t!)!, Hs = st.find(house!)!;
    const inside = [[-2.5, -1.5], [2.5, 1.5], [0, 0], [-2.5, 1.5]].map(([x, y]) => topAt(T, { x, y }));
    expect(Math.max(...inside) - Math.min(...inside)).toBeLessThan(0.02);
    expect(Hs.elevation).toBeCloseTo(inside[2], 1);
    expect(() => new Store().exec({ cmd: 'flatten', ids: ['nada'] })).toThrow();
  });
});

import { exportScene } from '../src/core/commands';
import { parseProject } from '../src/core/project';
describe('formato de troca', () => {
  it('guarda textos e a peça de origem', () => {
    const st = new Store();
    st.exec([{ cmd: 'label', at: [1, 1], text: 'Rua A' }, { cmd: 'place', prefab: 'tree', at: [5, 5] }]);
    const back = parseProject(JSON.parse(JSON.stringify(exportScene(st.scene))));
    expect(back.shapes.find(s => s.name === 'Rua A')!.note).toBe(true);
    expect(back.shapes.filter(s => s.prefab === 'tree').length).toBeGreaterThan(1);
  });
});
