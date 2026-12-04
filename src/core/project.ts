/** Leitura de arquivos de projeto: formato interno (sem perdas) e formato de troca (getScene). */
import { type Scene, normalizeScene, emptyScene, bounds, levelOf } from './scene';
import type { Command } from './commands';
import { Store } from './store';

export function parseProject(json: unknown): Scene {
  const o = json as Record<string, unknown>;
  if (!o || typeof o !== 'object') throw new Error('arquivo inválido');
  if ((o.format === 'lume-project' || o.format === 'forma-project') && o.scene) /* aceita também o nome antigo */ return normalizeScene(o.scene as Scene);
  if (Array.isArray(o.shapes) && o.shapes.every(s => typeof s === 'object' && s && 'shape' in s)) {
    // formato de troca: recria as formas com comandos (valida tudo)
    const st = new Store();
    st.scene = { ...emptyScene(), levels: Array.isArray(o.levels) && o.levels.length ? (o.levels as Scene['levels']) : emptyScene().levels };
    st.exec((o.shapes as Record<string, unknown>[]).map(s => { const { id: _id, ...rest } = s; return { ...rest, cmd: 'add' } as unknown as Command; }));
    return st.scene;
  }
  if (Array.isArray(o.shapes)) return normalizeScene(o as unknown as Scene); // cena interna crua
  throw new Error('formato não reconhecido');
}

/** Resumo em texto da cena (útil para IAs). */
export function summarize(scene: Scene): string {
  const b = bounds(scene.shapes);
  const lines = [
    `${scene.shapes.length} forma(s) em ${scene.levels.length} andar(es).`,
    b ? `Área ocupada: x ${b.minX.toFixed(2)}..${b.maxX.toFixed(2)}, y ${b.minY.toFixed(2)}..${b.maxY.toFixed(2)} m.` : 'Cena vazia.',
    'Andares: ' + scene.levels.map(l => `${l.id} "${l.name}" piso ${l.elevation} m${l.visible ? '' : ' (oculto)'}${l.locked ? ' (travado)' : ''}`).join('; '),
  ];
  for (const s of scene.shapes) {
    const kind = s.kind === 'circle' ? `círculo r=${(s.radius * s.scale).toFixed(2)}` : `${s.closed ? 'polígono' : 'linha'} ${s.points.length} pts`;
    lines.push(`- ${s.id}${s.name ? ` "${s.name}"` : ''}: ${kind}, ${s.closed ? s.mode : 'parede'}, altura ${s.height} m, andar ${levelOf(scene, s).name}, ${s.material} ${s.color}`);
  }
  return lines.join('\n');
}
