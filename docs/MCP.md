# Lume Studio para IAs via MCP

O Lume Studio tem um servidor **MCP** (Model Context Protocol), o padrão aberto para conectar
ferramentas a IAs. Com ele, o Claude (e outros agentes compatíveis) modela direto no Lume Studio,
usando os mesmos comandos da interface.

## Como funciona
1. A IA chama as ferramentas do servidor (`lume_run`, `lume_summary`...).
2. Cada alteração é salva num arquivo de projeto (`projeto.lume.json`).
3. Você abre esse arquivo no Lume Studio (botão **Abrir** ou arrastando para a janela) para ver,
   ajustar à mão e exportar para a engine (GLB/OBJ).

## Ferramentas
| Ferramenta | O que faz |
|---|---|
| `lume_guide` | Referência dos comandos (a IA chama uma vez no começo) |
| `lume_run` | Executa uma lista de comandos; atômico, erros explicam o motivo |
| `lume_summary` | Resumo em texto: andares, formas, alturas, materiais, área |
| `lume_get_scene` | Cena completa em JSON |
| `lume_set_level` | Escolhe o andar onde as próximas formas são criadas |
| `lume_undo` | Desfaz o último passo |
| `lume_new_project` | Começa do zero |

## Conectar no Claude Code
Na pasta do projeto:
```bash
claude mcp add lume -- npx tsx /caminho/para/lume-studio/mcp/server.ts /caminho/para/meu-mapa.lume.json
```

## Conectar no Claude Desktop
Em *Configurações → Desenvolvedor → Editar configuração* (`claude_desktop_config.json`):
```json
{
  "mcpServers": {
    "lume": {
      "command": "npx",
      "args": ["tsx", "/caminho/para/lume-studio/mcp/server.ts", "/caminho/para/meu-mapa.lume.json"]
    }
  }
}
```

## Exemplo de pedido para a IA
> "Usando o Lume Studio, crie uma vila medieval: praça de pedra de 20×20 m no centro, 4 casas de tijolo
> com 2 andares ao redor, um poço de pedra no meio e muros baixos de pedra ligando as casas."

## Próximos passos
- Servidor remoto (HTTP) para IAs na nuvem, com conta de usuário: base para os planos pagos.
- Ferramenta de imagem (`lume_render`) para a IA conferir visualmente o resultado.
