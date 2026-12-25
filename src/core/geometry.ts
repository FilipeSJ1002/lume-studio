/** Geometria 2D pura: sem DOM, sem Three.js. Usada pelo editor, pelo 3D e pela API. */
export interface Vec2 { x: number; y: number }

export const v = (x: number, y: number): Vec2 => ({ x, y });
export const add = (a: Vec2, b: Vec2) => v(a.x + b.x, a.y + b.y);
export const sub = (a: Vec2, b: Vec2) => v(a.x - b.x, a.y - b.y);
export const mul = (a: Vec2, k: number) => v(a.x * k, a.y * k);
export const len = (a: Vec2) => Math.hypot(a.x, a.y);
export const dist = (a: Vec2, b: Vec2) => len(sub(a, b));
export const lerp = (a: Vec2, b: Vec2, t: number) => v(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);

export function segDist(p: Vec2, a: Vec2, b: Vec2): number {
  const ab = sub(b, a);
  const l2 = ab.x * ab.x + ab.y * ab.y || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / l2));
  return dist(p, add(a, mul(ab, t)));
}

/** Simplificação Ramer–Douglas–Peucker. */
export function rdp(pts: Vec2[], eps: number): Vec2[] {
  if (pts.length < 3) return pts.slice();
  let md = 0, idx = 0;
  const a = pts[0], b = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) {
    const d = segDist(pts[i], a, b);
    if (d > md) { md = d; idx = i; }
  }
  if (md > eps) return rdp(pts.slice(0, idx + 1), eps).slice(0, -1).concat(rdp(pts.slice(idx), eps));
  return [a, b];
}

export const pathLen = (p: Vec2[]) => p.reduce((s, q, i) => (i ? s + dist(q, p[i - 1]) : 0), 0);
export const centroid = (p: Vec2[]) => mul(p.reduce((s, q) => add(s, q), v(0, 0)), 1 / p.length);

export function intersect(p1: Vec2, d1: Vec2, p2: Vec2, d2: Vec2): Vec2 | null {
  const den = d1.x * d2.y - d1.y * d2.x;
  if (Math.abs(den) < 1e-6) return null;
  const t = ((p2.x - p1.x) * d2.y - (p2.y - p1.y) * d2.x) / den;
  return add(p1, mul(d1, t));
}

export function pointInPoly(p: Vec2, poly: Vec2[]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

/** Ponto numa curva quadrática (a → b, controle c). */
export const quad = (a: Vec2, c: Vec2, b: Vec2, t: number) =>
  v((1 - t) ** 2 * a.x + 2 * (1 - t) * t * c.x + t * t * b.x, (1 - t) ** 2 * a.y + 2 * (1 - t) * t * c.y + t * t * b.y);

export const snapTo = (p: Vec2, step: number) => v(Math.round(p.x / step) * step, Math.round(p.y / step) * step);

/** Área com sinal (positiva = anti-horário). */
export const signedArea = (p: Vec2[]) =>
  p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a.x * b.y - b.x * a.y; }, 0) / 2;

/** Contorno de uma polilinha com espessura (para paredes). Retorna polígono fechado. */
export function offsetPolyline(pts: Vec2[], width: number): Vec2[] {
  const h = width / 2, n = pts.length;
  const left: Vec2[] = [], right: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(n - 1, i + 1)];
    let dIn = sub(pts[i], prev), dOut = sub(next, pts[i]);
    if (len(dIn) < 1e-9) dIn = dOut;
    if (len(dOut) < 1e-9) dOut = dIn;
    const n1 = norm(v(-dIn.y, dIn.x)), n2 = norm(v(-dOut.y, dOut.x));
    let m = norm(add(n1, n2));
    const cos = m.x * n1.x + m.y * n1.y;
    const k = Math.min(h / Math.max(cos, 0.25), h * 4); // limite do canto (miter)
    if (len(m) < 1e-9) m = n1;
    left.push(add(pts[i], mul(m, k)));
    right.push(sub(pts[i], mul(m, k)));
  }
  return left.concat(right.reverse());
}
export const norm = (a: Vec2) => { const l = len(a) || 1; return v(a.x / l, a.y / l); };

