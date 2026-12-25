/** Editor 2D (vista de planta): desenhar, selecionar e editar pontos. Só lê o Store e envia comandos. */
import { ALONG_SETS, SCATTER_SETS } from '../core/tool-sets';
import { type Vec2, v, add, sub, mul, dist, segDist, pointInPoly, quad, snapTo, lerp, centroid, signedArea, orientedBox } from '../core/geometry';
import type { Store, PointRef } from '../core/store';
import { textureFor } from '../view3d/materials';
import { PointsDrag, ShapesDrag, marqueeSelect, nearestVertex } from './selection-ops';
import { SculptStroke, strokeMode } from './sculpt-ops';
import { gridPoint, PAINT_LAYERS } from '../core/terrain';
import {
  type Shape, type Opening, toLocal, levelOf, outline, isWall, openingPlacement, OPENING_DEFAULTS, worldPoints, segmentCount, ctrlWorld, segmentMid, segmentLength, toWorld, bounds, roomArea,
} from '../core/scene';

export type Tool = 'select' | 'pencil' | 'rect' | 'circle' | 'wall' | 'slab' | 'roof' | 'text' | 'path' | 'fence' | 'water' | 'nature' | 'style' | 'door' | 'window' | 'sculpt' | 'measure' | 'pan';
/** Ferramentas de clicar ponto a ponto (terminam com duplo clique, Enter ou botão direito). */
const LINE_TOOLS: readonly Tool[] = ['wall', 'slab', 'roof', 'path', 'fence'];
type Handle = { kind: 'vert' | 'mid' | 'radius'; i: number; p: Vec2 };
type Drag =
  | { type: 'pan'; sx: number; sy: number; vx: number; vy: number }
  | { type: 'shapes'; op: ShapesDrag }
  | { type: 'points'; op: PointsDrag; grab: PointRef }
  | { type: 'marquee'; a: Vec2; b: Vec2; additive: boolean }
  | { type: 'mid' | 'radius'; id: string; i: number }
  | { type: 'opening'; id: string }
  | { type: 'sculpt'; op: SculptStroke }
  | { type: 'rect' | 'circle'; a: Vec2; b: Vec2 }
  | { type: 'measure'; a: Vec2; b: Vec2 };

const ACCENT = '#3ddc84';

export class PlanEditor {
  tool: Tool = 'pencil';
  view = { x: 0, y: 0, z: 40 };
  onToast: (msg: string) => void = () => {};
  onCursor: (p: Vec2) => void = () => {};
  private ctx: CanvasRenderingContext2D;
  private stroke: Vec2[] | null = null;
  private wallPts: Vec2[] | null = null;
  /** Avisado quando o estado de uma ferramenta muda sem passar pela cena (ex.: estilo copiado). */
  onToolState: () => void = () => {};
  private waterStroke: Vec2[] | null = null;
  private natureStroke: { pts: Vec2[]; erase: boolean } | null = null;
  private drag: Drag | null = null;
  private hover: string | null = null;
  private hoverKey: string | null = null;
  private mouse: Vec2 = v(0, 0);
  private spaceDown = false;
  private raf = 0;
  /** Última medição da trena (fica na tela até a próxima). */
  tape: { a: Vec2; b: Vec2 } | null = null;
  /** Colocação de uma peça com contorno conhecido (ex.: escada): o próximo clique decide onde. */
  placing: { L: number; W: number; dir: number; label: string; onPlace: (p: Vec2) => void } | null = null;

