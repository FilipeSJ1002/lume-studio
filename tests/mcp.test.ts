import { describe, it, expect, afterAll } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { parseProject } from '../src/core/project';

const dir = mkdtempSync(join(tmpdir(), 'lume-mcp-'));
const file = join(dir, 'teste.lume.json');
afterAll(() => rmSync(dir, { recursive: true, force: true }));

type R = { content: { type: string; text: string }[]; isError?: boolean };
const textOf = (r: unknown) => (r as R).content[0].text;

describe('servidor MCP', () => {
  it('lista ferramentas, modela uma casa, valida erros e salva o projeto', async () => {
    const client = new Client({ name: 'teste', version: '1.0.0' });
    await client.connect(new StdioClientTransport({ command: 'npx', args: ['tsx', 'mcp/server.ts', file], stderr: 'ignore' }));

    const tools = (await client.listTools()).tools.map(t => t.name);
    expect(tools).toEqual(expect.arrayContaining(['lume_guide', 'lume_run', 'lume_summary', 'lume_get_scene', 'lume_set_level', 'lume_undo', 'lume_new_project']));
    expect(textOf(await client.callTool({ name: 'lume_guide', arguments: {} }))).toContain('wall');

    const ok = await client.callTool({ name: 'lume_run', arguments: { commands: [
      { cmd: 'rect', x: 0, y: 0, w: 8, h: 6, height: 0.2, material: 'tiles', name: 'piso' },
      { cmd: 'wall', points: [[0, 0], [8, 0], [8, 6], [0, 6]], closed: true, height: 3, material: 'brick', color: '#a5532f' },
      { cmd: 'addLevel', name: 'Telhado' },
    ] } });
    expect((ok as R).isError).toBeFalsy();
    expect(textOf(ok)).toContain('3 comando(s)');

    const pf = textOf(await client.callTool({ name: 'lume_run', arguments: { commands: [{ cmd: 'place', prefab: 'tree', at: [20, 20] }] } }));
    expect(pf).toContain('Formas criadas');
    await client.callTool({ name: 'lume_undo', arguments: {} });
    expect(textOf(await client.callTool({ name: 'lume_guide', arguments: {} }))).toContain('pine');
    const bad = await client.callTool({ name: 'lume_run', arguments: { commands: [{ cmd: 'rect', x: 0, y: 0, w: 1, h: 1, material: 'lava' }] } });
    expect((bad as R).isError).toBe(true);
    expect(textOf(bad)).toMatch(/material inválido/);

    expect(textOf(await client.callTool({ name: 'lume_set_level', arguments: { id: 'L2' } }))).toContain('Telhado');
    await client.callTool({ name: 'lume_run', arguments: { commands: [{ cmd: 'rect', x: 0, y: 0, w: 8, h: 6, height: 0.3, material: 'wood' }] } });
    const sum = textOf(await client.callTool({ name: 'lume_summary', arguments: {} }));
    expect(sum).toContain('3 forma(s) em 2 andar(es)');
    expect(sum).toContain('andar Telhado');
    await client.close();

    // o arquivo salvo abre no app (mesmo leitor)
    const scene = parseProject(JSON.parse(readFileSync(file, 'utf8')));
    expect(scene.shapes).toHaveLength(3);
    expect(scene.shapes[2].level).toBe('L2');
  }, 30000);
});
