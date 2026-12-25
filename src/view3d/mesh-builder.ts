/** Converte formas 2D da cena em geometria 3D. Plano (x, y) → mundo (X, Z); altura → Y. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Brush, Evaluator, SUBTRACTION } from 'three-bvh-csg';
import { type Shape, type Opening, outline, openingPlacement, isWall, toWorld } from '../core/scene';
import { gridPoint, PAINT_LAYERS, vertexPaint } from '../core/terrain';
import { type Vec2, v, offsetPolyline, offsetClosed, signedArea, clipHalfPlane, centroid, hipFaces, hipDepth } from '../core/geometry';

const toShape = (pts: Vec2[]) => new THREE.Shape(pts.map(p => new THREE.Vector2(p.x, -p.y)));

function extrude(shape: THREE.Shape, height: number) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2); // extrusão vira +Y
  return g;
}

/** Eixo de subida (escada/rampa) ou da cumeeira (telhado), no plano. */
function runAxis(s: Shape): Vec2 {
  const a = ((s.rotation + s.dir) * Math.PI) / 180;
  return v(Math.cos(a), Math.sin(a));
}

/** Escada: degraus como fatias do próprio polígono, cada uma mais alta. Funciona com qualquer contorno. */
function stairs(pts: Vec2[], s: Shape, h: number) {
  const r = runAxis(s), us = pts.map(p => p.x * r.x + p.y * r.y), u0 = Math.min(...us), u1 = Math.max(...us);
  const n = Math.max(2, s.steps), parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < n; i++) {
    const piece = clipHalfPlane(pts, r, u0 + ((u1 - u0) * i) / n);
    if (piece.length >= 3 && Math.abs(signedArea(piece)) > 1e-6) parts.push(extrude(toShape(piece), (h * (i + 1)) / n));
  }
  return mergeGeometries(parts.map(g => g.toNonIndexed()), false)!;
}

/** Ajusta a altura dos vértices do topo segundo uma função do ponto no plano. */
function reshapeTop(g: THREE.BufferGeometry, h: number, f: (p: Vec2) => number) {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) > h * 0.5) pos.setY(i, Math.max(0.001, h * f(v(pos.getX(i), pos.getZ(i)))));
  g.deleteAttribute('normal'); const out = g.toNonIndexed(); out.computeVertexNormals(); return out;
}

function ramp(pts: Vec2[], s: Shape, h: number) {
  const r = runAxis(s), us = pts.map(p => p.x * r.x + p.y * r.y), u0 = Math.min(...us), u1 = Math.max(...us);
  return reshapeTop(extrude(toShape(pts), h), h, p => (p.x * r.x + p.y * r.y - u0) / (u1 - u0 || 1));
}

/** Telhado de duas águas: corta o contorno na cumeeira e inclina cada metade. */
function roof(pts: Vec2[], s: Shape, h: number) {
  const r = runAxis(s), n = v(-r.y, r.x), vs = pts.map(p => p.x * n.x + p.y * n.y);
  const v0 = Math.min(...vs), v1 = Math.max(...vs), mid = (v0 + v1) / 2, half = (v1 - v0) / 2 || 1;
  const halves = [clipHalfPlane(pts, n, mid), clipHalfPlane(pts, v(-n.x, -n.y), -mid)].filter(p => p.length >= 3);
  const parts = halves.map(p => reshapeTop(extrude(toShape(p), h), h, q => 1 - Math.abs(q.x * n.x + q.y * n.y - mid) / half));
  return mergeGeometries(parts, false)!;
}

