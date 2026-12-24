/**
 * Detecta cômodos numa planta de paredes: junta todas as paredes do andar num grafo
 * (cortando onde se cruzam ou encostam em "T"), tira as pontas soltas e acha as faces fechadas.
 * Cada face interna é um cômodo (contorno pelo eixo das paredes).
 */
import { type Vec2, v, signedArea, dist } from './geometry';
import { type Shape, outline } from './scene';

const TOL = 0.06; // m: pontas a menos disso de outra parede contam como encostadas

interface Seg { a: Vec2; b: Vec2; t: number }

/** Parâmetro do ponto mais próximo de p no segmento ab (0..1) e a distância. */
function project(p: Vec2, a: Vec2, b: Vec2) {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return { t, d: Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y) };
}

function cross(a: Seg, b: Seg): [number, number] | null {
  const r = v(a.b.x - a.a.x, a.b.y - a.a.y), s = v(b.b.x - b.a.x, b.b.y - b.a.y), den = r.x * s.y - r.y * s.x;
  if (Math.abs(den) < 1e-9) return null;
  const qp = v(b.a.x - a.a.x, b.a.y - a.a.y), t = (qp.x * s.y - qp.y * s.x) / den, u = (qp.x * r.y - qp.y * r.x) / den;
  return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6 ? [t, u] : null;
}

export interface RoomFace { points: Vec2[]; area: number; thickness: number }

export function detectRooms(walls: Shape[], minArea = 1): RoomFace[] {
  const segs: Seg[] = [];
  for (const s of walls) {
    const o = outline(s, 12), n = s.closed ? o.length : o.length - 1;
    for (let i = 0; i < n; i++) { const a = o[i], b = o[(i + 1) % o.length]; if (dist(a, b) > 1e-4) segs.push({ a, b, t: s.thickness }); }
  }
  // pontos de corte de cada segmento: cruzamentos e pontas que encostam no meio de outro (T)
  const cuts = segs.map(() => [0, 1]);
  segs.forEach((A, i) => segs.forEach((B, j) => {
    if (j <= i) return;
    const x = cross(A, B); if (x) { cuts[i].push(x[0]); cuts[j].push(x[1]); }
    for (const p of [B.a, B.b]) { const q = project(p, A.a, A.b); if (q.d < TOL && q.t > 1e-3 && q.t < 1 - 1e-3) cuts[i].push(q.t); }
    for (const p of [A.a, A.b]) { const q = project(p, B.a, B.b); if (q.d < TOL && q.t > 1e-3 && q.t < 1 - 1e-3) cuts[j].push(q.t); }
  }));
  // vértices (fundidos por proximidade) e arestas
  const nodes: Vec2[] = [], node = (p: Vec2) => {
    let k = nodes.findIndex(q => dist(p, q) < TOL);
    if (k < 0) { k = nodes.length; nodes.push(p); }
    return k;
  };
  const edges = new Map<string, { u: number; w: number; t: number }>();
  segs.forEach((s, i) => {
    const ts = [...new Set(cuts[i].map(t => Math.round(t * 1e6) / 1e6))].sort((x, y) => x - y);
    for (let k = 0; k < ts.length - 1; k++) {
      const p = v(s.a.x + (s.b.x - s.a.x) * ts[k], s.a.y + (s.b.y - s.a.y) * ts[k]);
      const q = v(s.a.x + (s.b.x - s.a.x) * ts[k + 1], s.a.y + (s.b.y - s.a.y) * ts[k + 1]);
      const u = node(p), w = node(q);
      if (u !== w) edges.set(u < w ? `${u}-${w}` : `${w}-${u}`, { u, w, t: s.t });
    }
  });
  // adjacência; tira pontas soltas (paredes que não fecham nada)
  const adj = nodes.map(() => new Set<number>());
  for (const e of edges.values()) { adj[e.u].add(e.w); adj[e.w].add(e.u); }
  for (let changed = true; changed;) {
    changed = false;
    adj.forEach((nb, i) => { if (nb.size === 1) { const [j] = nb; nb.clear(); adj[j].delete(i); changed = true; } });
  }
  const order = adj.map((nb, i) => [...nb].sort((a, b) => Math.atan2(nodes[a].y - nodes[i].y, nodes[a].x - nodes[i].x) - Math.atan2(nodes[b].y - nodes[i].y, nodes[b].x - nodes[i].x)));
  // percorre as faces: em cada vértice, vira para a aresta seguinte no sentido horário
  const seen = new Set<string>(), faces: RoomFace[] = [];
  const thick = (u: number, w: number) => (edges.get(u < w ? `${u}-${w}` : `${w}-${u}`)?.t ?? 0.15);
  for (let i = 0; i < nodes.length; i++) for (const j of order[i]) {
    if (seen.has(`${i}>${j}`)) continue;
    const loop: number[] = []; let u = i, w = j, guard = 0;
    while (!seen.has(`${u}>${w}`) && guard++ < 10000) {
      seen.add(`${u}>${w}`); loop.push(u);
      const o = order[w], k = o.indexOf(u), nx = o[(k - 1 + o.length) % o.length];
      u = w; w = nx;
    }
    const pts = loop.map(k => nodes[k]), A = signedArea(pts);
    if (A > minArea) { // faces internas giram no sentido positivo; a face de fora fica negativa
      let t = 0; loop.forEach((k, m) => (t += thick(k, loop[(m + 1) % loop.length])));
      faces.push({ points: pts, area: A, thickness: t / loop.length });
    }
  }
  return faces;
}
