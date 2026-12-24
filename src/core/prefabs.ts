/**
 * Biblioteca de peças prontas. Cada peça é uma lista de comandos em torno da origem (0, 0);
 * o comando `place` cria a peça onde for pedido, já agrupada.
 * Só dados: humanos usam pelo painel, IAs pelo nome (ex.: { cmd: 'place', prefab: 'tree', at: [3, 4] }).
 */
import type { Command, StyleProps } from './commands';

export interface PrefabDef { id: string; name: string; category: string; commands: Command[] }

const box = (cx: number, cy: number, w: number, d: number, height: number, elevation: number, st: StyleProps = {}): Command =>
  ({ cmd: 'rect', x: cx - w / 2, y: cy - d / 2, w, h: d, height, elevation, thickness: 0.02, ...st });
const cyl = (cx: number, cy: number, radius: number, height: number, elevation: number, st: StyleProps = {}): Command =>
  ({ cmd: 'add', shape: 'circle', center: [cx, cy], radius, height, elevation, thickness: 0.02, ...st });

const WOOD: StyleProps = { material: 'wood', color: '#9b6b43', variation: 0.5 };
const DARK_WOOD: StyleProps = { material: 'wood', color: '#6b4a2f', variation: 0.5 };
const STONE: StyleProps = { material: 'stone', color: '#8b867c', variation: 0.6, wear: 0.25 };
const LEAVES: StyleProps = { material: 'ground', color: '#4f7a32', variation: 0.7 };
const METAL: StyleProps = { material: 'metal', color: '#3a3f44', variation: 0.3 };

const legs = (w: number, d: number, h: number, t: number, st: StyleProps) =>
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => box(sx * (w / 2 - t / 2), sy * (d / 2 - t / 2), t, t, h, 0, { ...st, name: 'perna' }));


/** Contorno orgânico (lago/margem), determinístico. */
const blob = (rx: number, ry: number, n = 12, k = 1): [number, number][] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2, j = 1 + 0.13 * Math.sin(i * 2.7 + 1) + 0.08 * Math.cos(i * 4.1);
    return [Math.cos(a) * rx * j * k, Math.sin(a) * ry * j * k] as [number, number];
  });
const PLASTER: StyleProps = { material: 'flat', color: '#ebe5da', height: 2.8 };
const FLOOR_WOOD: StyleProps = { material: 'wood', color: '#a8794e', variation: 0.5 };
const FLOOR_TILE: StyleProps = { material: 'tiles', color: '#e2ddd3', variation: 0.2 };
const FABRIC: StyleProps = { material: 'flat', color: '#5d6b78' };
const WHITE: StyleProps = { material: 'flat', color: '#f1f0ec' };
const CERAMIC: StyleProps = { material: 'tiles', color: '#f4f4f2', variation: 0 };
const WATER: StyleProps = { material: 'water', color: '#2f6f8f', variation: 0.5 };
const FIRE: StyleProps = { color: '#ff7a1f', variation: 0, glow: 1 };