/** Telhado de quatro águas: um pano inclinado por beirada, todos subindo até a cumeeira (contorno convexo). */
function hip(pts: Vec2[], h: number): THREE.BufferGeometry | null {
  const faces = hipFaces(pts); if (!faces) return null;
  const D = hipDepth(pts) || 1, k = h / D, slant = Math.sqrt(1 + k * k), pos: number[] = [], uv: number[] = [];
  for (const f of faces) {
    const d = (q: Vec2) => f.n.x * (q.x - f.a.x) + f.n.y * (q.y - f.a.y);
    const P = f.face.map(q => ({ v: new THREE.Vector3(q.x, k * Math.max(0, d(q)), q.y), u: [q.x * f.t.x + q.y * f.t.y, Math.max(0, d(q)) * slant] }));
    for (let i = 1; i < P.length - 1; i++) {
      let [A, B, C] = [P[0], P[i], P[i + 1]];
      if (new THREE.Vector3().crossVectors(B.v.clone().sub(A.v), C.v.clone().sub(A.v)).y < 0) [B, C] = [C, B]; // pano virado para cima
      pos.push(A.v.x, A.v.y, A.v.z, B.v.x, B.v.y, B.v.z, C.v.x, C.v.y, C.v.z); uv.push(...A.u, ...B.u, ...C.u);
    }
  }
  for (const [i, j, l] of THREE.ShapeUtils.triangulateShape(pts.map(p => new THREE.Vector2(p.x, p.y)), [])) { // fundo (forro do beiral)
    const A = new THREE.Vector3(pts[i].x, 0, pts[i].y), B = new THREE.Vector3(pts[j].x, 0, pts[j].y), C = new THREE.Vector3(pts[l].x, 0, pts[l].y);
    const up = new THREE.Vector3().crossVectors(B.clone().sub(A), C.clone().sub(A)).y > 0;
    const [b, c] = up ? [C, B] : [B, C];
    pos.push(A.x, A.y, A.z, b.x, b.y, b.z, c.x, c.y, c.z); uv.push(A.x, A.z, b.x, b.z, c.x, c.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** UV em metros: u ao redor (perímetro), v na altura. */
function meterUV(g: THREE.BufferGeometry, su: number, sv: number) {
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return g;
}

/** Pirâmide: cada lado do contorno sobe até um ápice sobre o centro. */
function pyramid(pts: Vec2[], h: number) {
  const c = centroid(pts), pos: number[] = [], uv: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, d: THREE.Vector3, ua: number[], ub: number[], ud: number[]) => { pos.push(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z); uv.push(...ua, ...ub, ...ud); };
  const apex = new THREE.Vector3(c.x, h, c.y);
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    let a = new THREE.Vector3(p.x, 0, p.y), b = new THREE.Vector3(q.x, 0, q.y);
    const nrm = new THREE.Vector3().crossVectors(b.clone().sub(a), apex.clone().sub(a));
    const out = new THREE.Vector3((p.x + q.x) / 2 - c.x, 0, (p.y + q.y) / 2 - c.y);
    if (nrm.dot(out) < 0) [a, b] = [b, a]; // normal para fora
    const L = a.distanceTo(b), slant = Math.hypot(h, out.length());
    tri(a, b, apex, [0, 0], [L, 0], [L / 2, slant]);
  }
  const base = THREE.ShapeUtils.triangulateShape(pts.map(p => new THREE.Vector2(p.x, p.y)), []);
  for (const [i, j, k] of base) {
    const A = new THREE.Vector3(pts[i].x, 0, pts[i].y), B = new THREE.Vector3(pts[j].x, 0, pts[j].y), C = new THREE.Vector3(pts[k].x, 0, pts[k].y);
    const down = new THREE.Vector3().crossVectors(B.clone().sub(A), C.clone().sub(A)).y < 0;
    if (down) tri(A, B, C, [A.x, A.z], [B.x, B.z], [C.x, C.z]); else tri(A, C, B, [A.x, A.z], [C.x, C.z], [B.x, B.z]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** Círculo com perfil: cilindro, cone, cúpula ou esfera (achatada/esticada pela altura). */
function roundSolid(s: Shape, h: number) {
  const r = s.radius * s.scale;
  let g: THREE.BufferGeometry;
  if (s.profile === 'cone') { g = meterUV(new THREE.CylinderGeometry(0, r, h, 48), 2 * Math.PI * r, h); g.translate(0, h / 2, 0); }
  else if (s.profile === 'dome') { g = meterUV(new THREE.SphereGeometry(r, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), 2 * Math.PI * r, (Math.PI * r) / 2); g.scale(1, h / r, 1); }
  else if (s.profile === 'sphere') { g = meterUV(new THREE.SphereGeometry(r, 48, 24), 2 * Math.PI * r, Math.PI * r); g.scale(1, h / 2 / r, 1); g.translate(0, h / 2, 0); }
  else { g = meterUV(new THREE.CylinderGeometry(r, r, h, 64), 2 * Math.PI * r, h); g.translate(0, h / 2, 0); }
  g.translate(s.x, 0, s.y);
  return g;
}

/** Terreno: superfície da grade (normais suaves) + laterais até a base + fundo. */
function terrainGeometry(s: Shape) {
  const t = s.terrain!, base = Math.max(0.01, s.height), W = t.nx + 1;
  const wp = (i: number, j: number) => toWorld(s, gridPoint(t, i, j)), hy = (i: number, j: number) => base + t.h[j * W + i];
  const pos: number[] = [], uv: number[] = [], vcol: number[] = [], index: number[] = [];
  // cor por vértice: a textura do terreno é neutra e a cor vem daqui (base misturada com a pintura)
  const lin = (hex: string) => new THREE.Color(hex), base3 = lin(s.color), layers = PAINT_LAYERS.map(l => (l.color ? lin(l.color) : base3));
  const K = 1.3, tmp = new THREE.Color();
  for (let j = 0; j <= t.ny; j++) for (let i = 0; i <= t.nx; i++) {
    const p = wp(i, j); pos.push(p.x, hy(i, j), p.y); uv.push(p.x, p.y);
    const { layer, w } = vertexPaint(t, j * W + i);
    tmp.copy(base3).lerp(layers[layer] ?? base3, w); vcol.push(tmp.r * K, tmp.g * K, tmp.b * K);
  }
  for (let j = 0; j < t.ny; j++) for (let i = 0; i < t.nx; i++) {
    const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
    index.push(a, c, b, b, c, d);
  }
  const top = new THREE.BufferGeometry();
  top.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  top.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  top.setAttribute('color', new THREE.Float32BufferAttribute(vcol, 3));
  top.setIndex(index);
  // garante topo virado para cima mesmo se a forma foi espelhada
  top.computeVertexNormals();
  if ((top.getAttribute('normal') as THREE.BufferAttribute).getY(0) < 0) { index.reverse(); top.setIndex(index); top.computeVertexNormals(); }
  // laterais e fundo
  const sp: number[] = [], su: number[] = [];
  const c0 = toWorld(s, v(0, 0));
  const quad = (p: Vec2, q: Vec2, hp: number, hq: number, u0: number, u1: number) => {
    let A = [p.x, 0, p.y], B = [q.x, 0, q.y], C = [q.x, hq, q.y], D = [p.x, hp, p.y], ua = [u0, 0], ub = [u1, 0], uc = [u1, hq], ud = [u0, hp];
    const e = [B[0] - A[0], B[2] - A[2]], n = [e[1], -e[0]], m = [(p.x + q.x) / 2 - c0.x, (p.y + q.y) / 2 - c0.y];
    if (n[0] * m[0] + n[1] * m[1] < 0) { [A, B, C, D] = [B, A, D, C]; [ua, ub, uc, ud] = [ub, ua, ud, uc]; }
    sp.push(...A, ...B, ...C, ...A, ...C, ...D); su.push(...ua, ...ub, ...uc, ...ua, ...uc, ...ud);
  };
  const edge = (pts: [number, number][]) => {
    let u = 0;
    for (let k = 0; k < pts.length - 1; k++) {
      const [i0, j0] = pts[k], [i1, j1] = pts[k + 1], p = wp(i0, j0), q = wp(i1, j1), L = Math.hypot(q.x - p.x, q.y - p.y);
      quad(p, q, hy(i0, j0), hy(i1, j1), u, u + L); u += L;
    }
  };
  const row = (j: number) => Array.from({ length: t.nx + 1 }, (_, i) => [i, j] as [number, number]);
  const col = (i: number) => Array.from({ length: t.ny + 1 }, (_, j) => [i, j] as [number, number]);
  edge(row(0)); edge(row(t.ny)); edge(col(0)); edge(col(t.nx));
  const sides = new THREE.BufferGeometry();
  sides.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  sides.setAttribute('uv', new THREE.Float32BufferAttribute(su, 2));
  sides.computeVertexNormals();
  const soil = new THREE.Color('#5c4632'), soilCol = (n: number) => new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [soil.r * K, soil.g * K, soil.b * K]).flat(), 3);
  sides.setAttribute('color', soilCol(sp.length / 3));
  const bottom = new THREE.BufferGeometry(), [a, b, c, d] = [wp(0, 0), wp(t.nx, 0), wp(t.nx, t.ny), wp(0, t.ny)];
  const bp = [a, b, c, a, c, d].flatMap(p => [p.x, 0, p.y]);
  bottom.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
  bottom.setAttribute('uv', new THREE.Float32BufferAttribute([a, b, c, a, c, d].flatMap(p => [p.x, p.y]), 2));
  bottom.computeVertexNormals();
  bottom.setAttribute('color', soilCol(6));
  if ((bottom.getAttribute('normal') as THREE.BufferAttribute).getY(0) > 0) { const arr = bottom.getAttribute('position').array as Float32Array; const tmp = arr.slice(3, 6); arr.set(arr.slice(6, 9), 3); arr.set(tmp, 6); const t2 = arr.slice(12, 15); arr.set(arr.slice(15, 18), 12); arr.set(t2, 15); bottom.computeVertexNormals(); }
  return mergeGeometries([top.toNonIndexed(), sides, bottom], false)!;
}

function baseGeometry(s: Shape): THREE.BufferGeometry {
  if (s.terrain) return terrainGeometry(s);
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
    return roundSolid(s, h);
  }
  const pts = outline(s, 24);
  if (s.closed && Math.abs(signedArea(pts)) > 1e-4) {
    if (s.mode === 'solid') {
      if (s.profile === 'stairs') return stairs(pts, s, h);
      if (s.profile === 'ramp') return ramp(pts, s, h);
      if (s.profile === 'roof') return roof(pts, s, h);
      if (s.profile === 'hip') return hip(pts, h) ?? roof(pts, s, h);
      if (s.profile === 'cone') return pyramid(pts, h);
      return extrude(toShape(pts), h);
    }
    const outer = toShape(offsetClosed(pts, s.thickness / 2));
    outer.holes.push(new THREE.Path(offsetClosed(pts, -s.thickness / 2).map(p => new THREE.Vector2(p.x, -p.y))));
    return extrude(outer, h);
  }
  return extrude(toShape(offsetPolyline(pts, Math.max(0.02, s.thickness))), h);
}

/** Caixa de corte de uma abertura, no lugar certo da parede. */
export function openingFrame(s: Shape, o: Opening) {
  const pl = openingPlacement(s, o);
  if (!pl) return null;
  const top = Math.min(o.sill + o.height, s.height - 0.02), bottom = Math.min(o.sill, top - 0.05);
  return { pos: pl.pos, angle: -Math.atan2(pl.tangent.y, pl.tangent.x), bottom, top, width: o.width };
}

const evaluator = new Evaluator();
evaluator.useGroups = false;
evaluator.attributes = ['position', 'uv', 'normal'];

function cutOpenings(g: THREE.BufferGeometry, s: Shape) {
  let brush = new Brush(g.index ? g.toNonIndexed() : g);
  brush.updateMatrixWorld();
  for (const o of s.openings) {
    const f = openingFrame(s, o); if (!f || f.top <= f.bottom) continue;
    const box = new THREE.BoxGeometry(f.width, f.top - f.bottom, s.thickness + 0.4);
    // uv em metros para manter a escala da textura nas faces internas do vão
    const cut = new Brush(box);
    cut.position.set(f.pos.x, (f.top + f.bottom) / 2, f.pos.y); cut.rotation.y = f.angle; cut.updateMatrixWorld();
    brush = evaluator.evaluate(brush, cut, SUBTRACTION);
  }
  return brush.geometry;
}

// ---- cache: geometria só é refeita quando a forma muda de verdade ----
const cache = new Map<string, { geo: THREE.BufferGeometry; edges: THREE.BufferGeometry }>();
const geoKey = (s: Shape) => JSON.stringify([s.kind, s.closed, s.points, s.ctrl, s.radius, s.x, s.y, s.rotation, s.scale, s.thickness, s.height, s.mode, s.openings, s.profile, s.steps, s.dir, s.terrain]);

/**
 * O corte booleano às vezes devolve triângulos com a ordem dos vértices invertida em relação à normal.
 * Isso escurece triângulos soltos e desenha diagonais nas arestas: aqui a ordem passa a concordar com a normal.
 */
function fixWinding(geo: THREE.BufferGeometry) {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.getAttribute('position') as THREE.BufferAttribute, n = g.getAttribute('normal') as THREE.BufferAttribute | undefined;
  if (!n) { g.computeVertexNormals(); return g; }
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Vector3(), t = new THREE.Vector3();
  const swap = (attr: THREE.BufferAttribute, i: number) => {
    for (let k = 0; k < attr.itemSize; k++) { const x = attr.getComponent(i + 1, k); attr.setComponent(i + 1, k, attr.getComponent(i + 2, k)); attr.setComponent(i + 2, k, x); }
  };
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    t.subVectors(b, a).cross(m.subVectors(c, a));
    m.fromBufferAttribute(n, i).add(c.fromBufferAttribute(n, i + 1)).add(b.fromBufferAttribute(n, i + 2));
    if (t.dot(m) < 0) for (const name of Object.keys(g.attributes)) swap(g.getAttribute(name) as THREE.BufferAttribute, i);
  }
  p.needsUpdate = true;
  g.computeVertexNormals(); // não indexada: normal plana por triângulo, coerente com a ordem corrigida
  return g;
}

