# Lume Studio

Modelagem 3D **simples**, feita para criar mapas de jogos. Você desenha à mão, o sistema corrige as retas,
e cada forma vira geometria 3D que dá para editar. Feito para ser usado por **pessoas e por IAs**.

## Rodar
```bash
npm install
npm run dev      # abre em http://localhost:5173
npm test         # testes automáticos
npm run build    # versão de produção em dist/
npm run mcp      # servidor MCP para IAs (veja docs/MCP.md)
```

## O que já faz
- **Modelos para começar** (painel inicial ou menu Abrir): Casa mobiliada, Sobrado, Vila no campo, Ilha com lago e Floresta com trilha. Um clique monta o mundo inteiro, pronto para editar e caminhar.
- **Lápis inteligente**: traço livre vira retas alinhadas (0°/45°/90°), fecha formas, reconhece círculos e gruda em cantos existentes.
- **Paredes**: clique ponto a ponto; clique no primeiro ponto para fechar um cômodo.
- **Seleção múltipla**: caixa de seleção (arrastar no vazio) e Ctrl+clique, no 2D e no 3D; edição em grupo no painel.
- **Conexão de estruturas**: arraste um ponto até outro (ímã) e eles passam a andar juntos; ou selecione 2 pontos e use Conectar / Unir linhas.
- **Edição no 3D**: as mesmas alças do 2D, mais a ▲ para puxar a altura.
- **Edição por pontos**: arrastar pontas, puxar o meio para curvar, inserir e remover pontos, medidas ao vivo.
- **3D ao vivo**: altura, elevação, bloco ou paredes, sombras, câmera orbital e clique para selecionar.
- **Vistas**: 2D, Dividido e 3D (teclas 1, 2 e 3).
- **Portas e janelas**: ferramentas P e J; clique numa parede (2D ou 3D) e a parede ganha o vão, com folha de porta, vidro e moldura. Arraste para reposicionar.
- **Escadas, rampas e telhados**: qualquer bloco vira escada, rampa ou telhado de duas águas no painel "Forma 3D"; "Até o andar de cima" ajusta a altura sozinho.
- **Biblioteca de peças** (tecla B): árvores, pinheiros, arbustos, pedras, lago, rio, fogueira, tocha, piscina, móveis, casinha, torre, poço, cerca, poste, rua e carro. Clique ou arraste para o 2D/3D; a peça assenta sozinha sobre o piso embaixo. Salve qualquer seleção como peça sua.
- **Planta de casa**: marque qualquer piso ou cômodo como *Cômodo* e a planta mostra o nome e a área (m²). A peça *Casa 2 quartos* já vem com sala, cozinha, quartos, banheiro, portas e janelas, pronta para editar.
- **Móveis de casa**: sofá, rack com TV, guarda-roupa, bancada de cozinha, geladeira, vaso sanitário, pia, box com chuveiro, tapete e vaso com planta.
- **Telhado automático**: selecione as paredes da casa e um clique cria o telhado de duas águas com beiral, no sentido certo, mesmo com a casa girada.
- **Escada entre andares**: em *Planta → Escada até o andar de cima*, escolha o sentido e clique onde ela fica. A altura e os degraus (~18 cm) são calculados, e o vão abre na laje de cima. No modo caminhar dá para subir.
- **Copiar andar**: o botão de copiar na lista de *Andares* duplica o andar para cima, com paredes, portas, janelas, pisos e móveis, e o telhado sobe junto. Repita para fazer um prédio.
- **Medidas dos cômodos**: cômodos retangulares mostram largura × comprimento internos na planta, junto com a área.
- **Foto (vista 3D)**: o botão *Foto* baixa um PNG em alta resolução da vista atual, inclusive caminhando e à noite.
- **Telhado (O)**: clique o contorno da casa e escolha duas águas, quatro águas, uma água ou plano com platibanda, com inclinação e beiral. O telhado nasce no alto das paredes. O botão *Telhado automático* usa o mesmo estilo.
- **Texto (X)**: clique para escrever na planta (nome de área, rua, aviso), com tamanho, cor e rotação. Arraste para mover. Aparece na planta e na impressão.
- **Nivelar terreno embaixo**: com uma casa ou praça selecionada sobre um morro, aplaina o chão embaixo, faz uma rampa suave em volta e assenta a construção.
- **Laje, varanda ou deck (L)**: clique o contorno. No andar de cima, ganha guarda-corpo nas beiradas, menos onde encosta na casa.
- **Água (A)**: arraste à mão livre. Uma volta fechada vira lago com margem de areia, e um traço aberto vira rio. Sobre o terreno, a água cava o leito.
- **Iluminar**: em *Planta*, põe uma luminária no teto de cada cômodo. À noite (*Ambiente*), elas acendem e iluminam em volta. Na biblioteca há também luminária de teto e abajur de chão.
- **Caminho / estrada (U)**: clique ponto a ponto. Escolha o tipo (pedra, terra, areia, asfalto, deck, grama) e a largura, ou use os atalhos Trilha, Calçada, Rua e Avenida. Sobre o terreno, vira pintura do solo.
- **Cerca, muro ou fileira (Q)**: clique ponto a ponto para colocar cerca, muro de pedra, postes, árvores, arbustos ou tochas seguindo o traçado.
- **Pincel de natureza (N)**: arraste para plantar floresta, bosque, arbustos ou pedras. As peças desviam das construções. Shift + arraste apaga, e [ ] muda o tamanho.
- **Copiar estilo (I)**: clique numa forma para copiar material e cor, depois clique nas outras para pintar.
- **Guarda-corpo e forro**: a escada põe guarda-corpo nos lados abertos do vão (nunca na chegada nem onde já há parede). *Planta → Criar forro* fecha o alto de cada cômodo, com o vão da escada.
- **Modelo Sobrado**: casa de 2 andares com sala, cozinha, lavabo, escada, hall, suíte, quarto, banheiro, laje e telhado.
- **Detectar cômodos**: desenhe as paredes como quiser (com divisórias) e um clique cria o piso de cada cômodo, com nome e área. Ao desenhar uma divisória, a ponta encaixa no meio da parede existente (em "T").
- **Tipo de cômodo**: Sala, Quarto, Cozinha, Banheiro, Varanda... trocam o nome e o piso num clique; a barra de baixo soma a área útil da planta.
- **Encostar na parede** (E): o móvel gira de costas para a parede mais próxima e encosta nela. Sofá, cama, armário, cozinha etc. soltos da biblioteca perto de uma parede já nascem encostados.
- **Criar piso**: com um cômodo de paredes selecionado, gera o piso por dentro, com nome e área útil.
- **Cotas** (botão no topo): comprimento de cada parede escrito ao lado dela, também na imagem exportada da planta.
- **Colocar ao longo da linha**: selecione uma linha (rua, trilha, divisa) e coloque cerca, muro, postes, árvores ou tochas seguindo o desenho, dos dois lados se quiser.
- **Ver o dia passar** (Ambiente): o ciclo de 24 h em ~48 s, sem mudar a hora salva.
- **Trena** (M): arraste entre dois pontos para ver distância, ângulo e Δx/Δy; gruda nos cantos das formas.
- **Mundos grandes mais leves**: peças paradas são desenhadas em blocos por material (floresta pronta: de ~1.100 para ~40 chamadas de desenho por quadro), peças iguais dividem geometria e material.
- **Foto da vista 3D** (Exportar → Foto da vista 3D): PNG em alta resolução, sem grade nem linhas de edição.
- **Imagem da planta** (Exportar → Imagem da planta): PNG em alta resolução com nomes, áreas, portas, móveis e escala gráfica.
- **Organizar**: agrupar (Ctrl+G), copiar/recortar/colar (Ctrl+C/X/V), espelhar e repetir em série (cercas, colunas, muros).
- **Formas redondas**: cone, cúpula e esfera para círculos; pirâmide para polígonos.
- **Terreno com relevo** (tecla T): crie um terreno (já com morros, se quiser) e esculpa com o pincel no 2D ou no 3D: subir, descer (Shift), suavizar, aplanar e morros. `[` e `]` mudam o tamanho do pincel. No 2D o relevo aparece sombreado com curvas de nível.
- **Pintura do solo**: com o mesmo pincel, pinte caminhos de terra, praias de areia, encostas de pedra, grama e neve.
- **Espalhar vegetação**: com o terreno selecionado, espalhe floresta, bosque, arbustos ou pedras de uma vez; as peças desviam de casas, água e caminhos.
- **Água**: lagos, rios e piscinas com reflexo e ondulação. Ao colocar um lago ou rio sobre o terreno, ele cava o próprio leito com margem suave.
- **Céu e hora do dia** (botão Ambiente no 3D): céu realista, sol que nasce e se põe, pôr do sol alaranjado, noite com luar e névoa. Formas com **Brilho** (postes, tochas, fogueira) acendem e iluminam em volta à noite.
- **Modo caminhar** (tecla K): ande pelo mapa em primeira pessoa (WASD, mouse, Espaço pula, Shift corre), com gravidade, degraus e colisão, para sentir a escala real.
- **Andares**: vários níveis com altura de piso, ocultar/travar, mover seleção entre andares (PageUp/PageDown).
- **Materiais procedurais**: concreto, tijolo, pedra, madeira, cerâmica, metal, terreno e água, com variação de pigmento por peça e desgaste/sujeira. Texturas sem emenda, em escala real.
- **Projetos**: salvar/abrir (`.lume.json`), arrastar arquivo para a janela.
- **Exportação**: glTF (.glb, com texturas), **glTF para jogo com colisões** (o Godot cria os corpos de colisão sozinho; água e portas ficam sem colisão), OBJ e projeto.
- **Servidor MCP**: IAs modelam direto no Lume Studio ([docs/MCP.md](docs/MCP.md)).
- **API para IA**: veja [docs/AI_API.md](docs/AI_API.md).

