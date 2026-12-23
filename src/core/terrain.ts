/**
 * Terreno com relevo: uma grade de alturas presa a uma forma retangular.
 * As alturas (m) somam ao topo do bloco base (elevation + height). Tudo em coordenadas locais da forma.
 */
import { type Vec2, v } from './geometry';

export interface TerrainGrid {
  cell: number; nx: number; ny: number; h: number[];
  /** Pintura por vértice (opcional): camada (índice em PAINT_LAYERS, 0 = nenhuma) e intensidade 0..1. */
  pl?: number[]; pw?: number[];
}
/** Camadas de pintura do terreno (caminhos, praias, encostas). O índice 0 é a cor da própria forma. */
export const PAINT_LAYERS = [
  { id: 'base', name: 'Base', color: '' },
  { id: 'dirt', name: 'Terra', color: '#7a5b3a' },
  { id: 'sand', name: 'Areia', color: '#d2bb86' },
  { id: 'rock', name: 'Pedra', color: '#7c7a74' },
  { id: 'grass', name: 'Grama', color: '#4a7428' },
  { id: 'snow', name: 'Neve', color: '#eef2f5' },
] as const;
export type PaintLayer = Exclude<(typeof PAINT_LAYERS)[number]['id'], 'base'> | 'erase';
export const PAINT_IDS: readonly PaintLayer[] = ['dirt', 'sand', 'rock', 'grass', 'snow', 'erase'];

export interface PaintOp { at: Vec2; radius: number; layer: PaintLayer; amount: number }
/** Pinta (ou apaga) uma camada com queda suave. Camadas diferentes se substituem aos poucos. */
export function paint(t: TerrainGrid, op: PaintOp) {
  const n = (t.nx + 1) * (t.ny + 1);
  if (!t.pl || t.pl.length !== n) { t.pl = new Array(n).fill(0); t.pw = new Array(n).fill(0); }
  const pl = t.pl, pw = t.pw!, L = op.layer === 'erase' ? 0 : PAINT_LAYERS.findIndex(l => l.id === op.layer);
  const r = op.radius > 0 ? op.radius : Infinity, a = Math.max(0, Math.min(1, op.amount));
  for (let j = 0; j <= t.ny; j++) for (let i = 0; i <= t.nx; i++) {
    const p = gridPoint(t, i, j), d = Math.hypot(p.x - op.at.x, p.y - op.at.y);
    if (d > r) continue;
    const f = a * (r === Infinity ? 1 : Math.min(1, 1.6 * (0.5 + 0.5 * Math.cos((Math.PI * d) / r)))), k = idx(t, i, j);
    let w = pw[k];
    if (L === 0) w -= f;
    else if (pl[k] === L || w <= 0) { pl[k] = L; w = Math.max(0, w) + f; }
    else { w -= f; if (w < 0) { pl[k] = L; w = -w; } }
    w = Math.max(0, Math.min(1, Math.round(w * 1000) / 1000));
    pw[k] = w; if (w === 0) pl[k] = 0;
  }
  if (pw.every(w => w === 0)) { delete t.pl; delete t.pw; }
}
/** Cor final de um vértice: cor base misturada com a camada pintada. */
export function vertexPaint(t: TerrainGrid, k: number): { layer: number; w: number } {
  return t.pl && t.pw ? { layer: t.pl[k], w: t.pw[k] } : { layer: 0, w: 0 };
}
export type SculptMode = 'raise' | 'lower' | 'smooth' | 'flatten' | 'noise';
export const SCULPT_MODES: readonly SculptMode[] = ['raise', 'lower', 'smooth', 'flatten', 'noise'];
export const MAX_CELLS = 250 * 250;

export function createGrid(w: number, d: number, cell = 1): TerrainGrid {
  if (!(cell >= 0.1)) throw new Error('cell (tamanho da célula) deve ser ≥ 0,1 m');
  const nx = Math.max(1, Math.round(w / cell)), ny = Math.max(1, Math.round(d / cell));
  if (nx * ny > MAX_CELLS) throw new Error(`terreno grande demais para essa resolução (${nx}×${ny}); aumente cell`);
  return { cell, nx, ny, h: new Array((nx + 1) * (ny + 1)).fill(0) };
}

