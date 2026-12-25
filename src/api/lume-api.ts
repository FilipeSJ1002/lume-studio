/**
 * API pública para IAs e automação. Exposta em window.Lume.
 * Tudo passa pelo mesmo sistema de comandos que a interface usa.
 */
import type { Store } from '../core/store';
import type { Command } from '../core/commands';
import type { Viewport3D } from '../view3d/viewport';
import { parseProject, summarize } from '../core/project';
import { PREFABS } from '../core/prefabs';

export const API_SPEC = {
  name: 'Lume Studio', version: '0.6',
  units: 'metros. Plano: x para a direita, y para baixo (vista de cima). Altura 3D = height, base = elevation.',
  entry: 'window.Lume.run([...comandos])  — atômico: se um comando falhar, nada muda.',
  commands: {
    rect: { x: 'number', y: 'number', w: 'number', h: 'number', '...estilo': '' },
    wall: { points: '[[x,y],...]', closed: 'bool (true = cômodo fechado)', openings: '[{kind, at:[x,y], width, height, sill}, ...] (opcional)', '...estilo': '' },
    add: { shape: "'poly' | 'circle'", points: '[[x,y],...] (poly)', closed: 'bool', curves: '[[segmento,[cx,cy]],...]', center: '[x,y] (circle)', radius: 'number' },
    sketch: { points: '[[x,y],...] traço livre; passa pelo reconhecimento inteligente' },
    update: { id: 'string', '...estilo': '' },
    move: { id: 'string', dx: 'number', dy: 'number' },
    movePoint: { id: 'string', index: 'int', to: '[x,y]' },
    insertPoint: { id: 'string', after: 'int', at: '[x,y]' },
    removePoint: { id: 'string', index: 'int' },
    bend: { id: 'string', segment: 'int (ponto i → i+1)', control: '[x,y] ou null (reta)' },
    movePoints: { points: '[[id, índice], ...]', dx: 'number', dy: 'number' },
    removePoints: { points: '[[id, índice], ...]' },
    connect: { from: '[id, índice]', to: '[id, índice]', merge: 'bool: une duas linhas abertas em uma só' },
    setRadius: { id: 'string', radius: 'number' },
    duplicate: { id: 'string', dx: 'number', dy: 'number' },
    remove: { id: 'string' },
    addLevel: { name: 'texto', elevation: 'altura do piso (padrão: 3 m acima do mais alto)' },
    updateLevel: { id: 'string', name: 'texto', elevation: 'number', visible: 'bool', locked: 'bool' },
    removeLevel: { id: 'string (apaga as formas do andar)' },
    addOpening: { wall: 'id da parede', kind: "'door' | 'window'", at: '[x,y] ponto na parede (é projetado sobre ela)', width: 'm (porta 0.9, janela 1.2)', height: 'm (porta 2.1, janela 1.1)', sill: 'altura do peitoril (janela 1.0, porta 0)' },
    updateOpening: { id: 'string', kind: "'door' | 'window'", at: '[x,y]', width: 'number', height: 'number', sill: 'number' },
    removeOpening: { id: 'string' },
    place: { prefab: 'id de uma peça pronta (veja prefabs)', at: '[x,y] onde colocar', rotation: 'graus (opcional)', scale: 'fator (opcional)', onTop: 'bool (padrão true: assenta sobre o piso embaixo)', group: 'bool (padrão true)', level: 'andar (opcional)', against: 'bool: encosta na parede mais próxima (costas para a parede)' },
    terrain: { x: 'number', y: 'number', w: 'largura (m)', h: 'profundidade (m)', cell: 'tamanho da célula da grade (m, padrão 1)', hills: 'altura dos morros gerados (m, opcional)', seed: 'semente dos morros', size: 'tamanho típico dos morros (m)', '...estilo': 'height = espessura da base (padrão 0,3)' },
    sculpt: { id: 'terreno', at: '[x,y] (sem at = terreno inteiro)', radius: 'raio do pincel (m, padrão 3)', amount: 'm para raise/lower/noise; 0..1 para smooth/flatten', mode: "'raise' | 'lower' | 'smooth' | 'flatten' | 'noise'", target: 'altura do relevo para flatten (m)', seed: 'semente (noise)' },
    copyLevel: { id: 'andar a copiar (padrão: o ativo)', count: 'quantas cópias (1–30, para prédios)', gap: 'pé-direito (padrão: distância até o andar de cima ou topo das paredes)', roof: 'move (padrão: o telhado do topo sobe) | copy | keep', all: 'true copia tudo do andar (padrão: só o que fica dentro das paredes)' },
    label: { at: '[x, y]', text: 'texto (até 120 letras)', size: 'altura da letra (0,6 m)', color: 'cor' },
    flatten: { ids: 'formas (casa, praça, estrada)', blend: 'largura da rampa suave em volta (2,5 m)', to: 'altura do chão (padrão: média embaixo)', move: 'assenta as formas no chão (true)' },
    roof: { ids: '[id, ...] (paredes da casa)', points: 'ou um contorno desenhado [[x,y], ...]', style: 'gable (duas águas) | hip (quatro águas) | shed (uma água) | flat (plano com platibanda)', overhang: 'beiral (m, padrão 0,4)', slope: 'inclinação (graus, padrão 30)', '...estilo': 'material, cor...' },
    paint: { id: 'terreno', layer: "'dirt' | 'sand' | 'rock' | 'grass' | 'snow' | 'erase'", at: '[x,y] (sem at e sem points = terreno todo)', points: '[[x,y],...] caminho', radius: 'm (padrão 1,5)', amount: '0..1 (padrão 1)' },
    scatter: { prefabs: '["pine","tree",...]', count: '1..400', on: 'id de forma fechada (ex.: terreno)', area: '[x, y, w, h] (alternativa a on)', spacing: 'distância mínima (m, padrão 1,6)', seed: 'semente', scaleMin: '0,8', scaleMax: '1,25' },
    setEnv: { time: 'hora 0..24', sky: 'céu realista (bool)', fog: 'névoa 0..1' },
    group: { ids: '[id, ...] (2 ou mais): passam a ser selecionadas e movidas juntas' },
    ungroup: { ids: '[id, ...]: desfaz os grupos dessas formas' },
    againstWall: { ids: '[ids do móvel]', gap: 'folga até a parede (m, padrão 0,02)', maxDist: 'procura parede até (m, padrão 4)' },
    slab: { points: '[[x,y], ...] contorno', height: 'espessura (0,12)', elevation: 'altura no andar', railing: 'guarda-corpo (padrão: só se estiver no alto)', material: 'material', color: 'cor' },
    water: { points: 'traço', closed: 'true = lago, false = rio', width: 'largura do rio (3 m)', smooth: 'suaviza (true)' },
    lights: { level: 'andar (padrão: o ativo)', prefab: 'peça (ceilingLamp)' },
    path: { points: '[[x,y], ...] traçado', width: 'largura (1,4 m)', kind: 'stone | dirt | sand | asphalt | wood | grass (sobre terreno, terra/areia/pedra/grama viram pintura)', closed: 'volta fechada' },
    brush: { points: 'traço do pincel', prefabs: '["tree","pine",...]', radius: 'raio da faixa (4 m)', density: '0..1 (0,6)', spacing: 'distância mínima entre peças (2,2 m)', seed: 'semente' },
    erase: { points: 'traço da borracha', radius: 'raio (3 m)', prefabs: 'só estes tipos (padrão: qualquer peça da biblioteca)' },
    copyStyle: { from: 'id da forma modelo', ids: 'formas que recebem material, cor, variação, desgaste e brilho' },
    stairs: { at: '[x, y] centro da escada', dir: 'sentido de subida 0/90/180/270', width: 'largura (1 m)', level: 'andar de baixo (padrão: ativo)', to: 'andar de cima (padrão: o próximo)',
      riser: 'altura do degrau (0,18)', tread: 'piso do degrau (0,28)', cut: 'abre o vão nas lajes de cima (true)', railing: 'guarda-corpo em volta do vão (true)' },
    ceiling: { level: 'andar (padrão: o ativo)', color: 'cor do forro', material: 'material', height: 'espessura (0,04)' },
    rooms: { level: 'andar (padrão: o ativo)', material: 'material do piso (padrão wood)', names: '[{ at: [x,y], name: "Sala", material?: "tiles" }] dá nome/piso ao cômodo que contém o ponto' },
    floor: { ids: '[id das paredes fechadas]', material: 'wood (padrão), tiles, ceramic...', color: 'cor' },
    along: { prefab: 'peça (fence, lamp, tree, pine, torch...)', path: 'id de uma linha/forma (ou points [[x,y],...])', spacing: 'distância entre peças (m; cerca: 4)', sides: 'center | both | left | right', offset: 'afastamento lateral (m)', align: 'gira a peça na direção do caminho (padrão true)' },
    array: { ids: '[id, ...]', count: 'total de itens incluindo o original (2..200)', dx: 'passo em x (m)', dy: 'passo em y (m)', rotate: 'graus por cópia, girando em volta do centro do conjunto' },
    mirror: { ids: '[id, ...]', axis: "'x' (esquerda↔direita) | 'y' (frente↔trás)", about: 'coordenada do eixo (padrão: centro do conjunto)' },
    clear: {},
  },
  style: {
    name: 'texto', color: '#rrggbb', thickness: 'espessura da parede/linha (m)', height: 'altura 3D (m)',
    elevation: 'base 3D (m), relativa ao andar', rotation: 'graus', scale: 'fator', mode: "'solid' (bloco) | 'walls' (só paredes do contorno)",
    level: 'id do andar (padrão: andar ativo)', material: "'flat' | 'concrete' | 'brick' | 'stone' | 'wood' | 'tiles' | 'metal' | 'ground'",
    variation: 'variação de pigmento 0..1', wear: 'desgaste/sujeira 0..1',
    profile: "forma 3D. Polígonos: 'flat' | 'stairs' (escada) | 'ramp' (rampa) | 'roof' (telhado de duas águas) | 'cone' (pirâmide). Círculos: 'flat' | 'cone' | 'dome' (cúpula) | 'sphere' (esfera/elipsoide com a altura)",
    steps: 'número de degraus da escada (2..100)', dir: 'direção da subida/cumeeira: 0 | 90 | 180 | 270 graus',
  },
  prefabs: Object.fromEntries(PREFABS.map(p => [p.id, `${p.name} (${p.category})`])),
  notes: [
    'Coordenadas de getScene são finais (já com rotação e escala). Em add, rotation/scale giram/escalam os pontos dados em volta do centro deles.',
    'Cômodos: room: true em pisos/contornos mostra nome e área na planta. A peça house2 é uma casa de 2 quartos pronta.',
    'Terrenos: place assenta as peças no relevo. getScene inclui a grade (terrain: cell, nx, ny, h).',
    'run() devolve um id por comando; Lume.created() lista todas as formas criadas pelo último run (no MCP: "Formas criadas").',
  ],
  example: [
    { cmd: 'terrain', x: -20, y: -20, w: 50, h: 50, hills: 0, height: 0.1, name: 'terreno' },
    { cmd: 'rect', x: 0, y: 0, w: 10, h: 8, height: 0.2, material: 'tiles', color: '#d9d6cf', name: 'piso' },
    { cmd: 'wall', points: [[0, 0], [10, 0], [10, 8], [0, 8]], closed: true, height: 3, thickness: 0.2, material: 'brick', color: '#a5532f', variation: 0.6, wear: 0.3, name: 'paredes',
      openings: [{ kind: 'door', at: [5, 8] }, { kind: 'window', at: [0, 4] }] },
    { cmd: 'add', shape: 'circle', center: [5, 4], radius: 0.4, height: 3, color: '#c9a27e', name: 'coluna' },
    { cmd: 'rect', x: 7, y: 5, w: 1, h: 3, height: 3, profile: 'stairs', steps: 16, dir: 270, material: 'wood', name: 'escada' },
    { cmd: 'place', prefab: 'tree', at: [-3, 2] },
    { cmd: 'place', prefab: 'fence', at: [5, 11] },
  ],
};

