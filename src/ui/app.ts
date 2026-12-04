/** Monta a interface: barra superior, ferramentas laterais, painel de propriedades e painéis flutuantes. */
import './styles.css';
import { icons } from './icons';
import type { Store } from '../core/store';
import type { Command } from '../core/commands';
import type { Shape } from '../core/scene';
import { PlanEditor, type Tool } from '../editor/plan-editor';
import { Viewport3D } from '../view3d/viewport';
import { API_SPEC, createApi } from '../api/forma-api';

const PALETTE = ['#3ddc84', '#e6e8ea', '#8a939a', '#4b5258', '#4aa3ff', '#ffb547', '#ff5d6c', '#b57bff', '#c9a27e', '#7a5c3e'];
const TOOLS: { id: Tool; label: string; key: string }[] = [
  { id: 'select', label: 'Selecionar e editar', key: 'V' },
  { id: 'pencil', label: 'Lápis inteligente', key: 'D' },
  { id: 'wall', label: 'Parede (clique ponto a ponto)', key: 'W' },
  { id: 'rect', label: 'Retângulo', key: 'R' },
  { id: 'circle', label: 'Círculo', key: 'C' },
  { id: 'pan', label: 'Mover vista', key: 'H' },
];
type ViewMode = '2d' | 'split' | '3d';
const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