export const PREFABS: PrefabDef[] = [
  // ---- natureza ----
  { id: 'tree', name: 'Árvore', category: 'Natureza', commands: [
    cyl(0, 0, 0.16, 2, 0, { ...DARK_WOOD, name: 'tronco' }),
    cyl(0, 0, 1.25, 2.4, 1.4, { ...LEAVES, profile: 'sphere', name: 'copa' }),
  ] },
  { id: 'pine', name: 'Pinheiro', category: 'Natureza', commands: [
    cyl(0, 0, 0.15, 1, 0, { ...DARK_WOOD, name: 'tronco' }),
    cyl(0, 0, 1.0, 3.4, 0.8, { ...LEAVES, color: '#2f5a2e', profile: 'cone', name: 'copa' }),
  ] },
  { id: 'bush', name: 'Arbusto', category: 'Natureza', commands: [
    cyl(0, 0, 0.6, 0.8, 0, { ...LEAVES, color: '#4c7a35', profile: 'dome', name: 'arbusto' }),
    cyl(0.55, 0.25, 0.38, 0.55, 0, { ...LEAVES, color: '#5a8a3c', profile: 'dome', name: 'arbusto' }),
  ] },
  { id: 'rock', name: 'Pedras', category: 'Natureza', commands: [
    cyl(0, 0, 0.7, 0.8, -0.15, { ...STONE, profile: 'sphere', name: 'pedra' }),
    cyl(0.85, 0.35, 0.35, 0.4, -0.08, { ...STONE, color: '#7c776e', profile: 'sphere', name: 'pedra' }),
  ] },
  { id: 'lake', name: 'Lago', category: 'Natureza', commands: [
    { cmd: 'add', shape: 'poly', closed: true, points: blob(5, 3.6, 14, 1.18), height: 0.06, material: 'ground', color: '#b9a57a', variation: 0.5, thickness: 0.02, name: 'margem' },
    { cmd: 'add', shape: 'poly', closed: true, points: blob(5, 3.6, 14), height: 0.1, elevation: -0.02, ...WATER, thickness: 0.02, name: 'água' },
  ] },
  { id: 'river', name: 'Rio', category: 'Natureza', commands: [
    { cmd: 'add', shape: 'poly', closed: false, points: [[-10, 0], [-6, 1.6], [-2, 1.2], [2, -1.2], [6, -1.4], [10, 0]], height: 0.08, thickness: 3, ...WATER, name: 'rio' },
  ] },
  { id: 'campfire', name: 'Fogueira', category: 'Natureza', commands: [
    ...Array.from({ length: 8 }, (_, i) => cyl(Math.cos(i * Math.PI / 4) * 0.55, Math.sin(i * Math.PI / 4) * 0.55, 0.16, 0.22, 0, { ...STONE, profile: 'sphere', name: 'pedra' })),
    box(0, 0, 0.9, 0.12, 0.12, 0.02, { ...DARK_WOOD, rotation: 35, name: 'lenha' }),
    box(0, 0, 0.9, 0.12, 0.12, 0.08, { ...DARK_WOOD, rotation: -35, name: 'lenha' }),
    cyl(0, 0, 0.32, 0.75, 0.1, { ...FIRE, profile: 'cone', name: 'fogo' }),
    cyl(0, 0, 0.18, 0.5, 0.1, { ...FIRE, color: '#ffd24a', profile: 'cone', name: 'fogo' }),
  ] },
  { id: 'torch', name: 'Tocha', category: 'Natureza', commands: [
    cyl(0, 0, 0.05, 1.6, 0, { ...DARK_WOOD, name: 'cabo' }),
    cyl(0, 0, 0.09, 0.12, 1.5, { ...METAL, name: 'suporte' }),
    cyl(0, 0, 0.11, 0.32, 1.6, { ...FIRE, profile: 'cone', name: 'chama' }),
  ] },
  // ---- móveis ----
  { id: 'table', name: 'Mesa', category: 'Móveis', commands: [
    box(0, 0, 1.6, 0.9, 0.05, 0.72, { ...WOOD, name: 'tampo' }),
    ...legs(1.5, 0.8, 0.72, 0.06, WOOD),
  ] },
  { id: 'chair', name: 'Cadeira', category: 'Móveis', commands: [
    box(0, 0, 0.45, 0.45, 0.04, 0.43, { ...WOOD, name: 'assento' }),
    ...legs(0.42, 0.42, 0.43, 0.04, WOOD),
    box(0, -0.2, 0.45, 0.04, 0.45, 0.47, { ...WOOD, name: 'encosto' }),
  ] },
  { id: 'bed', name: 'Cama', category: 'Móveis', commands: [
    box(0, 0, 1.4, 2.0, 0.35, 0, { ...DARK_WOOD, name: 'estrado' }),
    box(0, 0.03, 1.32, 1.9, 0.2, 0.35, { color: '#e8e4da', variation: 0.2, name: 'colchão' }),
    box(0, -0.75, 1.0, 0.35, 0.1, 0.55, { color: '#f4f1ea', name: 'travesseiro' }),
    box(0, -1.0, 1.4, 0.06, 0.6, 0.35, { ...DARK_WOOD, name: 'cabeceira' }),
  ] },
  { id: 'sofa', name: 'Sofá', category: 'Casa', commands: [
    box(0, 0, 2.1, 0.9, 0.42, 0.08, { ...FABRIC, name: 'assento' }),
    box(0, -0.37, 2.1, 0.18, 0.45, 0.45, { ...FABRIC, name: 'encosto' }),
    box(-0.98, 0.05, 0.16, 0.8, 0.22, 0.45, { ...FABRIC, name: 'braço' }),
    box(0.98, 0.05, 0.16, 0.8, 0.22, 0.45, { ...FABRIC, name: 'braço' }),
    box(0, 0, 2.0, 0.8, 0.08, 0, { ...DARK_WOOD, name: 'base' }),
  ] },
  { id: 'tv', name: 'Rack com TV', category: 'Casa', commands: [
    box(0, 0, 1.8, 0.4, 0.5, 0, { ...DARK_WOOD, name: 'rack' }),
    box(0, 0.05, 1.3, 0.05, 0.75, 0.62, { color: '#16191c', name: 'tv' }),
    box(0, 0.08, 0.3, 0.15, 0.12, 0.5, { color: '#16191c', name: 'pé da tv' }),
  ] },
  { id: 'wardrobe', name: 'Guarda-roupa', category: 'Casa', commands: [
    box(0, 0, 1.6, 0.6, 2.1, 0, { ...WOOD, color: '#c9a37a', name: 'guarda-roupa' }),
    box(-0.4, 0.31, 0.02, 0.02, 0.3, 1.0, { ...METAL, name: 'puxador' }),
    box(0.4, 0.31, 0.02, 0.02, 0.3, 1.0, { ...METAL, name: 'puxador' }),
  ] },
  { id: 'kitchen', name: 'Bancada de cozinha', category: 'Casa', commands: [
    box(0, 0, 2.4, 0.6, 0.86, 0, { ...WHITE, name: 'armário' }),
    box(0, 0, 2.44, 0.64, 0.04, 0.86, { material: 'stone', color: '#3d3b38', variation: 0.3, name: 'tampo' }),
    box(0.55, 0, 0.6, 0.42, 0.02, 0.89, { ...METAL, color: '#b8bec2', name: 'cuba' }),
    box(-0.6, 0, 0.6, 0.5, 0.02, 0.9, { color: '#1b1d1f', name: 'cooktop' }),
    box(0, -0.15, 2.4, 0.35, 0.7, 1.5, { ...WHITE, name: 'armário alto' }),
  ] },
  { id: 'fridge', name: 'Geladeira', category: 'Casa', commands: [
    box(0, 0, 0.7, 0.7, 1.8, 0, { ...METAL, color: '#d9dcdf', variation: 0.1, name: 'geladeira' }),
    box(0.25, 0.36, 0.03, 0.03, 0.5, 1.0, { ...METAL, name: 'puxador' }),
  ] },
  { id: 'toilet', name: 'Vaso sanitário', category: 'Casa', commands: [
    box(0, -0.22, 0.4, 0.18, 0.4, 0.4, { ...CERAMIC, name: 'caixa' }),
    cyl(0, 0.08, 0.2, 0.4, 0, { ...CERAMIC, name: 'vaso' }),
  ] },
  { id: 'sink', name: 'Pia de banheiro', category: 'Casa', commands: [
    box(0, 0, 0.6, 0.45, 0.8, 0, { ...WOOD, color: '#d8cdbf', name: 'gabinete' }),
    box(0, 0, 0.62, 0.47, 0.06, 0.8, { ...CERAMIC, name: 'cuba' }),
    box(0, -0.21, 0.5, 0.03, 0.6, 1.1, { ...METAL, color: '#cfd8dc', name: 'espelho' }),
  ] },
  { id: 'shower', name: 'Box com chuveiro', category: 'Casa', commands: [
    box(0, 0, 0.9, 0.9, 0.05, 0, { ...CERAMIC, color: '#dfe6e8', name: 'piso do box' }),
    { cmd: 'wall', points: [[-0.45, 0.45], [0.45, 0.45], [0.45, -0.45]], height: 1.9, elevation: 0.05, thickness: 0.02, material: 'flat', color: '#bcd9e2', name: 'vidro' },
    cyl(0, -0.35, 0.1, 0.02, 2.0, { ...METAL, color: '#cfd8dc', name: 'chuveiro' }),
  ] },
  { id: 'rug', name: 'Tapete', category: 'Casa', commands: [
    box(0, 0, 2.0, 1.4, 0.015, 0, { material: 'flat', color: '#a14d3a', name: 'tapete' }),
  ] },
  { id: 'ceilingLamp', name: 'Luminária de teto', category: 'Casa', commands: [
    cyl(0, 0, 0.012, 0.3, 2.3, { ...METAL, name: 'fio' }),
    cyl(0, 0, 0.26, 0.16, 2.18, { color: '#fff1c9', variation: 0, profile: 'dome', glow: 0.8, name: 'luminária' }),
  ] },
  { id: 'floorLamp', name: 'Abajur de chão', category: 'Casa', commands: [
    cyl(0, 0, 0.16, 0.04, 0, { ...METAL, name: 'base' }),
    cyl(0, 0, 0.02, 1.45, 0, { ...METAL, name: 'haste' }),
    cyl(0, 0, 0.22, 0.3, 1.4, { color: '#f6e3b8', variation: 0, profile: 'cone', glow: 0.6, name: 'cúpula' }),
  ] },
  { id: 'plant', name: 'Vaso com planta', category: 'Casa', commands: [
    cyl(0, 0, 0.2, 0.4, 0, { material: 'concrete', color: '#b4643c', name: 'vaso' }),
    cyl(0, 0, 0.32, 0.6, 0.4, { ...LEAVES, profile: 'sphere', name: 'folhagem' }),
  ] },
  { id: 'bench', name: 'Banco', category: 'Móveis', commands: [
    box(0, 0, 1.6, 0.4, 0.06, 0.42, { ...WOOD, name: 'assento' }),
    box(-0.65, 0, 0.08, 0.38, 0.42, 0, { material: 'concrete', color: '#9a9a96', name: 'apoio' }),
    box(0.65, 0, 0.08, 0.38, 0.42, 0, { material: 'concrete', color: '#9a9a96', name: 'apoio' }),
  ] },
  { id: 'crate', name: 'Caixote', category: 'Móveis', commands: [
    box(0, 0, 1, 1, 1, 0, { ...WOOD, wear: 0.35, name: 'caixote' }),
  ] },
  { id: 'barrel', name: 'Barril', category: 'Móveis', commands: [
    cyl(0, 0, 0.35, 0.95, 0, { ...WOOD, color: '#7a5230', name: 'barril' }),
    cyl(0, 0, 0.36, 0.06, 0.15, { ...METAL, mode: 'walls', thickness: 0.03, name: 'aro' }),
    cyl(0, 0, 0.36, 0.06, 0.75, { ...METAL, mode: 'walls', thickness: 0.03, name: 'aro' }),
  ] },
  // ---- construção ----
  { id: 'house', name: 'Casinha', category: 'Construção', commands: [
    box(0, 0, 6, 5, 0.15, 0, { material: 'concrete', color: '#9a9a96', name: 'piso' }),
    { cmd: 'wall', points: [[-3, -2.5], [3, -2.5], [3, 2.5], [-3, 2.5]], closed: true, height: 2.8, thickness: 0.2, material: 'brick', color: '#a5532f', name: 'paredes',
      openings: [{ kind: 'door', at: [0, 2.5] }, { kind: 'window', at: [-3, 0] }, { kind: 'window', at: [3, 0] }, { kind: 'window', at: [-1.5, -2.5] }] },
    box(0, 0, 6.6, 5.6, 1.6, 2.8, { material: 'tiles', color: '#9b3a2a', profile: 'roof', name: 'telhado' }),
  ] },
  { id: 'house2', name: 'Casa 2 quartos', category: 'Construção', commands: [
    box(-2, 2, 6, 4, 0.12, 0, { ...FLOOR_WOOD, room: true, name: 'Sala' }),
    box(3, 2, 4, 4, 0.12, 0, { ...FLOOR_TILE, room: true, name: 'Cozinha' }),
    box(-3, -2, 4, 4, 0.12, 0, { ...FLOOR_WOOD, room: true, name: 'Quarto 1' }),
    box(0.25, -2, 2.5, 4, 0.12, 0, { ...FLOOR_TILE, color: '#cfdde3', room: true, name: 'Banheiro' }),
    box(3.25, -2, 3.5, 4, 0.12, 0, { ...FLOOR_WOOD, room: true, name: 'Quarto 2' }),
    { cmd: 'wall', points: [[-5, -4], [5, -4], [5, 4], [-5, 4]], closed: true, ...PLASTER, thickness: 0.2, name: 'paredes externas',
      openings: [{ kind: 'door', at: [-2.5, 4] }, { kind: 'window', at: [0, 4], width: 1.6 }, { kind: 'window', at: [3, 4] }, { kind: 'window', at: [-5, 2] }, { kind: 'window', at: [5, 2] },
        { kind: 'window', at: [-3, -4] }, { kind: 'window', at: [0.25, -4], width: 0.6, height: 0.6, sill: 1.5 }, { kind: 'window', at: [3.25, -4] }] },
    { cmd: 'wall', points: [[-5, 0], [5, 0]], ...PLASTER, thickness: 0.12, name: 'parede interna', openings: [{ kind: 'door', at: [-3, 0], width: 0.8 }, { kind: 'door', at: [0.25, 0], width: 0.7 }, { kind: 'door', at: [3.25, 0], width: 0.8 }] },
    { cmd: 'wall', points: [[-1, -4], [-1, 0]], ...PLASTER, thickness: 0.12, name: 'parede interna' },
    { cmd: 'wall', points: [[1.5, -4], [1.5, 0]], ...PLASTER, thickness: 0.12, name: 'parede interna' },
    { cmd: 'wall', points: [[1, 2.6], [1, 4]], ...PLASTER, thickness: 0.12, name: 'parede interna' },
  ] },
  { id: 'pool', name: 'Piscina', category: 'Construção', commands: [
    box(0, 0, 10, 6, 0.1, 0, { material: 'tiles', color: '#e4e1da', name: 'deck' }),
    { cmd: 'wall', points: [[-4, -2], [4, -2], [4, 2], [-4, 2]], closed: true, height: 0.45, elevation: 0.1, thickness: 0.3, material: 'tiles', color: '#f2f0ea', name: 'borda' },
    box(0, 0, 7.7, 3.7, 0.32, 0.1, { ...WATER, color: '#3a9cc0', name: 'água' }),
  ] },
  { id: 'tower', name: 'Torre', category: 'Construção', commands: [
    cyl(0, 0, 2, 8, 0, { ...STONE, mode: 'walls', thickness: 0.4, name: 'torre' }),
    cyl(0, 0, 2.5, 3, 8, { material: 'tiles', color: '#8a3b2b', profile: 'cone', name: 'telhado' }),
  ] },
  { id: 'column', name: 'Coluna', category: 'Construção', commands: [
    box(0, 0, 0.8, 0.8, 0.2, 0, { ...STONE, name: 'base' }),
    cyl(0, 0, 0.28, 2.6, 0.2, { ...STONE, name: 'fuste' }),
    box(0, 0, 0.8, 0.8, 0.2, 2.8, { ...STONE, name: 'capitel' }),
  ] },
  { id: 'stairs', name: 'Escada', category: 'Construção', commands: [
    box(0, 0, 1.2, 4.2, 3, 0, { material: 'concrete', color: '#9a9a96', profile: 'stairs', steps: 17, dir: 270, name: 'escada' }),
  ] },
  { id: 'wallStone', name: 'Muro de pedra', category: 'Construção', commands: [
    { cmd: 'wall', points: [[-3, 0], [3, 0]], height: 1.4, thickness: 0.45, ...STONE, wear: 0.4, name: 'muro' },
  ] },
  { id: 'well', name: 'Poço', category: 'Construção', commands: [
    cyl(0, 0, 0.8, 0.8, 0, { ...STONE, mode: 'walls', thickness: 0.25, name: 'poço' }),
    cyl(0, 0, 0.7, 0.45, 0, { color: '#3d6f8a', variation: 0.15, name: 'água' }),
    box(-0.9, 0, 0.12, 0.12, 1.9, 0, { ...DARK_WOOD, name: 'poste' }),
    box(0.9, 0, 0.12, 0.12, 1.9, 0, { ...DARK_WOOD, name: 'poste' }),
    box(0, 0, 2.2, 1.3, 0.5, 1.9, { ...DARK_WOOD, profile: 'roof', name: 'telhadinho' }),
  ] },
  // ---- rua ----
  { id: 'fence', name: 'Cerca', category: 'Rua', commands: [
    ...[-2, -1, 0, 1, 2].map(x => box(x, 0, 0.1, 0.1, 1.1, 0, { ...WOOD, name: 'mourão' })),
    { cmd: 'wall', points: [[-2, 0], [2, 0]], height: 0.09, elevation: 0.4, thickness: 0.05, ...WOOD, name: 'travessa' },
    { cmd: 'wall', points: [[-2, 0], [2, 0]], height: 0.09, elevation: 0.85, thickness: 0.05, ...WOOD, name: 'travessa' },
  ] },
  { id: 'lamp', name: 'Poste de luz', category: 'Rua', commands: [
    cyl(0, 0, 0.18, 0.3, 0, { ...METAL, name: 'base' }),
    cyl(0, 0, 0.06, 3.2, 0, { ...METAL, name: 'poste' }),
    cyl(0, 0, 0.22, 0.44, 3.1, { color: '#fff3c4', variation: 0, profile: 'sphere', glow: 1, name: 'lâmpada' }),
  ] },
  { id: 'car', name: 'Carro (bloco)', category: 'Rua', commands: [
    box(0, 0, 1.8, 4.2, 0.75, 0.3, { material: 'metal', color: '#b33a3a', variation: 0.15, name: 'carroceria' }),
    box(0, 0.2, 1.6, 2.2, 0.6, 1.05, { material: 'metal', color: '#2b3440', variation: 0.1, name: 'cabine' }),
    ...[[-0.86, -1.3], [0.86, -1.3], [0.86, 1.35], [-0.86, 1.35]].map(([x, y]) => box(x, y, 0.28, 0.66, 0.62, 0, { color: '#1c1f22', variation: 0.1, name: 'roda' })),
  ] },
  { id: 'road', name: 'Rua (10 m)', category: 'Rua', commands: [
    box(0, 0, 7, 10, 0.05, 0, { material: 'concrete', color: '#3b3e42', variation: 0.3, wear: 0.4, name: 'asfalto' }),
    ...[-3, 0, 3].map(y => box(0, y, 0.15, 1.6, 0.01, 0.05, { color: '#e8e2c8', variation: 0, name: 'faixa' })),
    box(-4, 0, 1, 10, 0.15, 0, { material: 'concrete', color: '#a4a4a0', name: 'calçada' }),
    box(4, 0, 1, 10, 0.15, 0, { material: 'concrete', color: '#a4a4a0', name: 'calçada' }),
  ] },
];

export const PREFAB_CATEGORIES = [...new Set(PREFABS.map(p => p.category))];
export const findPrefab = (id: string) => PREFABS.find(p => p.id === id) ?? null;
