import { describe, it, expect } from 'vitest';
import { recognize } from '../src/core/recognize';
import { v, type Vec2 } from '../src/core/geometry';

// gerador determinístico de "tremedeira" para traços à mão
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
function along(corners: [number, number][], steps = 15, jitter = 0.12): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < corners.length - 1; i++)
    for (let k = 0; k < steps; k++) {
      const t = k / steps, [ax, ay] = corners[i], [bx, by] = corners[i + 1];
      out.push(v(ax + (bx - ax) * t + rnd() * jitter, ay + (by - ay) * t + rnd() * jitter));
    }
  const [lx, ly] = corners[corners.length - 1];
  out.push(v(lx, ly));
  return out;
}

describe('recognize', () => {
  it('quadrado tremido vira retângulo alinhado à grade', () => {
    const r = recognize(along([[-6, -4], [0, -4.2], [0.2, 1], [-6, 1.1], [-6, -4]]));
    expect(r?.kind).toBe('poly');
    if (r?.kind !== 'poly') return;
    expect(r.closed).toBe(true);
    expect(r.points).toHaveLength(4);
    for (const p of r.points) { expect(p.x % 0.5).toBeCloseTo(0); expect(p.y % 0.5).toBeCloseTo(0); }
  });

  it('círculo irregular vira círculo', () => {
    const pts = Array.from({ length: 60 }, (_, i) => { const a = (i / 59) * Math.PI * 2; return v(5 + 3 * Math.cos(a) + rnd() * 0.1, 3 * Math.sin(a) + rnd() * 0.1); });
    const r = recognize(pts);
    expect(r?.kind).toBe('circle');
    if (r?.kind === 'circle') { expect(r.radius).toBe(3); expect(r.center).toEqual({ x: 5, y: 0 }); }
  });

  it('linha quase horizontal vira reta horizontal aberta', () => {
    const r = recognize(along([[-7, 5], [5, 5.6]], 30, 0.1));
    expect(r?.kind).toBe('poly');
    if (r?.kind !== 'poly') return;
    expect(r.closed).toBe(false);
    expect(r.points).toHaveLength(2);
    expect(r.points[0].y).toBe(r.points[1].y);
  });

  it('forma em L mantém o ângulo de 90°', () => {
    const r = recognize(along([[0, 0], [6, 0.2], [6.1, 4]]));
    if (r?.kind !== 'poly') throw new Error('esperado poly');
    expect(r.points).toHaveLength(3);
    const [a, b, c] = r.points;
    expect(a.y).toBe(b.y); expect(b.x).toBe(c.x);
  });

  it('gruda em vértices existentes (weld)', () => {
    const r = recognize(along([[0.1, 0.1], [4, 0]], 20, 0.05), { weldTargets: [v(0.2, 0.3)], snap: false });
    if (r?.kind !== 'poly') throw new Error('esperado poly');
    expect(r.points[0]).toEqual({ x: 0.2, y: 0.3 });
  });

  it('sem correção inteligente, mantém o traço simplificado', () => {
    const r = recognize(along([[0, 0], [6, 0.7]], 20, 0), { smart: false });
    if (r?.kind !== 'poly') throw new Error('esperado poly');
    expect(r.points[r.points.length - 1].y).toBeCloseTo(0.7);
  });

  it('ignora cliques/traços minúsculos', () => {
    expect(recognize([v(0, 0), v(0.01, 0)])).toBeNull();
  });
});
