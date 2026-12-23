/**
 * Edição direta na vista 3D, com as mesmas regras do 2D:
 * alças de ponto/curva/raio, alça de altura (▲), caixa de seleção, Ctrl+clique, arrasto em grupo e conexão de pontos.
 */
import * as THREE from 'three';
import type { Store, PointRef } from '../core/store';
import type { Command } from '../core/commands';
import { type Vec2, v, add, sub, mul, dist, segDist, snapTo, centroid } from '../core/geometry';
import { type Shape, baseY, isWall, worldPoints, segmentCount, segmentMid, toWorld, ctrlWorld } from '../core/scene';
import { quad } from '../core/geometry';
import { PointsDrag, ShapesDrag, marqueeSelect } from '../editor/selection-ops';
import type { Viewport3D } from './viewport';
import type { Tool } from '../editor/plan-editor';
import { SculptStroke, strokeMode } from '../editor/sculpt-ops';
import { topAt } from '../core/scene';

type HKind = 'vert' | 'mid' | 'radius' | 'height';
interface HData { kind: HKind; id: string; i: number }
type Drag =
  | { type: 'points'; op: PointsDrag; plane: number }
  | { type: 'shapes'; op: ShapesDrag; plane: number }
  | { type: 'mid' | 'radius'; id: string; i: number; plane: number }
  | { type: 'height'; base: Map<string, number>; startY: number; anchor: THREE.Vector3 }
  | { type: 'marquee'; a: Vec2; b: Vec2; additive: boolean }
  | { type: 'opening'; id: string; plane: number }
  | { type: 'sculpt'; op: SculptStroke };

const ACCENT = 0x3ddc84;
const mat = (color: number) => new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true });
const MATS = { vert: mat(0xe6e8ea), picked: mat(ACCENT), mid: mat(0x2a9d5f), midCurve: mat(0x1f5c3c), height: mat(ACCENT), hover: mat(0xffffff) };
const GEOS = {
  vert: new THREE.BoxGeometry(1, 1, 1), mid: new THREE.SphereGeometry(0.55, 16, 12),
  height: new THREE.ConeGeometry(0.7, 1.6, 20).translate(0, 0.8, 0),
};

export class Editor3D {
  private handles = new THREE.Group();
  private raycaster = new THREE.Raycaster();
  private drag: Drag | null = null;
  private box: HTMLDivElement;
  private snapRing: THREE.Mesh;
  private dirty = true;
  private brushRing: THREE.LineLoop;

