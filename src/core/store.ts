/** Estado do editor + histórico (desfazer/refazer) + eventos. */
import { type Scene, type Shape, emptyScene, clone, normalizeScene, levelOf, findOpening } from './scene';
import { type Command, apply, exportScene } from './commands';
import type { Vec2 } from './geometry';
import type { SculptMode, PaintLayer } from './terrain';
import type { PathKind } from './tool-sets';
import { worldPoints } from './scene';

export interface Settings { grid: boolean; snap: boolean; smart: boolean; gridStep: number; dims: boolean }

/** Referência a um ponto: forma + índice do vértice. */
export interface PointRef { id: string; i: number }

type Listener = (reason: 'scene' | 'selection' | 'settings') => void;

export class Store {
  scene: Scene = emptyScene();
  /** Formas selecionadas (ordem de seleção). */
  selection: string[] = [];
  /** Pontos selecionados (vértices). */
  points: PointRef[] = [];
  /** Porta/janela selecionada (exclusiva: limpa as outras seleções). */
  openingSel: string | null = null;
  /** Pincel de terreno (ferramenta Esculpir). */
  brush: { radius: number; strength: number; mode: SculptMode; paint: PaintLayer | null } = { radius: 3, strength: 0.5, mode: 'raise', paint: null };
  /** Opções das ferramentas de caminho, cerca, pincel de natureza e conta-gotas. */
  tools = { path: { width: 1.4, kind: 'stone' as PathKind }, fence: { set: 0, gap: 4 }, nature: { set: 0, radius: 4, density: 0.6 }, water: { width: 3 }, roof: { style: 'gable' as 'gable' | 'hip' | 'shed' | 'flat', slope: 30, overhang: 0.4 }, text: { size: 0.6 }, slab: { railing: 'auto' as 'auto' | 'on' | 'off', height: 0.12 }, style: { from: null as string | null } };
  /** Formas criadas pelo último exec (peças, cópias, desenhos). */
  lastCreated: string[] = [];
  /** Andar onde se desenha agora. */
  activeLevel = 'L1';
  settings: Settings = { grid: true, snap: true, smart: true, gridStep: 0.5, dims: true };
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private listeners = new Set<Listener>();
  private gesture: { snap: string; changed: boolean } | null = null;

  subscribe(fn: Listener) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(reason: Parameters<Listener>[0]) { this.listeners.forEach(fn => fn(reason)); }

  /** A forma selecionada, se houver exatamente uma. */
  get selected() { return this.selection.length === 1 ? this.find(this.selection[0]) : null; }
  get selectedShapes() { return this.selection.map(id => this.find(id)).filter((s): s is NonNullable<typeof s> => !!s); }
  isSelected(id: string) { return this.selection.includes(id); }
  isPointSelected(id: string, i: number) { return this.points.some(p => p.id === id && p.i === i); }
  find(id: string) { return this.scene.shapes.find(s => s.id === id) ?? null; }

  recognizeOptions(): { smart: boolean; snap: boolean; gridStep: number; weldTargets: Vec2[] } {
    return {
      smart: this.settings.smart, snap: this.settings.snap, gridStep: this.settings.gridStep,
      weldTargets: this.scene.shapes.filter(s => s.kind === 'poly' && s.level === this.activeLevel).flatMap(worldPoints),
    };
  }

  /** Executa comandos de forma atômica: se um falhar, nada muda. Gera 1 passo de desfazer. */
  exec(cmds: Command | Command[]): (string | null)[] {
    const list = Array.isArray(cmds) ? cmds : [cmds];
    const before = this.snapshot();
    const work = clone(this.scene);
    const ctx = { recognize: this.recognizeOptions(), level: this.activeLevel, created: [] as string[] };
    const results = list.map(c => apply(work, c, ctx)); // lança erro antes de tocar no estado real
    this.scene = work;
    this.lastCreated = [...new Set(ctx.created)].filter(id => work.shapes.some(s => s.id === id));
    if (this.gesture) this.gesture.changed = true;
    else { this.pushUndo(before); }
    this.fixActiveLevel();
    this.pruneSelection();
    this.emit('scene');
    return results;
  }

  /** Gestos de arrastar: vários exec() viram um único passo de desfazer. */
  beginGesture() { this.gesture = { snap: this.snapshot(), changed: false }; }
  endGesture() {
    if (this.gesture?.changed) this.pushUndo(this.gesture.snap);
    this.gesture = null;
    this.persist();
  }

