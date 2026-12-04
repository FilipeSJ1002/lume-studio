#!/usr/bin/env node
/**
 * Servidor MCP do Forma: deixa IAs (Claude, ChatGPT, agentes) modelarem cenas pelo mesmo
 * sistema de comandos da interface. Trabalha num arquivo de projeto, que depois se abre no
 * Forma Studio (botão "Abrir" ou arrastando o arquivo para a janela).
 *
 *   npx tsx mcp/server.ts [caminho/do/projeto.forma.json]
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { Store } from '../src/core/store';
import type { Command } from '../src/core/commands';
import { parseProject, summarize } from '../src/core/project';
import { emptyScene } from '../src/core/scene';
import { API_SPEC } from '../src/api/forma-api';

const file = resolve(process.argv[2] ?? process.env.FORMA_PROJECT ?? 'projeto.forma.json');
const store = new Store();
if (existsSync(file)) store.scene = parseProject(JSON.parse(readFileSync(file, 'utf8')));

const save = () => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(store.toProject(), null, 1)); };
const text = (t: string) => ({ content: [{ type: 'text' as const, text: t }] });
const fail = (e: unknown) => ({ ...text('Erro: ' + (e as Error).message + '\nNada foi alterado. Veja forma_guide para o formato dos comandos.'), isError: true });

const server = new McpServer({ name: 'forma', version: '0.3.0' }, {
  instructions:
    'Forma é um modelador 3D simples para mapas de jogos. Unidades em metros; vista de cima com x para a direita e y para baixo; ' +
    'height é a altura 3D. Chame forma_guide uma vez para ver os comandos, use forma_run para criar/editar (lotes são atômicos) ' +
    'e forma_summary para conferir. O usuário abre o arquivo do projeto no Forma Studio para ver e exportar.',
});

server.registerTool('forma_guide', {
  title: 'Guia de comandos do Forma',
  description: 'Referência completa dos comandos, estilos, materiais e um exemplo. Chame antes de modelar.',
  inputSchema: {},
}, async () => text(JSON.stringify(API_SPEC, null, 1)));

server.registerTool('forma_run', {
  title: 'Executar comandos',
  description: 'Executa uma lista de comandos do Forma (ex.: rect, wall, add, update, connect, addLevel). ' +
    'Atômico: se um falhar, nada muda. Retorna os ids criados/afetados, na mesma ordem.',
  inputSchema: { commands: z.array(z.record(z.string(), z.any())).min(1).describe('Lista de comandos, cada um com o campo "cmd". Veja forma_guide.') },
}, async ({ commands }) => {
  try {
    const ids = store.exec(commands as unknown as Command[]);
    save();
    return text(`OK: ${commands.length} comando(s). Ids: ${JSON.stringify(ids)}\n\n${summarize(store.scene).split('\n').slice(0, 3).join('\n')}`);
  } catch (e) { return fail(e); }
});

server.registerTool('forma_summary', {
  title: 'Resumo da cena', description: 'Lista andares e formas (id, tipo, altura, material) e a área ocupada.', inputSchema: {},
}, async () => text(summarize(store.scene)));

server.registerTool('forma_get_scene', {
  title: 'Cena em JSON', description: 'A cena completa no formato de troca (coordenadas do mundo, pontos e curvas).', inputSchema: {},
}, async () => text(JSON.stringify(store.toJSON())));

server.registerTool('forma_set_level', {
  title: 'Andar ativo', description: 'Define o andar onde as próximas formas serão criadas (quando o comando não indica "level").',
  inputSchema: { id: z.string().describe('id do andar, ex.: "L2"') },
}, async ({ id }) => {
  if (!store.scene.levels.some(l => l.id === id)) return fail(new Error('andar não encontrado: ' + id));
  store.setActiveLevel(id); return text(`Andar ativo: ${store.level.name} (${id})`);
});

server.registerTool('forma_undo', {
  title: 'Desfazer', description: 'Desfaz o último forma_run.', inputSchema: {},
}, async () => { if (!store.canUndo) return text('Nada para desfazer.'); store.undo(); save(); return text('Desfeito.\n' + summarize(store.scene).split('\n')[0]); });

server.registerTool('forma_new_project', {
  title: 'Novo projeto', description: 'Começa uma cena vazia (pode ser desfeito com forma_undo).', inputSchema: {},
}, async () => { store.loadScene(emptyScene()); save(); return text(`Projeto novo em ${file}`); });

await server.connect(new StdioServerTransport());
console.error(`Forma MCP pronto. Projeto: ${file}`);