/** Desloca um polígono fechado para fora (d>0) ou para dentro (d<0), independente do sentido. */
export function offsetClosed(pts: Vec2[], d: number): Vec2[] {
  const n = pts.length, sign = signedArea(pts) > 0 ? -1 : 1;
  return pts.map((p, i) => {
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    const n1 = norm(v(-(p.y - a.y), p.x - a.x)), n2 = norm(v(-(b.y - p.y), b.x - p.x));
    const m = norm(add(n1, n2)), cos = Math.max(m.x * n1.x + m.y * n1.y, 0.25);
    return add(p, mul(m, (sign * d) / cos));
  });
}

/** Recorta um polígono pelo semiplano dot(p, n) >= c (Sutherland–Hodgman). */
export function clipHalfPlane(pts: Vec2[], n: Vec2, c: number): Vec2[] {
  const out: Vec2[] = [], side = (p: Vec2) => p.x * n.x + p.y * n.y - c;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], sa = side(a), sb = side(b);
    if (sa >= 0) out.push(a);
    if ((sa >= 0) !== (sb >= 0)) out.push(lerp(a, b, sa / (sa - sb)));
  }
  return out;
}


/**
 * Panos de um telhado de quatro águas sobre um contorno convexo: cada beirada fica com a parte
 * do contorno mais perto dela (é onde a água daquela beirada escorre). `d` dá a distância até a beirada
 * (a altura do pano é proporcional a ela). Devolve null se o contorno não for convexo.
 */
export function hipFaces(pts: Vec2[]): { face: Vec2[]; n: Vec2; a: Vec2; t: Vec2 }[] | null {
  const m = pts.length; if (m < 3) return null;
  const ccw = signedArea(pts) > 0;
  let sign = 0;
  for (let i = 0; i < m; i++) {
    const a = pts[i], b = pts[(i + 1) % m], c = pts[(i + 2) % m];
    const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cr) < 1e-9) continue;
    if (sign && Math.sign(cr) !== sign) return null;
    sign = Math.sign(cr);
  }
  const edges = pts.map((a, i) => {
    const b = pts[(i + 1) % m], L = Math.hypot(b.x - a.x, b.y - a.y) || 1, t = v((b.x - a.x) / L, (b.y - a.y) / L);
    return { a, t, n: ccw ? v(-t.y, t.x) : v(t.y, -t.x), L };
  }).filter(e => e.L > 1e-6);
  return edges.map((e, i) => {
    let face = pts;
    edges.forEach((f, j) => {
      if (i === j) return;
      const dn = v(f.n.x - e.n.x, f.n.y - e.n.y);
      if (Math.hypot(dn.x, dn.y) < 1e-9) return;
      face = clipHalfPlane(face, dn, f.n.x * f.a.x + f.n.y * f.a.y - (e.n.x * e.a.x + e.n.y * e.a.y));
    });
    return { face, n: e.n, a: e.a, t: e.t };
  }).filter(f => f.face.length >= 3 && Math.abs(signedArea(f.face)) > 1e-6);
}
/** Altura da cumeeira de um telhado de quatro águas: a maior distância até uma beirada. */
export function hipDepth(pts: Vec2[]): number {
  const f = hipFaces(pts); if (!f) return 0;
  return Math.max(...f.flatMap(x => x.face.map(q => x.n.x * (q.x - x.a.x) + x.n.y * (q.y - x.a.y))));
}

/** Menor retângulo que contém o contorno, girado na direção de um dos lados (largura ≤ comprimento). */
export function orientedBox(pts: Vec2[]): { w: number; l: number; area: number; angle: number } {
  let best = { w: 0, l: 0, area: Infinity, angle: 0 };
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b.x - a.x, b.y - a.y); if (L < 1e-6) continue;
    const u = v((b.x - a.x) / L, (b.y - a.y) / L), us = pts.map(p => p.x * u.x + p.y * u.y), ns = pts.map(p => -p.x * u.y + p.y * u.x);
    const e1 = Math.max(...us) - Math.min(...us), e2 = Math.max(...ns) - Math.min(...ns);
    if (e1 * e2 < best.area - 1e-9) best = { w: Math.min(e1, e2), l: Math.max(e1, e2), area: e1 * e2, angle: Math.atan2(u.y, u.x) };
  }
  return best;
}

/** Casca convexa (sentido anti-horário). */
export function convexHull(pts: Vec2[]): Vec2[] {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const cross = (o: Vec2, a: Vec2, b: Vec2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lo: Vec2[] = [], hi: Vec2[] = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of [...p].reverse()) { while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  return [...lo.slice(0, -1), ...hi.slice(0, -1)];
}