  constructor(private vp: Viewport3D, private store: Store, private getTool: () => Tool, private toast: (m: string) => void) {
    vp.scene.add(this.handles);
    this.snapRing = new THREE.Mesh(new THREE.TorusGeometry(1, 0.12, 8, 32).rotateX(Math.PI / 2), mat(ACCENT));
    this.snapRing.visible = false; this.snapRing.renderOrder = 1000; vp.scene.add(this.snapRing);
    this.brushRing = new THREE.LineLoop(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(64 * 3), 3)),
      new THREE.LineBasicMaterial({ color: ACCENT, depthTest: false, transparent: true }));
    this.brushRing.visible = false; this.brushRing.renderOrder = 1001; this.brushRing.frustumCulled = false; vp.scene.add(this.brushRing);
    this.box = document.createElement('div');
    this.box.style.cssText = 'position:absolute;border:1px dashed #3ddc84;background:rgba(61,220,132,.08);pointer-events:none;display:none';
    this.host.appendChild(this.box);
    store.subscribe(() => (this.dirty = true));
    vp.onFrame.push(() => this.frame());
    this.bind();
  }
  private get host() { return this.vp.renderer.domElement.parentElement!; }
  private get canvas() { return this.vp.renderer.domElement; }

  // ---------- alças ----------
  private rebuildHandles() {
    this.handles.clear();
    if (this.getTool() !== 'select') return;
    const add3 = (geo: THREE.BufferGeometry, m: THREE.Material, p: THREE.Vector3, data: HData) => {
      const h = new THREE.Mesh(geo, m); h.position.copy(p); h.userData = data; h.renderOrder = 999; this.handles.add(h);
    };
    for (const s of this.store.selectedShapes) {
      if (!this.store.editable3D(s)) continue;
      const y = baseY(this.store.scene, s), top = y + s.height;
      if (s.kind === 'poly' && !s.terrain) {
        worldPoints(s).forEach((p, i) =>
          add3(GEOS.vert, this.store.isPointSelected(s.id, i) ? MATS.picked : MATS.vert, new THREE.Vector3(p.x, y, p.y), { kind: 'vert', id: s.id, i }));
        for (let i = 0; i < segmentCount(s); i++) {
          const m = segmentMid(s, i);
          add3(GEOS.mid, s.ctrl[i] ? MATS.midCurve : MATS.mid, new THREE.Vector3(m.x, y, m.y), { kind: 'mid', id: s.id, i });
        }
      } else {
        const r = toWorld(s, v(s.radius, 0));
        add3(GEOS.mid, MATS.mid, new THREE.Vector3(r.x, y, r.y), { kind: 'radius', id: s.id, i: 0 });
      }
      const c = s.kind === 'circle' ? v(s.x, s.y) : centroid(worldPoints(s));
      add3(GEOS.height, MATS.height, new THREE.Vector3(c.x, top, c.y), { kind: 'height', id: s.id, i: 0 });
    }
  }

  private frame() {
    if (this.dirty) { this.rebuildHandles(); this.dirty = false; }
    const cam = this.vp.camera.position;
    // tamanho constante na tela
    for (const h of this.handles.children) h.scale.setScalar(cam.distanceTo(h.position) * 0.014);
    if (this.snapRing.visible) this.snapRing.scale.setScalar(cam.distanceTo(this.snapRing.position) * 0.02);
  }

  // ---------- utilitários de raio ----------
  private ndc(e: MouseEvent) {
    const r = this.canvas.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }
  private ray(e: MouseEvent) { this.raycaster.setFromCamera(this.ndc(e), this.vp.camera); return this.raycaster.ray; }
  /** Ponto no plano horizontal de altura y, em coordenadas do plano 2D. */
  private planePoint(e: MouseEvent, y: number): Vec2 | null {
    const hit = this.ray(e).intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3());
    return hit ? v(hit.x, hit.z) : null;
  }
  private snap = (p: Vec2) => (this.store.settings.snap ? snapTo(p, this.store.settings.gridStep) : p);
  /** Ponto do chão do andar ativo sob o mouse (para soltar peças). */
  dropPoint(e: MouseEvent): Vec2 | null { const p = this.planePoint(e, this.store.level.elevation); return p && this.snap(p); }
  private toScreen(p: THREE.Vector3): Vec2 {
    const q = p.clone().project(this.vp.camera), r = this.canvas.getBoundingClientRect();
    return v((q.x + 1) / 2 * r.width, (1 - q.y) / 2 * r.height);
  }
  private worldTol(at: Vec2, y: number) { return this.vp.camera.position.distanceTo(new THREE.Vector3(at.x, y, at.y)) * 0.025; }
  private pickHandle(e: MouseEvent): HData | null {
    this.raycaster.setFromCamera(this.ndc(e), this.vp.camera);
    const hits = this.raycaster.intersectObjects(this.handles.children, false);
    // prioriza pontos > altura > meio
    const order: HKind[] = ['vert', 'height', 'radius', 'mid'];
    hits.sort((a, b) => order.indexOf(a.object.userData.kind) - order.indexOf(b.object.userData.kind));
    return (hits[0]?.object.userData as HData) ?? null;
  }
  /** Folha de porta / vidro de janela sob o cursor. */
  private pickOpening(e: MouseEvent) {
    this.raycaster.setFromCamera(this.ndc(e), this.vp.camera);
    const hit = this.raycaster.intersectObjects(this.vp.content.children, true)[0];
    const u = hit?.object.userData;
    if (!u?.opening) return null;
    const s = this.store.find(u.id); if (!s || !this.store.editable3D(s)) return null;
    return { id: u.id as string, opening: u.opening as string };
  }
  /** Terreno sob o cursor (ponto na superfície). */
  private pickTerrain(e: MouseEvent, only?: string) {
    this.raycaster.setFromCamera(this.ndc(e), this.vp.camera);
    const hit = this.raycaster.intersectObjects(this.vp.content.children, false).find(i => {
      const s = this.store.find(i.object.userData.id); return s?.terrain && this.store.editable3D(s) && (!only || s.id === only);
    });
    return hit ? { id: hit.object.userData.id as string, p: v(hit.point.x, hit.point.z) } : null;
  }
  /** Desenha o anel do pincel acompanhando o relevo. */
  private showBrush(id: string | null, c: Vec2 | null) {
    const s = id ? this.store.find(id) : null;
    if (!s || !c) { this.brushRing.visible = false; return; }
    const pos = this.brushRing.geometry.getAttribute('position') as THREE.BufferAttribute, r = this.store.brush.radius, base = baseY(this.store.scene, s) - s.elevation;
    for (let k = 0; k < 64; k++) {
      const a = (k / 64) * Math.PI * 2, p = v(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
      pos.setXYZ(k, p.x, base + topAt(s, p) + 0.05, p.y);
    }
    pos.needsUpdate = true; this.brushRing.visible = true;
  }
  private pickShape(e: MouseEvent) {
    this.raycaster.setFromCamera(this.ndc(e), this.vp.camera);
    const hit = this.raycaster.intersectObjects(this.vp.content.children, false).find(i => { const s = this.store.find(i.object.userData.id); return s && this.store.editable3D(s); });
    return hit ? { id: hit.object.userData.id as string, point: hit.point } : null;
  }

  // ---------- eventos ----------
  private bind() {
    // captura no elemento pai: chega antes da câmera orbital, que só recebe o que não usarmos
    this.host.addEventListener('pointerdown', e => this.down(e), { capture: true });
    addEventListener('pointermove', e => this.move(e));
    addEventListener('pointerup', e => this.up(e));
    this.host.addEventListener('dblclick', e => this.dbl(e));
  }

  private down(e: PointerEvent) {
    const tool = this.getTool();
    if (e.button !== 0 || e.altKey) return;
    const st = this.store, ctrl = e.ctrlKey || e.metaKey;
    const take = () => { e.stopPropagation(); e.preventDefault(); };
    if (tool === 'door' || tool === 'window') {
      const hit = this.pickShape(e), s = hit && st.find(hit.id);
      if (!s || !isWall(s)) return; // deixa a câmera girar
      take();
      try { const [id] = st.exec({ cmd: 'addOpening', wall: s.id, kind: tool, at: [hit!.point.x, hit!.point.z] }); st.selectOpening(id); this.toast(tool === 'door' ? 'Porta adicionada' : 'Janela adicionada'); }
      catch (err) { this.toast((err as Error).message); }
      return;
    }
    if (tool === 'sculpt') {
      const hit = this.pickTerrain(e);
      if (!hit) return; // fora do terreno: a câmera gira
      take();
      try { this.drag = { type: 'sculpt', op: new SculptStroke(st, hit.id, strokeMode(st.brush, e), hit.p) }; } catch (err) { this.toast((err as Error).message); }
      return;
    }
    if (tool !== 'select') return;
    const h = this.pickHandle(e);
    if (h) {
      take();
      const s = st.find(h.id)!;
      if (h.kind === 'vert') {
        const ref: PointRef = { id: h.id, i: h.i };
        if (ctrl) return st.togglePoint(ref);
        if (!st.isPointSelected(h.id, h.i)) st.select(st.selection, [ref]);
        this.drag = { type: 'points', op: new PointsDrag(st, ref, st.points), plane: baseY(st.scene, s) };
      } else if (h.kind === 'height') {
        const top = new THREE.Vector3(...((): [number, number, number] => { const c = s.kind === 'circle' ? v(s.x, s.y) : centroid(worldPoints(s)); return [c.x, baseY(st.scene, s) + s.height, c.y]; })());
        st.beginGesture();
        this.drag = { type: 'height', base: new Map(st.selectedShapes.map(x => [x.id, x.height])), startY: top.y, anchor: top };
      } else {
        st.beginGesture();
        this.drag = { type: h.kind, id: h.id, i: h.i, plane: baseY(st.scene, s) };
      }
      return;
    }
    const oh = ctrl ? null : this.pickOpening(e);
    if (oh) {
      take(); st.selectOpening(oh.opening); st.beginGesture();
      this.drag = { type: 'opening', id: oh.opening, plane: baseY(st.scene, st.find(oh.id)!) };
      return;
    }
    const hit = this.pickShape(e);
    if (hit) {
      take();
      const hs = st.find(hit.id)!;
      if (hs.level !== st.activeLevel && !ctrl) st.setActiveLevel(hs.level);
      if (ctrl) return st.toggle(hit.id);
      if (!st.isSelected(hit.id)) st.select(hit.id); else if (st.points.length) st.select(st.selection, []);
      const plane = hit.point.y;
      this.drag = { type: 'shapes', op: new ShapesDrag(st, [...st.selection], this.snap(v(hit.point.x, hit.point.z))), plane };
      return;
    }
    take();
    const r = this.canvas.getBoundingClientRect(), a = v(e.clientX - r.left, e.clientY - r.top);
    this.drag = { type: 'marquee', a, b: a, additive: ctrl };
  }

  private move(e: PointerEvent) {
    const d = this.drag;
    if (this.getTool() === 'sculpt' && (!d || d.type === 'sculpt') && e.target === this.canvas) {
      const hit = this.pickTerrain(e, d?.type === 'sculpt' ? d.op.id : undefined);
      if (d?.type === 'sculpt' && hit) { try { d.op.dab(hit.p); } catch (err) { this.toast((err as Error).message); } }
      this.showBrush(hit?.id ?? null, hit?.p ?? null);
      return;
    }
    if (!d) return;
    const st = this.store;
    try {
      switch (d.type) {
        case 'marquee': {
          const r = this.canvas.getBoundingClientRect(); d.b = v(e.clientX - r.left, e.clientY - r.top);
          Object.assign(this.box.style, { display: 'block', left: Math.min(d.a.x, d.b.x) + 'px', top: Math.min(d.a.y, d.b.y) + 'px', width: Math.abs(d.b.x - d.a.x) + 'px', height: Math.abs(d.b.y - d.a.y) + 'px' });
          return;
        }
        case 'shapes': { const p = this.planePoint(e, d.plane); if (p) d.op.update(this.snap(p)); return; }
        case 'opening': { const p = this.planePoint(e, d.plane); if (p) st.exec({ cmd: 'updateOpening', id: d.id, at: [p.x, p.y] }); return; }
        case 'points': {
          const p = this.planePoint(e, d.plane); if (!p) return;
          d.op.update(this.snap(p), e.altKey ? 0 : this.worldTol(p, d.plane) * 0.6);
          const hit = d.op.snapHit;
          this.snapRing.visible = !!hit;
          if (hit) this.snapRing.position.set(hit.x, d.plane, hit.y);
          return;
        }
        case 'mid': {
          const p = this.planePoint(e, d.plane); if (!p) return;
          const s = st.find(d.id)!, w = worldPoints(s), a = w[d.i], b = w[(d.i + 1) % w.length];
          const straight = segDist(p, a, b) < this.worldTol(p, d.plane) * 0.3;
          st.exec({ cmd: 'bend', id: d.id, segment: d.i, control: straight ? null : sub(mul(p, 2), mul(add(a, b), 0.5)) });
          return;
        }
        case 'radius': {
          const p = this.planePoint(e, d.plane); if (!p) return;
          const s = st.find(d.id)!; let r = dist(p, v(s.x, s.y));
          if (st.settings.snap) r = Math.max(st.settings.gridStep, Math.round(r / st.settings.gridStep) * st.settings.gridStep);
          st.exec({ cmd: 'setRadius', id: d.id, radius: r });
          return;
        }
        case 'height': {
          // plano vertical voltado para a câmera, passando pela alça
          const n = new THREE.Vector3().subVectors(this.vp.camera.position, d.anchor).setY(0).normalize();
          const q = this.ray(e).intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, d.anchor), new THREE.Vector3());
          if (!q) return;
          let delta = q.y - d.startY;
          const step = st.settings.snap ? 0.1 : 0.01; delta = Math.round(delta / step) * step;
          st.exec([...d.base].map(([id, h0]) => ({ cmd: 'update', id, height: Math.max(0.05, Math.round((h0 + delta) * 1000) / 1000) }) as Command));
          const s = st.selectedShapes[0]; if (s) this.toast(`Altura ${s.height.toFixed(2)} m`);
          return;
        }
      }
    } catch (err) { this.toast((err as Error).message); }
  }

  private up(_e: PointerEvent) {
    const d = this.drag; this.drag = null; this.snapRing.visible = false;
    if (!d) return;
    if (d.type === 'shapes') d.op.end();
    if (d.type === 'sculpt') d.op.end();
    if (d.type === 'points') { const hit = d.op.snapHit; d.op.end(); if (hit) this.toast('Pontos conectados'); }
    if (d.type === 'mid' || d.type === 'radius' || d.type === 'height' || d.type === 'opening') this.store.endGesture();
    if (d.type === 'marquee') {
      this.box.style.display = 'none';
      if (Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y) < 4) { if (!d.additive) this.store.select(null); return; }
      const n = marqueeSelect(this.store, { x0: d.a.x, y0: d.a.y, x1: d.b.x, y1: d.b.y },
        (p: Vec2, s: Shape) => this.toScreen(new THREE.Vector3(p.x, baseY(this.store.scene, s), p.y)), d.additive, s => this.store.editable3D(s));
      if (n.shapes) this.toast(`${n.shapes} forma(s) · ${n.points} ponto(s)`);
    }
  }

  private dbl(e: MouseEvent) {
    if (this.getTool() !== 'select') return;
    const st = this.store, h = this.pickHandle(e);
    try {
      if (h?.kind === 'vert') { st.exec({ cmd: 'removePoint', id: h.id, index: h.i }); return this.toast('Ponto removido'); }
      if (h?.kind === 'mid' && st.find(h.id)!.ctrl[h.i]) { st.exec({ cmd: 'bend', id: h.id, segment: h.i, control: null }); return this.toast('Curva desfeita (reta)'); }
      const s = st.selected; if (!s || s.kind !== 'poly') return;
      const by = baseY(st.scene, s), p = this.planePoint(e, by); if (!p) return;
      const w = worldPoints(s); let bi = -1, bd = s.thickness / 2 + this.worldTol(p, by) * 0.5;
      for (let i = 0; i < segmentCount(s); i++) {
        const a = w[i], b = w[(i + 1) % w.length], c = ctrlWorld(s, i);
        const dd = c ? Math.min(...Array.from({ length: 17 }, (_, k) => dist(p, quad(a, c, b, k / 16)))) : segDist(p, a, b);
        if (dd < bd) { bd = dd; bi = i; }
      }
      if (bi >= 0) { st.exec({ cmd: 'insertPoint', id: s.id, after: bi, at: this.snap(p) }); this.toast('Ponto adicionado'); }
    } catch (err) { this.toast((err as Error).message); }
  }

  /** Chamar quando a ferramenta muda. */
  refresh() { this.vp.setSelectMode(this.getTool() === 'select'); this.dirty = true; if (this.getTool() !== 'sculpt') this.brushRing.visible = false; }
}
