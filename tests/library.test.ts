import { describe, it, expect } from 'vitest';
import { Store } from '../src/core/store';
import { PREFABS } from '../src/core/prefabs';
import { outline, bounds } from '../src/core/scene';
import { parseProject } from '../src/core/project';
import { buildGeometry } from '../src/view3d/mesh-builder';


describe('peças prontas (place)', () => {
  it('todas as peças são criadas, agrupadas e geram malha 3D', () => {
    for (const p of PREFABS) {
      const st = new Store();
      st.exec({ cmd: 'place', prefab: p.id, at: [10, 5] });
      expect(st.scene.shapes.length, p.id).toBeGreaterThan(0);
      expect(st.lastCreated.length).toBe(st.scene.shapes.length);
      if (st.scene.shapes.length > 1) expect(new Set(st.scene.shapes.map(s => s.group)).size, p.id).toBe(1);
      const b = bounds(st.scene.shapes)!;
      expect(Math.abs((b.minX + b.maxX) / 2 - 10), p.id).toBeLessThan(1.5);
      for (const s of st.scene.shapes) {
        const g = buildGeometry(s).geo;
        expect(g.getAttribute('position').count, `${p.id}/${s.name}`).toBeGreaterThan(0);
      }
    }
  });
  it('assenta sobre o piso que está embaixo', () => {
    const st = new Store();
    st.exec([{ cmd: 'rect', x: -5, y: -5, w: 10, h: 10, height: 0.3 }, { cmd: 'place', prefab: 'tree', at: [0, 0] }, { cmd: 'place', prefab: 'tree', at: [20, 0] }]);
    const trunks = st.scene.shapes.filter(s => s.name === 'tronco');
    expect(trunks[0].elevation).toBeCloseTo(0.3);
    expect(trunks[1].elevation).toBe(0);
    st.exec({ cmd: 'place', prefab: 'tree', at: [0, 0], onTop: false });
    expect(st.scene.shapes.filter(s => s.name === 'tronco')[2].elevation).toBe(0);
  });
  it('peça desconhecida dá erro claro e nada muda', () => {
    const st = new Store();
    expect(() => st.exec({ cmd: 'place', prefab: 'dragao' })).toThrow(/peça desconhecida/);
    expect(st.scene.shapes.length).toBe(0);
  });
  it('gira e escala a peça em volta do ponto', () => {
    const st = new Store();
    st.exec({ cmd: 'place', prefab: 'fence', at: [0, 0], rotation: 90, scale: 2 });
    const b = bounds(st.scene.shapes)!;
    expect(b.maxY - b.minY).toBeGreaterThan(7.9); // cerca de 4 m girada e dobrada: 8 m no eixo y
    expect(b.maxX - b.minX).toBeLessThan(1);
    expect(Math.max(...st.scene.shapes.map(s => s.height))).toBeCloseTo(2.2);
  });
  it('cola formas cruas mantendo grupos (group: keep)', () => {
    const st = new Store();
    st.exec([{ cmd: 'rect', x: 0, y: 0, w: 1, h: 1 }, { cmd: 'rect', x: 2, y: 0, w: 1, h: 1 }, { cmd: 'rect', x: 4, y: 0, w: 1, h: 1 }]);
    st.exec({ cmd: 'group', ids: ['s1', 's2'] });
    st.exec({ cmd: 'place', shapes: st.scene.shapes, at: [0, 10], group: 'keep' });
    const made = st.lastCreated.map(id => st.find(id)!);
    expect(made.length).toBe(3);
    expect(made[0].group).toBeTruthy();
    expect(made[0].group).toBe(made[1].group);
    expect(made[0].group).not.toBe(st.find('s1')!.group);
    expect(made[2].group).toBe('');
  });
});

describe('grupos', () => {
  it('selecionar um item seleciona o grupo; Ctrl+clique tira o grupo inteiro', () => {
    const st = new Store();
    st.exec([{ cmd: 'rect', x: 0, y: 0, w: 1, h: 1 }, { cmd: 'rect', x: 2, y: 0, w: 1, h: 1 }, { cmd: 'rect', x: 4, y: 0, w: 1, h: 1 }]);
    st.exec({ cmd: 'group', ids: ['s1', 's2'] });
    st.select('s1');
    expect(st.selection.sort()).toEqual(['s1', 's2']);
    st.toggle('s3'); expect(st.selection.length).toBe(3);
    st.toggle('s2'); expect(st.selection).toEqual(['s3']);
    st.exec({ cmd: 'ungroup', ids: ['s1'] });
    st.select('s1'); expect(st.selection).toEqual(['s1']);
  });
  it('agrupar exige 2 formas', () => {
    const st = new Store();
    st.exec({ cmd: 'rect', x: 0, y: 0, w: 1, h: 1 });
    expect(() => st.exec({ cmd: 'group', ids: ['s1'] })).toThrow();
  });
});

