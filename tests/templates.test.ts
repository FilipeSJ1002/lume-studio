import { describe, it, expect } from 'vitest';
import { Store } from '../src/core/store';
import { TEMPLATES } from '../src/core/templates';
import type { Command } from '../src/core/commands';

describe('modelos para começar', () => {
  for (const t of TEMPLATES) it(`${t.name} monta sem erro`, () => {
    const st = new Store();
    st.beginGesture();
    t.build((c: Command | Command[]) => st.exec(c));
    st.endGesture();
    expect(st.scene.shapes.length).toBeGreaterThan(10);
    st.undo(); expect(st.scene.shapes.length).toBe(0);
  });
  it('scatter não planta árvore na trilha pintada', () => {
    const st = new Store();
    const [t] = st.exec({ cmd: 'terrain', x: -20, y: -20, w: 40, h: 40, cell: 1 });
    st.exec({ cmd: 'paint', id: t!, layer: 'dirt', points: [[-20, 0], [20, 0]], radius: 2 });
    st.exec({ cmd: 'scatter', on: t!, prefabs: ['rock'], count: 120, spacing: 1, seed: 4 });
    const seen = new Set<string>(), rocks = st.scene.shapes.filter(s => s.name === 'pedra' && !seen.has(s.group) && seen.add(s.group));
    expect(rocks.length).toBeGreaterThan(40);
    expect(rocks.every(s => Math.abs(s.y) > 0.9)).toBe(true);
  });
});