export function mountApp(root: HTMLElement, store: Store) {
  root.innerHTML = `
  <header>
    <div class="logo">FORMA<b>.</b> STUDIO</div>
    <button id="undo" title="Desfazer (Ctrl+Z)">${icons.undo}</button>
    <button id="redo" title="Refazer (Ctrl+Shift+Z)">${icons.redo}</button>
    <div class="sep"></div>
    <button id="tGrid" title="Grade (G)">${icons.grid}Grade</button>
    <button id="tSnap" title="Ímã na grade (S)">${icons.magnet}Ímã</button>
    <button id="tSmart" title="Correção inteligente de retas">${icons.smart}Retas inteligentes</button>
    <div class="spacer"></div>
    <div class="seg" id="viewSeg">
      <button data-v="2d" title="Planta (1)">2D</button><button data-v="split" title="Dividido (2)">Dividido</button><button data-v="3d" title="3D (3)">3D</button>
    </div>
    <div class="spacer"></div>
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
    <div class="pane" id="pane3d"><span class="tag">3D · arraste para girar, botão direito para mover</span></div>
  </main>
  <aside id="props"></aside>
  <footer><span id="stTool"></span><span id="stPos"></span><span id="stCount"></span><span class="spacer"></span>
    <span><span class="k">Scroll</span> zoom · <span class="k">Espaço</span> arrastar · <span class="k">Del</span> apagar · <span class="k">Ctrl+D</span> duplicar</span></footer>
  <div class="pop" id="ai">
    <h3 style="color:var(--accent)">Comandos (humanos e IA)</h3>
    <p>Lista de comandos JSON. Uma IA também pode usar <code>window.Forma</code> (veja <code>Forma.help()</code>).</p>
    <textarea id="aiText" spellcheck="false"></textarea>
    <div class="btns"><button id="aiScene">Ver cena</button><button id="aiHelp">Referência</button><button id="aiRun" class="primary">Executar</button></div>
  </div>
  <div class="pop" id="exp">
    <button data-exp="glb">glTF binário <small>.glb</small></button>
    <button data-exp="obj">OBJ <small>.obj</small></button>
    <button data-exp="json">Projeto Forma <small>.json</small></button>
    <button data-exp="copy">Copiar JSON da cena</button>
  </div>
  <div id="toast"></div>`;

  const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  let tt = 0;
  const toast = (m: string) => { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(tt); tt = window.setTimeout(() => t.classList.remove('show'), 1800); };
  const safe = (fn: () => void) => { try { fn(); } catch (e) { toast((e as Error).message); } };

  const plan = new PlanEditor($<HTMLCanvasElement>('cv2d'), store);
  const view3d = new Viewport3D($('pane3d'), store);
  plan.onToast = toast;
  plan.onCursor = p => ($('stPos').textContent = `x ${p.x.toFixed(2)}  y ${p.y.toFixed(2)}`);
  (window as unknown as { Forma: unknown }).Forma = createApi(store, view3d);

  // ----- ferramentas e vista -----
  const setTool = (t: Tool) => {
    plan.setTool(t);
    document.querySelectorAll<HTMLElement>('nav [data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
    $('stTool').innerHTML = `Ferramenta: <span class="k">${TOOLS.find(x => x.id === t)!.label}</span>`;
  };
  document.querySelectorAll<HTMLElement>('nav [data-tool]').forEach(b => (b.onclick = () => setTool(b.dataset.tool as Tool)));
  const setView = (m: ViewMode) => {
    $('views').className = m === 'split' ? 'split' : m === '2d' ? 'only2d' : 'only3d';
    document.querySelectorAll<HTMLElement>('#viewSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === m));
    try { localStorage.setItem('forma-studio:view', m); } catch { /* */ }
  };
  document.querySelectorAll<HTMLElement>('#viewSeg button').forEach(b => (b.onclick = () => setView(b.dataset.v as ViewMode)));
  $('bFit').onclick = () => { plan.fit(); view3d.fit(); };

  // ----- barra superior -----
  const syncTop = () => {
    $('tGrid').classList.toggle('on', store.settings.grid);
    $('tSnap').classList.toggle('on', store.settings.snap);
    $('tSmart').classList.toggle('on', store.settings.smart);
    $<HTMLButtonElement>('undo').disabled = !store.canUndo;
    $<HTMLButtonElement>('redo').disabled = !store.canRedo;
    $('stCount').textContent = `${store.scene.shapes.length} forma(s)`;
  };
  $('tGrid').onclick = () => store.setSetting('grid', !store.settings.grid);
  $('tSnap').onclick = () => store.setSetting('snap', !store.settings.snap);
  $('tSmart').onclick = () => store.setSetting('smart', !store.settings.smart);
  $('undo').onclick = () => store.undo();
  $('redo').onclick = () => store.redo();
  $('bClear').onclick = () => { if (store.scene.shapes.length) { store.exec({ cmd: 'clear' }); toast('Tudo apagado · Ctrl+Z desfaz'); } };

  // ----- painéis flutuantes -----
  const pops = ['ai', 'exp'];
  const togglePop = (id: string) => pops.forEach(p => $(p).classList.toggle('open', p === id && !$(p).classList.contains('open')));
  $('bAI').onclick = () => togglePop('ai');
  $('bExport').onclick = () => togglePop('exp');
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
      if (k === 'glb') { download(await view3d.exportGLB(), 'forma-cena.glb', 'model/gltf-binary'); toast('GLB exportado'); }
      if (k === 'obj') { download(view3d.exportOBJ(), 'forma-cena.obj', 'text/plain'); toast('OBJ exportado'); }
      if (k === 'json') { download(JSON.stringify(store.toJSON(), null, 2), 'forma-projeto.json', 'application/json'); toast('Projeto salvo'); }
      if (k === 'copy') { await navigator.clipboard.writeText(JSON.stringify(store.toJSON(), null, 2)); toast('JSON copiado'); }
    } catch (e) { toast('Falhou: ' + (e as Error).message); }
  }));

  // ----- painel de propriedades -----
  const swatches = (cur: string) =>
    PALETTE.map(c => `<div class="sw ${c === cur ? 'on' : ''}" data-c="${c}" style="background:${c}" title="${c}"></div>`).join('') +
    `<input type="color" id="pColor" value="${cur}" title="Outra cor">`;
  const slider = (k: keyof Shape, label: string, min: number, max: number, step: number, val: number, fmt: (n: number) => string) =>
    `<div class="row"><label>${label} <span id="v_${k}">${fmt(val)}</span></label><input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${val}"></div>`;
  const FMT: Record<string, (n: number) => string> = {
    thickness: n => n.toFixed(2) + ' m', height: n => n.toFixed(2) + ' m', elevation: n => n.toFixed(2) + ' m',
    rotation: n => n + '°', scale: n => Math.round(n * 100) + '%',
  };

  const renderProps = () => {
    const el = $('props'), s = store.selected;
    if (!s) {
      el.innerHTML = `<h3>Começar</h3><div class="empty">
        <span class="badge">D</span> desenhe à mão livre: as retas se corrigem sozinhas.<br>
        <span class="badge">W</span> clique ponto a ponto para levantar paredes. Duplo clique ou Enter termina.<br>
        <span class="badge">V</span> selecione para editar cor, altura e pontos.<br><br>
        A vista 3D atualiza enquanto você desenha.</div>`;
      return;
    }
    const type = s.kind === 'circle' ? 'Círculo' : s.closed ? `Polígono · ${s.points.length} lados` : `Linha · ${s.points.length - 1} segmento(s)`;
    el.innerHTML = `<h3>Forma selecionada</h3>
      <div class="row"><span class="badge">${type}</span></div>
      <div class="row"><input type="text" id="pName" placeholder="Nome (ex.: parede norte)" value="${esc(s.name)}"></div>
      <div class="row"><label>Cor</label><div class="swatches">${swatches(s.color)}</div></div>
      ${s.closed ? `<div class="row"><label>Tipo 3D</label><div class="seg" id="pMode"><button data-m="solid" class="${s.mode === 'solid' ? 'on' : ''}">Bloco</button><button data-m="walls" class="${s.mode === 'walls' ? 'on' : ''}">Paredes</button></div></div>` : ''}
      ${slider('height', 'Altura', 0.05, 12, 0.05, s.height, FMT.height)}
      ${slider('thickness', s.closed && s.mode === 'solid' ? 'Contorno' : 'Espessura', 0.05, 2, 0.05, s.thickness, FMT.thickness)}
      ${slider('elevation', 'Elevação', 0, 12, 0.05, s.elevation, FMT.elevation)}
      ${slider('rotation', 'Rotação', -180, 180, store.settings.snap ? 15 : 1, s.rotation, FMT.rotation)}
      ${slider('scale', 'Tamanho', 0.1, 4, 0.05, s.scale, FMT.scale)}
      <div class="row btns"><button id="pDup">Duplicar</button><button id="pDel">Apagar</button></div>
      <h3 style="margin-top:18px">Editar pontos <span style="font-weight:400">(ferramenta V)</span></h3>
      <div class="help">${s.kind === 'poly' ? `
        <span class="badge">▢</span> arraste a ponta: tamanho e direção<br><span class="badge">Shift</span> trava em 45°<br>
        <span class="badge">●</span> puxe o meio: vira curva<br><span class="badge">2× clique</span> na linha: novo ponto<br>
        <span class="badge">2× clique</span> no ponto: remove<br><span class="badge">2× clique</span> na ● da curva: volta a reta`
        : `Arraste a <span class="badge">●</span> da borda para mudar o raio.`}</div>`;
    const upd = (props: Record<string, unknown>) => safe(() => store.exec({ cmd: 'update', id: s.id, ...props } as Command));
    el.querySelectorAll<HTMLElement>('.sw').forEach(d => (d.onclick = () => upd({ color: d.dataset.c })));
    $<HTMLInputElement>('pColor').onchange = e => upd({ color: (e.target as HTMLInputElement).value });
    $<HTMLInputElement>('pName').onchange = e => upd({ name: (e.target as HTMLInputElement).value });
    el.querySelectorAll<HTMLElement>('#pMode button').forEach(b => (b.onclick = () => upd({ mode: b.dataset.m })));
    el.querySelectorAll<HTMLInputElement>('input[data-k]').forEach(inp => {
      const k = inp.dataset.k!;
      inp.onpointerdown = () => store.beginGesture();
      inp.oninput = () => { $('v_' + k).textContent = FMT[k](+inp.value); safe(() => store.exec({ cmd: 'update', id: s.id, [k]: +inp.value } as Command)); };
      inp.onchange = () => store.endGesture();
    });
    $('pDup').onclick = () => { const [id] = store.exec({ cmd: 'duplicate', id: s.id }); store.select(id); };
    $('pDel').onclick = () => store.exec({ cmd: 'remove', id: s.id });
  };

  // Durante um arraste de slider, não recriar o painel (perderia o foco).
  let lastSel: string | null = '__';
  store.subscribe(reason => {
    syncTop();
    const sliding = document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'range';
    if (reason !== 'scene' || store.selection !== lastSel || !sliding) { if (!(sliding && store.selection === lastSel)) renderProps(); }
    lastSel = store.selection;
  });

  // ----- teclado -----
  addEventListener('keydown', e => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? store.redo() : store.undo(); return; }
    if (mod && k === 'y') { e.preventDefault(); store.redo(); return; }
    if (mod && k === 'd' && store.selection) { e.preventDefault(); const [id] = store.exec({ cmd: 'duplicate', id: store.selection }); store.select(id); return; }
    if (mod) return;
    if ((k === 'delete' || k === 'backspace') && store.selection) { store.exec({ cmd: 'remove', id: store.selection }); return; }
    if (k === 'escape') { store.select(null); pops.forEach(p => $(p).classList.remove('open')); }
    const t = TOOLS.find(x => x.key.toLowerCase() === k); if (t) setTool(t.id);
    if (k === 'g') $('tGrid').click();
    if (k === 's') $('tSnap').click();
    if (k === 'f') $('bFit').click();
    if (k === '1') setView('2d'); if (k === '2') setView('split'); if (k === '3') setView('3d');
  });

  let initialView: ViewMode = 'split';
  try { initialView = (localStorage.getItem('forma-studio:view') as ViewMode) || 'split'; } catch { /* */ }
  setTool('pencil'); setView(initialView); syncTop(); renderProps();
  return { plan, view3d, toast };
}
