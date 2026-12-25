# Lume Studio: API para IAs

Toda alteração na cena é um **comando JSON**. A interface usa exatamente os mesmos comandos,
então o que um humano faz com o mouse uma IA consegue fazer por texto, e vice-versa.

## Como chamar
- No navegador: `window.Lume.run([...comandos])`. É **atômico**: se um comando falhar, nada muda e o erro explica o motivo.
- Pela interface: botão **IA**, colar a lista e clicar em **Executar**.
- Descoberta: `Lume.help()` devolve a especificação completa.

## Sistema de coordenadas
- Unidade: **metros**. Vista de cima: `x` para a direita, `y` para baixo.
- `height` é a altura 3D e `elevation` é a altura da base (para empilhar coisas).

## Comandos
| Comando | Campos | Para quê |
|---|---|---|
| `rect` | `x, y, w, h` | Piso, bloco, plataforma |
| `wall` | `points: [[x,y],...]`, `closed` | Paredes (`closed: true` = cômodo) |
| `add` | `shape: 'poly'` + `points`, `closed`, `curves` | Polígono ou linha livre |
| `add` | `shape: 'circle'` + `center`, `radius` | Coluna, torre, poço |
| `sketch` | `points` | Traço livre que passa pelo reconhecimento inteligente |
| `update` | `id` + estilo | Mudar cor, altura etc. |
| `move` | `id, dx, dy` | Mover |
| `movePoint` | `id, index, to` | Mover um vértice |
| `insertPoint` | `id, after, at` | Inserir vértice depois do índice `after` |
| `removePoint` | `id, index` | Remover vértice |
| `bend` | `id, segment, control` | Curvar o segmento `i → i+1` (`null` = reta) |
| `movePoints` | `points: [[id,i],...], dx, dy` | Move vários pontos juntos |
| `removePoints` | `points: [[id,i],...]` | Remove vários pontos |
| `connect` | `from: [id,i], to: [id,i], merge` | Conecta um ponto a outro; `merge` une duas linhas em uma |
| `setRadius` | `id, radius` | Raio do círculo |
| `duplicate` | `id, dx, dy` | Copiar |
| `remove` / `clear` | `id` / nada | Apagar |
| `addOpening` | `wall, kind ('door'\|'window'), at: [x,y], width, height, sill` | Porta ou janela numa parede (o ponto é projetado sobre ela e a parede ganha o furo) |
| `updateOpening` | `id` + campos acima | Mover, redimensionar ou trocar porta ↔ janela |
| `removeOpening` | `id` | Tirar a abertura |
| `place` | `prefab, at, rotation?, scale?, onTop?` | Coloca uma peça pronta (lista em `Lume.prefabs()` / `lume_guide`), já agrupada e assentada no piso |
| `group` / `ungroup` | `ids` | Formas agrupadas são selecionadas e movidas juntas |
| `array` | `ids, count, dx?, dy?, rotate?` | Repete em série (cerca, colunas) ou em círculo (`rotate`) |
| `mirror` | `ids, axis ('x'\|'y'), about?` | Espelha o conjunto |
| `terrain` | `x, y, w, h, cell?, hills?, seed?, size?` | Terreno com grade de alturas (`cell` m, padrão 1). `hills` gera morros dessa altura |
| `sculpt` | `id, at?, radius?, amount, mode?, target?` | Esculpe: `raise`, `lower`, `smooth`, `flatten`, `noise`. Sem `at`, vale para o terreno inteiro |
| `roof` | `ids? \| points?, style?, slope?, overhang?` | Telhado sobre as paredes ou sobre um contorno: `gable` duas águas, `hip` quatro águas, `shed` uma água, `flat` plano com platibanda |
| `paint` | `id, layer, at? \| points?, radius?, amount?` | Pinta o solo do terreno: `dirt` (terra/caminho), `sand`, `rock`, `grass`, `snow`; `erase` apaga. `points` pinta um caminho |
| `scatter` | `prefabs, count, on? \| area?, spacing?, seed?` | Espalha peças ao acaso (floresta, pedras), desviando de casas, água e caminhos |
| `copyLevel` | `id?, count?, gap?, roof?` | Copia um andar para cima uma ou várias vezes (prédios); o telhado do topo sobe junto. Devolve o id do primeiro andar novo |
| `label` | `at, text, size?, color?` | Texto na planta (não aparece no 3D) |
| `flatten` | `ids, blend?, to?, move?` | Nivela o terreno embaixo das formas, com rampa suave, e assenta as formas |
| `slab` | `points, height?, elevation?, railing?, material?` | Laje, varanda ou deck; no alto ganha guarda-corpo nas beiradas sem parede |
| `water` | `points, closed?, width?, smooth?` | Lago (fechado) ou rio (aberto), suavizados; cavam o terreno e ganham margem |
| `lights` | `level?, prefab?` | Uma luminária no teto de cada cômodo; acendem à noite |
| `path` | `points, width?, kind?, closed?` | Caminho/estrada: sobre terreno pinta o solo (terra, areia, pedra, grama); fora dele cria uma faixa de piso (asfalto, deck...) |
| `brush` | `points, prefabs, radius?, density?, spacing?, seed?` | Pincel de natureza: espalha peças numa faixa em volta do traço, desviando de construções |
| `erase` | `points, radius?, prefabs?` | Apaga peças da biblioteca (árvores, pedras...) perto do traço |
| `copyStyle` | `from, ids` | Copia material, cor, variação, desgaste e brilho |
| `stairs` | `at, dir?, width?, level?, to?, riser?, tread?, cut?` | Escada até o andar de cima: altura exata, degraus de ~18 × 28 cm, `dir` 0/90/180/270 = sentido de subida; abre o vão nas lajes do andar de cima e põe guarda-corpo (`railing: false` desliga) |
| `ceiling` | `level?, color?, material?, height?` | Forro no alto das paredes de cada cômodo do andar, com o vão das escadas que sobem dali |
| `rooms` | `level?, material?, names?` | Acha os cômodos fechados pelas paredes do andar (divisórias em T ou cruzadas contam) e cria um piso com nome e área em cada um; rodar de novo não duplica |
| `againstWall` | `ids, gap?, maxDist?` | Encosta o móvel na parede mais próxima, de costas para ela (o lado −y das peças é o de trás). Também: `place` com `against: true` |
| `floor` | `ids, material?, color?` | Piso por dentro de cada cômodo de paredes fechado; o nome e a área passam para o piso |
| `along` | `prefab, path? \| points?, spacing?, sides?, offset?, align?` | Peças ao longo de um caminho: cerca, muro, postes ou árvores seguindo uma linha; `sides: "both"` põe dos dois lados (ex.: rua) |
| `setEnv` | `time?, sky?, fog?` | Ambiente da vista 3D: hora 0–24, céu realista, névoa 0..1 |
| `addLevel` / `updateLevel` / `removeLevel` | `name, elevation, visible, locked` | Andares |

