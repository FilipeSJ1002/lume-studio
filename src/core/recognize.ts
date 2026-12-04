import { type Vec2, v, add, sub, mul, dist, rdp, pathLen, centroid, intersect, snapTo } from './geometry';

export interface RecognizeOptions {
  smart: boolean;          // corrigir retas/ângulos
  snap: boolean;           // encaixar na grade
  gridStep: number;        // passo do encaixe
  angleStep: number;       // graus (45 = 0/45/90...)
  angleTolerance: number;  // graus
  weldTargets: Vec2[];     // vértices existentes onde "grudar"
  weldRadius: number;
}

export const defaultRecognizeOptions: RecognizeOptions = {
  smart: true, snap: true, gridStep: 0.5, angleStep: 45, angleTolerance: 12, weldTargets: [], weldRadius: 0.35,
};

export type Recognized =
  | { kind: 'poly'; points: Vec2[]; closed: boolean }
  | { kind: 'circle'; center: Vec2; radius: number };

interface Line { p: Vec2; d: Vec2; ang: number }

/** Transforma um traço à mão livre em uma forma limpa. */
export function recognize(raw: Vec2[], opt: Partial<RecognizeOptions> = {}): Recognized | null {
  const o = { ...defaultRecognizeOptions, ...opt };
  const pts = raw.filter((p, i) => i === 0 || dist(p, raw[i - 1]) > 0.02);
  if (pts.length < 2) return null;
  const L = pathLen(pts);
  if (L < 0.2) return null;
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const diag = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const closed = dist(pts[0], pts[pts.length - 1]) < Math.max(0.5, L * 0.12) && L > diag * 1.6;
  const snap = (p: Vec2) => (o.snap ? snapTo(p, o.gridStep) : p);

  if (!o.smart) return { kind: 'poly', points: rdp(pts, 0.05), closed };

  if (closed) {
    const c = centroid(pts), rs = pts.map(p => dist(p, c)), mr = rs.reduce((a, b) => a + b) / rs.length;
    const sd = Math.sqrt(rs.reduce((a, r) => a + (r - mr) ** 2, 0) / rs.length);
    if (sd / mr < 0.13 && rdp(pts, Math.max(0.15, diag * 0.06)).length > 6) {
      const r = o.snap ? Math.max(o.gridStep, Math.round(mr / o.gridStep) * o.gridStep) : mr;
      return { kind: 'circle', center: snap(c), radius: r };
    }
  }

  let vs = rdp(pts, Math.max(0.15, diag * 0.045));
  if (closed) { vs = vs.slice(0, -1); if (vs.length < 3) return null; }
  const n = vs.length, segs = closed ? n : n - 1;
  const lines: Line[] = [];
  for (let i = 0; i < segs; i++) {
    const a = vs[i], b = vs[(i + 1) % n];
    let ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    const s = Math.round(ang / o.angleStep) * o.angleStep;
    if (Math.abs(ang - s) < o.angleTolerance) ang = s;
    const r = (ang * Math.PI) / 180;
    lines.push({ p: mul(add(a, b), 0.5), d: v(Math.cos(r), Math.sin(r)), ang: ((ang % 180) + 180) % 180 });
  }
  const sameLine = (a: Line, b: Line) => {
    const t = sub(b.p, a.p);
    return Math.abs(a.ang - b.ang) < 0.01 && Math.abs(t.x * a.d.y - t.y * a.d.x) < 0.3;
  };
  for (let i = lines.length - 1; i > 0; i--) if (sameLine(lines[i], lines[i - 1])) lines.splice(i, 1);
  if (closed && lines.length > 2 && sameLine(lines[0], lines[lines.length - 1])) lines.pop();

  let out: Vec2[] = [];
  if (closed) {
    if (lines.length < 3) return { kind: 'poly', points: vs, closed };
    for (let i = 0; i < lines.length; i++) {
      const A = lines[(i - 1 + lines.length) % lines.length], B = lines[i];
      out.push(intersect(A.p, A.d, B.p, B.d) ?? B.p);
    }
  } else {
    const proj = (p: Vec2, l: Line) => add(l.p, mul(l.d, (p.x - l.p.x) * l.d.x + (p.y - l.p.y) * l.d.y));
    out.push(proj(vs[0], lines[0]));
    for (let i = 1; i < lines.length; i++) {
      const A = lines[i - 1], B = lines[i];
      out.push(intersect(A.p, A.d, B.p, B.d) ?? B.p);
    }
    out.push(proj(vs[vs.length - 1], lines[lines.length - 1]));
  }
  const cen = centroid(vs);
  if (out.some(p => !isFinite(p.x) || dist(p, cen) > diag * 3)) out = vs;
  out = out.map(snap).map(p => weld(p, o.weldTargets, o.weldRadius));
  out = out.filter((p, i) => i === 0 || dist(p, out[i - 1]) > 0.01);
  if (closed && out.length > 2 && dist(out[0], out[out.length - 1]) < 0.01) out.pop();
  if (out.length < 2) return null;
  return { kind: 'poly', points: out, closed: closed && out.length > 2 };
}

function weld(p: Vec2, targets: Vec2[], r: number): Vec2 {
  let best: Vec2 | null = null, bd = r;
  for (const q of targets) { const d = dist(p, q); if (d < bd) { bd = d; best = q; } }
  return best ? v(best.x, best.y) : p;
}
