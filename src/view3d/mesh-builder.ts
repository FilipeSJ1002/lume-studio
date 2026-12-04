/** Converte formas 2D da cena em geometria 3D. Plano (x, y) → mundo (X, Z); altura → Y. */
import * as THREE from 'three';
import { type Shape, outline } from '../core/scene';
import { type Vec2, offsetPolyline, offsetClosed, signedArea } from '../core/geometry';

const toShape = (pts: Vec2[]) => new THREE.Shape(pts.map(p => new THREE.Vector2(p.x, -p.y)));

function extrude(shape: THREE.Shape, height: number) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2); // extrusão vira +Y
  return g;
}

export function buildGeometry(s: Shape): THREE.BufferGeometry {
  const h = Math.max(0.01, s.height);
  if (s.kind === 'circle') {
    if (s.mode === 'walls') {
      const r = s.radius * s.scale, t = s.thickness / 2;
      const ring = new THREE.Shape().absarc(0, 0, r + t, 0, Math.PI * 2, false);
      ring.holes.push(new THREE.Path().absarc(0, 0, Math.max(0.01, r - t), 0, Math.PI * 2, true));
      const g = new THREE.ExtrudeGeometry(ring, { depth: h, bevelEnabled: false, curveSegments: 48 });
      g.rotateX(-Math.PI / 2); g.translate(s.x, 0, s.y);
      return g;
    }
    const r = s.radius * s.scale, g = new THREE.CylinderGeometry(r, r, h, 64);
    // UV em metros (como nas extrusões), para a textura ter a escala certa
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 * Math.PI * r, uv.getY(i) * h);
    g.translate(s.x, h / 2, s.y);
    return g;
  }
  const pts = outline(s, 24);
  if (s.closed && Math.abs(signedArea(pts)) > 1e-4) {
    if (s.mode === 'solid') return extrude(toShape(pts), h);
    const outer = toShape(offsetClosed(pts, s.thickness / 2));
    outer.holes.push(new THREE.Path(offsetClosed(pts, -s.thickness / 2).map(p => new THREE.Vector2(p.x, -p.y))));
    return extrude(outer, h);
  }
  return extrude(toShape(offsetPolyline(pts, Math.max(0.02, s.thickness))), h);
}