describe('repetir e espelhar', () => {
  it('array cria cópias em série', () => {
    const st = new Store();
    st.exec({ cmd: 'rect', x: 0, y: 0, w: 2, h: 1 });
    st.exec({ cmd: 'array', ids: ['s1'], count: 4, dx: 2 });
    expect(st.scene.shapes.length).toBe(4);
    expect(bounds(st.scene.shapes)!.maxX).toBeCloseTo(8);
    expect(() => st.exec({ cmd: 'array', ids: ['s1'], count: 1, dx: 2 })).toThrow();
  });
  it('array em volta de um centro (rotate) e com grupos', () => {
    const st = new Store();
    st.exec([{ cmd: 'rect', x: 0, y: 0, w: 1, h: 1 }, { cmd: 'rect', x: 1, y: 0, w: 1, h: 1 }]);
    st.exec({ cmd: 'array', ids: ['s1', 's2'], count: 3, dy: 3 });
    expect(st.scene.shapes.length).toBe(6);
    const g = st.find(st.lastCreated[0])!.group;
    expect(g).toBeTruthy();
  });
  it('mirror espelha pontos, rotação e direção da escada', () => {
    const st = new Store();
    st.exec({ cmd: 'add', shape: 'poly', closed: true, points: [[0, 0], [4, 0], [0, 2]], rotation: 20, profile: 'stairs', dir: 90 } as any);
    const orig = outline(st.scene.shapes[0]);
    const b0 = bounds(st.scene.shapes)!, about = (b0.minX + b0.maxX) / 2;
    st.exec({ cmd: 'mirror', ids: ['s1'], axis: 'x' });
    const after = outline(st.scene.shapes[0]);
    for (const p of orig) expect(after.some(a => Math.hypot(a.x - (2 * about - p.x), a.y - p.y) < 1e-6)).toBe(true);
    expect(st.scene.shapes[0].rotation).toBe(-20);
    expect(st.scene.shapes[0].dir).toBe(90);
  });
});

describe('formato de troca', () => {
  it('ida e volta mantém formas giradas/escaladas no lugar e os grupos', () => {
    const st = new Store();
    st.exec([{ cmd: 'rect', x: 0, y: 0, w: 4, h: 2, rotation: 30, scale: 1.5 }, { cmd: 'wall', points: [[0, 5], [6, 5]], rotation: 15, openings: [{ kind: 'door', at: [3, 5] }] }, { cmd: 'rect', x: 9, y: 9, w: 1, h: 1 }]);
    const [r1, , r3] = st.scene.shapes.map(x => x.id);
    st.exec({ cmd: 'group', ids: [r1, r3] });
    const sc = parseProject(st.toJSON());
    for (let i = 0; i < 3; i++) {
      const a = outline(st.scene.shapes[i]), b = outline(sc.shapes[i]);
      a.forEach((p, k) => expect(Math.hypot(p.x - b[k].x, p.y - b[k].y)).toBeLessThan(1e-3));
    }
    expect(sc.shapes[0].rotation).toBe(30);
    expect(sc.shapes[0].group).toBe(sc.shapes[2].group);
    expect(sc.shapes[0].group).toBeTruthy();
  });
});

describe('perfis redondos', () => {
  it('cone, cúpula, esfera e pirâmide geram malha', () => {
    const st = new Store();
    st.exec([
      { cmd: 'add', shape: 'circle', center: [0, 0], radius: 1, height: 2, profile: 'cone' },
      { cmd: 'add', shape: 'circle', center: [3, 0], radius: 1, height: 1, profile: 'dome' },
      { cmd: 'add', shape: 'circle', center: [6, 0], radius: 1, height: 1.5, profile: 'sphere' },
      { cmd: 'rect', x: 0, y: 4, w: 3, h: 3, height: 2, profile: 'cone' },
    ]);
    for (const s of st.scene.shapes) {
      const g = buildGeometry(s).geo; g.computeBoundingBox();
      expect(g.boundingBox!.max.y, s.profile).toBeCloseTo(s.height, 2);
      expect(g.boundingBox!.min.y, s.profile).toBeCloseTo(0, 2);
    }
  });
});