/** Posição local do vértice (i, j) da grade, com a grade centrada na origem. */
export const gridPoint = (t: TerrainGrid, i: number, j: number): Vec2 => v((i - t.nx / 2) * t.cell, (j - t.ny / 2) * t.cell);
const idx = (t: TerrainGrid, i: number, j: number) => j * (t.nx + 1) + i;

/** Altura interpolada num ponto local (0 fora da grade). */
export function sampleLocal(t: TerrainGrid, p: Vec2): number {
  const fx = p.x / t.cell + t.nx / 2, fy = p.y / t.cell + t.ny / 2;
  if (fx < 0 || fy < 0 || fx > t.nx || fy > t.ny) return 0;
  const i = Math.min(t.nx - 1, Math.floor(fx)), j = Math.min(t.ny - 1, Math.floor(fy)), u = fx - i, w = fy - j;
  const a = t.h[idx(t, i, j)], b = t.h[idx(t, i + 1, j)], c = t.h[idx(t, i, j + 1)], d = t.h[idx(t, i + 1, j + 1)];
  return (a * (1 - u) + b * u) * (1 - w) + (c * (1 - u) + d * u) * w;
}

// ruído de valor suave e determinístico (independe da resolução da grade)
const hash = (x: number, y: number, s: number) => {
  let n = (x * 374761393 + y * 668265263 + s * 1442695041) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16;
  return (n >>> 0) / 4294967295;
};
const smooth = (t: number) => t * t * (3 - 2 * t);
function valueNoise(x: number, y: number, s: number) {
  const xi = Math.floor(x), yi = Math.floor(y), u = smooth(x - xi), w = smooth(y - yi);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  return (a * (1 - u) + b * u) * (1 - w) + (c * (1 - u) + d * u) * w;
}
/** Ruído fractal em −1..1; `size` = tamanho típico dos morros em metros. */
export function hills(x: number, y: number, size: number, seed: number) {
  let sum = 0, amp = 1, norm = 0, f = 1 / size;
  for (let o = 0; o < 4; o++) { sum += (valueNoise(x * f, y * f, seed + o * 31) * 2 - 1) * amp; norm += amp; amp *= 0.45; f *= 2.1; }
  return sum / norm;
}

export interface SculptOp { at: Vec2; radius: number; amount: number; mode: SculptMode; target?: number; seed?: number; size?: number }

/**
 * Pincel de escultura (muta a grade). `at` local; `radius` ≤ 0 = terreno inteiro.
 * raise/lower: soma ±amount com queda suave; smooth: aproxima da média dos vizinhos;
 * flatten: puxa para `target`; noise: soma morros (amount = altura máxima).
 */
export function sculpt(t: TerrainGrid, op: SculptOp, minH: number) {
  const r = op.radius > 0 ? op.radius : Infinity, src = op.mode === 'smooth' ? t.h.slice() : t.h;
  const seed = op.seed ?? 1, size = op.size ?? Math.max(4, Math.min(t.nx, t.ny) * t.cell / 3);
  for (let j = 0; j <= t.ny; j++) for (let i = 0; i <= t.nx; i++) {
    const p = gridPoint(t, i, j), d = Math.hypot(p.x - op.at.x, p.y - op.at.y);
    if (d > r) continue;
    const fall = r === Infinity ? 1 : 0.5 + 0.5 * Math.cos((Math.PI * d) / r); // 1 no centro, 0 na borda
    const k = idx(t, i, j);
    let h = t.h[k];
    if (op.mode === 'raise') h += op.amount * fall;
    else if (op.mode === 'lower') h -= op.amount * fall;
    else if (op.mode === 'flatten') h += ((op.target ?? 0) - h) * Math.min(1, Math.abs(op.amount)) * fall;
    else if (op.mode === 'noise') h += hills(p.x, p.y, size, seed) * op.amount * fall;
    else {
      let s = 0, n = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii > t.nx || jj > t.ny) continue;
        s += src[idx(t, ii, jj)]; n++;
      }
      h += (s / n - h) * Math.min(1, Math.abs(op.amount)) * fall;
    }
    t.h[k] = Math.max(minH, Math.min(200, Math.round(h * 1000) / 1000));
  }
}