/**
 * Formas sem vãos e que não são terreno são montadas na origem, sem giro: a vista 3D aplica
 * posição e giro no objeto. Assim cópias iguais (árvores, móveis repetidos) dividem a mesma geometria.
 */
export const canonical = (s: Shape) => !s.terrain && !s.openings.length;

/** Posição e giro do objeto 3D de uma forma montada na origem (ver `canonical`). */
export function placeMesh(m: THREE.Object3D, s: Shape) {
  if (!canonical(s)) return;
  m.position.x = s.x; m.position.z = s.y; m.rotation.y = (-s.rotation * Math.PI) / 180;
}

export function buildGeometry(s: Shape) {
  if (canonical(s) && (s.x || s.y || s.rotation)) s = { ...s, x: 0, y: 0, rotation: 0 };
  const key = geoKey(s);
  let e = cache.get(key);
  if (e) { cache.delete(key); cache.set(key, e); return e; }
  const whole = baseGeometry(s);
  let geo = whole;
  if (isWall(s) && s.openings.length) { try { geo = fixWinding(cutOpenings(whole, s)); } catch { /* mantém a parede inteira se o corte falhar */ } }
  // terreno: sem linhas de aresta (o relevo viraria um emaranhado de linhas)
  // arestas da parede inteira: o corte deixa costuras em "T" que viram linhas soltas; os vãos já têm moldura
  e = { geo, edges: s.terrain ? new THREE.BufferGeometry() : new THREE.EdgesGeometry(whole, 25) };
  cache.set(key, e);
  if (cache.size > 3000) { const [k, old] = cache.entries().next().value!; cache.delete(k); old.geo.dispose(); old.edges.dispose(); }
  return e;
}

/** Centro do topo (para a alça de altura), considerando o perfil. */
export const topCenter = (s: Shape) => (s.kind === 'circle' ? v(s.x, s.y) : centroid(outline(s, 8)));
