/** Monta a interface: barra superior, ferramentas laterais, painel de propriedades e painéis flutuantes. */
import { ALONG_SETS, SCATTER_SETS, PATH_KINDS, type PathKind } from '../core/tool-sets';
import './styles.css';
import { icons } from './icons';
import type { Store } from '../core/store';
import type { Command } from '../core/commands';
import { type Shape, type MaterialKind, type Profile, MATERIALS, MATERIAL_COLORS, profilesFor, levelOf, baseY, bounds, isWall, roomArea } from '../core/scene';
import { PREFAB_CATEGORIES } from '../core/prefabs';
import { type SculptMode, type PaintLayer, SCULPT_MODES, PAINT_LAYERS } from '../core/terrain';
import { type UserPrefab, builtinList, prefabShapes, packShapes, thumbnail, loadUserPrefabs, saveUserPrefabs } from './library';
import type { Vec2 } from '../core/geometry';
import { textureFor } from '../view3d/materials';
import { PlanEditor, type Tool } from '../editor/plan-editor';
import { Viewport3D } from '../view3d/viewport';
import { Editor3D } from '../view3d/editor3d';
import { WalkMode } from '../view3d/walk';
import { API_SPEC, createApi } from '../api/lume-api';
import { parseProject } from '../core/project';
import { TEMPLATES, findTemplate } from '../core/templates';
import { connectInfo, connectSelected, deleteSelection, duplicateSelection } from '../editor/selection-ops';

const PALETTE = ['#3ddc84', '#e6e8ea', '#8a939a', '#4b5258', '#4aa3ff', '#ffb547', '#ff5d6c', '#b57bff', '#c9a27e', '#7a5c3e'];
const MAT_NAMES: Record<MaterialKind, string> = { flat: 'Liso', concrete: 'Concreto', brick: 'Tijolo', stone: 'Pedra', wood: 'Madeira', tiles: 'Cerâmica', metal: 'Metal', ground: 'Terreno', water: 'Água' };
/** Cor sugerida ao escolher um material. */
const SUGGESTED = MATERIAL_COLORS;
const PROFILE_NAMES: Record<Profile, string> = { flat: 'Bloco', stairs: 'Escada', ramp: 'Rampa', roof: 'Duas águas', hip: 'Quatro águas', cone: 'Cone', dome: 'Cúpula', sphere: 'Esfera' };
const TOOLS: { id: Tool; label: string; key: string }[] = [
  { id: 'select', label: 'Selecionar e editar', key: 'V' },
  { id: 'pencil', label: 'Lápis inteligente', key: 'D' },
  { id: 'wall', label: 'Parede (clique ponto a ponto)', key: 'W' },
  { id: 'roof', label: 'Telhado: clique o contorno (duas águas, quatro águas, uma água ou plano)', key: 'O' },
  { id: 'slab', label: 'Laje, varanda ou deck (clique ponto a ponto)', key: 'L' },
  { id: 'path', label: 'Caminho / estrada (clique ponto a ponto)', key: 'U' },
  { id: 'fence', label: 'Cerca, muro ou fileira (clique ponto a ponto)', key: 'Q' },
  { id: 'water', label: 'Água: arraste uma volta para lago ou um traço para rio', key: 'A' },
  { id: 'text', label: 'Texto na planta: clique onde escrever', key: 'X' },
  { id: 'nature', label: 'Pincel de natureza (arraste; Shift apaga)', key: 'N' },
  { id: 'style', label: 'Copiar estilo: clique numa forma e depois nas outras', key: 'I' },
  { id: 'rect', label: 'Retângulo', key: 'R' },
  { id: 'circle', label: 'Círculo', key: 'C' },
  { id: 'door', label: 'Porta (clique numa parede)', key: 'P' },
  { id: 'window', label: 'Janela (clique numa parede)', key: 'J' },
  { id: 'sculpt', label: 'Esculpir terreno (Shift inverte)', key: 'T' },
  { id: 'measure', label: 'Trena: arraste para medir (Shift trava ângulo)', key: 'M' },
  { id: 'pan', label: 'Mover vista', key: 'H' },
];
type ViewMode = '2d' | 'split' | '3d';
const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