**Estilo** (em qualquer comando de criação, ou em `update`): `name`, `color` (`#rrggbb`), `thickness`,
`height`, `elevation`, `rotation` (graus), `scale`, `mode` (`'solid'` = bloco, `'walls'` = só paredes do contorno),
`level`, `material` (`flat, concrete, brick, stone, wood, tiles, metal, ground, water`), `variation`, `wear` e `glow` (brilho próprio; 0..1), `room` (true: a planta mostra nome e área),
`profile` (polígonos: `'flat'`, `'stairs'` escada, `'ramp'` rampa, `'roof'` telhado de duas águas, `'cone'` pirâmide;
círculos: `'flat'`, `'cone'`, `'dome'` cúpula, `'sphere'` esfera), `steps` (degraus) e
`dir` (0/90/180/270: para onde a escada sobe ou a cumeeira corre).

`wall` e `add` aceitam `openings: [{ kind, at, width?, height?, sill? }]` para já criar portas e janelas.
Padrões: porta 0,9 × 2,1 m; janela 1,2 × 1,1 m com peitoril de 1 m.

## Exemplo: casa com porta, janela, escada e telhado
```json
[
  { "cmd": "rect", "x": 0, "y": 0, "w": 10, "h": 8, "height": 0.2, "material": "tiles", "name": "piso" },
  { "cmd": "wall", "points": [[0,0],[10,0],[10,8],[0,8]], "closed": true, "height": 3, "thickness": 0.2,
    "material": "brick", "name": "paredes",
    "openings": [{ "kind": "door", "at": [5,8] }, { "kind": "window", "at": [0,4] }] },
  { "cmd": "rect", "x": 8, "y": 1, "w": 1, "h": 4, "height": 3, "profile": "stairs", "steps": 16, "dir": 270, "material": "wood", "name": "escada" },
  { "cmd": "rect", "x": -0.3, "y": -0.3, "w": 10.6, "h": 8.6, "elevation": 3, "height": 2, "profile": "roof", "material": "tiles", "color": "#a33a2a", "name": "telhado" }
]
```

