/**
 * Gerador de texturas procedurais (puro, sem DOM): devolve pixels RGBA + mapa de relevo.
 * Todas as texturas são "tileáveis" (repetem sem emenda), porque o ruído é periódico.
 */
import type { MaterialKind } from './scene';

export interface TexParams { kind: MaterialKind; color: string; variation: number; wear: number; size?: number; seed?: number }
export interface TexResult { size: number; rgba: Uint8ClampedArray; bump: Uint8ClampedArray; tile: number; roughness: number; metalness: number }

/** Tamanho real (m) que uma repetição da textura cobre. */
export const TILE_METERS: Record<MaterialKind, number> = { flat: 2, concrete: 2, brick: 1, stone: 2, wood: 1.2, tiles: 1, metal: 1, ground: 3, water: 4 };
const SURFACE: Record<MaterialKind, [number, number]> = { // [rugosidade, metal]
  flat: [0.82, 0.02], concrete: [0.92, 0], brick: [0.88, 0], stone: [0.9, 0], wood: [0.62, 0], tiles: [0.32, 0], metal: [0.38, 0.75], ground: [1, 0], water: [0.06, 0.1],
};

// ---------- ruído periódico ----------
function hash(x: number, y: number, s: number) {
  let h = (x * 374761393 + y * 668265263 + s * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const fade = (t: number) => t * t * (3 - 2 * t);
const mod = (a: number, n: number) => ((a % n) + n) % n;
/** Value noise com período `p` (em células). x,y em células. */
function noise(x: number, y: number, p: number, s: number) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = fade(x - ix), fy = fade(y - iy);
  const a = hash(mod(ix, p), mod(iy, p), s), b = hash(mod(ix + 1, p), mod(iy, p), s);
  const c = hash(mod(ix, p), mod(iy + 1, p), s), d = hash(mod(ix + 1, p), mod(iy + 1, p), s);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
/** fbm em u,v ∈ [0,1) com frequência base f (inteiro → tileável). Retorna ~[0,1]. */
export function fbm(u: number, v: number, f: number, oct: number, s: number) {
  let sum = 0, amp = 0.5, tot = 0;
  for (let o = 0; o < oct; o++) { const k = f << o; sum += amp * noise(u * k, v * k, k, s + o * 17); tot += amp; amp *= 0.5; }
  return sum / tot;
}
/** Voronoi periódico com n×n células: distância à borda (aprox.) e id da célula. */
function voronoi(u: number, v: number, n: number, s: number) {
  const x = u * n, y = v * n, ix = Math.floor(x), iy = Math.floor(y);
  let d1 = 9, d2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = mod(ix + i, n), cy = mod(iy + j, n);
    const px = ix + i + 0.15 + 0.7 * hash(cx, cy, s), py = iy + j + 0.15 + 0.7 * hash(cx, cy, s + 9);
    const d = Math.hypot(px - x, py - y);
    if (d < d1) { d2 = d1; d1 = d; id = cy * n + cx; } else if (d < d2) d2 = d;
  }
  return { edge: d2 - d1, id };
}

const hexRgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Para cada pixel calcula: tom (multiplicador de brilho), deslocamento de matiz por elemento,
 * máscara de rejunte (0..1) e altura para o relevo.
 */
export function generateTexture(p: TexParams): TexResult {
  const size = p.size ?? 256, seed = p.seed ?? 1, V = Math.max(0, Math.min(1, p.variation)), W = Math.max(0, Math.min(1, p.wear));
  const base = hexRgb(p.color);
  const rgba = new Uint8ClampedArray(size * size * 4), bump = new Uint8ClampedArray(size * size);
  const grout = p.kind === 'stone' ? [0.18, 0.17, 0.16] : [0.72, 0.71, 0.68];

  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    let tone = 1, elem = -1, mortar = 0, h = 0.6;
    const grain = fbm(u, v, 16, 3, seed) - 0.5; // ruído fino geral
    switch (p.kind) {
      case 'flat': tone = 1 + grain * 0.25 * V; h = 0.5 + grain * 0.2; break;
      case 'concrete': {
        const blot = fbm(u, v, 4, 4, seed + 3) - 0.5, pore = hash(x, y, seed) > 0.985 ? -0.25 : 0;
        tone = 1 + blot * 0.55 * V + grain * 0.35 + pore; h = 0.5 + grain * 0.5 + pore; break;
      }
      case 'brick': {
        const rows = 12, cols = 4, r = Math.floor(v * rows), off = r % 2 ? 0.5 : 0;
        const cu = u * cols + off, c = Math.floor(cu), fu = cu - c, fv = v * rows - r;
        mortar = 1 - smooth(0, 0.045, Math.min(fu, 1 - fu)) * smooth(0, 0.13, Math.min(fv, 1 - fv)); // ~1 cm de argamassa
        elem = mod(c, cols) * 97 + r; tone = 1 + grain * 0.45; h = 1 - mortar * 0.8 + grain * 0.2; break;
      }
      case 'stone': {
        const vo = voronoi(u, v, 6, seed); mortar = 1 - smooth(0.02, 0.09, vo.edge); elem = vo.id;
        tone = 1 + grain * 0.5 + (fbm(u, v, 8, 3, seed + 5) - 0.5) * 0.4; h = smooth(0, 0.25, vo.edge) * 0.9 + grain * 0.3; break;
      }
      case 'wood': {
        const planks = 6, pc = Math.floor(u * planks), fu = u * planks - pc;
        const g = fbm(u * 1, v, 2, 2, seed + pc) ; // veios ao longo de v
        const rings = Math.sin((fu * 3 + g * 10 + fbm(u, v, 32, 2, seed) * 0.6) * Math.PI * 2) * 0.5 + 0.5;
        mortar = 1 - smooth(0, 0.035, Math.min(fu, 1 - fu)); elem = pc;
        tone = 0.85 + rings * 0.25 + (fbm(u, v * 0.25, 32, 2, seed + 7) - 0.5) * 0.3; h = 0.6 + rings * 0.2 - mortar * 0.5; break;
      }
      case 'tiles': {
        const n = 2, cu = u * n, cv = v * n, cx = Math.floor(cu), cy = Math.floor(cv), fu = cu - cx, fv = cv - cy;
        mortar = 1 - smooth(0, 0.025, Math.min(fu, 1 - fu, fv, 1 - fv)); elem = cy * n + cx;
        tone = 1 + grain * 0.12; h = 1 - mortar * 0.7; break;
      }
      case 'metal': {
        const brushed = fbm(u * 0.03, v, 64, 3, seed) - 0.5;
        tone = 1 + brushed * 0.35 + grain * 0.1; h = 0.5 + brushed * 0.3; break;
      }
      case 'water': { // ondulação suave em várias direções (relevo anima na vista 3D)
        const w1 = Math.sin((u * 3 + fbm(u, v, 4, 3, seed) * 1.5) * Math.PI * 2), w2 = Math.sin((v * 5 + u * 2 + fbm(u, v, 8, 2, seed + 4)) * Math.PI * 2);
        const deep = fbm(u, v, 2, 4, seed + 9) - 0.5;
        tone = 1 + deep * 0.5 * V + (w1 + w2) * 0.04; h = 0.5 + w1 * 0.22 + w2 * 0.18 + grain * 0.2; break;
      }
      case 'ground': {
        const big = fbm(u, v, 3, 5, seed + 11) - 0.5, small = fbm(u, v, 24, 3, seed + 2) - 0.5;
        tone = 1 + big * 0.9 * (0.4 + V) + small * 0.5; h = 0.5 + big * 0.6 + small * 0.4; break;
      }
    }
    // variação por elemento (cada tijolo/tábua/peça com pigmento próprio)
    let hr = 0, hg = 0, hb = 0;
    if (elem >= 0) {
      tone += (hash(elem, 7, seed) - 0.5) * 0.5 * V;
      hr = (hash(elem, 1, seed) - 0.5) * 0.12 * V; hg = (hash(elem, 2, seed) - 0.5) * 0.12 * V; hb = (hash(elem, 3, seed) - 0.5) * 0.12 * V;
    }
    // desgaste: manchas escuras e dessaturadas, mais fortes nos rejuntes
    const dirt = smooth(0.45, 0.8, fbm(u, v, 4, 4, seed + 23)) * W + mortar * W * 0.4;
    let r = (base[0] + hr) * tone, g = (base[1] + hg) * tone, b = (base[2] + hb) * tone;
    if (mortar > 0) { r += (grout[0] - r) * mortar; g += (grout[1] - g) * mortar; b += (grout[2] - b) * mortar; }
    const lum = r * 0.3 + g * 0.59 + b * 0.11, k = 1 - dirt * 0.55;
    r = (r + (lum - r) * dirt * 0.5) * k; g = (g + (lum - g) * dirt * 0.5) * k; b = (b + (lum - b) * dirt * 0.5) * k * 0.95;
    const i = (y * size + x) * 4;
    rgba[i] = r * 255; rgba[i + 1] = g * 255; rgba[i + 2] = b * 255; rgba[i + 3] = 255;
    bump[y * size + x] = Math.max(0, Math.min(1, h - dirt * 0.1)) * 255;
  }
  const [roughness, metalness] = SURFACE[p.kind];
  return { size, rgba, bump, tile: TILE_METERS[p.kind], roughness: Math.min(1, roughness + W * 0.1), metalness };
}
