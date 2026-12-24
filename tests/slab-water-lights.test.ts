import { describe, it, expect } from 'vitest';
import { Store } from '../src/core/store';
import { findTemplate } from '../src/core/templates';
import { outline } from '../src/core/scene';

describe('laje/varanda, água e luminárias', () => {
  it('varanda no andar de cima ganha guarda-corpo menos no lado da parede', () => {
    const st = new Store();
    const [up] = st.exec({ cmd: 'addLevel', elevation: 3 });
    st.exec({ cmd: 'wall', points: [[0, 0], [6, 0], [6, 4], [0, 4]], closed: true, level: up! });
    const [id] = st.exec({ cmd: 'slab', points: [[1, 4.075], [5, 4.075], [5, 6], [1, 6]], level: up! });
    expect(st.find(id!)!.name).toBe('varanda');
    const rails = st.scene.shapes.filter(s => s.name === 'guarda-corpo');
    expect(rails.length).toBe(1);
    const pts = outline(rails[0], 2);
    expect(pts.length).toBe(4); // três lados num traço só
    expect(pts.every(p => p.y > 4.05)).toBe(true);
    expect(rails[0].elevation).toBeCloseTo(0.12, 5);
  });

  it('laje no térreo não tem guarda-corpo; railing força', () => {
    const st = new Store();
    st.exec({ cmd: 'slab', points: [[0, 0], [4, 0], [4, 3]] });
    expect(st.scene.shapes.filter(s => s.name === 'guarda-corpo').length).toBe(0);
    st.exec({ cmd: 'slab', points: [[10, 0], [14, 0], [14, 3], [10, 3]], railing: true });
    const r = st.scene.shapes.filter(s => s.name === 'guarda-corpo');
    expect(r.length).toBe(1); expect(r[0].closed).toBe(true);
  });

  it('lago suavizado cava o terreno; rio tem a largura pedida', () => {
    const st = new Store();
    const [t] = st.exec({ cmd: 'terrain', x: -15, y: -15, w: 30, h: 30, cell: 1 });
    const [lake] = st.exec({ cmd: 'water', points: [[-4, -3], [4, -3], [4, 3], [-4, 3]], closed: true });
    const L = st.find(lake!)!;
    expect(L.material).toBe('water'); expect(L.points.length).toBe(16); // 2 passos de suavização
    const g = st.find(t!)!.terrain!;
    expect(Math.min(...g.h)).toBeLessThan(L.elevation);
    const [river] = st.exec({ cmd: 'water', points: [[-14, 10], [0, 8], [14, 10]], width: 4 });
    const R = st.find(river!)!;
    expect(R.thickness).toBe(4); expect(R.closed).toBe(false); expect(R.name).toBe('rio');
  });

  it('luminárias: uma por cômodo, logo abaixo do teto, sem duplicar', () => {
    const st = new Store();
    st.beginGesture(); findTemplate('twostory')!.build(c => st.exec(c)); st.endGesture();
    const lamps = (lv: string) => [...new Set(st.scene.shapes.filter(s => s.level === lv && s.prefab === 'ceilingLamp').map(s => s.group))];
    const [g, u] = st.scene.levels;
    expect(lamps(g.id).length).toBe(3); expect(lamps(u.id).length).toBe(4);
    const top = Math.max(...st.scene.shapes.filter(s => s.level === u.id && s.prefab === 'ceilingLamp').map(s => s.elevation + s.height));
    expect(top).toBeCloseTo(2.54, 5);
    expect(() => st.exec({ cmd: 'lights', level: u.id })).toThrow(/já têm luminária/);
    expect(st.scene.shapes.some(s => s.name === 'varanda' && s.level === u.id)).toBe(true);
  });
});
