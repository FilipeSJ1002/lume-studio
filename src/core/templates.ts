/**
 * Modelos para começar: cenas prontas montadas só com comandos (as mesmas que a IA usa).
 * Cada modelo recebe `run`, que executa comandos e devolve os ids criados; a UI agrupa tudo num passo de desfazer.
 */
import type { Command } from './commands';

type Run = (c: Command | Command[]) => (string | null)[];
export interface Template { id: string; name: string; desc: string; build: (run: Run) => void }

export const TEMPLATES: Template[] = [
  {
    id: 'home', name: 'Casa mobiliada', desc: 'Planta de 2 quartos com móveis, telhado e jardim',
    build: run => {
      const [lawn] = run({ cmd: 'rect', x: -9, y: -8, w: 18, h: 17, height: 0.05, material: 'ground', color: '#5f7d3a', name: 'gramado' });
      run([
        { cmd: 'place', prefab: 'house2', at: [0, 0] },
        { cmd: 'place', prefab: 'sofa', at: [-2.5, 3.3], rotation: 180 }, { cmd: 'place', prefab: 'tv', at: [-2.5, 0.4] },
        { cmd: 'place', prefab: 'rug', at: [-2.5, 2] }, { cmd: 'place', prefab: 'plant', at: [-4.5, 0.5] },
        { cmd: 'place', prefab: 'kitchen', at: [3, 3.6], rotation: 180 }, { cmd: 'place', prefab: 'fridge', at: [4.4, 1.0] },
        { cmd: 'place', prefab: 'table', at: [2.8, 1.6] },
        { cmd: 'place', prefab: 'bed', at: [-3, -2.8] }, { cmd: 'place', prefab: 'wardrobe', at: [-3, -0.5], rotation: 180 },
        { cmd: 'place', prefab: 'bed', at: [3.25, -2.8] },
        { cmd: 'place', prefab: 'toilet', at: [-0.5, -3.6] }, { cmd: 'place', prefab: 'sink', at: [0.9, -3.6] }, { cmd: 'place', prefab: 'shower', at: [0.25, -1.0] },
        { cmd: 'place', prefab: 'tree', at: [-7, 6] }, { cmd: 'place', prefab: 'bush', at: [6.5, 6.5] }, { cmd: 'place', prefab: 'bush', at: [-7.5, -6] },
        { cmd: 'rect', x: -3.1, y: 4.1, w: 1.2, h: 4.8, height: 0.06, material: 'stone', color: '#a29b8f', name: 'calçada' },
      ]);
      // cerca em volta do jardim, com portão aberto na calçada
      run({ cmd: 'along', prefab: 'fence', points: [[-3.3, 8.7], [-8.7, 8.7], [-8.7, -7.7], [8.7, -7.7], [8.7, 8.7], [-1.7, 8.7]] });
      void lawn;
    },
  },
  {
    id: 'twostory', name: 'Sobrado', desc: 'Casa de 2 andares com escada, suíte, laje e telhado',
    build: run => {
      const wallSt = { color: '#ebe5da', thickness: 0.15 } as const;
      run([
        { cmd: 'rect', x: -11, y: -10, w: 22, h: 22, height: 0.05, material: 'ground', color: '#5f7d3a', name: 'gramado' },
        { cmd: 'rect', x: -2.6, y: 4.1, w: 1.2, h: 7.8, height: 0.06, material: 'stone', color: '#a29b8f', name: 'calçada' },
      ]);
      // ---- térreo: sala com escada, cozinha e lavabo ----
      const [g] = run({ cmd: 'wall', points: [[-5, -4], [5, -4], [5, 4], [-5, 4]], closed: true, height: 2.8, ...wallSt, name: 'paredes do térreo' });
      const [p1] = run({ cmd: 'wall', points: [[1, -4], [1, 4]], height: 2.8, ...wallSt });
      const [p2] = run({ cmd: 'wall', points: [[1, 0], [5, 0]], height: 2.8, ...wallSt });
      run([
        { cmd: 'addOpening', wall: g!, kind: 'door', at: [-2, 4] },
        { cmd: 'addOpening', wall: g!, kind: 'window', at: [-2, -4] }, { cmd: 'addOpening', wall: g!, kind: 'window', at: [3, -4] },
        { cmd: 'addOpening', wall: g!, kind: 'window', at: [5, -2] }, { cmd: 'addOpening', wall: g!, kind: 'window', at: [3.2, 4] },
        { cmd: 'addOpening', wall: p1!, kind: 'door', at: [1, -2] }, { cmd: 'addOpening', wall: p2!, kind: 'door', at: [2.2, 0] },
        { cmd: 'rooms', names: [{ at: [-2, 0], name: 'Sala' }, { at: [3, -2], name: 'Cozinha', material: 'tiles', color: '#e2ddd3' }, { at: [3, 2], name: 'Lavabo', material: 'tiles', color: '#cfd8dc' }] },
      ]);
      // ---- 1º andar: laje, hall da escada, 2 quartos e banheiro da suíte ----
      const [up] = run({ cmd: 'addLevel', name: '1º andar', elevation: 2.8 });
      run({ cmd: 'rect', x: -5.075, y: -4.075, w: 10.15, h: 8.15, height: 0.12, material: 'concrete', color: '#bdb8ae', level: up!, name: 'laje' });
      const [u] = run({ cmd: 'wall', points: [[-5, -4], [5, -4], [5, 4], [-5, 4]], closed: true, height: 2.6, ...wallSt, level: up!, name: 'paredes do 1º andar' });
      const [q1] = run({ cmd: 'wall', points: [[-2.5, -4], [-2.5, 4]], height: 2.6, ...wallSt, level: up! });
      const [q2] = run({ cmd: 'wall', points: [[-2.5, 0], [5, 0]], height: 2.6, ...wallSt, level: up! });
      const [q3] = run({ cmd: 'wall', points: [[1.5, 0], [1.5, 4]], height: 2.6, ...wallSt, level: up! });
      run([
        { cmd: 'addOpening', wall: u!, kind: 'window', at: [1, -4] }, { cmd: 'addOpening', wall: u!, kind: 'door', at: [-0.5, 4] },
        { cmd: 'addOpening', wall: u!, kind: 'window', at: [5, -2] }, { cmd: 'addOpening', wall: u!, kind: 'window', at: [-5, -3] },
        { cmd: 'addOpening', wall: u!, kind: 'window', at: [3.3, 4] },
        { cmd: 'addOpening', wall: q1!, kind: 'door', at: [-2.5, -2.5] }, { cmd: 'addOpening', wall: q1!, kind: 'door', at: [-2.5, 2] },
        { cmd: 'addOpening', wall: q3!, kind: 'door', at: [1.5, 2.6] },
      ]);
      void q2;
      // escada encostada na parede oeste, subindo para o fundo; abre o vão na laje
      run({ cmd: 'stairs', at: [-4.4, 0.6], dir: 270, width: 1, to: up! });
      run({ cmd: 'rooms', level: up!, names: [{ at: [-3.5, -3], name: 'Hall' }, { at: [1, -2], name: 'Suíte' }, { at: [-0.5, 2], name: 'Quarto' }, { at: [3.3, 2], name: 'Banheiro', material: 'tiles', color: '#cfd8dc' }] });
      run([
        { cmd: 'place', prefab: 'sofa', at: [-1.5, 3.2], against: true }, { cmd: 'place', prefab: 'tv', at: [-1.5, -3.4], against: true },
        { cmd: 'place', prefab: 'rug', at: [-1.5, 0.3] }, { cmd: 'place', prefab: 'plant', at: [0.4, 3.4] },
        { cmd: 'place', prefab: 'kitchen', at: [3, -3.4], against: true }, { cmd: 'place', prefab: 'fridge', at: [4.4, -1], against: true },
        { cmd: 'place', prefab: 'toilet', at: [4.3, 3.3], against: true }, { cmd: 'place', prefab: 'sink', at: [2.2, 3.5], against: true },
        { cmd: 'place', prefab: 'bed', at: [1.2, -3], against: true, level: up! }, { cmd: 'place', prefab: 'wardrobe', at: [4.4, -2], against: true, level: up! },
        { cmd: 'place', prefab: 'bed', at: [-0.5, 3.0], against: true, level: up! },
        { cmd: 'place', prefab: 'toilet', at: [4.3, 3.3], against: true, level: up! }, { cmd: 'place', prefab: 'shower', at: [2.3, 3.3], level: up! },
        { cmd: 'ceiling', level: up! }, { cmd: 'ceiling' }, { cmd: 'lights', level: up! }, { cmd: 'lights' },
        { cmd: 'slab', points: [[-2.4, 4.075], [1.4, 4.075], [1.4, 5.6], [-2.4, 5.6]], level: up! },
        { cmd: 'roof', ids: [u!] },
        { cmd: 'place', prefab: 'tree', at: [-8, 7] }, { cmd: 'place', prefab: 'tree', at: [8, -7] }, { cmd: 'place', prefab: 'bush', at: [7, 7] },
      ]);
      run({ cmd: 'along', prefab: 'fence', points: [[-2.8, 11.7], [-10.7, 11.7], [-10.7, -9.7], [10.7, -9.7], [10.7, 11.7], [-1.2, 11.7]] });
    },
  },
  {
    id: 'village', name: 'Vila no campo', desc: 'Morros, casas, estrada de terra, poço e fogueira',
    build: run => {
      const [t] = run({ cmd: 'terrain', x: -40, y: -40, w: 80, h: 80, cell: 1, hills: 4, seed: 21, height: 0.3 });
      run([
        { cmd: 'sculpt', id: t!, at: [0, 0], radius: 22, mode: 'flatten', target: 0.2, amount: 1 },
        { cmd: 'paint', id: t!, layer: 'dirt', points: [[-38, 4], [-14, 2], [0, 0], [14, -3], [38, -6]], radius: 1.8 },
        { cmd: 'paint', id: t!, layer: 'dirt', points: [[0, 0], [2, 14], [6, 36]], radius: 1.3 },
        { cmd: 'place', prefab: 'house', at: [-9, -7] }, { cmd: 'place', prefab: 'house', at: [8, -10], rotation: 15 },
        { cmd: 'place', prefab: 'house', at: [-10, 9], rotation: -10 }, { cmd: 'place', prefab: 'tower', at: [12, 9] },
        { cmd: 'place', prefab: 'well', at: [1, -4] }, { cmd: 'place', prefab: 'campfire', at: [-3, 4] },
        { cmd: 'place', prefab: 'torch', at: [-1, 5.5] }, { cmd: 'place', prefab: 'torch', at: [-5, 2.5] },
        { cmd: 'place', prefab: 'lamp', at: [4, 1.5] }, { cmd: 'place', prefab: 'lamp', at: [-6, -1] },
        { cmd: 'place', prefab: 'fence', at: [-9, -12] }, { cmd: 'place', prefab: 'barrel', at: [-6, -8] }, { cmd: 'place', prefab: 'crate', at: [-6.5, -9.5] },
        { cmd: 'scatter', on: t!, prefabs: ['pine', 'pine', 'tree', 'bush', 'rock'], count: 120, spacing: 2.4, seed: 5 },
        { cmd: 'setEnv', time: 17.4 },
      ]);
    },
  },
  {
    id: 'island', name: 'Ilha com lago', desc: 'Ilha de areia e grama no meio da água, com lago e cabana',
    build: run => {
      const [sea] = run({ cmd: 'rect', x: -45, y: -45, w: 90, h: 90, height: 0.1, elevation: 0, material: 'water', color: '#2c7a99', name: 'mar' });
      const [t] = run({ cmd: 'terrain', x: -24, y: -24, w: 48, h: 48, cell: 1, height: 0.05, elevation: 0, name: 'ilha' });
      run([
        { cmd: 'sculpt', id: t!, at: [0, 0], radius: 21, mode: 'raise', amount: 3 },
        { cmd: 'sculpt', id: t!, at: [4, -3], radius: 9, mode: 'raise', amount: 2.5 },
        { cmd: 'sculpt', id: t!, mode: 'noise', amount: 0.6, seed: 8 },
        { cmd: 'sculpt', id: t!, at: [0, 0], radius: 26, mode: 'smooth', amount: 0.8 },
        { cmd: 'paint', id: t!, layer: 'sand', amount: 1 },
        { cmd: 'paint', id: t!, layer: 'grass', at: [0, 0], radius: 15, amount: 1 },
        { cmd: 'paint', id: t!, layer: 'rock', at: [4, -3], radius: 4, amount: 0.8 },
        { cmd: 'place', prefab: 'lake', at: [-6, 6], scale: 0.8 },
        { cmd: 'place', prefab: 'house', at: [6, 6], rotation: 200, scale: 0.8 },
        { cmd: 'place', prefab: 'campfire', at: [2, 10] },
        { cmd: 'scatter', area: [-14, -14, 28, 28], prefabs: ['tree', 'tree', 'bush', 'pine'], count: 35, spacing: 2.6, seed: 3 },
        { cmd: 'setEnv', time: 9.5, fog: 0.15 },
      ]);
      void sea;
    },
  },
  {
    id: 'forest', name: 'Floresta com trilha', desc: 'Floresta densa, trilha, riacho e acampamento ao entardecer',
    build: run => {
      const [t] = run({ cmd: 'terrain', x: -35, y: -35, w: 70, h: 70, cell: 1, hills: 5, seed: 77, height: 0.3 });
      run([
        { cmd: 'paint', id: t!, layer: 'dirt', points: [[-34, -20], [-18, -10], [-6, -2], [0, 0], [10, 8], [22, 14], [34, 26]], radius: 1.2 },
        { cmd: 'sculpt', id: t!, at: [0, 0], radius: 7, mode: 'flatten', amount: 1 },
        { cmd: 'place', prefab: 'river', at: [8, -18], rotation: 25 },
        { cmd: 'place', prefab: 'campfire', at: [0, 0] }, { cmd: 'place', prefab: 'bench', at: [0, 2.2] }, { cmd: 'place', prefab: 'bench', at: [0, -2.2] },
        { cmd: 'place', prefab: 'crate', at: [3, 2] },
        { cmd: 'scatter', on: t!, prefabs: ['pine', 'pine', 'pine', 'tree', 'bush', 'rock'], count: 220, spacing: 2.0, seed: 11 },
        { cmd: 'setEnv', time: 17.3, fog: 0.3 },
      ]);
    },
  },
];

export const findTemplate = (id: string) => TEMPLATES.find(t => t.id === id) ?? null;
