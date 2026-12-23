/** Biblioteca de peças: prontas (núcleo) + salvas pelo usuário, com miniaturas 3D e área de transferência. */
import * as THREE from 'three';
import { Store } from '../core/store';
import { type Shape, bounds, clone } from '../core/scene';
import { PREFABS } from '../core/prefabs';
import { buildGeometry, placeMesh } from '../view3d/mesh-builder';
import { materialFor } from '../view3d/materials';

export interface UserPrefab { id: string; name: string; shapes: Shape[] }

/** Formas de uma peça pronta, criadas numa cena temporária. */
export function prefabShapes(id: string): Shape[] {
  const st = new Store();
  st.exec({ cmd: 'place', prefab: id });
  return st.scene.shapes;
}

/** Copia formas e centraliza o conjunto na origem (para colar ou salvar como peça). */
export function packShapes(shapes: Shape[]): Shape[] {
  const b = bounds(shapes);
  if (!b) return [];
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
  return shapes.map(s => { const c = clone(s); c.x -= cx; c.y -= cy; return c; });
}

// ---------- miniaturas ----------
let renderer: THREE.WebGLRenderer | null = null;
const thumbCache = new Map<string, string>();
const SIZE = 112;

export function thumbnail(key: string, shapes: Shape[]): string {
  const hit = thumbCache.get(key);
  if (hit) return hit;
  try {
    if (!renderer) {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      renderer.setSize(SIZE, SIZE, false); renderer.setPixelRatio(1);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
    }
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xdfe8ee, 0x30343a, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(4, 8, 3); scene.add(sun);
    const box = new THREE.Box3(), made: THREE.Material[] = [];
    for (const s of shapes) {
      const mat = materialFor(s, false); made.push(mat);
      const m = new THREE.Mesh(buildGeometry(s).geo, mat);
      m.position.y = s.elevation; placeMesh(m, s); m.updateMatrixWorld(); scene.add(m); box.expandByObject(m);
    }
    const c = box.getCenter(new THREE.Vector3()), r = Math.max(0.3, box.getSize(new THREE.Vector3()).length() / 2);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 1000);
    cam.position.copy(c).add(new THREE.Vector3(1, 0.75, 1.15).normalize().multiplyScalar(r / Math.sin((15 * Math.PI) / 180) * 1.02));
    cam.lookAt(c);
    renderer.render(scene, cam);
    const url = renderer.domElement.toDataURL('image/png');
    made.forEach(m => m.dispose());
    thumbCache.set(key, url);
    return url;
  } catch { return ''; }
}

// ---------- peças do usuário ----------
const KEY = 'lume-studio:prefabs';
export function loadUserPrefabs(): UserPrefab[] {
  try { const a = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(a) ? a : []; } catch { return []; }
}
export function saveUserPrefabs(list: UserPrefab[]) { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* sem storage */ } }

export const builtinList = () => PREFABS.map(p => ({ id: p.id, name: p.name, category: p.category }));
