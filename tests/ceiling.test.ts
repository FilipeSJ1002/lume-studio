import { describe, it, expect } from 'vitest';
import { Store } from '../src/core/store';
import { outline } from '../src/core/scene';
import { findTemplate } from '../src/core/templates';

describe('guarda-corpo e forro', () => {
  it('escada põe guarda-corpo nos lados livres do vão, nunca na chegada', () => {
    const st = new Store();
    const [up] = st.exec({ cmd: 'addLevel', elevation: 2.8 });
    st.exec({ cmd: 'rect', x: 0, y: 0, w: 10, h: 8, height: 0.12, level: up!, name: 'laje' });
    st.exec({ cmd: 'stairs', at: [5, 4], dir: 0 });
    const rails = st.scene.shapes.filter(s => s.name === 'guarda-corpo');
    expect(rails.length).toBe(3);
    expect(rails.every(r => r.height < 1 && Math.abs(r.elevation - 0.12) < 1e-6 && r.level === up)).toBe(true);
    // nenhum trilho do lado da chegada (x máximo do vão)
    const xEnd = 5 + (16 * 0.28) / 2;
    expect(rails.some(r => outline(r, 2).every(p => Math.abs(p.x - xEnd) < 0.1))).toBe(false);
  });

  it('lado encostado numa parede fica sem guarda-corpo', () => {
    const st = new Store();
    const [up] = st.exec({ cmd: 'addLevel', elevation: 2.8 });
    st.exec({ cmd: 'wall', points: [[0, 0], [10, 0], [10, 8], [0, 8]], closed: true, level: up! });
    st.exec({ cmd: 'stairs', at: [5, 0.6], dir: 0 });
    expect(st.scene.shapes.filter(s => s.name === 'guarda-corpo').length).toBe(2);
  });

  it('forro fica no alto das paredes, com vão sobre a escada, sem duplicar', () => {
    const st = new Store();
    st.beginGesture(); findTemplate('twostory')!.build(c => st.exec(c)); st.endGesture();
    const [g, u] = st.scene.levels;
    const f = (lv: string) => st.scene.shapes.filter(s => s.name === 'forro' && s.level === lv);
    expect(f(u.id).every(s => Math.abs(s.elevation + s.height - 2.6) < 1e-6)).toBe(true);
    expect(f(g.id).every(s => Math.abs(s.elevation + s.height - 2.8) < 1e-6)).toBe(true);
    expect(f(g.id).length).toBeGreaterThan(3); // a sala tem o vão da escada
    expect(() => st.exec({ cmd: 'ceiling', level: u.id })).toThrow(/já têm forro/);
  });
});