export function mountApp(root: HTMLElement, store: Store) {
  root.innerHTML = `
  <header>
    <div class="logo">LUME<b>.</b> STUDIO</div>
    <button id="undo" title="Desfazer (Ctrl+Z)">${icons.undo}</button>
    <button id="redo" title="Refazer (Ctrl+Shift+Z)">${icons.redo}</button>
    <div class="sep"></div>
    <button id="tGrid" title="Grade (G)">${icons.grid}Grade</button>
    <button id="tSnap" title="Ímã na grade (S)">${icons.magnet}Ímã</button>
    <button id="tSmart" title="Correção inteligente de retas">${icons.smart}Retas inteligentes</button>
    <button id="tDims" title="Cotas: comprimento de cada parede na planta">${icons.measure}Cotas</button>
    <div class="spacer"></div>
    <div class="seg" id="viewSeg">
      <button data-v="2d" title="Planta (1)">2D</button><button data-v="split" title="Dividido (2)">Dividido</button><button data-v="3d" title="3D (3)">3D</button>
    </div>
    <div class="spacer"></div>
    <button id="bLib" title="Biblioteca de peças (B)">${icons.library}Peças</button>
    <button id="bOpen" title="Abrir projeto ou começar de um modelo">${icons.open}Abrir</button>
    <div id="openPop" class="pop" style="right:auto;left:var(--openX,auto)"><button data-o="file">${icons.open}Abrir arquivo… <small>.json</small></button><div class="sep">Modelos prontos</div>
      ${TEMPLATES.map(t => `<button data-o="${t.id}"><span>${t.name}<small class="d">${t.desc}</small></span></button>`).join('')}</div>
    <input type="file" id="fOpen" accept=".json,application/json" hidden>
    <button id="bAI" title="Comandos para IA">${icons.ai}IA</button>
    <button id="bClear" title="Limpar tudo">${icons.trash}</button>
    <button id="bExport" class="primary">${icons.download}Exportar</button>
  </header>
  <nav>
    ${TOOLS.map(t => `<button data-tool="${t.id}" data-tip="${t.label} (${t.key})" aria-label="${t.label}">${icons[t.id]}</button>`).join('')}
    <div style="flex:1"></div>
    <button id="bFit" data-tip="Centralizar (F)" aria-label="Centralizar">${icons.fit}</button>
  </nav>
  <main id="views" class="split">
    <div class="pane" id="pane2d"><canvas id="cv2d"></canvas><span class="tag">Planta</span></div>
    <div class="pane" id="pane3d"><span class="tag" id="tag3d">3D</span><button id="bEnv" title="Céu, hora do dia e névoa">${icons.sun}Ambiente</button><button id="bWalk" title="Andar pelo mapa em primeira pessoa (K)">${icons.walk}Caminhar</button><button id="bPhoto" title="Baixa uma foto em alta resolução desta vista 3D (sem seleção)">${icons.camera}Foto</button><div id="envPop"></div></div>
  </main>
  <aside><div id="levels"></div><div id="props"></div></aside>
  <footer><span id="stTool"></span><span id="stPos"></span><span id="stCount"></span><span class="spacer"></span>
    <span><span class="k">Scroll</span> zoom · <span class="k">Espaço</span> arrastar · <span class="k">Del</span> apagar · <span class="k">Ctrl+clique</span> somar · <span class="k">Ctrl+A</span> tudo · <span class="k">Ctrl+D</span> duplicar · <span class="k">Ctrl+G</span> agrupar · <span class="k">B</span> peças</span></footer>
  <div class="pop" id="ai">
    <h3 style="color:var(--accent)">Comandos (humanos e IA)</h3>
    <p>Lista de comandos JSON. Uma IA também pode usar <code>window.Lume</code> (veja <code>Lume.help()</code>).</p>
    <textarea id="aiText" spellcheck="false"></textarea>
    <div class="btns"><button id="aiScene">Ver cena</button><button id="aiHelp">Referência</button><button id="aiRun" class="primary">Executar</button></div>
  </div>
  <div class="pop" id="lib"></div>
  <div class="pop" id="exp">
    <button data-exp="glb">glTF binário <small>.glb</small></button>
    <button data-exp="glbcol" title="Cada forma leva uma colisão: o Godot cria os corpos sozinho ao importar">glTF para jogo, com colisões <small>.glb</small></button>
    <button data-exp="obj">OBJ <small>.obj</small></button>
    <button data-exp="photo" title="Imagem da vista 3D atual, em alta resolução">Foto da vista 3D <small>.png</small></button>
    <button data-exp="png" title="Planta do andar ativo com nomes, áreas e escala">Imagem da planta <small>.png</small></button>
    <button data-exp="json">Projeto Lume <small>.lume.json</small></button>
    <button data-exp="copy">Copiar JSON da cena</button>
  </div>
  <div id="toast"></div>`;

  const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  let tt = 0;
  const toast = (m: string) => { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(tt); tt = window.setTimeout(() => t.classList.remove('show'), 1800); };
  const safe = (fn: () => void) => { try { fn(); } catch (e) { toast((e as Error).message); } };

  const plan = new PlanEditor($<HTMLCanvasElement>('cv2d'), store);
  const view3d = new Viewport3D($('pane3d'), store);
  const ed3d = new Editor3D(view3d, store, () => plan.tool, toast);
  plan.onToast = toast;
  const walk = new WalkMode(view3d);
  plan.onCursor = p => ($('stPos').textContent = `x ${p.x.toFixed(2)}  y ${p.y.toFixed(2)}`);
  (window as unknown as { Lume: unknown }).Lume = Object.assign(createApi(store, view3d), {
    /** Modo caminhar em primeira pessoa (para conferir a escala do mapa). */
    /** PNG da planta do andar ativo (Blob). */
    exportPlanPNG: (title?: string) => plan.exportPNG(title),
    /** PNG da vista 3D em alta resolução (Blob). */
    photo3D: () => view3d.photo(),
    walk: { start: () => walk.start(), stop: () => walk.stop(), get active() { return walk.active; }, get position() { return walk.position; }, goTo: (x: number, y: number, facing?: number, fromY?: number) => walk.goTo(x, y, facing, fromY) },
  });

  // ----- ferramentas e vista -----
  const setTool = (t: Tool) => {
    plan.setTool(t);
    ed3d.refresh();
    document.querySelectorAll<HTMLElement>('nav [data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
    $('tag3d').textContent = t === 'select' ? '3D · arraste no vazio: caixa de seleção · botão direito: girar · Shift+direito: mover' : '3D · arraste para girar · botão direito: mover';
    $('stTool').innerHTML = `Ferramenta: <span class="k">${TOOLS.find(x => x.id === t)!.label}</span>`;
    renderProps();
  };
  document.querySelectorAll<HTMLElement>('nav [data-tool]').forEach(b => (b.onclick = () => setTool(b.dataset.tool as Tool)));
  const setView = (m: ViewMode) => {
    $('views').className = m === 'split' ? 'split' : m === '2d' ? 'only2d' : 'only3d';
    document.querySelectorAll<HTMLElement>('#viewSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === m));
    try { localStorage.setItem('lume-studio:view', m); } catch { /* */ }
  };
  document.querySelectorAll<HTMLElement>('#viewSeg button').forEach(b => (b.onclick = () => setView(b.dataset.v as ViewMode)));
  $('bFit').onclick = () => { plan.fit(); view3d.fit(); };
  // ----- ambiente (céu, hora, névoa) -----
  const hhmm = (t: number) => `${String(Math.floor(t) % 24).padStart(2, '0')}:${String(Math.round((t % 1) * 60) % 60).padStart(2, '0')}`;
  const renderEnv = () => {
    const env = store.scene.env, el = $('envPop');
    el.innerHTML = `<div class="row"><label>Hora do dia <span id="eTv">${hhmm(env.time)}</span></label><input type="range" id="eT" min="0" max="24" step="0.25" value="${env.time}">
        <div class="ticks"><span>0h</span><span>6h</span><span>12h</span><span>18h</span><span>24h</span></div></div>
      <div class="row btns">${[['Manhã', 8], ['Meio-dia', 12.5], ['Tarde', 16.5], ['Pôr do sol', 17.6], ['Noite', 22]].map(([n, t]) => `<button data-t="${t}">${n}</button>`).join('')}</div>
      <div class="row btns"><button id="ePlay" class="${view3d.dayPreview !== null ? 'on' : ''}" title="Pré-visualiza o ciclo de 24 h (a hora salva não muda)">${view3d.dayPreview !== null ? '■ Parar' : '▶ Ver o dia passar'}</button></div>
      <div class="row"><label>Névoa <span id="eFv">${Math.round(env.fog * 100)}%</span></label><input type="range" id="eF" min="0" max="1" step="0.05" value="${env.fog}"></div>
      <div class="row"><label class="chk"><input type="checkbox" id="eS" ${env.sky ? 'checked' : ''}> Céu realista <span style="color:var(--muted)">(desligado: fundo escuro de editor)</span></label></div>
      <div class="help">À noite, formas com <b>Brilho</b> (postes, tochas) acendem e iluminam em volta.</div>`;
    const slide = (id: string, key: 'time' | 'fog', label: (n: number) => string) => {
      const inp = $<HTMLInputElement>(id);
      inp.onpointerdown = () => { if (view3d.dayPreview !== null) { view3d.playDay(false); $('ePlay').classList.remove('on'); $('ePlay').textContent = '▶ Ver o dia passar'; } store.beginGesture(); };
      inp.oninput = () => { $(id + 'v').textContent = label(+inp.value); safe(() => store.exec({ cmd: 'setEnv', [key]: +inp.value })); };
      inp.onchange = () => store.endGesture();
    };
    slide('eT', 'time', hhmm); slide('eF', 'fog', n => Math.round(n * 100) + '%');
    el.querySelectorAll<HTMLElement>('[data-t]').forEach(b => (b.onclick = () => safe(() => { view3d.playDay(false); store.exec({ cmd: 'setEnv', time: +b.dataset.t!, sky: true }); renderEnv(); })));
    $('ePlay').onclick = () => { view3d.playDay(view3d.dayPreview === null); renderEnv(); };
    $<HTMLInputElement>('eS').onchange = e => safe(() => store.exec({ cmd: 'setEnv', sky: (e.target as HTMLInputElement).checked }));
  };
  view3d.onFrame.push(() => { if (view3d.dayPreview !== null && $('envPop').classList.contains('open')) { const e = document.getElementById('eTv'); if (e) e.textContent = hhmm(view3d.dayPreview); } });
  $('bEnv').onclick = () => { const open = !$('envPop').classList.contains('open'); if (open) renderEnv(); $('envPop').classList.toggle('open', open); $('bEnv').classList.toggle('on', open); };
  walk.onChange = on => { $('bWalk').classList.toggle('on', on); $('bWalk').innerHTML = `${icons.walk}${on ? 'Sair (Esc)' : 'Caminhar'}`; };
  $('bPhoto').onclick = async () => {
    const sel = [...store.selection]; store.select([]);
    try { const d = new Date(), stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
      download(await view3d.photo(), `lume-foto-${stamp}.png`, 'image/png'); toast('Foto salva em alta resolução'); }
    catch (e) { toast((e as Error).message); } finally { store.select(sel); }
  };
  $('bWalk').onclick = () => {
    if (walk.active) return walk.stop();
    if ($('views').className === 'only2d') setView('3d');
    walk.start(); toast('Clique na vista para olhar com o mouse · Esc sai');
  };

  // ----- barra superior -----
  const syncTop = () => {
    $('tGrid').classList.toggle('on', store.settings.grid);
    $('tSnap').classList.toggle('on', store.settings.snap);
    $('tSmart').classList.toggle('on', store.settings.smart);
    $('tDims').classList.toggle('on', store.settings.dims);
    $<HTMLButtonElement>('undo').disabled = !store.canUndo;
    $<HTMLButtonElement>('redo').disabled = !store.canRedo;
    const rooms = store.scene.shapes.filter(x => x.level === store.activeLevel && x.room && x.closed);
    const area = rooms.reduce((t, r) => t + roomArea(store.scene, r), 0);
    $('stCount').textContent = `${store.scene.shapes.length} forma(s)` + (rooms.length ? ` · ${rooms.length} cômodo(s) · ${area.toFixed(1).replace('.', ',')} m² úteis` : '');
  };
  $('tGrid').onclick = () => store.setSetting('grid', !store.settings.grid);
  $('tSnap').onclick = () => store.setSetting('snap', !store.settings.snap);
  $('tSmart').onclick = () => store.setSetting('smart', !store.settings.smart);
  $('tDims').onclick = () => store.setSetting('dims', !store.settings.dims);
  $('undo').onclick = () => store.undo();
  $('redo').onclick = () => store.redo();
  $('bClear').onclick = () => { if (store.scene.shapes.length) { store.exec({ cmd: 'clear' }); toast('Tudo apagado · Ctrl+Z desfaz'); } };

  // ----- painéis flutuantes -----
  const pops = ['ai', 'exp', 'lib'];
  const togglePop = (id: string) => pops.forEach(p => $(p).classList.toggle('open', p === id && !$(p).classList.contains('open')));
  $('bAI').onclick = () => togglePop('ai');
  $('bExport').onclick = () => togglePop('exp');
  $('bLib').onclick = () => { renderLib(); togglePop('lib'); };

  // ----- biblioteca de peças -----
  /** Móveis que, soltos perto de uma parede (até 1,4 m), já nascem encostados nela. */
  const WALL_FURNITURE = new Set(['sofa', 'tv', 'wardrobe', 'kitchen', 'fridge', 'toilet', 'sink', 'bed', 'bench']);
  let userPrefabs: UserPrefab[] = loadUserPrefabs();
  /** Cria uma peça (pronta ou do usuário) em `at` e seleciona. */
  const placePrefab = (ref: string, at: Vec2) => safe(() => {
    if (ref.startsWith('user:')) {
      const up = userPrefabs.find(u => u.id === ref.slice(5)); if (!up) return;
      store.exec({ cmd: 'place', shapes: up.shapes, at: [at.x, at.y], group: up.shapes.length > 1 });
    } else store.exec({ cmd: 'place', prefab: ref, at: [at.x, at.y], ...(WALL_FURNITURE.has(ref) ? { against: 1.4 } : {}) });
    store.select(store.lastCreated); setTool('select');
    toast('Peça colocada · arraste para posicionar · E encosta na parede');
  });
  const renderLib = () => {
    const items = builtinList();
    const card = (ref: string, name: string, shapes: () => Shape[], del = false) =>
      `<button class="pf" draggable="true" data-pf="${esc(ref)}" title="${esc(name)}: clique para colocar no centro, ou arraste para a vista">
        <img src="${thumbnail(ref + (del ? ':' + JSON.stringify(shapes()).length : ''), shapes())}" alt=""><span>${esc(name)}</span>${del ? `<span class="x" data-del="${esc(ref)}" title="Apagar peça">×</span>` : ''}</button>`;
    $('lib').innerHTML = `<div class="hint">Clique para colocar no centro da planta, ou arraste até o 2D ou o 3D.</div>
      ${PREFAB_CATEGORIES.map(cat => `<h4>${cat}</h4><div class="pfs">${items.filter(i => i.category === cat).map(i => card(i.id, i.name, () => prefabShapes(i.id))).join('')}</div>`).join('')}
      <h4>Minhas peças</h4>${userPrefabs.length ? `<div class="pfs">${userPrefabs.map(u => card('user:' + u.id, u.name, () => u.shapes, true)).join('')}</div>`
        : `<div class="hint">Selecione formas e use <b>Salvar como peça</b> no painel para reutilizar aqui.</div>`}`;
    $('lib').querySelectorAll<HTMLElement>('.pf').forEach(b => {
      b.onclick = e => {
        const del = (e.target as HTMLElement).dataset.del;
        if (del) { userPrefabs = userPrefabs.filter(u => 'user:' + u.id !== del); saveUserPrefabs(userPrefabs); renderLib(); return; }
        $('lib').classList.remove('open'); placePrefab(b.dataset.pf!, plan.center);
      };
      b.ondragstart = e => { e.dataTransfer!.setData('text/lume-prefab', b.dataset.pf!); e.dataTransfer!.effectAllowed = 'copy'; };
    });
  };
  // soltar peças nas vistas
  const dropTarget = (pane: string, point: (e: MouseEvent) => Vec2 | null) => {
    const el = $(pane);
    el.addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('text/lume-prefab')) { e.preventDefault(); el.classList.add('drop'); } });
    el.addEventListener('dragleave', () => el.classList.remove('drop'));
    el.addEventListener('drop', e => {
      el.classList.remove('drop');
      const ref = e.dataTransfer?.getData('text/lume-prefab'); if (!ref) return;
      e.preventDefault(); e.stopPropagation(); $('lib').classList.remove('open');
      const p = point(e); if (p) placePrefab(ref, p);
    });
  };
  dropTarget('pane2d', e => plan.dropPoint(e));
  dropTarget('pane3d', e => ed3d.dropPoint(e));

  // ----- copiar / colar -----
  let clip: { shapes: Shape[]; at: Vec2; n: number } | null = null;
  const copySel = () => {
    const list = store.selectedShapes; if (!list.length) return false;
    const b = bounds(list)!;
    clip = { shapes: packShapes(list), at: { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }, n: 0 };
    return true;
  };
  const paste = () => safe(() => {
    if (!clip) return;
    clip.n++;
    const off = store.settings.gridStep * 2 * clip.n;
    store.exec({ cmd: 'place', shapes: clip.shapes, at: [clip.at.x + off, clip.at.y + off], group: 'keep', onTop: false });
    store.select(store.lastCreated); toast(`${store.lastCreated.length} forma(s) colada(s)`);
  });
  $<HTMLTextAreaElement>('aiText').value = JSON.stringify(API_SPEC.example, null, 1);
  $('aiRun').onclick = () => safe(() => {
    const r = store.exec(JSON.parse($<HTMLTextAreaElement>('aiText').value) as Command[]);
    toast(`${r.length} comando(s) executado(s)`); plan.fit(); view3d.fit();
  });
  $('aiScene').onclick = () => ($<HTMLTextAreaElement>('aiText').value = JSON.stringify(store.toJSON(), null, 1));
  $('aiHelp').onclick = () => ($<HTMLTextAreaElement>('aiText').value = JSON.stringify(API_SPEC, null, 1));

  const download = (data: BlobPart, name: string, type: string) => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  document.querySelectorAll<HTMLElement>('#exp [data-exp]').forEach(b => (b.onclick = async () => {
    $('exp').classList.remove('open');
    try {
      const k = b.dataset.exp;
      if (k === 'glb') { download(await view3d.exportGLB(), 'lume-cena.glb', 'model/gltf-binary'); toast('GLB exportado'); }
      if (k === 'glbcol') { download(await view3d.exportGLB({ collision: true }), 'lume-mapa.glb', 'model/gltf-binary'); toast('GLB com colisões exportado'); }
      if (k === 'photo') { const sel = [...store.selection]; store.select([]); try { download(await view3d.photo(), 'lume-foto.png', 'image/png'); } finally { store.select(sel); } toast('Foto exportada'); }
      if (k === 'png') { download(await plan.exportPNG(), 'lume-planta.png', 'image/png'); toast('Planta exportada'); }
      if (k === 'obj') { download(view3d.exportOBJ(), 'lume-cena.obj', 'text/plain'); toast('OBJ exportado'); }
      if (k === 'json') { download(JSON.stringify(store.toProject()), 'projeto.lume.json', 'application/json'); toast('Projeto salvo'); }
      if (k === 'copy') { await navigator.clipboard.writeText(JSON.stringify(store.toJSON(), null, 2)); toast('JSON copiado'); }
    } catch (e) { toast('Falhou: ' + (e as Error).message); }
  }));

  $('bOpen').onclick = e => {
    e.stopPropagation(); const r = $('bOpen').getBoundingClientRect();
    $('openPop').style.left = Math.min(innerWidth - 312, r.left) + 'px'; $('openPop').classList.toggle('open');
  };
  $('openPop').querySelectorAll<HTMLElement>('[data-o]').forEach(b => (b.onclick = () => {
    $('openPop').classList.remove('open');
    if (b.dataset.o === 'file') $<HTMLInputElement>('fOpen').click(); else useTemplate(b.dataset.o!);
  }));
  document.addEventListener('pointerdown', e => { if (!(e.target as HTMLElement).closest('#openPop,#bOpen')) $('openPop').classList.remove('open'); });
  $<HTMLInputElement>('fOpen').onchange = async e => {
    const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return;
    try { store.loadScene(parseProject(JSON.parse(await f.text()))); plan.fit(); view3d.fit(); toast(`Projeto aberto: ${f.name}`); }
    catch (err) { toast('Não foi possível abrir: ' + (err as Error).message); }
    (e.target as HTMLInputElement).value = '';
  };
  // arrastar e soltar um arquivo de projeto na janela
  addEventListener('dragover', e => e.preventDefault());
  addEventListener('drop', async e => {
    e.preventDefault(); const f = e.dataTransfer?.files[0]; if (!f) return; // peças são tratadas nas vistas
    try { store.loadScene(parseProject(JSON.parse(await f.text()))); plan.fit(); view3d.fit(); toast(`Projeto aberto: ${f.name}`); }
    catch (err) { toast('Não foi possível abrir: ' + (err as Error).message); }
  });

  // ----- painel de propriedades -----
  const swatches = (cur: string) =>
    PALETTE.map(c => `<div class="sw ${c === cur ? 'on' : ''}" data-c="${c}" style="background:${c}" title="${c}"></div>`).join('') +
    `<input type="color" id="pColor" value="${cur}" title="Outra cor">`;
  const slider = (k: keyof Shape, label: string, min: number, max: number, step: number, val: number, fmt: (n: number) => string) =>
    `<div class="row"><label>${label} <span id="v_${k}">${fmt(val)}</span></label><input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${val}"></div>`;
  const FMT: Record<string, (n: number) => string> = {
    thickness: n => n.toFixed(2) + ' m', height: n => n.toFixed(2) + ' m', elevation: n => n.toFixed(2) + ' m',
    rotation: n => n + '°', scale: n => Math.round(n * 100) + '%',
    steps: n => String(n),
    variation: n => Math.round(n * 100) + '%', wear: n => Math.round(n * 100) + '%', glow: n => Math.round(n * 100) + '%',
  };
  const matButtons = (list: Shape[]) => {
    const cur = list.every(x => x.material === list[0].material) ? list[0].material : null;
    return MATERIALS.map(m => {
      const thumb = textureFor({ material: m, color: m === 'flat' ? list[0].color : SUGGESTED[m], variation: 0.5, wear: 0 }, 64).color.toDataURL();
      return `<button class="mat ${m === cur ? 'on' : ''}" data-mat="${m}" title="${MAT_NAMES[m]}"><img src="${thumb}" alt=""><span>${MAT_NAMES[m]}</span></button>`;
    }).join('');
  };

  /** Distância do topo da base da forma até o piso do próximo andar acima (para escadas). */
  const nextLevelGap = (x: Shape) => {
    const b = baseY(store.scene, x), cur = levelOf(store.scene, x);
    const above = store.scene.levels.filter(l => l.elevation > cur.elevation + 0.01).sort((a, c) => a.elevation - c.elevation)[0];
    return above ? Math.round((above.elevation - b) * 100) / 100 : null;
  };
  const renderOpening = () => {
    const el = $('props'), f = store.selectedOpening!, o = f.opening;
    const sl = (k: 'width' | 'height' | 'sill', label: string, min: number, max: number) =>
      `<div class="row"><label>${label} <span id="ov_${k}">${o[k].toFixed(2)} m</span></label><input type="range" data-ok="${k}" min="${min}" max="${max}" step="0.05" value="${o[k]}"></div>`;
    el.innerHTML = `<h3>${o.kind === 'door' ? 'Porta' : 'Janela'} selecionada</h3>
      <div class="row"><label>Tipo</label><div class="seg" id="oKind"><button data-k="door" class="${o.kind === 'door' ? 'on' : ''}">Porta</button><button data-k="window" class="${o.kind === 'window' ? 'on' : ''}">Janela</button></div></div>
      ${sl('width', 'Largura', 0.3, 6)}${sl('height', 'Altura', 0.3, Math.max(3, f.shape.height))}${sl('sill', o.kind === 'door' ? 'Elevação do piso' : 'Peitoril', 0, Math.max(2.5, f.shape.height - 0.3))}
      <div class="row btns"><button id="oDel">Apagar</button></div>
      <div class="help">Arraste a abertura para deslizar ao longo da parede.<br>Na parede ela vira um vão de verdade no 3D e na exportação.</div>`;
    el.querySelectorAll<HTMLElement>('#oKind button').forEach(b => (b.onclick = () => safe(() => store.exec({ cmd: 'updateOpening', id: o.id, kind: b.dataset.k as 'door' | 'window' }))));
    el.querySelectorAll<HTMLInputElement>('input[data-ok]').forEach(inp => {
      const k = inp.dataset.ok!;
      inp.onpointerdown = () => store.beginGesture();
      inp.oninput = () => { $('ov_' + k).textContent = (+inp.value).toFixed(2) + ' m'; safe(() => store.exec({ cmd: 'updateOpening', id: o.id, [k]: +inp.value } as Command)); };
      inp.onchange = () => store.endGesture();
    });
    $('oDel').onclick = () => safe(() => deleteSelection(store));
  };

  const repeatState = { count: 3, dir: 'x' as 'x' | 'y', gap: 0 };
  const groupSel = () => safe(() => { if (store.selection.length > 1) { store.exec({ cmd: 'group', ids: store.selection }); toast('Agrupado · Ctrl+Shift+G desfaz o grupo'); } });
  const ungroupSel = () => safe(() => { if (store.selectedShapes.some(x => x.group)) { const ids = [...store.selection]; store.exec({ cmd: 'ungroup', ids }); store.select(ids); toast('Grupo desfeito'); } });
  const SCULPT_NAMES: Record<SculptMode, string> = { raise: 'Subir', lower: 'Descer', smooth: 'Suavizar', flatten: 'Aplanar', noise: 'Morros' };
  const newTerrain = { w: 40, d: 40, cell: 1, hills: true };
  const terrains = () => store.scene.shapes.filter(x => x.terrain && x.level === store.activeLevel);
  /** Opções das ferramentas Caminho, Cerca, Pincel de natureza e Copiar estilo. */
  const renderToolOpts = () => {
    const el = $('props'), T = store.tools, t = plan.tool;
    const range = (id: string, label: string, min: number, max: number, step: number, val: number, unit: string) =>
      `<div class="row"><label>${label} <span id="${id}v">${val.toFixed(step < 1 ? 1 : 0).replace('.', ',')}${unit}</span></label><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${val}"></div>`;
    const lineHelp = `<div class="help"><span class="badge">Clique</span> ponto a ponto · <span class="badge">Duplo clique</span>, <span class="badge">Enter</span> ou botão direito termina · clicar no primeiro ponto fecha a volta · <span class="badge">Esc</span> cancela</div>`;
    if (t === 'path') el.innerHTML = `<h3>Caminho / estrada</h3>
      <div class="row"><label>Tipo</label><div class="seg wrap" id="pKind">${(Object.keys(PATH_KINDS) as PathKind[]).map(k => `<button data-k="${k}" class="${T.path.kind === k ? 'on' : ''}"><i class="sw" style="background:${PATH_KINDS[k].color}"></i>${PATH_KINDS[k].name}</button>`).join('')}</div></div>
      ${range('pW', 'Largura', 0.5, 12, 0.1, T.path.width, ' m')}
      <div class="row"><label>Atalhos</label><div class="seg" id="pPre">${[['Trilha', 0.8], ['Calçada', 1.4], ['Rua', 6], ['Avenida', 10]].map(([n, w]) => `<button data-w="${w}">${n}</button>`).join('')}</div></div>
      ${lineHelp}<div class="help">Sobre um terreno, terra, areia, pedra e grama viram pintura do solo e acompanham o relevo. Fora dele, o caminho vira uma faixa de piso.</div>`;
    if (t === 'roof') el.innerHTML = `<h3>Telhado</h3>
      <div class="row"><label>Estilo</label><div class="seg wrap" id="rStyle">${ROOF_STYLES.map(([k, n]) => `<button data-k="${k}" class="${T.roof.style === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>
      ${T.roof.style !== 'flat' ? range('rS', 'Inclinação', 5, 60, 1, T.roof.slope, '°') : ''}
      ${range('rO', 'Beiral', 0, 1.5, 0.05, T.roof.overhang, ' m')}
      ${lineHelp}<div class="help">Clique o contorno da casa (por fora das paredes). O telhado nasce no alto das paredes que estiverem embaixo, com o beiral para fora. Quatro águas pede contorno sem cantos para dentro; se tiver, vira duas águas.</div>`;
    if (t === 'text') el.innerHTML = `<h3>Texto na planta</h3>
      ${range('tS', 'Tamanho da letra', 0.2, 5, 0.1, T.text.size, ' m')}
      <div class="help"><span class="badge">Clique</span> onde escrever e digite o texto no painel. Arraste um texto para mudar de lugar. Os textos aparecem na planta e na impressão, não no 3D.</div>`;
    if (t === 'slab') el.innerHTML = `<h3>Laje, varanda ou deck</h3>
      <div class="row"><label>Guarda-corpo</label><div class="seg" id="sRail">${[['auto', 'Automático'], ['on', 'Sempre'], ['off', 'Sem']].map(([k, n]) => `<button data-k="${k}" class="${T.slab.railing === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>
      ${range('sH', 'Espessura', 0.05, 0.4, 0.01, T.slab.height, ' m')}
      ${lineHelp}<div class="help">Automático: no andar de cima (varanda) ganha guarda-corpo nas beiradas, menos onde encosta numa parede. No térreo vira laje ou deck sem guarda-corpo.</div>`;
    if (t === 'water') el.innerHTML = `<h3>Água</h3>
      ${range('wW', 'Largura do rio', 0.5, 20, 0.5, T.water.width, ' m')}
      <div class="help"><span class="badge">Arraste</span> à mão livre: voltar perto do começo fecha um <b>lago</b>; um traço aberto vira <b>rio</b>. O contorno é suavizado, e sobre um terreno a água cava o leito e ganha margem de areia.</div>`;
    if (t === 'fence') el.innerHTML = `<h3>Cerca, muro ou fileira</h3>
      <div class="row"><label>O que colocar</label><select id="fSet">${ALONG_SETS.map((x, i) => `<option value="${i}" ${T.fence.set === i ? 'selected' : ''}>${x.name}</option>`).join('')}</select></div>
      ${range('fGap', 'Distância entre peças', 1, 30, 0.5, T.fence.gap, ' m')}
      ${lineHelp}<div class="help">As peças seguem cada trecho e viram nas esquinas.</div>`;
    if (t === 'nature') el.innerHTML = `<h3>Pincel de natureza</h3>
      <div class="row"><label>O que plantar</label><div class="seg wrap" id="nSet">${SCATTER_SETS.map((x, i) => `<button data-i="${i}" class="${T.nature.set === i ? 'on' : ''}">${x.name}</button>`).join('')}</div></div>
      ${range('nR', 'Tamanho do pincel', 1, 20, 0.5, T.nature.radius, ' m')}
      <div class="row"><label>Densidade <span id="nDv">${Math.round(T.nature.density * 100)}%</span></label><input type="range" id="nD" min="0.1" max="1" step="0.05" value="${T.nature.density}"></div>
      <div class="help"><span class="badge">Arraste</span> para plantar · <span class="badge">Shift</span> + arraste apaga as peças desse tipo · <span class="badge">[ ]</span> tamanho<br>As peças desviam de construções, água e caminhos e assentam no relevo.</div>`;
    if (t === 'style') { const f = T.style.from ? store.find(T.style.from) : null;
      el.innerHTML = `<h3>Copiar estilo</h3>
      ${f ? `<div class="row"><label>Estilo copiado</label><div class="inl"><i class="sw big" style="background:${f.color}"></i><span>${esc(f.name || 'forma')} · ${f.material}</span></div></div>` : `<div class="empty">Clique numa forma para copiar o material, a cor, a variação, o desgaste e o brilho dela.</div>`}
      <div class="help">Depois, cada clique pinta outra forma com esse estilo · <span class="badge">Alt</span> + clique copia de outra forma · botão direito ou <span class="badge">Esc</span> esvazia</div>`; }
    el.querySelectorAll<HTMLElement>('#pKind [data-k]').forEach(b => (b.onclick = () => { T.path.kind = b.dataset.k as PathKind; renderToolOpts(); }));
    el.querySelectorAll<HTMLElement>('#pPre [data-w]').forEach(b => (b.onclick = () => { T.path.width = +b.dataset.w!; if (T.path.width >= 5) T.path.kind = 'asphalt'; renderToolOpts(); }));
    el.querySelectorAll<HTMLElement>('#nSet [data-i]').forEach(b => (b.onclick = () => { T.nature.set = +b.dataset.i!; renderToolOpts(); }));
    const bind = (id: string, set: (x: number) => void, fmt: (x: number) => string) => { const i = document.getElementById(id) as HTMLInputElement | null; if (i) i.oninput = () => { set(+i.value); $(id + 'v').textContent = fmt(+i.value); plan.redraw(); }; };
    const m = (u: string, d = 1) => (x: number) => x.toFixed(d).replace('.', ',') + u;
    bind('pW', x => (T.path.width = x), m(' m'));
    bind('sH', x => (T.slab.height = x), m(' m', 2));
    bind('rS', x => (T.roof.slope = x), x => Math.round(x) + '°');
    bind('rO', x => (T.roof.overhang = x), m(' m', 2));
    bind('tS', x => (T.text.size = x), m(' m'));
    el.querySelectorAll<HTMLElement>('#rStyle [data-k]').forEach(b => (b.onclick = () => { T.roof.style = b.dataset.k as typeof T.roof.style; T.roof.overhang = T.roof.style === 'flat' ? 0.1 : Math.max(T.roof.overhang, 0.3); if (T.roof.style === 'shed' && T.roof.slope > 25) T.roof.slope = 15; renderToolOpts(); }));
    bind('wW', x => (T.water.width = x), m(' m'));
    el.querySelectorAll<HTMLElement>('#sRail [data-k]').forEach(b => (b.onclick = () => { T.slab.railing = b.dataset.k as 'auto' | 'on' | 'off'; renderToolOpts(); }));
    bind('fGap', x => (T.fence.gap = x), m(' m'));
    bind('nR', x => (T.nature.radius = x), m(' m'));
    bind('nD', x => (T.nature.density = x), x => Math.round(x * 100) + '%');
    const fs = document.getElementById('fSet') as HTMLSelectElement | null;
    if (fs) fs.onchange = () => { T.fence.set = +fs.value; T.fence.gap = ALONG_SETS[T.fence.set].gap; renderToolOpts(); };
  };
  plan.onToolState = () => renderProps();
  /** Painel de um texto da planta: o texto, o tamanho e a cor. */
  const renderNote = (s: Shape) => {
    const el = $('props');
    el.innerHTML = `<h3>Texto</h3>
      <div class="row"><label>Texto</label><input id="nTxt" maxlength="120" value="${esc(s.name)}"></div>
      <div class="row"><label>Tamanho da letra <span id="nSzv">${(s.radius * s.scale).toFixed(1).replace('.', ',')} m</span></label><input type="range" id="nSz" min="0.2" max="5" step="0.1" value="${s.radius * s.scale}"></div>
      <div class="row"><label>Cor</label><div class="seg wrap" id="nCol">${['#e8f5ec', '#3ddc84', '#ffd166', '#ff8a65', '#8ecae6', '#b8b8b8'].map(c => `<button data-c="${c}" class="${s.color === c ? 'on' : ''}"><i class="sw" style="background:${c}"></i></button>`).join('')}</div></div>
      <div class="row"><label>Girar</label><div class="seg" id="nRot">${[0, 90, -90, 45].map(r => `<button data-r="${r}" class="${Math.round(s.rotation) === r ? 'on' : ''}">${r}°</button>`).join('')}</div></div>
      <div class="row btns"><button id="nDel">${icons.trash}Apagar texto</button></div>
      <div class="help">Arraste o texto na planta para mudar de lugar. Com a ferramenta Texto (X), cada clique no vazio cria outro.</div>`;
    const inp = $<HTMLInputElement>('nTxt');
    if (s.name === 'Texto') { inp.focus(); inp.select(); }
    const set = (o: Record<string, unknown>) => safe(() => store.exec({ cmd: 'update', id: s.id, ...o } as never));
    inp.onchange = () => { const t = inp.value.trim(); if (t && t !== s.name) set({ name: t }); };
    inp.onkeydown = k => { if (k.key === 'Enter') inp.blur(); };
    const sz = $<HTMLInputElement>('nSz');
    sz.oninput = () => { $('nSzv').textContent = (+sz.value).toFixed(1).replace('.', ',') + ' m'; };
    sz.onchange = () => safe(() => store.exec({ cmd: 'setRadius', id: s.id, radius: +sz.value }));
    el.querySelectorAll<HTMLElement>('#nCol [data-c]').forEach(b => (b.onclick = () => set({ color: b.dataset.c })));
    el.querySelectorAll<HTMLElement>('#nRot [data-r]').forEach(b => (b.onclick = () => set({ rotation: +b.dataset.r! })));
    $('nDel').onclick = () => safe(() => deleteSelection(store));
  };
  const renderSculpt = () => {
    const el = $('props'), b = store.brush, has = terrains().length > 0;
    el.innerHTML = `<h3>Esculpir terreno</h3>
      ${has ? `<div class="row"><label>Pincel</label><div class="seg" id="bMode">${SCULPT_MODES.map(m => `<button data-m="${m}" class="${!b.paint && b.mode === m ? 'on' : ''}">${SCULPT_NAMES[m]}</button>`).join('')}</div></div>
      <div class="row"><label>Pintar caminhos e solo</label><div class="paints" id="bPaint">${PAINT_LAYERS.filter(l => l.color).map(l => `<button data-p="${l.id}" class="${b.paint === l.id ? 'on' : ''}" title="${l.name}"><i style="background:${l.color}"></i>${l.name}</button>`).join('')}<button data-p="erase" class="${b.paint === 'erase' ? 'on' : ''}" title="Apagar pintura"><i class="er"></i>Apagar</button></div></div>
      <div class="row"><label>Tamanho <span id="bRv">${b.radius.toFixed(1)} m</span></label><input type="range" id="bR" min="0.5" max="20" step="0.5" value="${b.radius}"></div>
      <div class="row"><label>Força <span id="bSv">${Math.round(b.strength * 100)}%</span></label><input type="range" id="bS" min="0.05" max="1" step="0.05" value="${b.strength}"></div>
      <div class="help"><span class="badge">Arrastar</span> no terreno (2D ou 3D) aplica o pincel<br><span class="badge">Shift</span> inverte subir/descer (pintando: apaga) · <span class="badge">[ ]</span> tamanho do pincel<br>Fora do terreno, no 3D, o arraste gira a câmera.</div>` : ''}
      <h3 style="margin-top:16px">${has ? 'Outro terreno' : 'Criar terreno'}</h3>
      <div class="row"><label>Tamanho (m)</label><div class="inl"><input type="number" id="tW" min="2" max="500" value="${newTerrain.w}" title="Largura"> × <input type="number" id="tD" min="2" max="500" value="${newTerrain.d}" title="Profundidade"></div></div>
      <div class="row"><label>Detalhe</label><div class="seg" id="tCell">${[2, 1, 0.5].map(c => `<button data-c="${c}" class="${newTerrain.cell === c ? 'on' : ''}">${c === 2 ? 'Baixo' : c === 1 ? 'Médio' : 'Alto'}</button>`).join('')}</div></div>
      <div class="row"><label class="chk"><input type="checkbox" id="tHills" ${newTerrain.hills ? 'checked' : ''}> Já com morros</label></div>
      <div class="row btns"><button id="tNew" class="primary">${icons.sculpt}Criar terreno</button></div>
      <div class="help">O terreno nasce centrado na vista da planta, no andar ativo. Peças colocadas em cima assentam no relevo.</div>`;
    el.querySelectorAll<HTMLElement>('#bMode button').forEach(x => (x.onclick = () => { b.mode = x.dataset.m as SculptMode; b.paint = null; renderSculpt(); }));
    el.querySelectorAll<HTMLElement>('#bPaint button').forEach(x => (x.onclick = () => { b.paint = x.dataset.p as PaintLayer; renderSculpt(); }));
    const bR = document.getElementById('bR') as HTMLInputElement | null, bS = document.getElementById('bS') as HTMLInputElement | null;
    if (bR) bR.oninput = () => { b.radius = +bR.value; $('bRv').textContent = b.radius.toFixed(1) + ' m'; plan.redraw(); };
    if (bS) bS.oninput = () => { b.strength = +bS.value; $('bSv').textContent = Math.round(b.strength * 100) + '%'; };
    el.querySelectorAll<HTMLElement>('#tCell button').forEach(x => (x.onclick = () => { newTerrain.cell = +x.dataset.c!; renderSculpt(); }));
    $<HTMLInputElement>('tW').onchange = e => (newTerrain.w = +(e.target as HTMLInputElement).value || 40);
    $<HTMLInputElement>('tD').onchange = e => (newTerrain.d = +(e.target as HTMLInputElement).value || 40);
    $<HTMLInputElement>('tHills').onchange = e => (newTerrain.hills = (e.target as HTMLInputElement).checked);
    $('tNew').onclick = () => safe(() => {
      const c = plan.center, w = newTerrain.w, d = newTerrain.d;
      store.exec({ cmd: 'terrain', x: c.x - w / 2, y: c.y - d / 2, w, h: d, cell: newTerrain.cell, ...(newTerrain.hills ? { hills: Math.max(1, Math.min(w, d) / 12), seed: Math.floor(Math.random() * 1e6) } : {}) });
      plan.fit(); view3d.fit(); toast('Terreno criado · arraste nele para esculpir'); renderSculpt();
    });
  };

  /** Monta um modelo pronto (num passo de desfazer). Se já houver algo desenhado, pede confirmação. */
  const useTemplate = (id: string) => safe(() => {
    const t = findTemplate(id); if (!t) return;
    if (store.scene.shapes.length && !confirm('Substituir o desenho atual pelo modelo? (Ctrl+Z desfaz)')) return;
    store.beginGesture();
    try { store.exec({ cmd: 'clear' }); t.build(c => store.exec(c)); } finally { store.endGesture(); }
    store.select([]); plan.fit(); view3d.fit();
    if ($('views').className === 'only2d') setView('split');
    toast(`${t.name} pronto · K para caminhar, Ctrl+Z desfaz`);
  });
  const againstUI = () => {
    const list = store.selectedShapes.filter(x => !isWall(x) && !x.terrain); if (!list.length) return;
    safe(() => { store.exec({ cmd: 'againstWall', ids: list.map(x => x.id) }); toast('Encostado na parede'); });
  };
  /** Tipos de cômodo: nome e piso típico. */
  const ROOM_TYPES: { name: string; material: MaterialKind; color: string }[] = [
    { name: 'Sala', material: 'wood', color: '#a8794e' }, { name: 'Quarto', material: 'wood', color: '#b88a5c' },
    { name: 'Cozinha', material: 'tiles', color: '#e2ddd3' }, { name: 'Banheiro', material: 'tiles', color: '#cfd8dc' },
    { name: 'Lavanderia', material: 'tiles', color: '#d9d4c7' }, { name: 'Escritório', material: 'wood', color: '#8d6a48' },
    { name: 'Varanda', material: 'stone', color: '#a29b8f' }, { name: 'Garagem', material: 'concrete', color: '#9a9a96' },
  ];
  let stairDir = 0;
  const ROOF_STYLES = [['gable', 'Duas águas'], ['hip', 'Quatro águas'], ['shed', 'Uma água'], ['flat', 'Plano (platibanda)']] as const;
  const onTerrain = (list: Shape[]) => !list.some(x => x.terrain || x.note) && list.length > 0 && store.scene.shapes.some(t => t.terrain && t.level === list[0].level && list.some(x => { const b = bounds([x])!, tb = bounds([t])!; return b.minX < tb.maxX && b.maxX > tb.minX && b.minY < tb.maxY && b.maxY > tb.minY; }));
  const hasRooms = () => store.scene.shapes.some(s => s.room && s.level === store.level.id);
  const levelAbove = () => { const cur = store.level; return [...store.scene.levels].filter(l => l.elevation > cur.elevation + 0.5).sort((a, b) => a.elevation - b.elevation)[0] ?? null; };
  const placeStairsUI = () => {
    const up = levelAbove(); if (!up) return;
    const gap = up.elevation - store.level.elevation, steps = Math.max(2, Math.round(gap / 0.18));
    if ($('views').className === 'only3d') setView('split');
    plan.placing = { L: steps * 0.28, W: 1, dir: stairDir, label: `escada · ${steps} degraus · ${(steps * 0.28).toFixed(2).replace('.', ',')} m`, onPlace: p => safe(() => {
      const [id] = store.exec({ cmd: 'stairs', at: [p.x, p.y], dir: stairDir, to: up.id }); store.select(id); toast('Escada criada · vão aberto na laje de cima');
    }) };
    plan.redraw(); toast('Clique na planta onde a escada fica (Esc cancela)');
  };
  const hasWalls = () => store.scene.shapes.some(x => x.level === store.activeLevel && isWall(x) && x.height >= 1 && !x.terrain);
  const detectRoomsUI = () => safe(() => {
    store.exec({ cmd: 'rooms' });
    const n = store.lastCreated.length;
    toast(`${n} cômodo(s) com piso · clique num piso para trocar o nome e o material`);
  });
  const renderProps = () => {
    if (plan.tool === 'sculpt') return renderSculpt();
    if (['path', 'fence', 'nature', 'style', 'water', 'slab', 'roof'].includes(plan.tool) || (plan.tool === 'text' && !store.selectedShapes.some(x => x.note))) return renderToolOpts();
    if (store.selectedShapes.length === 1 && store.selectedShapes[0].note) return renderNote(store.selectedShapes[0]);
    if (store.selectedOpening) return renderOpening();
    const el = $('props'), list = store.selectedShapes, s = list[0];
    if (!s) {
      el.innerHTML = `<h3>Começar</h3><div class="empty">
        <span class="badge">D</span> desenhe à mão livre: as retas se corrigem sozinhas.<br>
        <span class="badge">W</span> clique ponto a ponto para levantar paredes. Duplo clique ou Enter termina.<br>
        <span class="badge">V</span> selecione para editar. Arraste no vazio para fazer uma caixa de seleção, e use <span class="badge">Ctrl</span> + clique para somar itens.<br><br>
        A vista 3D atualiza enquanto você desenha.</div>
        ${hasWalls() || levelAbove() ? `<h3 style="margin-top:16px">Planta</h3>` : ''}
        ${hasWalls() ? `<div class="row btns"><button id="bRooms" class="primary" title="Acha os cômodos fechados pelas paredes (com divisórias) e cria o piso com nome e área">${icons.rect}Detectar cômodos</button>${hasRooms() ? `<button id="bCeil" title="Põe forro no alto das paredes de cada cômodo deste andar">Criar forro</button><button id="bLights" title="Uma luminária no teto de cada cômodo; acendem quando escurece">${icons.lamp}Iluminar</button>` : ''}</div>` : ''}
        ${levelAbove() ? `<div class="row"><label>Escada até ${esc(levelAbove()!.name)}</label><div class="inl">
          <div class="seg" id="stDir">${[[0, '→'], [90, '↓'], [180, '←'], [270, '↑']].map(([d, t]) => `<button data-d="${d}" class="${stairDir === d ? 'on' : ''}" title="Sentido de subida">${t}</button>`).join('')}</div>
          <button id="bStairs" title="Mostra o contorno da escada: clique na planta onde ela fica">${icons.stairs}Posicionar</button></div>
          <div class="help">A escada tem a altura exata até o andar de cima e abre o vão na laje.</div></div>` : ''}
        <h3 style="margin-top:16px">Ou comece com um modelo</h3>
        <div class="tpls">${TEMPLATES.map(t => `<button data-tpl="${t.id}"><b>${t.name}</b><small>${t.desc}</small></button>`).join('')}</div>`;
      el.querySelectorAll<HTMLElement>('[data-tpl]').forEach(b => (b.onclick = () => useTemplate(b.dataset.tpl!)));
      const bR = document.getElementById('bRooms'); if (bR) bR.onclick = detectRoomsUI;
      const bL = document.getElementById('bLights'); if (bL) bL.onclick = () => safe(() => { store.exec({ cmd: 'lights' }); toast('Luminárias nos cômodos · veja à noite em Ambiente'); });
      const bC = document.getElementById('bCeil'); if (bC) bC.onclick = () => safe(() => { store.exec({ cmd: 'ceiling' }); toast('Forro criado nos cômodos deste andar'); });
      el.querySelectorAll<HTMLElement>('#stDir [data-d]').forEach(b => (b.onclick = () => { stairDir = +b.dataset.d!; renderProps(); }));
      const bS = document.getElementById('bStairs'); if (bS) bS.onclick = placeStairsUI;
      return;
    }
    const multi = list.length > 1, allClosed = list.every(x => x.closed);
    const type = multi ? `${list.length} formas` : s.kind === 'circle' ? 'Círculo' : s.closed ? `Polígono · ${s.points.length} lados` : `Linha · ${s.points.length - 1} segmento(s)`;
    const mixed = (k: keyof Shape) => multi && list.some(x => x[k] !== s[k]);
    const ci = connectInfo(store), np = store.points.length;
    const grouped = list.some(x => x.group);
    el.innerHTML = `<h3>${multi ? 'Seleção múltipla: altera tudo junto' : 'Forma selecionada'}</h3>
      <div class="row"><span class="badge">${type}</span>${np ? ` <span class="badge">${np} ponto(s)</span>` : ''}</div>
      ${np ? `<div class="row"><h3>Pontos</h3><div class="btns">
        ${ci ? `<button id="pConnect" title="Leva o 1º ponto até o 2º">Conectar pontos</button>` : ''}
        ${ci?.canMerge ? `<button id="pMerge" title="Une as duas linhas em uma só">Unir linhas</button>` : ''}
        <button id="pDelPts">Remover pontos</button></div>
        ${!ci ? `<div class="help">Selecione 2 pontos de estruturas diferentes (Ctrl + clique) para conectar.<br>Ou arraste um ponto até outro: o ímã conecta.</div>` : ''}</div>` : ''}
      ${multi ? '' : `<div class="row"><input type="text" id="pName" placeholder="Nome (ex.: parede norte)" value="${esc(s.name)}"></div>`}
      ${!multi && s.room && s.closed && s.mode === 'solid' ? `<div class="row"><label>Tipo de cômodo</label><div class="btns rtypes">${ROOM_TYPES.map((r, i) => `<button data-rt="${i}" class="${s.name === r.name ? 'on' : ''}">${r.name}</button>`).join('')}</div></div>` : ''}
      ${allClosed && !s.terrain ? `<div class="row"><label class="chk" title="A planta mostra o nome e a área (m²) no centro"><input type="checkbox" id="pRoom" ${list.every(x => x.room) ? 'checked' : ''}> Cômodo: mostrar nome e área</label></div>` : ''}
      <div class="row"><label>Cor ${mixed('color') ? '<span>vários</span>' : ''}</label><div class="swatches">${swatches(mixed('color') ? '' : s.color)}</div></div>
      ${allClosed ? `<div class="row"><label>Tipo 3D</label><div class="seg" id="pMode"><button data-m="solid" class="${!mixed('mode') && s.mode === 'solid' ? 'on' : ''}">Bloco</button><button data-m="walls" class="${!mixed('mode') && s.mode === 'walls' ? 'on' : ''}">Paredes</button></div></div>` : ''}
      ${list.every(x => x.closed && x.mode === 'solid' && x.kind === s.kind) ? `<div class="row"><label>Forma 3D</label><div class="seg" id="pProf">${profilesFor(s).map(pf =>
        `<button data-p="${pf}" class="${!mixed('profile') && s.profile === pf ? 'on' : ''}">${PROFILE_NAMES[pf]}</button>`).join('')}</div></div>
      ${s.kind === 'poly' && ['stairs', 'ramp', 'roof'].includes(s.profile) ? `<div class="row btns"><button id="pDir" title="Gira o sentido da subida / cumeeira">${icons.rotateDir}Girar direção</button>
        ${(s.profile === 'stairs' || s.profile === 'ramp') && nextLevelGap(s) ? `<button id="pToNext" title="Altura exata até o piso do andar de cima">Até o andar de cima</button>` : ''}</div>` : ''}
      ${s.profile === 'stairs' ? slider('steps', 'Degraus', 2, 40, 1, s.steps, FMT.steps) : ''}` : ''}
      ${!multi && s.terrain ? `<div class="row"><label>Relevo <span>${s.terrain.nx}×${s.terrain.ny} células de ${s.terrain.cell} m</span></label><div class="btns">
        <button id="tSculpt">${icons.sculpt}Esculpir (T)</button><button id="tHillsAll" title="Soma morros aleatórios no terreno todo">Gerar morros</button><button id="tFlat" title="Zera o relevo">Aplanar tudo</button></div></div>
      <div class="row"><label>Espalhar vegetação</label><div class="inl"><select id="scKind">${SCATTER_SETS.map((x, i) => `<option value="${i}">${x.name}</option>`).join('')}</select>
        <input type="number" id="scN" min="1" max="400" value="25" title="Quantidade"><button id="scGo" title="Espalha ao acaso, desviando de casas, água e caminhos">Espalhar</button></div></div>` : ''}
      ${!multi && !s.terrain && s.kind === 'poly' ? `<div class="row"><label>Colocar ao longo da linha</label><div class="inl"><select id="alKind">${ALONG_SETS.map((x, i) => `<option value="${i}">${x.name}</option>`).join('')}</select>
        <input type="number" id="alGap" min="0.5" max="50" step="0.5" value="${ALONG_SETS[0].gap}" title="Distância entre peças (m)"><button id="alGo" title="Coloca as peças seguindo o desenho">Colocar</button></div></div>` : ''}
      <div class="row"><label>Material</label><div class="mats">${matButtons(list)}</div></div>
      ${list.some(x => x.material !== 'flat') ? slider('variation', 'Variação de pigmento', 0, 1, 0.05, s.variation, FMT.variation) : ''}
      ${slider('wear', 'Desgaste / sujeira', 0, 1, 0.05, s.wear, FMT.wear)}
      ${slider('glow', 'Brilho (luz própria)', 0, 1, 0.05, s.glow, FMT.wear)}
      ${slider('height', 'Altura', 0.05, 12, 0.05, s.height, FMT.height)}
      ${slider('thickness', s.closed && s.mode === 'solid' && !multi ? 'Contorno' : 'Espessura', 0.05, 2, 0.05, s.thickness, FMT.thickness)}
      ${slider('elevation', 'Elevação', 0, 12, 0.05, s.elevation, FMT.elevation)}
      ${slider('rotation', 'Rotação', -180, 180, store.settings.snap ? 15 : 1, s.rotation, FMT.rotation)}
      ${slider('scale', 'Tamanho', 0.1, 4, 0.05, s.scale, FMT.scale)}
      <div class="row btns"><button id="pDup">Duplicar</button><button id="pDel">Apagar</button></div>
      <h3 style="margin-top:14px">Organizar</h3>
      <div class="row btns">
        ${multi && !grouped ? `<button id="pGroup" title="Ctrl+G">${icons.group}Agrupar</button>` : ''}
        ${grouped ? `<button id="pUngroup" title="Ctrl+Shift+G">${icons.ungroup}Desagrupar</button>` : ''}
        ${!list.some(x => isWall(x) || x.terrain) ? `<button id="pAgainst" title="Gira e encosta na parede mais próxima, de costas para ela (E)">${icons.against}Encostar na parede</button>` : ''}
        <button id="pMirX" title="Espelhar esquerda ↔ direita">${icons.mirrorX}</button>
        <button id="pMirY" title="Espelhar frente ↔ trás">${icons.mirrorY}</button>
        <button id="pSave" title="Guardar na biblioteca para reutilizar">${icons.save}Salvar como peça</button>
        ${list.some(x => isWall(x) && !x.terrain) ? `<button id="pRooms" title="Acha todos os cômodos fechados pelas paredes do andar e cria os pisos">Detectar cômodos</button>` : ''}
        ${list.some(x => x.closed && x.mode === 'walls' && !x.terrain) ? `<button id="pFloor" title="Piso de madeira por dentro das paredes, com nome e área do cômodo">${icons.rect}Criar piso</button>` : ''}
        ${list.some(x => x.closed && x.mode === 'walls' && !x.terrain) && !list.some(x => x.profile === 'roof' || x.profile === 'hip') ? `<button id="pRoof" title="Telhado sobre as paredes, com beiral, no estilo escolhido na ferramenta Telhado (O)">${icons.roof}Telhado automático</button>` : ''}
        ${onTerrain(list) ? `<button id="pFlat" title="Aplaina o chão embaixo (com rampa suave em volta) e assenta as formas nele">${icons.level}Nivelar terreno embaixo</button>` : ''}</div>
      <div class="row"><label>Repetir em série</label><div class="inl">
        <input type="number" id="rCount" min="2" max="100" value="${repeatState.count}" title="Quantidade total">
        <div class="seg" id="rDir"><button data-d="x" class="${repeatState.dir === 'x' ? 'on' : ''}" title="Para a direita">→</button><button data-d="y" class="${repeatState.dir === 'y' ? 'on' : ''}" title="Para baixo">↓</button></div>
        <input type="number" id="rGap" step="0.1" value="${repeatState.gap}" title="Folga entre cópias (m)">
        <button id="rGo">${icons.repeat}Repetir</button></div>
        <div class="help">Quantidade · direção · folga em metros (0 = encostadas, bom para cercas e muros)</div></div>
      <h3 style="margin-top:18px">Atalhos de edição <span style="font-weight:400">(2D e 3D)</span></h3>
      <div class="help">
        <span class="badge">Arrastar no vazio</span> caixa de seleção<br>
        <span class="badge">Ctrl + clique</span> soma ou tira item/ponto<br>
        <span class="badge">▢</span> arraste a ponta: tamanho e direção<br>
        <span class="badge">Ponto sobre ponto</span> conecta as estruturas<br>
        <span class="badge">Alt</span> arrasta sem ímã · <span class="badge">Shift</span> trava em 45°<br>
        <span class="badge">●</span> puxe o meio: vira curva<br>
        <span class="badge">2× clique</span> na linha: novo ponto · no ponto: remove<br>
        <span class="badge">▲</span> no 3D: puxe para mudar a altura</div>`;

    // aplica o mesmo valor em todas as formas selecionadas (um passo de desfazer)
    const updAll = (props: Record<string, unknown>) => safe(() => store.exec(list.map(x => ({ cmd: 'update', id: x.id, ...props }) as Command)));
    el.querySelectorAll<HTMLElement>('.sw').forEach(d => (d.onclick = () => updAll({ color: d.dataset.c })));
    $<HTMLInputElement>('pColor').onchange = e => updAll({ color: (e.target as HTMLInputElement).value });
    el.querySelectorAll<HTMLElement>('[data-rt]').forEach(b => (b.onclick = () => { const r = ROOM_TYPES[+b.dataset.rt!]; updAll({ name: r.name, material: r.material, color: r.color }); }));
    const pRoom = document.getElementById('pRoom') as HTMLInputElement | null;
    if (pRoom) pRoom.onchange = () => updAll({ room: pRoom.checked });
    if (!multi) $<HTMLInputElement>('pName').onchange = e => updAll({ name: (e.target as HTMLInputElement).value });
    el.querySelectorAll<HTMLElement>('.mat').forEach(b => (b.onclick = () => {
      const m = b.dataset.mat as MaterialKind;
      // troca também a cor se ela ainda for a padrão/sugerida (tijolo fica cor de tijolo); cor escolhida pelo usuário é mantida
      const auto = new Set(['#3ddc84', ...Object.values(SUGGESTED)]);
      safe(() => store.exec(list.map(x => ({ cmd: 'update', id: x.id, material: m, ...(auto.has(x.color) && m !== 'flat' ? { color: SUGGESTED[m] } : {}) }) as Command)));
    }));
    el.querySelectorAll<HTMLElement>('#pProf button').forEach(b => (b.onclick = () => {
      const pf = b.dataset.p as Profile;
      // ao virar escada/rampa/telhado, sugere uma altura útil se ainda estiver "fina"
      safe(() => store.exec(list.map(x => ({ cmd: 'update', id: x.id, profile: pf, ...(pf !== 'flat' && x.height < 0.5 ? { height: nextLevelGap(x) ?? (pf === 'roof' ? 1.5 : 1) } : {}) }) as Command)));
    }));
    document.getElementById('pDir')?.addEventListener('click', () => safe(() => store.exec(list.map(x => ({ cmd: 'update', id: x.id, dir: x.dir + 90 }) as Command))));
    document.getElementById('pToNext')?.addEventListener('click', () => safe(() => store.exec(list.map(x => ({ cmd: 'update', id: x.id, height: nextLevelGap(x) ?? x.height, steps: Math.max(2, Math.round((nextLevelGap(x) ?? x.height) / 0.18)) }) as Command))));
    el.querySelectorAll<HTMLElement>('#pMode button').forEach(b => (b.onclick = () => updAll({ mode: b.dataset.m })));
    el.querySelectorAll<HTMLInputElement>('input[data-k]').forEach(inp => {
      const k = inp.dataset.k as keyof Shape;
      // em grupo: altura/espessura/elevação/rotação/tamanho somam a diferença, mantendo as proporções entre itens
      // valores de partida: fixados na abertura do painel (vale para mouse e teclado)
      const base = new Map(list.map(x => [x.id, x[k] as number])), start = +inp.value;
      inp.onpointerdown = () => store.beginGesture();
      inp.oninput = () => {
        $('v_' + k).textContent = FMT[k](+inp.value);
        const delta = +inp.value - start;
        safe(() => store.exec(list.map(x => {
          const b0 = base.get(x.id) ?? (x[k] as number);
          let val = multi ? b0 + delta : +inp.value;
          if (k === 'scale' && multi) val = b0 * (+inp.value / (start || 1));
          if (k === 'variation' || k === 'wear' || k === 'glow') val = Math.max(0, Math.min(1, val));
          else if (k !== 'rotation' && k !== 'elevation') val = Math.max(0.05, val);
          if (k === 'elevation') val = Math.max(0, val);
          return { cmd: 'update', id: x.id, [k]: Math.round(val * 1000) / 1000 } as Command;
        })));
      };
      inp.onchange = () => store.endGesture();
    });
    $('pDup').onclick = () => duplicateSelection(store);
    if (!multi && s.terrain) {
      $('tSculpt').onclick = () => setTool('sculpt');
      $('tHillsAll').onclick = () => safe(() => store.exec({ cmd: 'sculpt', id: s.id, amount: Math.max(1, Math.min(s.terrain!.nx, s.terrain!.ny) * s.terrain!.cell / 14), mode: 'noise', seed: Math.floor(Math.random() * 1e6) }));
      $('scGo').onclick = () => safe(() => {
        const set = SCATTER_SETS[+$<HTMLSelectElement>('scKind').value], n = Math.max(1, Math.min(400, +$<HTMLInputElement>('scN').value || 25));
        store.exec({ cmd: 'scatter', on: s.id, prefabs: set.prefabs, count: n, spacing: set.spacing, seed: Math.floor(Math.random() * 1e6) });
        toast(`${store.lastCreated.length} formas espalhadas · Ctrl+Z desfaz`); store.select([s.id]);
      });
      $('tFlat').onclick = () => safe(() => store.exec({ cmd: 'sculpt', id: s.id, amount: 1, mode: 'flatten', target: 0 }));
    }
    const ids = list.map(x => x.id);
    document.getElementById('pGroup')?.addEventListener('click', () => groupSel());
    document.getElementById('pUngroup')?.addEventListener('click', () => ungroupSel());
    const pRoof = document.getElementById('pRoof');
    const alGo = document.getElementById('alGo');
    if (alGo) {
      const kind = $<HTMLSelectElement>('alKind'), gap = $<HTMLInputElement>('alGap');
      kind.onchange = () => (gap.value = String(ALONG_SETS[+kind.value].gap));
      alGo.onclick = () => safe(() => {
        const set = ALONG_SETS[+kind.value];
        store.exec({ cmd: 'along', path: s.id, prefab: set.prefab, spacing: Math.max(0.5, +gap.value || set.gap), sides: set.sides });
        toast(`${new Set(store.lastCreated.map(id => store.find(id)?.group || id)).size} peça(s) ao longo da linha`);
      });
    }
    const pAgainst = document.getElementById('pAgainst'); if (pAgainst) pAgainst.onclick = againstUI;
    const pRooms = document.getElementById('pRooms'); if (pRooms) pRooms.onclick = detectRoomsUI;
    const pFloor = document.getElementById('pFloor');
    if (pFloor) pFloor.onclick = () => safe(() => { store.exec({ cmd: 'floor', ids }); toast('Piso criado · troque o material no painel (cerâmica, pedra...)'); });
    if (pRoof) pRoof.onclick = () => safe(() => { const o = store.tools.roof; store.exec({ cmd: 'roof', ids, style: o.style, slope: o.slope }); toast('Telhado criado · ajuste altura e material no painel'); });
    const pFlat = document.getElementById('pFlat');
    if (pFlat) pFlat.onclick = () => safe(() => { store.exec({ cmd: 'flatten', ids }); toast('Terreno nivelado embaixo · as formas assentaram nele'); });
    $('pMirX').onclick = () => safe(() => store.exec({ cmd: 'mirror', ids, axis: 'x' }));
    $('pMirY').onclick = () => safe(() => store.exec({ cmd: 'mirror', ids, axis: 'y' }));
    $('pSave').onclick = () => {
      // nome inline (prompt() pode ser bloqueado quando o app roda embutido)
      const row = document.createElement('div'); row.className = 'row inl';
      row.innerHTML = `<input type="text" id="saveName" placeholder="Nome da peça" value="${esc(s.name || 'Minha peça')}"><button id="saveOk" class="primary">Salvar</button>`;
      $('pSave').parentElement!.after(row);
      const inp = $<HTMLInputElement>('saveName'); inp.focus(); inp.select();
      const done = () => {
        const name = inp.value.trim(); if (!name) return;
        userPrefabs.push({ id: Date.now().toString(36), name, shapes: packShapes(list) }); saveUserPrefabs(userPrefabs);
        toast(`"${name}" salva em Peças (B)`); renderProps();
      };
      $('saveOk').onclick = done;
      inp.onkeydown = k => { if (k.key === 'Enter') done(); if (k.key === 'Escape') renderProps(); };
    };
    el.querySelectorAll<HTMLElement>('#rDir button').forEach(b => (b.onclick = () => { repeatState.dir = b.dataset.d as 'x' | 'y'; renderProps(); }));
    $('rGo').onclick = () => safe(() => {
      repeatState.count = Math.max(2, Math.min(100, Math.round(+$<HTMLInputElement>('rCount').value || 3)));
      repeatState.gap = +$<HTMLInputElement>('rGap').value || 0;
      const b = bounds(list)!, step = (repeatState.dir === 'x' ? b.maxX - b.minX : b.maxY - b.minY) + repeatState.gap;
      store.exec({ cmd: 'array', ids, count: repeatState.count, ...(repeatState.dir === 'x' ? { dx: step } : { dy: step }) });
      store.select([...ids, ...store.lastCreated]); toast(`${repeatState.count - 1} cópia(s) criada(s)`);
    });
    $('pDel').onclick = () => deleteSelection(store);
    if (np) {
      $('pDelPts').onclick = () => safe(() => deleteSelection(store));
      if (ci) $('pConnect').onclick = () => safe(() => { connectSelected(store, false); toast('Pontos conectados'); });
      if (ci?.canMerge) $('pMerge').onclick = () => safe(() => { connectSelected(store, true); toast('Linhas unidas em uma só'); });
    }
  };

  // ----- andares -----
  const renderLevels = () => {
    const el = $('levels'), sc = store.scene, hasSel = store.selection.length > 0;
    const levels = [...sc.levels].sort((a, b) => b.elevation - a.elevation);
    el.innerHTML = `<div class="head"><h3>Andares</h3><button class="mini" id="lvAdd" title="Novo andar acima">${icons.plus}Andar</button></div>
      ${levels.map(l => `<div class="lv ${l.id === store.activeLevel ? 'on' : ''}" data-id="${l.id}" title="Clique para desenhar neste andar · 2× clique renomeia">
        <span class="nm">${esc(l.name)}</span><span class="el">${l.elevation.toFixed(1)} m</span>
        ${hasSel && l.id !== store.activeLevel ? `<button data-act="moveTo" title="Mover seleção para este andar">${icons.moveTo}</button>` : ''}
        <button data-act="dup" title="Copiar este andar para cima (paredes, portas, pisos e móveis); o telhado sobe junto">${icons.copyUp}</button>
        <button data-act="vis" class="${l.visible ? '' : 'off'}" title="${l.visible ? 'Ocultar' : 'Mostrar'}">${l.visible ? icons.eye : icons.eyeOff}</button>
        <button data-act="lock" class="${l.locked ? '' : 'off'}" title="${l.locked ? 'Destravar' : 'Travar (não edita)'}">${l.locked ? icons.lock : icons.unlock}</button>
        ${sc.levels.length > 1 ? `<button data-act="del" class="off" title="Apagar andar e suas formas">${icons.trash}</button>` : ''}
      </div>`).join('')}
      ${store.level.id && store.selected === null && !hasSel ? `<div class="row" style="margin-top:10px"><label>Altura do piso <span id="lvElV">${store.level.elevation.toFixed(2)} m</span></label>
        <input type="range" id="lvEl" min="-10" max="60" step="0.25" value="${store.level.elevation}"></div>` : ''}`;
    $('lvAdd').onclick = () => safe(() => { const [id] = store.exec({ cmd: 'addLevel' }); store.setActiveLevel(id!); toast('Novo andar criado'); });
    el.querySelectorAll<HTMLElement>('.lv').forEach(row => {
      const id = row.dataset.id!, lv = sc.levels.find(l => l.id === id)!;
      row.onclick = e => {
        const act = (e.target as HTMLElement).closest('button')?.dataset.act;
        if (act === 'vis') return safe(() => store.exec({ cmd: 'updateLevel', id, visible: !lv.visible }));
        if (act === 'dup') return safe(() => { const [nid] = store.exec({ cmd: 'copyLevel', id }); store.setActiveLevel(nid!); toast(`${lv.name} copiado para cima · Ctrl+Z desfaz`); });
        if (act === 'lock') return safe(() => store.exec({ cmd: 'updateLevel', id, locked: !lv.locked }));
        if (act === 'del') return safe(() => { store.exec({ cmd: 'removeLevel', id }); toast('Andar apagado · Ctrl+Z desfaz'); });
        if (act === 'moveTo') return safe(() => {
          const ids = [...store.selection];
          store.exec(ids.map(x => ({ cmd: 'update', id: x, level: id }) as Command));
          store.setActiveLevel(id); store.select(ids); toast(`Movido para ${lv.name}`);
        });
        store.setActiveLevel(id);
      };
      row.ondblclick = e => {
        if ((e.target as HTMLElement).closest('button')) return;
        const nm = row.querySelector('.nm')!;
        nm.innerHTML = `<input value="${esc(lv.name)}">`;
        const inp = nm.querySelector('input')!; inp.focus(); inp.select();
        const done = () => safe(() => { if (inp.value.trim() && inp.value !== lv.name) store.exec({ cmd: 'updateLevel', id, name: inp.value.trim() }); else renderLevels(); });
        inp.onkeydown = k => { if (k.key === 'Enter') done(); if (k.key === 'Escape') renderLevels(); };
        inp.onblur = done;
      };
    });
    const elS = document.getElementById('lvEl') as HTMLInputElement | null;
    if (elS) {
      elS.onpointerdown = () => store.beginGesture();
      elS.oninput = () => { $('lvElV').textContent = (+elS.value).toFixed(2) + ' m'; safe(() => store.exec({ cmd: 'updateLevel', id: store.activeLevel, elevation: +elS.value })); };
      elS.onchange = () => store.endGesture();
    }
  };

  // Durante um arraste de slider, não recriar o painel (perderia o foco).
  store.subscribe(reason => {
    syncTop();
    const sliding = document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'range';
    if (!(sliding && reason === 'scene')) { renderProps(); renderLevels(); if ($('envPop').classList.contains('open')) renderEnv(); }
  });

  // ----- teclado -----
  addEventListener('keydown', e => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? store.redo() : store.undo(); return; }
    if (mod && k === 'y') { e.preventDefault(); store.redo(); return; }
    if (mod && k === 'd') { e.preventDefault(); duplicateSelection(store); return; }
    if (mod && k === 'a') { e.preventDefault(); store.select(store.scene.shapes.map(x => x.id)); return; }
    if (mod && k === 'c') { if (copySel()) { e.preventDefault(); toast('Copiado'); } return; }
    if (mod && k === 'x') { if (copySel()) { e.preventDefault(); clip!.n = -1; safe(() => deleteSelection(store)); toast('Recortado'); } return; }
    if (mod && k === 'v') { if (clip) { e.preventDefault(); paste(); } return; }
    if (mod && k === 'g') { e.preventDefault(); e.shiftKey ? ungroupSel() : groupSel(); return; }
    if (mod) return;
    if (k === 'delete' || k === 'backspace') { safe(() => deleteSelection(store)); return; }
    if (k === 'escape') { store.select(null); pops.forEach(p => $(p).classList.remove('open')); }
    const t = TOOLS.find(x => x.key.toLowerCase() === k); if (t) setTool(t.id);
    if (k === 'g') $('tGrid').click();
    if (k === 's') $('tSnap').click();
    if (k === 'f') $('bFit').click();
    if (k === 'b') $('bLib').click();
    if (k === 'k') $('bWalk').click();
    if (k === 'e') againstUI();
    if ((k === '[' || k === ']') && plan.tool === 'nature') { const n = store.tools.nature; n.radius = Math.max(1, Math.min(20, n.radius + (k === ']' ? 0.5 : -0.5))); plan.redraw(); renderToolOpts(); return; }
    if (k === '[' || k === ']') { store.brush.radius = Math.max(0.5, Math.min(20, store.brush.radius + (k === ']' ? 0.5 : -0.5))); plan.redraw(); if (plan.tool === 'sculpt') renderSculpt(); toast(`Pincel ${store.brush.radius.toFixed(1)} m`); }
    if (k === 'pageup' || k === 'pagedown') {
      e.preventDefault();
      const ls = [...store.scene.levels].sort((a, b) => a.elevation - b.elevation), i = ls.findIndex(l => l.id === store.activeLevel);
      const n = ls[Math.max(0, Math.min(ls.length - 1, i + (k === 'pageup' ? 1 : -1)))];
      store.setActiveLevel(n.id); toast(`Andar: ${n.name}`); return;
    }
    if (k === '1') setView('2d'); if (k === '2') setView('split'); if (k === '3') setView('3d');
  });

  let initialView: ViewMode = 'split';
  try { initialView = (localStorage.getItem('lume-studio:view') as ViewMode) || 'split'; } catch { /* */ }
  setTool('pencil'); setView(initialView); syncTop(); renderProps(); renderLevels();
  return { plan, view3d, toast };
}