  /** Define a seleção. Aceita um id, vários ids ou null. */
  get level() { return this.scene.levels.find(l => l.id === this.activeLevel) ?? this.scene.levels[0]; }
  setActiveLevel(id: string) {
    if (!this.scene.levels.some(l => l.id === id) || id === this.activeLevel) return;
    this.activeLevel = id;
    this.select(this.selection.filter(x => this.find(x)?.level === id), this.points.filter(p => this.find(p.id)?.level === id));
    this.emit('settings');
  }
  /** Pode ser clicado/editado na vista 3D (andar visível e destravado). */
  editable3D(s: Shape) { const l = levelOf(this.scene, s); return l.visible && !l.locked; }
  /** Na planta 2D só o andar ativo é editável. */
  editable2D(s: Shape) { return s.level === this.activeLevel && this.editable3D(s); }

  /** Inclui as outras formas do mesmo grupo. */
  withGroups(ids: string[]) {
    const gs = new Set(ids.map(id => this.find(id)?.group).filter(Boolean));
    if (!gs.size) return ids;
    return [...new Set([...ids, ...this.scene.shapes.filter(s => gs.has(s.group)).map(s => s.id)])];
  }
  select(ids: string | string[] | null, points: PointRef[] = []) {
    const list = this.withGroups(ids === null ? [] : Array.isArray(ids) ? [...new Set(ids)] : [ids]);
    for (const p of points) if (!list.includes(p.id)) list.push(p.id);
    const same = !this.openingSel && JSON.stringify([list, points]) === JSON.stringify([this.selection, this.points]);
    this.selection = list; this.points = points.map(p => ({ ...p })); this.openingSel = null;
    if (!same) this.emit('selection');
  }
  selectOpening(id: string | null) {
    if (id === this.openingSel && !this.selection.length) return;
    this.selection = []; this.points = []; this.openingSel = id; this.emit('selection');
  }
  get selectedOpening() { return this.openingSel ? findOpening(this.scene, this.openingSel) : null; }
  /** Ctrl+clique numa forma. */
  toggle(id: string) {
    if (this.isSelected(id)) {
      const out = new Set(this.withGroups([id]));
      this.selection = this.selection.filter(x => !out.has(x)); // tira o grupo inteiro
      this.points = this.points.filter(p => !out.has(p.id)); this.emit('selection');
    }
    else this.select([...this.selection, id], this.points);
  }
  /** Ctrl+clique num ponto. */
  togglePoint(ref: PointRef) {
    const pts = this.isPointSelected(ref.id, ref.i) ? this.points.filter(p => !(p.id === ref.id && p.i === ref.i)) : [...this.points, ref];
    this.select(this.selection, pts);
  }
  private pruneSelection() {
    this.selection = this.selection.filter(id => this.find(id));
    if (this.openingSel && !findOpening(this.scene, this.openingSel)) this.openingSel = null;
    this.points = this.points.filter(p => { const s = this.find(p.id); return s && s.kind === 'poly' && p.i < s.points.length; });
  }
  setSetting<K extends keyof Settings>(k: K, val: Settings[K]) { this.settings[k] = val; this.emit('settings'); }

  undo() { const s = this.undoStack.pop(); if (!s) return; this.redoStack.push(this.snapshot()); this.restore(s); }
  redo() { const s = this.redoStack.pop(); if (!s) return; this.undoStack.push(this.snapshot()); this.restore(s); }
  get canUndo() { return this.undoStack.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }

  toJSON() { return exportScene(this.scene); }
  loadScene(raw: Partial<Scene>) {
    this.pushUndo(this.snapshot()); this.scene = normalizeScene(clone(raw)); this.selection = []; this.points = [];
    this.fixActiveLevel(); this.emit('scene'); this.persist();
  }
  /** Arquivo de projeto completo (formato interno, sem perdas). */
  toProject() { return { format: 'lume-project', version: 3, scene: this.scene }; }
  private fixActiveLevel() { if (!this.scene.levels.some(l => l.id === this.activeLevel)) this.activeLevel = this.scene.levels[0].id; }

  private snapshot() { return JSON.stringify(this.scene); }
  private restore(s: string) {
    this.scene = normalizeScene(JSON.parse(s)); this.fixActiveLevel();
    this.pruneSelection();
    this.emit('scene'); this.persist();
  }
  private pushUndo(s: string) {
    this.undoStack.push(s); if (this.undoStack.length > 200) this.undoStack.shift();
    this.redoStack = []; if (!this.gesture) this.persist();
  }

  // ---- persistência local ----
  persistKey = 'lume-studio:scene';
  persist() { try { localStorage.setItem(this.persistKey, JSON.stringify(this.scene)); } catch { /* sem storage */ } }
  restoreLocal() {
    try { const s = localStorage.getItem(this.persistKey) ?? localStorage.getItem('forma-studio:scene'); /* nome antigo */ if (s) { const sc = JSON.parse(s); if (Array.isArray(sc.shapes)) { this.scene = normalizeScene(sc); this.fixActiveLevel(); } } } catch { /* ignore */ }
  }
}