## Exemplo: mundo ao ar livre
```json
[
  { "cmd": "terrain", "x": -30, "y": -30, "w": 60, "h": 60, "hills": 3, "seed": 7 },
  { "cmd": "sculpt", "id": "s1", "at": [0, 0], "radius": 10, "mode": "flatten", "target": 0, "amount": 1 },
  { "cmd": "place", "prefab": "house", "at": [0, 0] },
  { "cmd": "place", "prefab": "lake", "at": [-14, 10] },
  { "cmd": "place", "prefab": "campfire", "at": [5, 6] },
  { "cmd": "paint", "id": "s1", "layer": "dirt", "points": [[0, 3], [4, 10], [12, 20]], "radius": 1.2 },
  { "cmd": "scatter", "on": "s1", "prefabs": ["pine", "pine", "tree"], "count": 40, "seed": 2 },
  { "cmd": "setEnv", "time": 18 }
]
```

## Peças prontas
`tree, pine, bush, rock, lake, river, campfire, torch, house2` (casa de 2 quartos com cômodos), `sofa, tv, wardrobe, kitchen, fridge, toilet, sink, shower, rug, plant, table, chair, bed, bench, crate, barrel, house, tower, column, stairs, wallStone, well, pool, fence, lamp, car, road`.
`place` assenta as peças no relevo; lagos e rios cavam o terreno embaixo (desligue com `carve: false`).
```json
[
  { "cmd": "place", "prefab": "house", "at": [0, 0] },
  { "cmd": "place", "prefab": "pine", "at": [-6, 2] },
  { "cmd": "place", "prefab": "fence", "at": [0, 7], "rotation": 90 }
]
```
`Lume.created()` devolve os ids de tudo o que o último `run` criou (no MCP aparece como "Formas criadas").

## Ler e exportar
- `Lume.getScene()`: cena inteira em JSON, com coordenadas do mundo (já com rotação e escala aplicadas).
- `Lume.loadScene(json)`: carrega uma cena nesse mesmo formato.
- `Lume.exportGLB()` e `Lume.exportOBJ()`: modelos para Unity, Godot e Unreal. `Lume.exportGLB({ collision: true })` acrescenta nós `-colonly` (colisão automática no Godot).
- `Lume.walk.goTo(x, y, direção°, deAltura?)`: põe o jogador num ponto da planta (a altura escolhe o andar).
- `Lume.photo3D()`: foto PNG (Blob) da vista 3D em alta resolução.
- `Lume.exportPlanPNG(título?)`: imagem PNG (Blob) da planta do andar ativo, com nomes, áreas e escala.
- `Lume.walk.start()` / `Lume.walk.stop()` / `Lume.walk.position`: modo caminhar em primeira pessoa.
- `Lume.snapshot3D()`: imagem PNG da vista 3D, para a IA conferir o resultado.

## MCP
Os mesmos comandos estão disponíveis como ferramentas MCP: veja [MCP.md](MCP.md).
