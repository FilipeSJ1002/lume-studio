import { describe, it, expect } from 'vitest';
import { Store } from '../src/core/store';
import { sampleLocal } from '../src/core/terrain';
import { toLocal } from '../src/core/scene';
import { exportScene } from '../src/core/commands';
import { parseProject } from '../src/core/project';
import { v } from '../src/core/geometry';

describe('ambiente e água', () => {
  it('setEnv valida e muda hora/névoa/céu; desfaz em um passo', () => {
    const st = new Store();
    expect(st.scene.env).toEqual({ time: 15, sky: true, fog: 0.25 });
    st.exec({ cmd: 'setEnv', time: 21.5, fog: 0.6, sky: false });
    expect(st.scene.env).toEqual({ time: 21.5, sky: false, fog: 0.6 });
    expect(() => st.exec({ cmd: 'setEnv', time: 30 })).toThrow();
    st.undo(); expect(st.scene.env.time).toBe(15);
  });
  it('ambiente e brilho viajam no arquivo de troca', () => {
    const st = new Store();
    st.exec([{ cmd: 'setEnv', time: 19 }, { cmd: 'add', shape: 'circle', center: [0, 0], radius: 0.2, glow: 0.8, color: '#ffcc66' }]);
    const back = parseProject(JSON.parse(JSON.stringify(exportScene(st.scene))));
    expect(back.env.time).toBe(19);
    expect(back.shapes[0].glow).toBeCloseTo(0.8);
  });
  it('lago cava o terreno embaixo e deixa a borda intacta', () => {
    const st = new Store();
    const [tid] = st.exec({ cmd: 'terrain', x: -20, y: -20, w: 40, h: 40, cell: 1 });
    st.exec({ cmd: 'place', prefab: 'lake', at: [0, 0] });
    const t = st.find(tid!)!, at = (x: number, y: number) => sampleLocal(t.terrain!, toLocal(t, v(x, y)));
    expect(at(0, 0)).toBeLessThan(-0.05);
    expect(at(15, 15)).toBe(0);
    const water = st.scene.shapes.find(s => s.material === 'water')!;
    expect(water).toBeTruthy();
  });
  it('carve: false não mexe no terreno', () => {
    const st = new Store();
    const [tid] = st.exec({ cmd: 'terrain', x: -20, y: -20, w: 40, h: 40, cell: 1 });
    st.exec({ cmd: 'place', prefab: 'pool', at: [0, 0], carve: false });
    expect(st.find(tid!)!.terrain!.h.every(h => h === 0)).toBe(true);
  });
});

describe('espalhar e pintar', () => {
  it('scatter espalha no terreno, desvia de casas e é determinístico', () => {
    const mk = () => {
      const st = new Store();
      const [tid] = st.exec({ cmd: 'terrain', x: -20, y: -20, w: 40, h: 40, cell: 2 });
      st.exec({ cmd: 'rect', x: -5, y: -5, w: 10, h: 10, height: 3, name: 'casa' } as never);
      st.exec({ cmd: 'scatter', on: tid!, prefabs: ['pine', 'rock'], count: 30, seed: 3 });
      return st;
    };
    const a = mk(), b = mk();
    const trunks = a.scene.shapes.filter(s => s.name === 'tronco' || s.name === 'pedra' || s.name === 'copa');
    expect(a.scene.shapes.length).toBe(b.scene.shapes.length);
    expect(a.scene.shapes.length).toBeGreaterThan(30);
    expect(trunks.every(s => !(Math.abs(s.x) < 5 && Math.abs(s.y) < 5))).toBe(true);
    a.undo(); expect(a.scene.shapes.length).toBe(2);
  });
  it('paint pinta caminho ao longo de pontos, apaga e sobrevive ao arquivo', () => {
    const st = new Store();
    const [tid] = st.exec({ cmd: 'terrain', x: -10, y: -10, w: 20, h: 20, cell: 1 });
    st.exec({ cmd: 'paint', id: tid!, layer: 'dirt', points: [[-8, 0], [8, 0]], radius: 1.5 });
    const t = st.find(tid!)!.terrain!, k = (i: number, j: number) => j * (t.nx + 1) + i;
    expect(t.pl![k(10, 10)]).toBe(1); expect(t.pw![k(10, 10)]).toBeGreaterThan(0.5);
    expect(t.pw![k(10, 2)]).toBe(0);
    const back = parseProject(JSON.parse(JSON.stringify(exportScene(st.scene))));
    expect(back.shapes[0].terrain!.pw![k(10, 10)]).toBeCloseTo(t.pw![k(10, 10)]);
    st.exec({ cmd: 'paint', id: tid!, layer: 'erase', amount: 1 });
    expect(st.find(tid!)!.terrain!.pw).toBeUndefined();
    expect(() => st.exec({ cmd: 'paint', id: tid!, layer: 'lava' as never })).toThrow();
  });
});

describe('planta de casa', () => {
  it('casa de 2 quartos traz cômodos com nome e o flag room viaja no arquivo', () => {
    const st = new Store();
    st.exec({ cmd: 'place', prefab: 'house2', at: [0, 0] });
    const rooms = st.scene.shapes.filter(s => s.room).map(s => s.name).sort();
    expect(rooms).toEqual(['Banheiro', 'Cozinha', 'Quarto 1', 'Quarto 2', 'Sala']);
    const back = parseProject(JSON.parse(JSON.stringify(exportScene(st.scene))));
    expect(back.shapes.filter(s => s.room).length).toBe(5);
    expect(() => st.exec({ cmd: 'update', id: st.scene.shapes[0].id, room: 'sim' as never })).toThrow();
  });
});

describe('móveis e telhado', () => {
  it('roof cobre as paredes com beiral, no topo, e entra no grupo', () => {
    const st = new Store();
    const [w] = st.exec({ cmd: 'wall', points: [[0, 0], [10, 0], [10, 6], [0, 6]], closed: true, height: 3, thickness: 0.2 });
    const [r] = st.exec({ cmd: 'roof', ids: [w!] });
    const roof = st.find(r!)!;
    expect(roof.profile).toBe('roof'); expect(roof.elevation).toBeCloseTo(3);
    expect(roof.dir).toBe(0); // cumeeira ao longo do lado maior
    const xs = roof.points.map(p => p.x + roof.x);
    expect(Math.min(...xs)).toBeCloseTo(-0.5); expect(Math.max(...xs)).toBeCloseTo(10.5);
    expect(roof.height).toBeCloseTo(3.5 * Math.tan(Math.PI / 6), 1);
    expect(() => st.exec({ cmd: 'roof', ids: [w!], slope: 89 })).toThrow();
  });
  it('roof segue casa girada e casa 2 quartos', () => {
    const st = new Store();
    st.exec({ cmd: 'place', prefab: 'house2', at: [0, 0], rotation: 30 });
    const walls = st.scene.shapes.filter(s => s.closed && s.mode === 'walls');
    const [r] = st.exec({ cmd: 'roof', ids: st.scene.shapes.map(s => s.id) });
    const roof = st.find(r!)!;
    expect(roof.rotation).toBeCloseTo(30); expect(roof.group).toBe(walls[0].group);
    expect(roof.elevation).toBeCloseTo(2.8);
  });
  it('todas as peças novas de casa podem ser colocadas', () => {
    for (const id of ['sofa', 'tv', 'wardrobe', 'kitchen', 'fridge', 'toilet', 'sink', 'shower', 'rug', 'plant']) {
      const st = new Store(); st.exec({ cmd: 'place', prefab: id, at: [1, 1] });
      expect(st.scene.shapes.length).toBeGreaterThan(0);
    }
  });
});
