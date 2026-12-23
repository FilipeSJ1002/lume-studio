/** Materiais Three.js a partir dos parâmetros da forma, com cache de texturas. */
import * as THREE from 'three';
import { generateTexture, type TexResult } from '../core/texgen';
import type { Shape } from '../core/scene';

interface TexEntry { tex: TexResult; color: HTMLCanvasElement; bump: HTMLCanvasElement }
const cache = new Map<string, TexEntry>();
const q = (n: number) => Math.round(n * 20) / 20; // passos de 0,05 para reaproveitar texturas

function toCanvas(size: number, data: Uint8ClampedArray, gray: boolean) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const img = new ImageData(size, size);
  if (gray) for (let i = 0; i < size * size; i++) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = data[i]; img.data[i * 4 + 3] = 255; }
  else img.data.set(data);
  c.getContext('2d')!.putImageData(img, 0, 0);
  return c;
}

/** Canvas da textura (usado no 3D e como padrão de preenchimento na planta 2D). */
export function textureFor(s: Pick<Shape, 'material' | 'color' | 'variation' | 'wear'>, size = 256): TexEntry {
  const key = `${s.material}|${s.color}|${q(s.variation)}|${q(s.wear)}|${size}`;
  let e = cache.get(key);
  if (!e) {
    const tex = generateTexture({ kind: s.material, color: s.color, variation: q(s.variation), wear: q(s.wear), size });
    e = { tex, color: toCanvas(size, tex.rgba, false), bump: toCanvas(size, tex.bump, true) };
    cache.set(key, e);
    if (cache.size > 120) cache.delete(cache.keys().next().value!);
  }
  return e;
}

const threeTex = new WeakMap<HTMLCanvasElement, THREE.CanvasTexture>();
function asTexture(c: HTMLCanvasElement, tile: number, srgb: boolean) {
  let t = threeTex.get(c);
  if (!t) {
    t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / tile, 1 / tile);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    threeTex.set(c, t);
  }
  return t;
}

/**
 * Materiais iguais são compartilhados entre as formas (menos trocas de estado na placa de vídeo).
 * Quem recebe um material daqui não deve descartá-lo: o cache cuida disso.
 */
const mats = new Map<string, THREE.MeshStandardMaterial>();
export function sharedMaterial(s: Shape, selected: boolean, night = 0): THREE.MeshStandardMaterial {
  const n = s.glow > 0 && !selected ? Math.round(night * 50) / 50 : 0;
  const key = `${s.material}|${s.color}|${q(s.variation)}|${q(s.wear)}|${s.glow}|${selected}|${n}|${!!s.terrain}`;
  let m = mats.get(key);
  if (!m) {
    m = materialFor(s, selected, n); m.userData.shared = true; mats.set(key, m);
    if (mats.size > 300) { const [k, old] = mats.entries().next().value!; mats.delete(k); old.dispose(); }
  } else { mats.delete(key); mats.set(key, m); }
  return m;
}

export function materialFor(s: Shape, selected: boolean, night = 0): THREE.MeshStandardMaterial {
  // brilho próprio: mais forte à noite; a seleção (verde) tem prioridade
  const glow = !selected && s.glow > 0;
  const emissive = selected ? 0x3ddc84 : glow ? s.color : 0x000000;
  const emissiveIntensity = selected ? (s.material === 'flat' ? 0.16 : 0.06) : glow ? s.glow * (0.5 + night * 2.5) : 0;
  if (s.material === 'flat' && s.wear < 0.01)
    return new THREE.MeshStandardMaterial({ color: s.color, roughness: 0.82, metalness: 0.02, emissive, emissiveIntensity, side: THREE.DoubleSide, shadowSide: THREE.BackSide });
  const e = textureFor(s);
  if (s.terrain) {
    // terreno: textura neutra (só o grão do material) e cor por vértice, para a pintura de caminhos
    const n = textureFor({ ...s, color: '#c4c4c4' });
    return new THREE.MeshStandardMaterial({
      map: asTexture(n.color, n.tex.tile, true), bumpMap: asTexture(n.bump, n.tex.tile, false), bumpScale: 1.2, vertexColors: true,
      roughness: n.tex.roughness, metalness: n.tex.metalness, emissive, emissiveIntensity, name: `${s.material}`,
    });
  }
  if (s.material === 'water') {
    // água: translúcida, quase espelhada; o relevo desliza (animado pela vista 3D)
    const m = new THREE.MeshStandardMaterial({
      map: asTexture(e.color, e.tex.tile, true), bumpMap: asTexture(e.bump, e.tex.tile, false), bumpScale: 0.8,
      roughness: 0.06, metalness: 0.15, transparent: true, opacity: 0.8, emissive, emissiveIntensity, name: 'water', depthWrite: false,
    });
    m.userData.water = true;
    return m;
  }
  return new THREE.MeshStandardMaterial({
    map: asTexture(e.color, e.tex.tile, true), bumpMap: asTexture(e.bump, e.tex.tile, false), bumpScale: 1.2,
    roughness: e.tex.roughness, metalness: e.tex.metalness, emissive, emissiveIntensity, name: `${s.material}`,
    // paredes com vãos (corte booleano) podem perder a face de dentro: desenha os dois lados para quem caminha por dentro
    side: THREE.DoubleSide, shadowSide: THREE.BackSide,
  });
}