  constructor(private canvas: HTMLCanvasElement, private store: Store) {
    this.ctx = canvas.getContext('2d')!;
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement!);
    store.subscribe(() => this.redraw());
    this.bind();
  }

  setTool(t: Tool) { this.tool = t; this.wallPts = null; if (t !== 'measure') this.tape = null; this.updateCursor(); this.redraw(); }

  // ---------- coordenadas ----------
  private get W() { return this.printSize?.w ?? this.canvas.clientWidth; }
  private get H() { return this.printSize?.h ?? this.canvas.clientHeight; }
  /** Exportando imagem: tamanho fixo, sem seleção nem ferramentas por cima. */
  private printSize: { w: number; h: number } | null = null;
  toScreen = (p: Vec2) => v((p.x - this.view.x) * this.view.z + this.W / 2, (p.y - this.view.y) * this.view.z + this.H / 2);
  toWorld = (sx: number, sy: number) => v((sx - this.W / 2) / this.view.z + this.view.x, (sy - this.H / 2) / this.view.z + this.view.y);
  private evWorld(e: MouseEvent) { const r = this.canvas.getBoundingClientRect(); return this.toWorld(e.clientX - r.left, e.clientY - r.top); }
  /** Ponto da planta sob o mouse (para soltar peças). */
  dropPoint(e: MouseEvent) { return this.snap(this.evWorld(e)); }
  /** Centro da área visível. */
  get center() { return this.snap(v(this.view.x, this.view.y)); }
  private snap = (p: Vec2) => (this.store.settings.snap ? snapTo(p, this.store.settings.gridStep) : p);

  resize() {
    const d = devicePixelRatio || 1;
    this.canvas.width = this.W * d; this.canvas.height = this.H * d;
    this.ctx.setTransform(d, 0, 0, d, 0, 0);
    this.draw();
  }

  fit() {
    const b = bounds(this.store.scene.shapes);
    if (!b) { this.view = { x: 0, y: 0, z: 40 }; return this.redraw(); }
    this.view.x = (b.minX + b.maxX) / 2; this.view.y = (b.minY + b.maxY) / 2;
    this.view.z = Math.min(200, Math.max(5, Math.min(this.W / (b.maxX - b.minX || 1), this.H / (b.maxY - b.minY || 1)) * 0.75));
    this.redraw();
  }

  // ---------- hit test ----------
  private hit(s: Shape, p: Vec2) {
    if (s.note) { const { w, h } = this.noteBox(s); return Math.abs(p.x - s.x) < w / 2 + 0.1 && Math.abs(p.y - s.y) < h / 2 + 0.1; }
    const tol = 0.25 + s.thickness / 2;
    if (s.kind === 'circle') return dist(p, v(s.x, s.y)) < s.radius * s.scale + tol;
    const w = outline(s), n = w.length;
    for (let i = 0; i < (s.closed ? n : n - 1); i++) if (segDist(p, w[i], w[(i + 1) % n]) < tol) return true;
    return s.closed && pointInPoly(p, w);
  }
  /** Ordem de desenho: o que é mais alto aparece por cima (copa sobre o tronco, tampo sobre as pernas). */
  private get ordered() { return [...this.store.scene.shapes].sort((a, b) => a.elevation + a.height - (b.elevation + b.height)); }
  private shapeAt(p: Vec2) { return this.ordered.reverse().find(s => this.store.editable2D(s) && this.hit(s, p)) ?? null; }
  private handles(s: Shape): Handle[] {
    if (s.terrain) return []; // terreno: relevo pela ferramenta Esculpir
    if (s.kind === 'circle') return [{ kind: 'radius', i: 0, p: toWorld(s, v(s.radius, 0)) }];
    const out: Handle[] = worldPoints(s).map((p, i) => ({ kind: 'vert' as const, i, p }));
    for (let i = 0; i < segmentCount(s); i++) out.push({ kind: 'mid', i, p: segmentMid(s, i) });
    return out;
  }
  /** Porta/janela sob o cursor (só em paredes editáveis). */
  private openingAt(p: Vec2) {
    for (const s of [...this.store.scene.shapes].reverse()) {
      if (!isWall(s) || !this.store.editable2D(s)) continue;
      for (const o of s.openings) {
        const pl = openingPlacement(s, o); if (!pl) continue;
        const d = sub(p, pl.pos), along = d.x * pl.tangent.x + d.y * pl.tangent.y, across = -d.x * pl.tangent.y + d.y * pl.tangent.x;
        if (Math.abs(along) <= o.width / 2 && Math.abs(across) <= s.thickness / 2 + 6 / this.view.z) return { s, o };
      }
    }
    return null;
  }
  /** Parede editável mais próxima do ponto (para inserir porta/janela). */
  private wallAt(p: Vec2) {
    return [...this.store.scene.shapes].reverse().find(s => isWall(s) && s.height >= 0.5 && this.store.editable2D(s) && this.hit(s, p)) ?? null;
  }

  /** Alça mais próxima entre todas as formas selecionadas. */
  private handleAtAny(p: Vec2) {
    let best: { h: Handle; s: Shape } | null = null, bd = 9 / this.view.z;
    for (const s of this.store.selectedShapes.filter(x => this.store.editable2D(x)))
      for (const h of this.handles(s)) { const d = dist(h.p, p) - (h.kind === 'vert' ? 1e-3 : 0); if (d < bd) { bd = d; best = { h, s }; } }
    return best;
  }
  /** Grade, ou vértice existente se estiver perto (para paredes conectarem). */
  private snapOrVertex(p: Vec2) { return nearestVertex(this.store, p, new Set(), 12 / this.view.z, s => this.store.editable2D(s))?.p ?? this.onWallLine(p) ?? this.snap(p); }

  /** Ponto mais próximo no eixo de uma parede (para a divisória nascer encostada, em "T"). */
  private onWallLine(p: Vec2): Vec2 | null {
    const tol = 10 / this.view.z; let best: Vec2 | null = null, bd = tol;
    for (const s of this.store.scene.shapes) {
      if (s.level !== this.store.activeLevel || !isWall(s) || s.terrain || !this.store.editable2D(s)) continue;
      const o = outline(s, 12), n = s.closed ? o.length : o.length - 1;
      for (let i = 0; i < n; i++) {
        const a = o[i], b = o[(i + 1) % o.length], ab = sub(b, a), l2 = ab.x * ab.x + ab.y * ab.y || 1;
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / l2)), q = add(a, mul(ab, t)), d = dist(p, q);
        if (d < bd) {
          bd = d; best = q;
          // com ímã: o ponto também cai na grade, deslizando ao longo da parede
          const g = this.snap(q), tg = Math.max(0, Math.min(1, ((g.x - a.x) * ab.x + (g.y - a.y) * ab.y) / l2)), qg = add(a, mul(ab, tg));
          if (dist(qg, q) < 0.5 * this.store.settings.gridStep + 1e-9 && dist(qg, p) < tol * 1.5) best = qg;
        }
      }
    }
    return best;
  }
  private handleAt(s: Shape, p: Vec2) {
    let best: Handle | null = null, bd = 9 / this.view.z;
    for (const h of this.handles(s)) { const d = dist(h.p, p); if (d < bd) { bd = d; best = h; } }
    return best;
  }

  // ---------- eventos ----------
  private bind() {
    const c = this.canvas, st = this.store;
    c.addEventListener('contextmenu', e => e.preventDefault());
    c.addEventListener('pointerdown', e => {
      c.setPointerCapture(e.pointerId);
      const p = this.evWorld(e), ctrl = e.ctrlKey || e.metaKey;
      const tool = this.spaceDown || e.button === 1 ? 'pan' : this.tool;
      if (e.button === 2 && LINE_TOOLS.includes(this.tool)) return this.finishWall();
      if (e.button === 2 && this.tool === 'style' && st.tools.style.from) { st.tools.style.from = null; this.onToast('Conta-gotas vazio: clique numa forma para copiar o estilo'); this.onToolState(); return this.redraw(); }
      if (e.button === 2) { if (this.placing) { this.placing = null; this.redraw(); } return; }
      if (this.placing && e.button === 0) { const pl = this.placing; this.placing = null; pl.onPlace(this.snap(p)); return this.redraw(); }
      if (tool === 'pan') { this.drag = { type: 'pan', sx: e.clientX, sy: e.clientY, vx: this.view.x, vy: this.view.y }; return; }
      if (tool === 'pencil') { this.stroke = [p]; return; }
      if (tool === 'text') {
        const hitNote = this.shapeAt(p);
        if (hitNote?.note) { st.select(hitNote.id); this.drag = { type: 'shapes', op: new ShapesDrag(st, [hitNote.id], this.snap(p)) }; return; }
        try { const [id] = st.exec({ cmd: 'label', at: [this.snap(p).x, this.snap(p).y], text: 'Texto', size: st.tools.text.size }); st.select(id); this.onToast('Escreva o texto no painel ao lado'); this.onToolState(); }
        catch (err) { this.onToast((err as Error).message); }
        return;
      }
      if (tool === 'water') { this.waterStroke = [p]; return this.redraw(); }
      if (tool === 'nature') { this.natureStroke = { pts: [p], erase: e.shiftKey }; return this.redraw(); }
      if (tool === 'style') {
        const s = this.shapeAt(p), o = st.tools.style;
        if (!s) return this.onToast(o.from ? 'Clique numa forma para pintar com o estilo copiado' : 'Clique numa forma para copiar o estilo dela');
        if (!o.from || e.altKey || !st.find(o.from)) { o.from = s.id; this.onToast(`Estilo copiado de "${s.name || 'forma'}" · clique nas formas para aplicar (Alt+clique copia outro)`); this.onToolState(); return this.redraw(); }
        try { st.exec({ cmd: 'copyStyle', from: o.from, ids: [s.id] }); this.onToast('Estilo aplicado'); } catch (err) { this.onToast((err as Error).message); }
        return;
      }
      if (LINE_TOOLS.includes(tool)) {
        const q = this.snapOrVertex(p);
        if (!this.wallPts) this.wallPts = [q];
        else if (dist(q, this.wallPts[0]) < 0.3 && this.wallPts.length > 2) return this.finishWall(true);
        else this.wallPts.push(q);
        return this.redraw();
      }
      if (tool === 'measure') { const a = this.snapOrVertex(p); this.tape = null; this.drag = { type: 'measure', a, b: a }; return; }
      if (tool === 'rect' || tool === 'circle') { const a = this.snap(p); this.drag = { type: tool, a, b: a }; return; }
      if (tool === 'sculpt') {
        const t = this.ordered.reverse().find(s => s.terrain && this.store.editable2D(s) && this.hit(s, p));
        if (!t) return this.onToast('Clique sobre um terreno (crie um no painel ao lado)');
        try { this.drag = { type: 'sculpt', op: new SculptStroke(st, t.id, strokeMode(st.brush, e), p) }; } catch (err) { this.onToast((err as Error).message); }
        return;
      }
      if (tool === 'door' || tool === 'window') {
        const w = this.wallAt(p);
        if (!w) return this.onToast('Clique sobre uma parede (linha ou forma no modo Paredes)');
        try { const [id] = st.exec({ cmd: 'addOpening', wall: w.id, kind: tool, at: [p.x, p.y] }); st.selectOpening(id); this.onToast(tool === 'door' ? 'Porta adicionada' : 'Janela adicionada'); }
        catch (err) { this.onToast((err as Error).message); }
        return;
      }

      // ---- selecionar ----
      const hh = this.handleAtAny(p);
      if (hh) {
        const { h, s } = hh;
        if (h.kind === 'vert') {
          const ref = { id: s.id, i: h.i };
          if (ctrl) { st.togglePoint(ref); return; }
          if (!st.isPointSelected(s.id, h.i)) st.select(st.selection, [ref]);
          this.drag = { type: 'points', op: new PointsDrag(st, ref, st.points), grab: ref };
          return;
        }
        st.beginGesture(); this.drag = { type: h.kind, id: s.id, i: h.i };
        return;
      }
      const op = ctrl ? null : this.openingAt(p);
      if (op) { st.selectOpening(op.o.id); st.beginGesture(); this.drag = { type: 'opening', id: op.o.id }; return; }
      const s = this.shapeAt(p);
      if (s) {
        if (ctrl) { st.toggle(s.id); return; }
        if (!st.isSelected(s.id)) st.select(s.id);
        else if (st.points.length) st.select(st.selection, []);
        this.drag = { type: 'shapes', op: new ShapesDrag(st, [...st.selection], this.snap(p)) };
        return;
      }
      const r = this.canvas.getBoundingClientRect(), a = v(e.clientX - r.left, e.clientY - r.top);
      this.drag = { type: 'marquee', a, b: a, additive: ctrl };
    });
    c.addEventListener('pointermove', e => {
      const p = this.evWorld(e); this.mouse = p; this.onCursor(p);
      if (this.stroke) { this.stroke.push(p); return this.redraw(); }
      if (this.waterStroke) { const w = this.waterStroke; if (dist(w[w.length - 1], p) > 0.5) w.push(p); return this.redraw(); }
      if (this.natureStroke) { const n = this.natureStroke, l = n.pts[n.pts.length - 1]; if (dist(l, p) > 0.4) n.pts.push(p); return this.redraw(); }
      if (this.wallPts) return this.redraw();
      const d = this.drag;
      if (!d) {
        if (this.placing || ['door', 'window', 'sculpt', 'measure', 'nature', 'style', ...LINE_TOOLS].includes(this.tool)) return this.redraw();
        if (this.tool === 'select') {
          const hh = this.handleAtAny(p), s = this.shapeAt(p);
          c.style.cursor = hh ? (hh.h.kind === 'mid' ? 'grab' : 'move') : s ? 'pointer' : 'default';
          const hk = hh ? `${hh.s.id}:${hh.h.kind}:${hh.h.i}` : null;
          if (s?.id !== this.hover || hk !== this.hoverKey) { this.hover = s?.id ?? null; this.hoverKey = hk; this.redraw(); }
        }
        return;
      }
      try {
        switch (d.type) {
          case 'pan':
            this.view.x = d.vx - (e.clientX - d.sx) / this.view.z; this.view.y = d.vy - (e.clientY - d.sy) / this.view.z; return this.redraw();
          case 'shapes': return d.op.update(this.snap(p));
          case 'points': {
            let q = this.snap(p);
            const s = st.find(d.grab.id)!;
            if (e.shiftKey && s.points.length > 1) { // trava em 45° em relação ao vizinho
              const n = s.points.length, nb = toWorld(s, s.points[d.grab.i > 0 ? d.grab.i - 1 : s.closed ? n - 1 : 1]);
              const dd = sub(p, nb), a = Math.round(Math.atan2(dd.y, dd.x) / (Math.PI / 4)) * (Math.PI / 4), L = Math.hypot(dd.x, dd.y);
              q = add(nb, v(Math.cos(a) * L, Math.sin(a) * L));
            }
            d.op.update(q, e.altKey ? 0 : 12 / this.view.z);
            return this.redraw();
          }
          case 'mid': {
            const s = st.find(d.id)!, w = worldPoints(s), a = w[d.i], b = w[(d.i + 1) % w.length];
            const straight = segDist(p, a, b) < 5 / this.view.z;
            return void st.exec({ cmd: 'bend', id: d.id, segment: d.i, control: straight ? null : sub(mul(p, 2), mul(add(a, b), 0.5)) });
          }
          case 'radius': {
            const s = st.find(d.id)!; let r = dist(p, v(s.x, s.y));
            if (st.settings.snap) r = Math.max(st.settings.gridStep, Math.round(r / st.settings.gridStep) * st.settings.gridStep);
            return void st.exec({ cmd: 'setRadius', id: d.id, radius: r });
          }
          case 'opening': return void st.exec({ cmd: 'updateOpening', id: d.id, at: [p.x, p.y] });
          case 'sculpt': d.op.dab(p); return this.redraw();
          case 'marquee': { const r = c.getBoundingClientRect(); d.b = v(e.clientX - r.left, e.clientY - r.top); return this.redraw(); }
          case 'rect': case 'circle': d.b = this.snap(p); return this.redraw();
          case 'measure': d.b = this.tapeEnd(d.a, p, e.shiftKey); return this.redraw();
        }
      } catch (err) { this.onToast(String((err as Error).message)); }
    });
    c.addEventListener('pointerup', () => {
      if (this.waterStroke) {
        const w = this.waterStroke; this.waterStroke = null;
        let len = 0; for (let i = 1; i < w.length; i++) len += dist(w[i - 1], w[i]);
        if (len < 1.5) { this.onToast('Arraste para desenhar: volta fechada vira lago, traço aberto vira rio'); return this.redraw(); }
        // fecha um lago quando o traço volta perto de um ponto anterior (o começo ou onde a volta começou)
        const end = w[w.length - 1], thr = Math.max(1.5, len * 0.12);
        let from = -1, run = 0;
        for (let i = 0; i < w.length - 4; i++) { if (i) run += dist(w[i - 1], w[i]); if (len - run > thr * 3 && dist(w[i], end) < thr) { from = i; break; } }
        const closed = from >= 0, pts = simplify(closed ? w.slice(from, -1) : w, 0.35);
        try {
          const [id] = st.exec({ cmd: 'water', points: pts.map(p => [p.x, p.y] as [number, number]), closed, width: st.tools.water.width });
          st.select(id); this.onToast(closed ? 'Lago criado' : 'Rio criado');
        } catch (err) { this.onToast((err as Error).message); }
        return this.redraw();
      }
      if (this.natureStroke) {
        const n = this.natureStroke, o = st.tools.nature, set = SCATTER_SETS[o.set] ?? SCATTER_SETS[0]; this.natureStroke = null;
        const points = n.pts.map(p => [p.x, p.y] as [number, number]);
        try {
          if (n.erase) { st.exec({ cmd: 'erase', points, radius: o.radius, prefabs: [...new Set(set.prefabs)] }); this.onToast('Peças apagadas'); }
          else { st.exec({ cmd: 'brush', points, prefabs: set.prefabs, radius: o.radius, density: o.density, spacing: set.spacing, seed: Math.floor(Math.random() * 1e6) }); this.onToast(`${st.lastCreated.length ? new Set(st.scene.shapes.filter(s => st.lastCreated.includes(s.id)).map(s => s.group || s.id)).size : 0} peça(s) plantada(s)`); }
        } catch (err) { this.onToast((err as Error).message); }
        return this.redraw();
      }
      if (this.stroke) {
        const raw = this.stroke; this.stroke = null;
        const [id] = st.exec({ cmd: 'sketch', points: raw.map(p => [p.x, p.y]) });
        if (id) {
          const s = st.find(id)!;
          this.onToast(s.kind === 'circle' ? 'Círculo reconhecido' : s.closed ? `Forma fechada · ${s.points.length} lados` : `Linha · ${s.points.length - 1} segmento(s)`);
          st.select(id);
        } else this.redraw();
      }
      const d = this.drag; this.drag = null;
      if (!d) return;
      if (d.type === 'shapes') d.op.end();
      if (d.type === 'points') { const hit = d.op.snapHit; d.op.end(); if (hit) this.onToast('Pontos conectados'); }
      if (d.type === 'mid' || d.type === 'radius' || d.type === 'opening') st.endGesture();
      if (d.type === 'sculpt') d.op.end();
      if (d.type === 'measure' && dist(d.a, d.b) > 0.01) { this.tape = { a: d.a, b: d.b }; this.onToast(`Distância: ${dist(d.a, d.b).toFixed(2).replace('.', ',')} m`); }
      if (d.type === 'marquee') {
        if (Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y) < 4) { if (!d.additive) st.select(null); }
        else {
          const n = marqueeSelect(st, { x0: d.a.x, y0: d.a.y, x1: d.b.x, y1: d.b.y }, p => this.toScreen(p), d.additive, s => this.store.editable2D(s));
          if (n.shapes) this.onToast(`${n.shapes} forma(s) · ${n.points} ponto(s)`);
        }
      }
      if (d.type === 'rect' && Math.abs(d.b.x - d.a.x) > 0.05 && Math.abs(d.b.y - d.a.y) > 0.05) {
        const [id] = st.exec({ cmd: 'rect', x: Math.min(d.a.x, d.b.x), y: Math.min(d.a.y, d.b.y), w: Math.abs(d.b.x - d.a.x), h: Math.abs(d.b.y - d.a.y), height: 0.2 });
        st.select(id);
      }
      if (d.type === 'circle' && dist(d.a, d.b) > 0.1) {
        const [id] = st.exec({ cmd: 'add', shape: 'circle', center: [d.a.x, d.a.y], radius: dist(d.a, d.b), height: 0.2 });
        st.select(id);
      }
      this.redraw();
    });
    c.addEventListener('dblclick', e => {
      if (LINE_TOOLS.includes(this.tool)) return this.finishWall();
      const s = st.selected; if (this.tool !== 'select' || !s || s.kind !== 'poly') return;
      const p = this.evWorld(e), h = this.handleAt(s, p);
      try {
        if (h?.kind === 'vert') { st.exec({ cmd: 'removePoint', id: s.id, index: h.i }); return this.onToast('Ponto removido'); }
        if (h?.kind === 'mid' && s.ctrl[h.i]) { st.exec({ cmd: 'bend', id: s.id, segment: h.i, control: null }); return this.onToast('Curva desfeita (reta)'); }
        const w = worldPoints(s); let bi = -1, bd = 0.4 + s.thickness / 2;
        for (let i = 0; i < segmentCount(s); i++) {
          const a = w[i], b = w[(i + 1) % w.length], c2 = ctrlWorld(s, i);
          const dd = c2 ? Math.min(...Array.from({ length: 17 }, (_, k) => dist(p, quad(a, c2, b, k / 16)))) : segDist(p, a, b);
          if (dd < bd) { bd = dd; bi = i; }
        }
        if (bi >= 0) { st.exec({ cmd: 'insertPoint', id: s.id, after: bi, at: this.snap(p) }); this.onToast('Ponto adicionado'); }
      } catch (err) { this.onToast((err as Error).message); }
    });
    c.addEventListener('wheel', e => {
      e.preventDefault();
      const r = c.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, before = this.toWorld(sx, sy);
      this.view.z = Math.min(300, Math.max(5, this.view.z * Math.pow(1.0015, -e.deltaY)));
      const after = this.toWorld(sx, sy); this.view.x += before.x - after.x; this.view.y += before.y - after.y;
      this.redraw();
    }, { passive: false });
    addEventListener('keydown', e => {
      if (e.key === ' ' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) { this.spaceDown = true; this.canvas.style.cursor = 'grab'; }
      if (e.key === 'Enter' && this.wallPts) this.finishWall();
      if (e.key === 'Escape' && this.wallPts) { this.wallPts = null; this.redraw(); }
      if (e.key === 'Escape' && this.tape) { this.tape = null; this.redraw(); }
      if (e.key === 'Escape' && this.placing) { this.placing = null; this.redraw(); }
      if (e.key === 'Escape' && this.tool === 'style') { this.store.tools.style.from = null; this.redraw(); }
    });
    addEventListener('keyup', e => { if (e.key === ' ') { this.spaceDown = false; this.updateCursor(); } });
  }

  private finishWall(closed = false) {
    const pts = this.wallPts; this.wallPts = null;
    if (pts && pts.length >= 2) try {
      const points = pts.map(p => [p.x, p.y] as [number, number]), T = this.store.tools;
      if (this.tool === 'roof') {
        if (pts.length < 3) throw new Error('Clique pelo menos 3 pontos para fechar o telhado');
        const o = T.roof, [id] = this.store.exec({ cmd: 'roof', points, style: o.style, slope: o.slope, overhang: o.overhang });
        this.store.select(id); this.onToast('Telhado criado · troque o estilo e a altura no painel');
      } else if (this.tool === 'slab') {
        if (pts.length < 3) throw new Error('Clique pelo menos 3 pontos para fechar a laje');
        const o = T.slab, [id] = this.store.exec({ cmd: 'slab', points, height: o.height, ...(o.railing === 'auto' ? {} : { railing: o.railing === 'on' }) });
        this.store.select(id); this.onToast(this.store.scene.shapes.some(s => this.store.lastCreated.includes(s.id) && s.name === 'guarda-corpo') ? 'Varanda criada com guarda-corpo' : 'Laje criada');
      } else if (this.tool === 'path') {
        const [id] = this.store.exec({ cmd: 'path', points, closed, width: T.path.width, kind: T.path.kind });
        const s = id ? this.store.find(id) : null;
        if (s && !s.terrain) this.store.select(id);
        this.onToast(s?.terrain ? 'Caminho pintado no terreno' : 'Caminho criado');
      } else if (this.tool === 'fence') {
        const set = ALONG_SETS[T.fence.set] ?? ALONG_SETS[0];
        if (closed) points.push(points[0]);
        this.store.exec({ cmd: 'along', prefab: set.prefab, points, spacing: T.fence.gap, sides: set.sides });
        this.onToast(`${set.name}: ${new Set(this.store.scene.shapes.filter(s => this.store.lastCreated.includes(s.id)).map(s => s.group || s.id)).size} peça(s)`);
      } else {
        const [id] = this.store.exec({ cmd: 'wall', points, closed });
        this.store.select(id); this.onToast(closed ? 'Cômodo criado' : 'Parede criada');
      }
    } catch (err) { this.onToast((err as Error).message); }
    this.redraw();
  }

  private updateCursor() {
    this.canvas.style.cursor = this.tool === 'pan' ? 'grab' : this.tool === 'select' ? 'default' : 'crosshair';
  }

  // ---------- desenho ----------
  /**
   * Imagem PNG da planta do andar ativo, enquadrada, com escala gráfica e título.
   * pxPerM define a resolução (padrão: lado maior com ~2400 px).
   */
  exportPNG(title = 'Planta'): Promise<Blob> {
    const shapes = this.store.scene.shapes.filter(s => s.level === this.store.activeLevel);
    const b = bounds(shapes.length ? shapes : this.store.scene.shapes) ?? { minX: -5, minY: -5, maxX: 5, maxY: 5 };
    const m = 1.5, bw = b.maxX - b.minX + 2 * m, bh = b.maxY - b.minY + 2 * m;
    const z = Math.max(20, Math.min(200, 2400 / Math.max(bw, bh))), w = Math.round(bw * z), h = Math.round(bh * z) + 70;
    const off = document.createElement('canvas'); off.width = w; off.height = h;
    const saved = { canvas: this.canvas, ctx: this.ctx, view: { ...this.view } };
    try {
      this.canvas = off; this.ctx = off.getContext('2d')!; this.printSize = { w, h: h - 70 };
      this.view = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2, z };
      this.draw();
      // rodapé: título, escala gráfica e assinatura
      const ctx = this.ctx, y0 = h - 70;
      ctx.fillStyle = '#121517'; ctx.fillRect(0, y0, w, 70);
      ctx.fillStyle = '#eef2f0'; ctx.font = '600 28px Inter, system-ui, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      ctx.fillText(`${title} · ${this.store.level.name}`, 24, y0 + 35);
      let unit = 1; for (const u of [1, 2, 5, 10, 20, 50]) if (u * z <= w * 0.25) unit = u;
      const sx = w - 24 - unit * z * 2;
      for (let i = 0; i < 2; i++) { ctx.fillStyle = i ? '#eef2f0' : '#3ddc84'; ctx.fillRect(sx + i * unit * z, y0 + 30, unit * z, 8); }
      ctx.font = '18px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#c9d1cd';
      [0, unit, unit * 2].forEach((u, i) => ctx.fillText(`${u} m`, sx + i * unit * z, y0 + 52));
      ctx.textAlign = 'right'; ctx.fillStyle = '#6f7a75'; ctx.font = '16px Inter, system-ui, sans-serif'; ctx.fillText('Lume Studio', sx - 16, y0 + 35);
    } finally {
      this.canvas = saved.canvas; this.ctx = saved.ctx; this.view = saved.view; this.printSize = null; this.redraw();
    }
    return new Promise((res, rej) => off.toBlob(bl => (bl ? res(bl) : rej(new Error('falha ao gerar imagem'))), 'image/png'));
  }

  redraw() { cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(() => this.draw()); }

  draw() {
    const { ctx, W, H } = this;
    ctx.fillStyle = '#0d0f10'; ctx.fillRect(0, 0, W, H);
    if (this.store.settings.grid) this.drawGrid();
    // outros andares visíveis aparecem apagados (referência), o ativo por cima
    const sc = this.store.scene, act = this.store.activeLevel;
    ctx.globalAlpha = 0.22;
    const ord = this.ordered;
    for (const s of ord) if (s.level !== act && levelOf(sc, s).visible) this.drawShape(s, false, false);
    ctx.globalAlpha = 1;
    if (this.store.level.visible)
      for (const s of ord) if (s.level === act) this.drawShape(s, !this.printSize && this.store.isSelected(s.id), !this.printSize && s.id === this.hover);
    if (this.store.level.visible && this.store.settings.dims) for (const s of ord) if (s.level === act && isWall(s) && !s.terrain && s.height >= 1.8) this.drawDims(s); // só paredes de verdade (cerca, rua e meio-fio não)
    if (this.store.level.visible) for (const s of ord) if (s.level === act && s.room && s.closed) this.drawRoomLabel(s);
    if (this.printSize) return;
    const d = this.drag;
    if (d?.type === 'rect') this.drawGhost([d.a, v(d.b.x, d.a.y), d.b, v(d.a.x, d.b.y)], true, `${Math.abs(d.b.x - d.a.x).toFixed(2)} × ${Math.abs(d.b.y - d.a.y).toFixed(2)} m`);
    if (d?.type === 'circle') {
      const r = dist(d.a, d.b);
      this.drawGhost(Array.from({ length: 48 }, (_, i) => add(d.a, v(Math.cos(i / 48 * 6.283) * r, Math.sin(i / 48 * 6.283) * r))), true, `r ${r.toFixed(2)} m`);
    }
    if (this.waterStroke && this.waterStroke.length > 1) { // traço da água (fechar a volta vira lago)
      const w = this.waterStroke, closing = w.length > 4 && dist(w[0], this.mouse) < 1.5;
      ctx.strokeStyle = 'rgba(90,170,220,.35)'; ctx.lineWidth = closing ? 3 : Math.max(3, this.store.tools.water.width * this.view.z); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); w.forEach((p, i) => { const q = this.toScreen(p); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }); if (closing) ctx.closePath(); ctx.stroke(); ctx.lineCap = 'butt';
      if (closing) { ctx.fillStyle = 'rgba(90,170,220,.25)'; ctx.fill(); }
    }
    if (this.wallPts && this.tool === 'slab' && this.wallPts.length > 1) { // laje: área fechada
      ctx.fillStyle = 'rgba(61,220,132,.12)'; ctx.beginPath();
      [...this.wallPts, this.snapOrVertex(this.mouse)].forEach((p, i) => { const q = this.toScreen(p); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }); ctx.closePath(); ctx.fill();
    }
    if (this.wallPts && this.tool === 'path') { // faixa com a largura do caminho
      const pts = [...this.wallPts, this.snapOrVertex(this.mouse)];
      ctx.strokeStyle = 'rgba(61,220,132,.22)'; ctx.lineWidth = Math.max(2, this.store.tools.path.width * this.view.z); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath(); pts.forEach((p, i) => { const q = this.toScreen(p); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }); ctx.stroke(); ctx.lineCap = 'butt';
    }
    if (this.wallPts) {
      const q = this.snapOrVertex(this.mouse), pts = [...this.wallPts, q], last = this.wallPts[this.wallPts.length - 1];
      this.drawGhost(pts, false, `${dist(last, q).toFixed(2)} m`);
    }
    if (this.stroke && this.stroke.length > 1) {
      ctx.strokeStyle = 'rgba(61,220,132,.75)'; ctx.lineWidth = 2; ctx.beginPath();
      this.stroke.forEach((p, i) => { const q = this.toScreen(p); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); });
      ctx.stroke();
    }
    const tp = d?.type === 'measure' ? d : this.tool === 'measure' ? this.tape : null;
    if (tp && dist(tp.a, tp.b) > 0.01) this.drawTape(tp.a, tp.b);
    else if (this.tool === 'measure' && !d) { // ponto onde a trena vai começar
      const q = this.toScreen(this.snapOrVertex(this.mouse));
      ctx.strokeStyle = ACCENT; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(q.x, q.y, 5, 0, Math.PI * 2); ctx.stroke();
    }
    if (this.placing) { // contorno da peça seguindo o mouse, com seta no sentido de subida
      const pl = this.placing, c0 = this.snap(this.mouse), a = (pl.dir * Math.PI) / 180, u = v(Math.cos(a), Math.sin(a)), n = v(-u.y, u.x);
      const cr = (su: number, sn: number) => add(c0, add(mul(u, (su * pl.L) / 2), mul(n, (sn * pl.W) / 2)));
      this.drawGhost([cr(-1, -1), cr(1, -1), cr(1, 1), cr(-1, 1)], true, pl.label);
      const A = this.toScreen(add(c0, mul(u, -pl.L * 0.35))), B = this.toScreen(add(c0, mul(u, pl.L * 0.35)));
      ctx.strokeStyle = ACCENT; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y);
      const ang = Math.atan2(B.y - A.y, B.x - A.x);
      for (const s of [-1, 1]) ctx.lineTo(B.x - Math.cos(ang + s * 0.5) * 10, B.y - Math.sin(ang + s * 0.5) * 10), ctx.moveTo(B.x, B.y);
      ctx.stroke();
    }
    if (this.tool === 'nature') { // pincel: círculo e o traço em andamento
      const r = this.store.tools.nature.radius * this.view.z, n = this.natureStroke, er = n?.erase;
      ctx.strokeStyle = er ? '#ff6b6b' : ACCENT; ctx.lineWidth = 1.5;
      const q = this.toScreen(this.mouse); ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, Math.PI * 2); ctx.stroke();
      if (n && n.pts.length) {
        ctx.strokeStyle = er ? 'rgba(255,107,107,.18)' : 'rgba(61,220,132,.18)'; ctx.lineWidth = r * 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath(); n.pts.forEach((p, i) => { const s = this.toScreen(p); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); }); if (n.pts.length === 1) ctx.lineTo(q.x + 0.1, q.y); ctx.stroke(); ctx.lineCap = 'butt';
      }
    }
    if (this.tool === 'style') { // forma de onde o estilo foi copiado, e a que vai receber
      const from = this.store.tools.style.from ? this.store.find(this.store.tools.style.from) : null, h = this.shapeAt(this.mouse);
      if (from) { ctx.setLineDash([5, 4]); ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2; this.tracePath(from); ctx.stroke(); ctx.setLineDash([]); }
      if (h && h !== from) { ctx.strokeStyle = from ? from.color : ACCENT; ctx.lineWidth = 3; this.tracePath(h); ctx.stroke(); }
    }
    if (LINE_TOOLS.includes(this.tool) && !d) { // onde o próximo ponto vai cair (canto ou encosto em parede)
      const raw = this.snap(this.mouse), q = this.snapOrVertex(this.mouse);
      if (dist(raw, q) > 1e-6) { const sq = this.toScreen(q); ctx.strokeStyle = ACCENT; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sq.x, sq.y, 7, 0, Math.PI * 2); ctx.stroke(); }
    }
    if (this.tool === 'sculpt') { // círculo do pincel
      const q = this.toScreen(this.mouse), r = this.store.brush.radius * this.view.z;
      ctx.strokeStyle = ACCENT; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 0.35; ctx.beginPath(); ctx.arc(q.x, q.y, r / 2, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
    }
    if ((this.tool === 'door' || this.tool === 'window') && !d) {
      const w = this.wallAt(this.mouse);
      if (w) { const o = { id: '_', kind: this.tool, at: toLocal(w, this.mouse), ...OPENING_DEFAULTS[this.tool] }; this.drawOpening(w, o, false, true); }
    }
    if (this.tool === 'select') for (const s of this.store.selectedShapes) if (this.store.editable2D(s)) this.drawHandles(s);
    if (d?.type === 'points' && d.op.snapHit) {
      const q = this.toScreen(d.op.snapHit);
      ctx.strokeStyle = ACCENT; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q.x, q.y, 11, 0, Math.PI * 2); ctx.stroke();
      this.label(d.op.snapHit, 'conectar');
    }
    if (d?.type === 'marquee') {
      const x = Math.min(d.a.x, d.b.x), y = Math.min(d.a.y, d.b.y), w = Math.abs(d.b.x - d.a.x), h = Math.abs(d.b.y - d.a.y);
      ctx.fillStyle = 'rgba(61,220,132,.08)'; ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = ACCENT; ctx.lineWidth = 1; ctx.setLineDash([4, 3]); ctx.strokeRect(x + 0.5, y + 0.5, w, h); ctx.setLineDash([]);
    }
  }

  private drawGrid() {
    const { ctx, W, H } = this, z = this.view.z, tl = this.toWorld(0, 0), br = this.toWorld(W, H);
    let step = this.store.settings.gridStep * 2; while (step * z < 14) step *= 2;
    for (const [st, col] of [[step, '#161a1d'], [step * 5, '#20262a']] as const) {
      ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.beginPath();
      for (let x = Math.floor(tl.x / st) * st; x <= br.x; x += st) { const sx = Math.round(this.toScreen(v(x, 0)).x) + 0.5; ctx.moveTo(sx, 0); ctx.lineTo(sx, H); }
      for (let y = Math.floor(tl.y / st) * st; y <= br.y; y += st) { const sy = Math.round(this.toScreen(v(0, y)).y) + 0.5; ctx.moveTo(0, sy); ctx.lineTo(W, sy); }
      ctx.stroke();
    }
    const o = this.toScreen(v(0, 0));
    ctx.strokeStyle = 'rgba(61,220,132,.25)'; ctx.beginPath(); ctx.moveTo(o.x, 0); ctx.lineTo(o.x, H); ctx.moveTo(0, o.y); ctx.lineTo(W, o.y); ctx.stroke();
  }

  private tracePath(s: Shape) {
    const { ctx } = this; ctx.beginPath();
    if (s.kind === 'circle') { const c = this.toScreen(v(s.x, s.y)); ctx.arc(c.x, c.y, s.radius * s.scale * this.view.z, 0, Math.PI * 2); return; }
    const w = worldPoints(s).map(this.toScreen);
    ctx.moveTo(w[0].x, w[0].y);
    for (let i = 0; i < segmentCount(s); i++) {
      const b = w[(i + 1) % w.length], c = ctrlWorld(s, i);
      if (c) { const q = this.toScreen(c); ctx.quadraticCurveTo(q.x, q.y, b.x, b.y); } else ctx.lineTo(b.x, b.y);
    }
    if (s.closed) ctx.closePath();
  }

  /** Tamanho do texto de uma etiqueta, em metros. */
  private noteBox(s: Shape) {
    const size = s.radius * s.scale; this.ctx.font = `600 100px Inter, system-ui, sans-serif`;
    return { w: (this.ctx.measureText(s.name || ' ').width / 100) * size, h: size * 1.1 };
  }
  private drawNote(s: Shape, sel: boolean, hov: boolean) {
    const { ctx } = this, c = this.toScreen(v(s.x, s.y)), px = Math.max(6, s.radius * s.scale * this.view.z);
    ctx.save(); ctx.translate(c.x, c.y); if (s.rotation) ctx.rotate((s.rotation * Math.PI) / 180);
    ctx.font = `600 ${px}px Inter, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const w = ctx.measureText(s.name).width;
    if (sel || hov) { ctx.strokeStyle = sel ? ACCENT : 'rgba(61,220,132,.5)'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]); ctx.strokeRect(-w / 2 - 4, -px * 0.6, w + 8, px * 1.2); ctx.setLineDash([]); }
    ctx.lineWidth = Math.max(2, px * 0.18); ctx.strokeStyle = 'rgba(10,12,13,.85)'; ctx.lineJoin = 'round'; ctx.strokeText(s.name, 0, 0);
    ctx.fillStyle = s.color; ctx.fillText(s.name, 0, 0);
    ctx.restore();
  }
  private drawShape(s: Shape, sel: boolean, hov: boolean) {
    if (s.note) return this.drawNote(s, sel, hov);
    const { ctx } = this; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    this.tracePath(s);
    if (s.closed && s.mode === 'solid') {
      if (s.material !== 'flat') { // mostra o material na planta, na escala real
        const t = textureFor(s, 128), pat = ctx.createPattern(t.color, 'repeat')!;
        const k = (t.tex.tile * this.view.z) / t.tex.size, o = this.toScreen(v(0, 0));
        pat.setTransform(new DOMMatrix([k, 0, 0, k, o.x, o.y]));
        ctx.save(); ctx.globalAlpha *= 0.55; ctx.fillStyle = pat; ctx.fill(); ctx.restore();
      } else { ctx.fillStyle = s.color + '26'; ctx.fill(); }
      if (s.terrain) this.drawRelief(s);
    }
    ctx.strokeStyle = s.color; ctx.lineWidth = Math.max(1.5, s.thickness * this.view.z); ctx.stroke();
    if (s.closed && s.mode === 'solid' && s.profile !== 'flat') this.drawProfile(s);
    for (const o of s.openings) this.drawOpening(s, o, this.store.openingSel === o.id);
    if (sel || hov) { this.tracePath(s); ctx.strokeStyle = sel ? ACCENT : 'rgba(61,220,132,.5)'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); ctx.stroke(); ctx.setLineDash([]); }
  }

  /** Vão na parede: porta com arco de abertura, janela com linhas do vidro. */
  private drawOpening(s: Shape, o: Opening, sel: boolean, ghost = false) {
    const pl = openingPlacement(s, o); if (!pl) return;
    const { ctx } = this, z = this.view.z, c = this.toScreen(pl.pos), ang = Math.atan2(pl.tangent.y, pl.tangent.x);
    const w = o.width * z, t = Math.max(3, s.thickness * z);
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(ang);
    if (!ghost) { ctx.fillStyle = '#0d0f10'; ctx.fillRect(-w / 2, -t / 2 - 1, w, t + 2); }
    const col = sel || ghost ? ACCENT : s.color;
    ctx.strokeStyle = col; ctx.lineWidth = 1.5; if (ghost) ctx.setLineDash([4, 3]);
    ctx.beginPath(); ctx.moveTo(-w / 2, -t / 2); ctx.lineTo(-w / 2, t / 2); ctx.moveTo(w / 2, -t / 2); ctx.lineTo(w / 2, t / 2); ctx.stroke();
    if (o.kind === 'door') {
      ctx.beginPath(); ctx.moveTo(-w / 2, -t / 2); ctx.lineTo(-w / 2, -t / 2 - w); ctx.stroke(); // folha
      ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(-w / 2, -t / 2, w, -Math.PI / 2, 0); ctx.stroke(); // giro
    } else {
      ctx.beginPath(); ctx.moveTo(-w / 2, -t / 6); ctx.lineTo(w / 2, -t / 6); ctx.moveTo(-w / 2, t / 6); ctx.lineTo(w / 2, t / 6); ctx.stroke();
    }
    ctx.restore();
    if (sel && this.drag?.type === 'opening') this.label(pl.pos, `${o.kind === 'door' ? 'Porta' : 'Janela'} ${o.width.toFixed(2)} m`);
  }

  /** Símbolo de escada (degraus + seta), rampa (seta) ou telhado (cumeeira) na planta. */
  private drawProfile(s: Shape) {
    if (s.profile === 'cone' || s.profile === 'dome' || s.profile === 'sphere') return this.drawRound(s);
    if (s.kind === 'circle') return;
    const { ctx } = this, pts = outline(s, 16), a = ((s.rotation + s.dir) * Math.PI) / 180, r = v(Math.cos(a), Math.sin(a)), n = v(-r.y, r.x);
    const us = pts.map(p => p.x * r.x + p.y * r.y), vs = pts.map(p => p.x * n.x + p.y * n.y);
    const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
    const at = (u: number, vv: number) => this.toScreen(add(mul(r, u), mul(n, vv)));
    ctx.save(); this.tracePath(s); ctx.clip();
    ctx.strokeStyle = s.color; ctx.lineWidth = 1;
    const line = (p: Vec2, q: Vec2) => { ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); };
    if (s.profile === 'stairs') for (let i = 1; i < s.steps; i++) { const u = u0 + ((u1 - u0) * i) / s.steps; line(at(u, v0), at(u, v1)); }
    const vm = (v0 + v1) / 2;
    if (s.profile === 'roof') { ctx.setLineDash([8, 4]); ctx.lineWidth = 2; line(at(u0, vm), at(u1, vm)); ctx.setLineDash([]); }
    else { // seta de subida
      ctx.lineWidth = 2; const p0 = at(u0 + (u1 - u0) * 0.12, vm), p1 = at(u1 - (u1 - u0) * 0.12, vm); line(p0, p1);
      const hd = 10, ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      line(p1, v(p1.x - hd * Math.cos(ang - 0.5), p1.y - hd * Math.sin(ang - 0.5))); line(p1, v(p1.x - hd * Math.cos(ang + 0.5), p1.y - hd * Math.sin(ang + 0.5)));
    }
    ctx.restore();
  }

  /** Relevo do terreno: sombreamento (luz do noroeste) e curvas de nível a cada metro. */
  private reliefCache = new Map<string, { key: string; img: HTMLCanvasElement }>();
  private drawRelief(s: Shape) {
    const t = s.terrain!, W = t.nx + 1, H = t.ny + 1;
    let sum = 0; for (let k = 0; k < t.h.length; k += 1) sum = (sum * 31 + Math.round(t.h[k] * 100) + (t.pw ? t.pl![k] * 7919 + Math.round(t.pw[k] * 50) : 0)) | 0;
    const key = `${t.nx}x${t.ny}:${sum}`;
    let e = this.reliefCache.get(s.id);
    if (!e || e.key !== key) {
      const img = document.createElement('canvas'); img.width = W; img.height = H;
      const pal = PAINT_LAYERS.map(l => l.color ? [1, 3, 5].map(i => parseInt(l.color.slice(i, i + 2), 16)) : null);
      const g = img.getContext('2d')!, data = g.createImageData(W, H), at = (i: number, j: number) => t.h[Math.max(0, Math.min(t.ny, j)) * W + Math.max(0, Math.min(t.nx, i))];
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const dx = (at(i + 1, j) - at(i - 1, j)) / (2 * t.cell), dy = (at(i, j + 1) - at(i, j - 1)) / (2 * t.cell);
        const shade = Math.max(-1, Math.min(1, -(dx + dy) * 0.9)), h = at(i, j);
        const contour = Math.floor(h) !== Math.floor(at(i + 1, j)) || Math.floor(h) !== Math.floor(at(i, j + 1));
        const o = (j * W + i) * 4, c = shade > 0 ? 255 : 0;
        const pc = t.pw && t.pw[j * W + i] > 0.05 ? pal[t.pl![j * W + i]] : null;
        if (pc && !contour) {
          // camada pintada (caminho, areia...) com o sombreado do relevo por cima
          const w = t.pw![j * W + i], k = 1 + shade * 0.35;
          data.data[o] = pc[0] * k; data.data[o + 1] = pc[1] * k; data.data[o + 2] = pc[2] * k; data.data[o + 3] = Math.round(w * 235);
          continue;
        }
        data.data[o] = data.data[o + 1] = data.data[o + 2] = contour ? 20 : c;
        data.data[o + 3] = contour ? 110 : Math.round(Math.abs(shade) * 170);
      }
      g.putImageData(data, 0, 0); e = { key, img }; this.reliefCache.set(s.id, e);
    }
    const O = this.toScreen(toWorld(s, gridPoint(t, 0, 0))), X = this.toScreen(toWorld(s, gridPoint(t, 1, 0))), Y = this.toScreen(toWorld(s, gridPoint(t, 0, 1)));
    const { ctx } = this; ctx.save(); this.tracePath(s); ctx.clip();
    ctx.transform(X.x - O.x, X.y - O.y, Y.x - O.x, Y.y - O.y, O.x, O.y);
    ctx.imageSmoothingEnabled = true; ctx.drawImage(e.img, -0.5, -0.5);
    ctx.restore();
  }

  /** Cone/pirâmide: linhas do contorno até o topo. Cúpula/esfera: anéis de nível. */
  private drawRound(s: Shape) {
    const { ctx } = this, pts = outline(s, 16), c = s.kind === 'circle' ? v(s.x, s.y) : centroid(pts), cs = this.toScreen(c);
    ctx.save(); this.tracePath(s); ctx.clip(); ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1;
    if (s.profile === 'cone') {
      const corners = s.kind === 'circle' ? pts.filter((_, i) => i % 6 === 0) : worldPoints(s);
      for (const p of corners) { const q = this.toScreen(p); ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(cs.x, cs.y); ctx.stroke(); }
    } else for (const k of [0.75, 0.5, 0.25]) {
      ctx.beginPath(); pts.forEach((p, i) => { const q = this.toScreen(lerp(c, p, k)); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }); ctx.closePath(); ctx.stroke();
    }
    ctx.restore();
  }

  /** Fim da trena: gruda em pontos; com Shift trava em 0°/45°/90°. */
  private tapeEnd(a: Vec2, p: Vec2, lock: boolean): Vec2 {
    if (!lock) return this.snapOrVertex(p);
    const d = sub(p, a), L = Math.hypot(d.x, d.y), ang = Math.round(Math.atan2(d.y, d.x) / (Math.PI / 4)) * (Math.PI / 4);
    return add(a, v(Math.cos(ang) * L, Math.sin(ang) * L));
  }

  /** Desenha a trena: linha com marcas nas pontas, distância, Δx/Δy e ângulo. */
  private drawTape(a: Vec2, b: Vec2) {
    const { ctx } = this, A = this.toScreen(a), B = this.toScreen(b);
    const dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L * 7, ny = dx / L * 7;
    ctx.save(); ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y);
    for (const P of [A, B]) { ctx.moveTo(P.x - nx, P.y - ny); ctx.lineTo(P.x + nx, P.y + ny); }
    ctx.stroke();
    // marcas a cada metro (se couber)
    const m = dist(a, b);
    if (this.view.z >= 12 && m < 400) {
      ctx.lineWidth = 1; ctx.beginPath();
      for (let i = 1; i < m; i++) { const t = i / m, x = A.x + dx * t, y = A.y + dy * t, k = i % 5 ? 0.45 : 0.8; ctx.moveTo(x - nx * k, y - ny * k); ctx.lineTo(x + nx * k, y + ny * k); }
      ctx.stroke();
    }
    ctx.restore();
    const ddx = Math.abs(b.x - a.x), ddy = Math.abs(b.y - a.y), ang = Math.round((-Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI);
    const f = (n: number) => n.toFixed(2).replace('.', ',');
    this.label(lerp(a, b, 0.5), `${f(m)} m · ${ang}°`);
    if (ddx > 0.05 && ddy > 0.05) this.label(b, `Δx ${f(ddx)} · Δy ${f(ddy)}`);
  }

  private drawGhost(pts: Vec2[], closed: boolean, label: string) {
    const { ctx } = this; ctx.beginPath();
    pts.forEach((p, i) => { const q = this.toScreen(p); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); });
    if (closed) ctx.closePath();
    ctx.setLineDash([6, 5]); ctx.strokeStyle = ACCENT; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
    this.label(lerp(pts[pts.length - 2] ?? pts[0], pts[pts.length - 1], 0.5), label);
  }

  private drawHandles(s: Shape) {
    const { ctx } = this; ctx.lineWidth = 1.5; ctx.strokeStyle = ACCENT;
    for (const h of this.handles(s)) {
      const q = this.toScreen(h.p), act = this.hoverKey === `${s.id}:${h.kind}:${h.i}`;
      const picked = h.kind === 'vert' && this.store.isPointSelected(s.id, h.i);
      ctx.fillStyle = act || picked ? ACCENT : h.kind === 'mid' && s.ctrl[h.i] ? '#1f5c3c' : '#0d0f10';
      ctx.beginPath();
      if (h.kind === 'vert') ctx.rect(q.x - 5, q.y - 5, 10, 10); else ctx.arc(q.x, q.y, h.kind === 'radius' ? 6 : 4.5, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
    const d = this.drag;
    let segs: number[];
    if (d?.type === 'points' && d.grab.id === s.id && d.op.refs.length <= 2) { const n = s.points.length; segs = [(d.grab.i - 1 + n) % n, d.grab.i]; }
    else if ((d?.type === 'mid' || d?.type === 'radius') && d.id === s.id) segs = [d.i];
    else return;
    if (s.kind === 'circle') return this.label(v(s.x, s.y), `r ${(s.radius * s.scale).toFixed(2)} m`);
    const n = s.points.length, w = worldPoints(s);
    for (const i of new Set(segs)) {
      if (i < 0 || i >= segmentCount(s)) continue;
      const a = w[i], b = w[(i + 1) % n];
      let t = `${segmentLength(s, i).toFixed(2)} m`;
      if (!ctrlWorld(s, i)) t += ` · ${Math.round((-Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI)}°`;
      this.label(segmentMid(s, i), t);
    }
  }

  /** Cotas: comprimento de cada trecho de parede, escrito ao longo dela, do lado de fora. */
  private drawDims(s: Shape) {
    const w = worldPoints(s), n = w.length, c = centroid(w), { ctx } = this;
    const k = this.printSize ? Math.max(1, Math.min(3, this.view.z / 40)) : 1;
    ctx.save(); ctx.font = `${10.5 * k}px Inter, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < segmentCount(s); i++) {
      if (ctrlWorld(s, i)) continue; // curva: a cota fica para a trena
      const a = w[i], b = w[(i + 1) % n], L = dist(a, b);
      if (L * this.view.z < 46 * k) continue; // curto demais na tela
      const d = v((b.x - a.x) / L, (b.y - a.y) / L); let nrm = v(-d.y, d.x);
      const m = lerp(a, b, 0.5);
      if (s.closed && (nrm.x * (m.x - c.x) + nrm.y * (m.y - c.y)) < 0) nrm = mul(nrm, -1); // para fora do cômodo
      const q = this.toScreen(add(m, mul(nrm, s.thickness / 2))), off = 10 * k;
      ctx.save(); ctx.translate(q.x + nrm.x * off, q.y + nrm.y * off);
      let ang = Math.atan2(d.y, d.x); if (ang > Math.PI / 2 || ang < -Math.PI / 2) ang += Math.PI; // texto sempre de pé
      ctx.rotate(ang);
      const t = `${L.toFixed(2).replace('.', ',')}`; const tw = ctx.measureText(t).width + 6 * k;
      ctx.fillStyle = 'rgba(13,15,16,.78)'; ctx.fillRect(-tw / 2, -7 * k, tw, 14 * k);
      ctx.fillStyle = '#9fb4a8'; ctx.fillText(t, 0, 0.5 * k);
      ctx.restore();
    }
    ctx.restore();
  }

  /** Cômodo: nome e área no centro (área útil, descontando meia parede quando é contorno de paredes). */
  private drawRoomLabel(s: Shape) {
    const pts = outline(s, 16), A = Math.abs(signedArea(pts));
    let per = 0; for (let i = 0; i < pts.length; i++) per += dist(pts[i], pts[(i + 1) % pts.length]);
    const area = roomArea(this.store.scene, s); void per;
    if (Math.sqrt(A) * this.view.z < 46) return; // pequeno demais na tela
    const c = this.toScreen(s.kind === 'circle' ? v(s.x, s.y) : centroid(pts)), { ctx } = this;
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 4;
    const name = s.name || 'Cômodo', k = this.printSize ? Math.max(1, Math.min(3, this.view.z / 40)) : 1; // texto maior na imagem exportada
    ctx.font = `600 ${13 * k}px Inter, system-ui, sans-serif`; ctx.fillStyle = '#eef2f0'; ctx.fillText(name, c.x, c.y - 8 * k);
    ctx.font = `${12 * k}px Inter, system-ui, sans-serif`; ctx.fillStyle = '#7fe0a8'; ctx.fillText(`${area.toFixed(1).replace('.', ',')} m²`, c.x, c.y + 9 * k);
    // cômodo retangular: medidas internas (largura × comprimento)
    const box = orientedBox(pts), inset = s.mode === 'walls' ? s.thickness : 0;
    if (s.kind === 'poly' && box.area > 0 && A / box.area > 0.93 && Math.sqrt(A) * this.view.z > 80) {
      const f = (x: number) => x.toFixed(2).replace('.', ',');
      ctx.font = `${11 * k}px Inter, system-ui, sans-serif`; ctx.fillStyle = '#9aa7a0'; ctx.fillText(`${f(box.w - inset)} × ${f(box.l - inset)} m`, c.x, c.y + 24 * k);
    }
    ctx.restore();
  }

  private label(p: Vec2, t: string) {
    const { ctx } = this, q = this.toScreen(p);
    ctx.font = '12px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const w = ctx.measureText(t).width + 12;
    ctx.fillStyle = '#15181a'; ctx.strokeStyle = '#2a9d5f'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(q.x - w / 2, q.y - 24, w, 20, 5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#d8dde0'; ctx.fillText(t, q.x, q.y - 14);
  }
}

/** Tira pontos quase alinhados de um traço (Douglas–Peucker), para a água ficar leve e suave. */
function simplify(pts: Vec2[], tol: number): Vec2[] {
  if (pts.length < 3) return pts;
  let iMax = 0, dMax = 0;
  for (let i = 1; i < pts.length - 1; i++) { const d = segDist(pts[i], pts[0], pts[pts.length - 1]); if (d > dMax) { dMax = d; iMax = i; } }
  if (dMax <= tol) return [pts[0], pts[pts.length - 1]];
  return [...simplify(pts.slice(0, iMax + 1), tol).slice(0, -1), ...simplify(pts.slice(iMax), tol)];
}
