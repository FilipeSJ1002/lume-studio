import { describe, it, expect } from 'vitest';
import { Store } from '../src/core/store';
import { sampleLocal } from '../src/core/terrain';
import { toLocal } from '../src/core/scene';
import { exportScene } from '../src/core/commands';
import { parseProject } from '../src/core/project';
import { v } from '../src/core/geometry';

describe('ambiente e água', () => {
  it('setEnv valida e muda hora/névoa/céu; desfaz em um passo', () => {
    const st = new Store();
    expect(st.scene.env).toEqual({ time: 15, sky: true, fog: 0.25 });
    st.exec({ cmd: 'setEnv', time: 21.5, fog: 0.6, sky: false });
    expect(st.scene.env).toEqual({ time: 21.5, sky: false, fog: 0.6 });
    expect(() => st.exec({ cmd: 'setEnv', time: 30 })).toThrow();
    st.undo(); expect(st.scene.env.time).toBe(15);
  });
  it('ambiente e brilho viajam no arquivo de troca', () => {
    const st = new Store();
    st.exec([{ cmd: 'setEnv', time: 19 }, { cmd: 'add', shape: 'circle', center: [0, 0], radius: 0.2, glow: 0.8, color: '#ffcc66' }]);
    const back = parseProject(JSON.parse(JSON.stringify(exportScene(st.scene))));
    expect(back.env.time).toBe(19);
    expect(back.shapes[0].glow).toBeCloseTo(0.8);
  });
  it('lago cava o terreno embaixo e deixa a borda intacta', () => {
    const st = new Store();
    const [tid] = st.exec({ cmd: 'terrain', x: -20, y: -20, w: 40, h: 40, cell: 1 });
    st.exec({ cmd: 'place', prefab: 'lake', at: [0, 0] });
    const t = st.find(tid!)!, at = (x: number, y: number) => sampleLocal(t.terrain!, toLocal(t, v(x, y)));
    expect(at(0, 0)).toBeLessThan(-0.05);
    expect(at(15, 15)).toBe(0);
    const water = st.scene.shapes.find(s => s.material === 'water')!;
    expect(water).toBeTruthy();
  });
  it('carve: false não mexe no terreno', () => {
    const st = new Store();
    const [tid] = st.exec({ cmd: 'terrain', x: -20, y: -20, w: 40, h: 40, cell: 1 });
    st.exec({ cmd: 'place', prefab: 'pool', at: [0, 0], carve: false });
    expect(st.find(tid!)!.terrain!.h.every(h => h === 0)).toBe(true);
  });
});