## Arquitetura
```
src/
  core/      # lógica pura (sem tela): geometria, reconhecimento, cena, comandos, histórico
  editor/    # editor 2D de planta (canvas)
  view3d/    # vista 3D (Three.js) e conversão forma → malha
  api/       # window.Lume: API para IAs e automação
mcp/         # servidor MCP (Node) usando o mesmo núcleo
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
| P / J | Porta / Janela | H / Espaço | Mover vista |
| F | Centralizar | PageUp / PageDown | Mover seleção de andar |
| G / S | Grade / Ímã | 1 2 3 | 2D / Dividido / 3D |
| Ctrl+Z / Ctrl+Shift+Z | Desfazer / Refazer | Ctrl+D | Duplicar |
| Del | Apagar seleção (ou pontos) | Shift (arrastando ponto) | Trava em 45° |
| Ctrl+clique | Somar/tirar da seleção | Ctrl+A | Selecionar tudo |
| B | Biblioteca de peças | Ctrl+G / Ctrl+Shift+G | Agrupar / Desagrupar |
| Ctrl+C / Ctrl+X / Ctrl+V | Copiar / Recortar / Colar | T | Esculpir terreno (Shift inverte) |
| [ / ] | Pincel menor / maior | K | Modo caminhar (Esc sai) |
| Arrastar no vazio | Caixa de seleção | Alt (arrastando ponto) | Sem ímã |
| 3D: botão direito | Girar câmera | 3D: Shift+direito | Mover câmera |
| E | Encostar móvel na parede | | |
| M | Trena (arraste para medir; Shift trava o ângulo) | Esc | Apaga a medição |

## Roteiro
1. ~~Desenho inteligente 2D~~ · ~~Edição de pontos~~ · ~~3D e exportação~~ · ~~Seleção múltipla e conexões~~ · ~~Edição no 3D~~
2. ~~Andares~~ · ~~Materiais procedurais~~ · ~~Servidor MCP~~
3. ~~Portas e janelas~~ · ~~Escadas, rampas e telhados~~
4. ~~Biblioteca de peças~~ · ~~Grupos, copiar/colar, espelhar, repetir~~ · ~~Terreno com relevo~~ · ~~Água~~ · ~~Céu e hora do dia~~ · ~~Modo caminhar~~ · ~~Exportação com colisões~~
5. ~~Pintura do solo~~ · ~~Espalhar vegetação~~ · pintura de textura por face, cômodos automáticos (planta → casa)
6. App desktop (Tauri), MCP remoto, contas e planos
