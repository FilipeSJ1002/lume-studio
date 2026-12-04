# Forma Studio

Modelagem 3D **simples**, feita para criar mapas de jogos. Você desenha à mão, o sistema corrige as retas,
e cada forma vira geometria 3D que dá para editar. Feito para ser usado por **pessoas e por IAs**.

## Rodar
```bash
npm install
npm run dev      # abre em http://localhost:5173
npm test         # testes automáticos
npm run build    # versão de produção em dist/
```

## O que já faz
- **Lápis inteligente**: traço livre vira retas alinhadas (0°/45°/90°), fecha formas, reconhece círculos e gruda em cantos existentes.
- **Paredes**: clique ponto a ponto; clique no primeiro ponto para fechar um cômodo.
- **Seleção múltipla**: caixa de seleção (arrastar no vazio) e Ctrl+clique, no 2D e no 3D; edição em grupo no painel.
- **Conexão de estruturas**: arraste um ponto até outro (ímã) e eles passam a andar juntos; ou selecione 2 pontos e use Conectar / Unir linhas.
- **Edição no 3D**: as mesmas alças do 2D, mais a ▲ para puxar a altura.
- **Edição por pontos**: arrastar pontas, puxar o meio para curvar, inserir e remover pontos, medidas ao vivo.
- **3D ao vivo**: altura, elevação, bloco ou paredes, sombras, câmera orbital e clique para selecionar.
- **Vistas**: 2D, Dividido e 3D (teclas 1, 2 e 3).
- **Exportação**: glTF (.glb), OBJ e projeto JSON.
- **API para IA**: veja [docs/AI_API.md](docs/AI_API.md).

## Arquitetura
```
src/
  core/      # lógica pura (sem tela): geometria, reconhecimento, cena, comandos, histórico
  editor/    # editor 2D de planta (canvas)
  view3d/    # vista 3D (Three.js) e conversão forma → malha
  api/       # window.Forma: API para IAs e automação
  ui/        # barras, painel de propriedades, estilos
tests/       # testes do núcleo (vitest)
```
Regra principal: **toda mudança passa por um comando** (`core/commands.ts`). A interface e as IAs usam o mesmo caminho,
o que dá desfazer/refazer, validação e lotes atômicos de graça, e prepara o terreno para colaboração e servidor MCP.

## Atalhos
| Tecla | Ação | Tecla | Ação |
|---|---|---|---|
| V | Selecionar | D | Lápis |
| W | Parede | R / C | Retângulo / Círculo |
| H / Espaço | Mover vista | F | Centralizar |
| G / S | Grade / Ímã | 1 2 3 | 2D / Dividido / 3D |
| Ctrl+Z / Ctrl+Shift+Z | Desfazer / Refazer | Ctrl+D | Duplicar |
| Del | Apagar seleção (ou pontos) | Shift (arrastando ponto) | Trava em 45° |
| Ctrl+clique | Somar/tirar da seleção | Ctrl+A | Selecionar tudo |
| Arrastar no vazio | Caixa de seleção | Alt (arrastando ponto) | Sem ímã |
| 3D: botão direito | Girar câmera | 3D: Shift+direito | Mover câmera |

## Roteiro
1. ~~Desenho inteligente 2D~~ · ~~Edição de pontos~~ · ~~3D e exportação~~
2. Edição direta no 3D (alças na vista 3D) e camadas/andares
3. Texturas e materiais procedurais (variação de pigmento, desgaste, sujeira)
4. Servidor MCP para IAs · app desktop (Tauri) · contas e planos
