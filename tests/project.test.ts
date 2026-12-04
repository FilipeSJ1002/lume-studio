import { describe, it, expect } from 'vitest';
import { Store } from '../src/core/store';
import { parseProject, summarize } from '../src/core/project';

describe('arquivos de projeto', () => {
  const make = () => {
    const st = new Store();
    st.exec([
      { cmd: 'addLevel', name: 'Cima' },
      { cmd: 'add', shape: 'poly', points: [[0, 0], [4, 0], [4, 3]], curves: [[0, [2, -1]]], material: 'stone', variation: 0.8, wear: 0.4, level: 'L2', height: 2 },
      { cmd: 'add', shape: 'circle', center: [1, 1], radius: 0.5, material: 'metal' },
    ]);
    return st;
  };
  it('formato interno volta idêntico', () => {
    const st = make();
    expect(parseProject(JSON.parse(JSON.stringify(st.toProject())))).toEqual(st.scene);
  });
  it('formato de troca (getScene) preserva andares, materiais e curvas', () => {
    const st = make(), sc = parseProject(JSON.parse(JSON.stringify(st.toJSON())));
    const st2 = new Store(); st2.scene = sc;
    expect(st2.toJSON().shapes.map(({ id: _i, ...r }) => r)).toEqual(st.toJSON().shapes.map(({ id: _i, ...r }) => r));
    expect(sc.levels.map(l => l.name)).toEqual(['Térreo', 'Cima']);
  });
  it('rejeita lixo com mensagem clara', () => {
    expect(() => parseProject({ foo: 1 })).toThrow(/formato/);
    expect(() => parseProject(null)).toThrow(/inválido/);
  });
  it('resumo menciona andares e materiais', () => {
    const t = summarize(make().scene);
    expect(t).toContain('2 forma(s) em 2 andar(es)');
    expect(t).toContain('stone');
  });
});

describe('cor padrão por material', () => {
  it('material sem cor usa a cor natural; cor explícita é respeitada', () => {
    const st = new Store();
    const [a, b] = st.exec([{ cmd: 'rect', x: 0, y: 0, w: 1, h: 1, material: 'brick' }, { cmd: 'rect', x: 0, y: 0, w: 1, h: 1, material: 'brick', color: '#112233' }]) as string[];
    expect(st.find(a)!.color).toBe('#a5532f');
    expect(st.find(b)!.color).toBe('#112233');
  });
});

describe('compatibilidade com o nome antigo', () => {
  it('abre projetos salvos como forma-project', () => {
    const st = new Store(); st.exec({ cmd: 'rect', x: 0, y: 0, w: 1, h: 1 });
    expect(parseProject({ format: 'forma-project', version: 3, scene: st.scene }).shapes).toHaveLength(1);
  });
});
