import { describe, it, expect } from 'vitest';
import { generateTexture, fbm } from '../src/core/texgen';
import { MATERIALS } from '../src/core/scene';

const avg = (a: Uint8ClampedArray, ch: number) => { let s = 0, n = 0; for (let i = ch; i < a.length; i += 4) { s += a[i]; n++; } return s / n; };
const std = (a: Uint8ClampedArray) => { const m = avg(a, 0); let s = 0, n = 0; for (let i = 0; i < a.length; i += 4) { s += (a[i] - m) ** 2; n++; } return Math.sqrt(s / n); };

describe('texturas procedurais', () => {
  it('todos os materiais geram pixels válidos', () => {
    for (const kind of MATERIALS) {
      const t = generateTexture({ kind, color: '#a05030', variation: 0.5, wear: 0.3, size: 32 });
      expect(t.rgba).toHaveLength(32 * 32 * 4);
      expect(t.tile).toBeGreaterThan(0);
    }
  });
  it('a cor base comanda o resultado', () => {
    const red = generateTexture({ kind: 'concrete', color: '#cc2020', variation: 0.3, wear: 0, size: 32 });
    expect(avg(red.rgba, 0)).toBeGreaterThan(avg(red.rgba, 2) * 2);
  });
  it('mais variação = mais diferença de pigmento', () => {
    const lo = generateTexture({ kind: 'brick', color: '#a05030', variation: 0, wear: 0, size: 64 });
    const hi = generateTexture({ kind: 'brick', color: '#a05030', variation: 1, wear: 0, size: 64 });
    expect(std(hi.rgba)).toBeGreaterThan(std(lo.rgba));
  });
  it('desgaste escurece', () => {
    const a = generateTexture({ kind: 'tiles', color: '#e0e0e0', variation: 0.2, wear: 0, size: 64 });
    const b = generateTexture({ kind: 'tiles', color: '#e0e0e0', variation: 0.2, wear: 1, size: 64 });
    expect(avg(b.rgba, 0)).toBeLessThan(avg(a.rgba, 0));
  });
  it('ruído é periódico (textura repete sem emenda)', () => {
    for (const [u, v] of [[0, 0.3], [0.7, 0], [0.25, 0.9]]) {
      expect(fbm(u, v, 4, 3, 1)).toBeCloseTo(fbm(u + 1, v, 4, 3, 1), 6);
      expect(fbm(u, v, 4, 3, 1)).toBeCloseTo(fbm(u, v + 1, 4, 3, 1), 6);
    }
  });
});
