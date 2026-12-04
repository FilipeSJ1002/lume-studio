# Forma para IAs via MCP

O Forma tem um servidor **MCP** (Model Context Protocol), o padrão aberto para conectar
ferramentas a IAs. Com ele, o Claude (e outros agentes compatíveis) modela direto no Forma,
usando os mesmos comandos da interface.

## Como funciona
1. A IA chama as ferramentas do servidor (`forma_run`, `forma_summary`...).
2. Cada alteração é salva num arquivo de projeto (`projeto.forma.json`).
3. Você abre esse arquivo no Forma Studio (botão **Abrir** ou arrastando para a janela) para ver,
   ajustar à mão e exportar para a engine (GLB/OBJ).

## Ferramentas
| Ferramenta | O que faz |
|---|---|
| `forma_guide` | Referência dos comandos (a IA chama uma vez no começo) |
| `forma_run` | Executa uma lista de comandos; atômico, erros explicam o motivo |
| `forma_summary` | Resumo em texto: andares, formas, alturas, materiais, área |
| `forma_get_scene` | Cena completa em JSON |
| `forma_set_level` | Escolhe o andar onde as próximas formas são criadas |
| `forma_undo` | Desfaz o último passo |
| `forma_new_project` | Começa do zero |

## Conectar no Claude Code
Na pasta do projeto:
```bash
claude mcp add forma -- npx tsx /caminho/para/forma-studio/mcp/server.ts /caminho/para/meu-mapa.forma.json
```

## Conectar no Claude Desktop
Em *Configurações → Desenvolvedor → Editar configuração* (`claude_desktop_config.json`):
```json
{
  "mcpServers": {
    "forma": {
      "command": "npx",
      "args": ["tsx", "/caminho/para/forma-studio/mcp/server.ts", "/caminho/para/meu-mapa.forma.json"]
    }
  }
}
```

## Exemplo de pedido para a IA
> "Usando o Forma, crie uma vila medieval: praça de pedra de 20×20 m no centro, 4 casas de tijolo
> com 2 andares ao redor, um poço de pedra no meio e muros baixos de pedra ligando as casas."

## Próximos passos
- Servidor remoto (HTTP) para IAs na nuvem, com conta de usuário: base para os planos pagos.
- Ferramenta de imagem (`forma_render`) para a IA conferir visualmente o resultado.
