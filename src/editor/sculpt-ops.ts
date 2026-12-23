/** Pincel de terreno compartilhado entre a planta 2D e a vista 3D: um traço = um passo de desfazer. */
import type { Vec2 } from '../core/geometry';
import type { Store } from '../core/store';
import { type Shape, toLocal } from '../core/scene';
import { type SculptMode, type PaintLayer, sampleLocal } from '../core/terrain';

/** paint ≠ null: o pincel pinta essa camada em vez de esculpir. */
export interface Brush { radius: number; strength: number; mode: SculptMode; paint: PaintLayer | null }
export type StrokeMode = SculptMode | { paint: PaintLayer };

/** Shift inverte subir/descer. */
export const strokeMode = (b: Brush, e: { shiftKey: boolean }): StrokeMode =>
  b.paint ? { paint: e.shiftKey ? 'erase' : b.paint } : e.shiftKey ? (b.mode === 'raise' ? 'lower' : b.mode === 'lower' ? 'raise' : b.mode) : b.mode;

export class SculptStroke {
  private target?: number;
  private seed = Math.floor(Math.random() * 1e6);
  private last: Vec2 | null = null;
  constructor(private store: Store, readonly id: string, private mode: StrokeMode, at: Vec2) {
    const s = store.find(id)!;
    if (mode === 'flatten') this.target = sampleLocal(s.terrain!, toLocal(s, at)); // aplana na altura onde o traço começou
    store.beginGesture();
    this.dab(at, true);
  }
  dab(at: Vec2, force = false) {
    const b = this.store.brush;
    // espaçamento entre pinceladas: não acumula demais se o mouse parar
    if (!force && this.last && Math.hypot(at.x - this.last.x, at.y - this.last.y) < b.radius * 0.12) return;
    this.last = at;
    if (typeof this.mode === 'object') {
      this.store.exec({ cmd: 'paint', id: this.id, at: [at.x, at.y], radius: b.radius, layer: this.mode.paint, amount: b.strength * 0.35 });
      return;
    }
    const amount = this.mode === 'raise' || this.mode === 'lower' ? b.strength * 0.12 : this.mode === 'noise' ? b.strength * 0.25 : b.strength * 0.6;
    this.store.exec({ cmd: 'sculpt', id: this.id, at: [at.x, at.y], radius: b.radius, amount, mode: this.mode, target: this.target, seed: this.seed, size: Math.max(1, b.radius * 0.8) });
  }
  end() { this.store.endGesture(); }
}

export const isTerrain = (s: Shape | null | undefined): s is Shape => !!s?.terrain;
