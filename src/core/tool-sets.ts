/** Conjuntos prontos usados pelas ferramentas (cerca/muro, pincel de natureza, caminho). */
export const ALONG_SETS: { name: string; prefab: string; gap: number; sides: 'center' | 'both' }[] = [
  { name: 'Cerca', prefab: 'fence', gap: 4, sides: 'center' },
  { name: 'Muro de pedra', prefab: 'wallStone', gap: 6, sides: 'center' },
  { name: 'Postes (dois lados)', prefab: 'lamp', gap: 12, sides: 'both' },
  { name: 'Árvores (dois lados)', prefab: 'tree', gap: 7, sides: 'both' },
  { name: 'Pinheiros', prefab: 'pine', gap: 4, sides: 'center' },
  { name: 'Arbustos', prefab: 'bush', gap: 2.5, sides: 'center' },
  { name: 'Tochas (dois lados)', prefab: 'torch', gap: 6, sides: 'both' },
];
export const SCATTER_SETS = [
  { name: 'Floresta de pinheiros', prefabs: ['pine', 'pine', 'pine', 'tree'], spacing: 2.2 },
  { name: 'Bosque', prefabs: ['tree', 'tree', 'bush', 'pine'], spacing: 2.6 },
  { name: 'Arbustos', prefabs: ['bush'], spacing: 1.4 },
  { name: 'Pedras', prefabs: ['rock', 'rock', 'bush'], spacing: 1.8 },
];
/** Tipos de caminho: piso da faixa (fora do terreno) e camada pintada (sobre o terreno). */
export const PATH_KINDS = {
  stone: { name: 'Pedra', material: 'stone', color: '#a29b8f', paint: 'rock', height: 0.04 },
  dirt: { name: 'Terra', material: 'ground', color: '#7a5b3a', paint: 'dirt', height: 0.03 },
  sand: { name: 'Areia', material: 'ground', color: '#d2bb86', paint: 'sand', height: 0.03 },
  asphalt: { name: 'Asfalto', material: 'concrete', color: '#3d3f42', paint: null, height: 0.05 },
  wood: { name: 'Deck de madeira', material: 'wood', color: '#9b6b43', paint: null, height: 0.15 },
  grass: { name: 'Grama', material: 'ground', color: '#4a7428', paint: 'grass', height: 0.03 },
} as const;
export type PathKind = keyof typeof PATH_KINDS;
