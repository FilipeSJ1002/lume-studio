import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Store } from '../src/core/store';
import { buildGeometry, placeMesh, canonical } from '../src/view3d/mesh-builder';
import { bounds } from '../src/core/scene';

/** A geometria montada na origem + posição/giro do objeto deve cair no mesmo lugar da forma no plano. */
describe('geometria compartilhada (montada na origem)', () => {
  const st = new Store();
  st.exec([
    { cmd: 'rect', x: 3, y: -2, w: 6, h: 2, height: 1.5 },
    { cmd: 'add', shape: 'circle', center: [-4, 5], radius: 1.2, height: 2 },
    { cmd: 'place', prefab: 'tree', at: [10, 4], rotation: 37, scale: 1.3 },
  ]);
  st.exec({ cmd: 'update', id: st.scene.shapes[0].id, rotation: 30 });

  it('caixa 3D bate com o contorno no plano', () => {
    for (const s of st.scene.shapes) {
      
      expect(canonical(s)).toBe(true);
      const m = new THREE.Mesh(buildGeometry(s).geo); placeMesh(m, s); m.updateMatrixWorld();
      const box = new THREE.Box3().setFromObject(m, true), b = bounds([s])!;
      expect(box.min.x).toBeCloseTo(b.minX, 1); expect(box.max.x).toBeCloseTo(b.maxX, 1);
      expect(box.min.z).toBeCloseTo(b.minY, 1); expect(box.max.z).toBeCloseTo(b.maxY, 1);
    }
  });

  it('formas iguais em lugares diferentes dividem a mesma geometria', () => {
    const a = st.scene.shapes[1], b = { ...a, x: a.x + 20, y: a.y - 3, rotation: 45 };
    expect(buildGeometry(a).geo).toBe(buildGeometry(b).geo);
  });
});
