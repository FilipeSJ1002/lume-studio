/** Leitura de arquivos de projeto: formato interno (sem perdas) e formato de troca (getScene). */
import { type Scene, normalizeScene, emptyScene, bounds, levelOf, toWorld, toLocal } from './scene';
import type { Command } from './commands';
import { Store } from './store';

export function parseProject(json: unknown): Scene {
  const o = json as Record<string, unknown>;
  if (!o || typeof o !== 'object') throw new Error('arquivo inválido');
  if ((o.format === 'lume-project' || o.format === 'forma-project') && o.scene) /* aceita também o nome antigo */ return normalizeScene(o.scene as Scene);
  if (Array.isArray(o.shapes) && o.shapes.every(s => typeof s === 'object' && s && 'shape' in s)) {
    // formato de troca: recria as formas com comandos (valida tudo)
    const st = new Store();
    st.scene = { ...emptyScene(), ...(o.env && typeof o.env === 'object' ? { env: { ...emptyScene().env, ...(o.env as object) } } : {}), levels: Array.isArray(o.levels) && o.levels.length ? (o.levels as Scene['levels']) : emptyScene().levels };
    // pontos do formato de troca já estão no mundo (com rotação e escala aplicadas):
    // cria sem transformação e depois devolve rotação/escala, mantendo o desenho no lugar
    const src = o.shapes as Record<string, unknown>[];
    st.exec(src.map(s => { const { id: _id, ...rest } = s; return { ...rest, cmd: 'add', ...(rest.shape === 'poly' ? { rotation: 0, scale: 1 } : {}) } as unknown as Command; }));
    st.scene.shapes.forEach((sh, i) => {
      if (typeof src[i].group === 'string') sh.group = src[i].group as string;
      if (typeof src[i].prefab === 'string') sh.prefab = src[i].prefab as string;
      if (src[i].note === true) sh.note = true;
      if (sh.kind !== 'poly') return;
      const rot = Number(src[i].rotation) || 0, sc = Number(src[i].scale) || 1;
      if (rot === 0 && sc === 1) return;
      const w = sh.points.map(p => toWorld(sh, p)), c = sh.ctrl.map(p => (p ? toWorld(sh, p) : null)), op = sh.openings.map(x => toWorld(sh, x.at));
      sh.rotation = rot; sh.scale = sc;
      sh.points = w.map(p => toLocal(sh, p)); sh.ctrl = c.map(p => (p ? toLocal(sh, p) : null));
      sh.openings.forEach((x, k) => (x.at = toLocal(sh, op[k])));
    });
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
