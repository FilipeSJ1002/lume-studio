import { describe, it, expect } from 'vitest';
import { Store } from '../src/core/store';
import { findTemplate } from '../src/core/templates';
import { roomArea } from '../src/core/scene';

describe('modelo Sobrado', () => {
  it('monta 2 andares com escada, laje com vão e cômodos nos dois', () => {
    const st = new Store();
    st.exec({ cmd: 'clear' } as never);
    st.beginGesture(); findTemplate('twostory')!.build(c => st.exec(c)); st.endGesture();
    const [g, u] = st.scene.levels;
    expect(st.scene.levels.length).toBe(2);
    const rooms = (lv: string) => st.scene.shapes.filter(s => s.level === lv && s.room).map(s => s.name);
    expect(rooms(g.id).length).toBe(3); expect(rooms(u.id).length).toBe(4);
    const stairs = st.scene.shapes.find(s => s.profile === 'stairs')!;
    expect(stairs.height).toBeCloseTo(2.8, 5);
    expect(st.scene.shapes.filter(s => s.name === 'laje').length).toBeGreaterThan(1);
    expect(rooms(g.id).sort()).toEqual(['Cozinha', 'Lavabo', 'Sala']);
    expect(rooms(u.id).sort()).toEqual(['Banheiro', 'Hall', 'Quarto', 'Suíte']);
    const hall = st.scene.shapes.find(s => s.room && s.name === 'Hall')!;
    expect(roomArea(st.scene, hall)).toBeCloseTo(2.35 * 7.85 - 16 * 0.28, 0); // hall menos o vão da escada
  });
});
