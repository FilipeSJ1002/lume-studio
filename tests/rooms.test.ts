import { describe, it, expect } from 'vitest';
import { Store } from '../src/core/store';
import { detectRooms } from '../src/core/rooms';
import { isWall } from '../src/core/scene';

const walls = (st: Store) => st.scene.shapes.filter(isWall);

describe('detectar cômodos', () => {
  it('caixa com uma divisória em T vira dois cômodos', () => {
    const st = new Store();
    st.exec([
      { cmd: 'wall', points: [[0, 0], [10, 0], [10, 6], [0, 6]], closed: true },
      { cmd: 'wall', points: [[4, 0], [4, 6]] },
      { cmd: 'wall', points: [[7, 6], [7, 8]] }, // ponta solta para fora: ignorada
    ]);
    const f = detectRooms(walls(st)).map(r => Math.round(r.area)).sort((a, b) => a - b);
    expect(f).toEqual([24, 36]);
  });

  it('paredes soltas que se cruzam formam uma grade de 4 cômodos', () => {
    const st = new Store();
    st.exec([
      { cmd: 'wall', points: [[0, 0], [8, 0]] }, { cmd: 'wall', points: [[8, 0], [8, 8]] },
      { cmd: 'wall', points: [[8, 8], [0, 8]] }, { cmd: 'wall', points: [[0, 8], [0, 0]] },
      { cmd: 'wall', points: [[-1, 4], [9, 4]] }, { cmd: 'wall', points: [[4, 0], [4, 8]] },
    ]);
    const f = detectRooms(walls(st));
    expect(f.length).toBe(4); f.forEach(r => expect(r.area).toBeCloseTo(16, 3));
  });

  it('linha aberta sozinha não é cômodo', () => {
    const st = new Store();
    st.exec({ cmd: 'wall', points: [[0, 0], [5, 0], [5, 5]] });
    expect(detectRooms(walls(st)).length).toBe(0);
  });
});

describe('comando rooms', () => {
  it('cria um piso com nome e área por cômodo, sem duplicar ao rodar de novo', () => {
    const st = new Store();
    st.exec([
      { cmd: 'wall', points: [[0, 0], [10, 0], [10, 6], [0, 6]], closed: true, thickness: 0.2 },
      { cmd: 'wall', points: [[4, 0], [4, 6]], thickness: 0.2 },
    ]);
    st.exec({ cmd: 'rooms' });
    const floors = st.scene.shapes.filter(s => s.room);
    expect(floors.length).toBe(2);
    expect(floors.map(f => f.name).sort()).toEqual(['Cômodo 1', 'Cômodo 2']);
    expect(() => st.exec({ cmd: 'rooms' })).toThrow(/já têm piso/);
    st.undo(); expect(st.scene.shapes.filter(s => s.room).length).toBe(0);
  });
});

describe('encostar na parede', () => {
  it('cama no meio do quarto vai para a parede mais próxima, de costas para ela', async () => {
    const { bounds } = await import('../src/core/scene');
    const st = new Store();
    st.exec({ cmd: 'wall', points: [[0, 0], [6, 0], [6, 5], [0, 5]], closed: true, thickness: 0.2 });
    st.exec({ cmd: 'place', prefab: 'bed', at: [5, 2.5], rotation: 0 }); // mais perto da parede da direita (x = 6)
    const ids = st.lastCreated;
    st.exec({ cmd: 'againstWall', ids });
    const shapes = ids.map(id => st.find(id)!), b = bounds(shapes)!;
    expect(b.maxX).toBeCloseTo(6 - 0.1 - 0.02, 2);
    expect(Math.round(((shapes[0].rotation % 360) + 360) % 360)).toBe(90); // costas (−y) viradas para +x
  });

  it('place com against já nasce encostado', async () => {
    const { bounds } = await import('../src/core/scene');
    const st = new Store();
    st.exec({ cmd: 'wall', points: [[0, 0], [8, 0]], thickness: 0.2 });
    st.exec({ cmd: 'place', prefab: 'sofa', at: [3, 1.5], against: true });
    const b = bounds(st.lastCreated.map(id => st.find(id)!))!;
    expect(b.minY).toBeCloseTo(0.12, 2);
  });

  it('sem parede perto avisa', () => {
    const st = new Store();
    st.exec({ cmd: 'place', prefab: 'bed', at: [0, 0] });
    expect(() => st.exec({ cmd: 'againstWall', ids: st.lastCreated })).toThrow(/nenhuma parede/);
  });
});