export function createApi(store: Store, view3d: Viewport3D) {
  const run = (cmds: Command | Command[]) => store.exec(cmds);
  const api = {
    help: () => API_SPEC,
    run,
    /** Ids de todas as formas criadas pelo último run (peças, cópias, desenhos). */
    created: () => [...store.lastCreated],
    /** Catálogo de peças prontas para o comando place. */
    prefabs: () => PREFABS.map(p => ({ id: p.id, name: p.name, category: p.category })),
    getScene: () => store.toJSON(),
    /** Substitui a cena por um JSON no formato de getScene(). */
    loadScene(json: unknown) { store.loadScene(parseProject(json)); },
    /** Projeto completo no formato interno (sem perdas). */
    getProject: () => store.toProject(),
    /** Resumo legível da cena. */
    summary: () => summarize(store.scene),
    /** Andar onde formas novas são criadas. */
    setActiveLevel: (id: string) => store.setActiveLevel(id),
    /** Seleciona formas (e opcionalmente pontos [[id, índice], ...]). */
    select: (ids: string | string[] | null, points: [string, number][] = []) => store.select(ids, points.map(([id, i]) => ({ id, i }))),
    undo: () => store.undo(),
    redo: () => store.redo(),
    /** Exporta GLB (glTF binário) como ArrayBuffer. */
    /** { collision: true } adiciona colisões no padrão do Godot (nós "-colonly"). */
    exportGLB: (opts: { collision?: boolean } = {}) => view3d.exportGLB(opts),
    exportOBJ: () => view3d.exportOBJ(),
    /** Imagem PNG (data URL) da vista 3D: útil para a IA "ver" o resultado. */
    snapshot3D: () => view3d.renderer.domElement.toDataURL('image/png'),
    /** Interno (testes automatizados): posição na tela de um ponto 3D [x, altura, y]. */
    _screen3D: ([x, h, y]: [number, number, number]) => view3d.toClient(x, h, y),
  };
  const shortcuts = Object.fromEntries(
    Object.keys(API_SPEC.commands).map(k => [k, (o: Record<string, unknown> = {}) => run({ ...o, cmd: k } as Command)[0]]),
  );
  return Object.assign(api, shortcuts);
}
