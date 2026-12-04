/** Estado do editor + histórico (desfazer/refazer) + eventos. */
import { type Scene, emptyScene, clone } from './scene';
import { type Command, apply, exportScene } from './commands';
import type { Vec2 } from './geometry';
import { worldPoints } from './scene';

export interface Settings { grid: boolean; snap: boolean; smart: boolean; gridStep: number }

type Listener = (reason: 'scene' | 'selection' | 'settings') => void;

export class Store {
  scene: Scene = emptyScene();
  selection: string | null = null;
  settings: Settings = { grid: true, snap: true, smart: true, gridStep: 0.5 };
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private listeners = new Set<Listener>();
  private gesture: { snap: string; changed: boolean } | null = null;

  subscribe(fn: Listener) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(reason: Parameters<Listener>[0]) { this.listeners.forEach(fn => fn(reason)); }

  get selected() { return this.scene.shapes.find(s => s.id === this.selection) ?? null; }
  find(id: string) { return this.scene.shapes.find(s => s.id === id) ?? null; }

  recognizeOptions(): { smart: boolean; snap: boolean; gridStep: number; weldTargets: Vec2[] } {
    return {
      smart: this.settings.smart, snap: this.settings.snap, gridStep: this.settings.gridStep,
      weldTargets: this.scene.shapes.filter(s => s.kind === 'poly').flatMap(worldPoints),
    };
  }

  /** Executa comandos de forma atômica: se um falhar, nada muda. Gera 1 passo de desfazer. */
  exec(cmds: Command | Command[]): (string | null)[] {
    const list = Array.isArray(cmds) ? cmds : [cmds];
    const before = this.snapshot();
    const work = clone(this.scene);
    const ctx = { recognize: this.recognizeOptions() };
    const results = list.map(c => apply(work, c, ctx)); // lança erro antes de tocar no estado real
    this.scene = work;
    if (this.gesture) this.gesture.changed = true;
    else { this.pushUndo(before); }
    if (this.selection && !this.find(this.selection)) this.selection = null;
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

  select(id: string | null) { if (id !== this.selection) { this.selection = id; this.emit('selection'); } }
  setSetting<K extends keyof Settings>(k: K, val: Settings[K]) { this.settings[k] = val; this.emit('settings'); }

  undo() { const s = this.undoStack.pop(); if (!s) return; this.redoStack.push(this.snapshot()); this.restore(s); }
  redo() { const s = this.redoStack.pop(); if (!s) return; this.undoStack.push(this.snapshot()); this.restore(s); }
  get canUndo() { return this.undoStack.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }

  toJSON() { return exportScene(this.scene); }
  loadScene(raw: Scene) { this.pushUndo(this.snapshot()); this.scene = clone(raw); this.selection = null; this.emit('scene'); this.persist(); }

  private snapshot() { return JSON.stringify(this.scene); }
  private restore(s: string) {
    this.scene = JSON.parse(s);
    if (this.selection && !this.find(this.selection)) this.selection = null;
    this.emit('scene'); this.persist();
  }
  private pushUndo(s: string) {
    this.undoStack.push(s); if (this.undoStack.length > 200) this.undoStack.shift();
    this.redoStack = []; if (!this.gesture) this.persist();
  }

  // ---- persistência local ----
  persistKey = 'forma-studio:scene';
  persist() { try { localStorage.setItem(this.persistKey, JSON.stringify(this.scene)); } catch { /* sem storage */ } }
  restoreLocal() {
    try { const s = localStorage.getItem(this.persistKey); if (s) { const sc = JSON.parse(s); if (Array.isArray(sc.shapes)) this.scene = sc; } } catch { /* ignore */ }
  }
}
