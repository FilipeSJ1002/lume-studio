# Forma: API para IAs

Toda alteração na cena é um **comando JSON**. A interface usa exatamente os mesmos comandos,
então o que um humano faz com o mouse uma IA consegue fazer por texto, e vice-versa.

## Como chamar
- No navegador: `window.Forma.run([...comandos])`. É **atômico**: se um comando falhar, nada muda e o erro explica o motivo.
- Pela interface: botão **IA**, colar a lista e clicar em **Executar**.
- Descoberta: `Forma.help()` devolve a especificação completa.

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

**Estilo** (em qualquer comando de criação, ou em `update`): `name`, `color` (`#rrggbb`), `thickness`,
`height`, `elevation`, `rotation` (graus), `scale`, `mode` (`'solid'` = bloco, `'walls'` = só paredes do contorno).

## Exemplo: uma sala com coluna
```json
[
  { "cmd": "rect", "x": 0, "y": 0, "w": 10, "h": 8, "height": 0.2, "color": "#8a939a", "name": "piso" },
  { "cmd": "wall", "points": [[0,0],[10,0],[10,8],[0,8]], "closed": true, "height": 3, "thickness": 0.2, "name": "paredes" },
  { "cmd": "add", "shape": "circle", "center": [5,4], "radius": 0.4, "height": 3, "color": "#c9a27e", "name": "coluna" }
]
```

## Ler e exportar
- `Forma.getScene()`: cena inteira em JSON, com coordenadas do mundo.
- `Forma.loadScene(json)`: carrega uma cena nesse mesmo formato.
- `Forma.exportGLB()` e `Forma.exportOBJ()`: modelos para Unity, Godot e Unreal.
- `Forma.snapshot3D()`: imagem PNG da vista 3D, para a IA conferir o resultado.

## Próximo passo
Servidor **MCP** que expõe esses comandos como ferramentas para Claude, ChatGPT e outros agentes.
