import { describe, it, expect, beforeEach } from 'vitest';
import { Store } from '../src/core/store';
import { baseY, normalizeScene } from '../src/core/scene';
import { marqueeSelect, PointsDrag } from '../src/editor/selection-ops';
import { v } from '../src/core/geometry';

let st: Store;
beforeEach(() => { st = new Store(); });

describe('andares', () => {
  it('cena nova tem o Térreo; addLevel empilha 3 m acima', () => {
    expect(st.scene.levels.map(l => l.name)).toEqual(['Térreo']);
    const [a] = st.exec({ cmd: 'addLevel' }); const [b] = st.exec({ cmd: 'addLevel', name: 'Cobertura' });
    expect(st.scene.levels.find(l => l.id === a)!.elevation).toBe(3);
    expect(st.scene.levels.find(l => l.id === b)!).toMatchObject({ name: 'Cobertura', elevation: 6 });
  });

  it('formas novas vão para o andar ativo e a base soma a elevação do andar', () => {
    const [lv] = st.exec({ cmd: 'addLevel' }) as string[];
    st.setActiveLevel(lv);
    const [id] = st.exec({ cmd: 'rect', x: 0, y: 0, w: 1, h: 1, elevation: 0.5 }) as string[];
    const s = st.find(id)!;
    expect(s.level).toBe(lv);
    expect(baseY(st.scene, s)).toBe(3.5);
    st.exec({ cmd: 'updateLevel', id: lv, elevation: 4 });
    expect(baseY(st.scene, st.find(id)!)).toBe(4.5);
  });

  it('level explícito no comando vence o andar ativo, e é validado', () => {
    st.exec({ cmd: 'addLevel' });
    const [id] = st.exec({ cmd: 'rect', x: 0, y: 0, w: 1, h: 1, level: 'L2' }) as string[];
    expect(st.find(id)!.level).toBe('L2');
    expect(() => st.exec({ cmd: 'rect', x: 0, y: 0, w: 1, h: 1, level: 'L9' })).toThrow(/andar/);
  });

  it('removeLevel apaga as formas do andar, mas nunca o último', () => {
    const [lv] = st.exec({ cmd: 'addLevel' }) as string[];
    st.exec([{ cmd: 'rect', x: 0, y: 0, w: 1, h: 1 }, { cmd: 'rect', x: 0, y: 0, w: 1, h: 1, level: lv }]);
    st.setActiveLevel(lv);
    st.exec({ cmd: 'removeLevel', id: lv });
    expect(st.scene.shapes).toHaveLength(1);
    expect(st.activeLevel).toBe('L1');
    expect(() => st.exec({ cmd: 'removeLevel', id: 'L1' })).toThrow(/pelo menos/);
  });

  it('andar travado/oculto e outro andar não são selecionáveis no 2D', () => {
    const [lv] = st.exec({ cmd: 'addLevel' }) as string[];
    st.exec([{ cmd: 'rect', x: 0, y: 0, w: 2, h: 2 }, { cmd: 'rect', x: 0, y: 0, w: 2, h: 2, level: lv }]);
    const filter2D = (s: Parameters<typeof st.editable2D>[0]) => st.editable2D(s);
    expect(marqueeSelect(st, { x0: -1, y0: -1, x1: 3, y1: 3 }, p => p, false, filter2D).shapes).toBe(1);
    st.exec({ cmd: 'updateLevel', id: 'L1', locked: true });
    expect(marqueeSelect(st, { x0: -1, y0: -1, x1: 3, y1: 3 }, p => p, false, filter2D).shapes).toBe(0);
  });

  it('ímã de conexão não gruda em pontos de outro andar', () => {
    const [lv] = st.exec({ cmd: 'addLevel' }) as string[];
    const [a] = st.exec([{ cmd: 'add', shape: 'poly', points: [[0, 0], [4, 0]] }, { cmd: 'add', shape: 'poly', points: [[5, 0], [5, 4]], level: lv }]) as string[];
    const d = new PointsDrag(st, { id: a, i: 1 }, [{ id: a, i: 1 }]);
    d.update(v(4.9, 0), 0.5); d.end();
    expect(d.snapHit).toBeNull();
  });

  it('normalizeScene migra projetos antigos (sem andares/materiais)', () => {
    const old = { nextId: 2, shapes: [{ id: 's1', kind: 'poly', points: [{ x: 0, y: 0 }, { x: 1, y: 0 }], x: 0, y: 0 }] };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sc = normalizeScene(old as any);
    expect(sc.levels).toHaveLength(1);
    expect(sc.shapes[0]).toMatchObject({ level: 'L1', material: 'flat', mode: 'solid', wear: 0 });
  });
});
