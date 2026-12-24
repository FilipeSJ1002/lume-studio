import { describe, it, expect } from 'vitest';
import { Store } from '../src/core/store';
import { outline } from '../src/core/scene';
import { signedArea } from '../src/core/geometry';

const area = (st: Store, ids: string[]) => ids.reduce((t, id) => t + Math.abs(signedArea(outline(st.find(id)!, 8))), 0);

describe('escada entre andares', () => {
  it('altura exata, degraus de ~18 cm e vão aberto na laje de cima', () => {
    const st = new Store();
    const [up] = st.exec({ cmd: 'addLevel', name: '1º andar', elevation: 2.88 });
    const [slab] = st.exec({ cmd: 'rect', x: 0, y: 0, w: 10, h: 8, height: 0.12, level: up!, name: 'laje' });
    const [s] = st.exec({ cmd: 'stairs', at: [3, 2], dir: 0, width: 1 });
    const stair = st.find(s!)!;
    expect(stair.height).toBeCloseTo(2.88, 5); expect(stair.steps).toBe(16); expect(stair.profile).toBe('stairs');
    expect(st.find(slab!)).toBeFalsy(); // a laje virou pedaços em volta do vão
    const pieces = st.scene.shapes.filter(x => x.level === up && x.name === 'laje');
    expect(pieces.length).toBe(4);
    expect(area(st, pieces.map(p => p.id))).toBeCloseTo(80 - 16 * 0.28 * 1, 1);
    st.undo(); expect(st.scene.shapes.filter(x => x.name === 'laje').length).toBe(1);
  });

  it('cômodos detectados no andar de cima ficam sobre a laje e não tapam o vão', () => {
    const st = new Store();
    const [up] = st.exec({ cmd: 'addLevel', elevation: 2.8 });
    st.exec({ cmd: 'stairs', at: [3, 2], dir: 90, width: 1, to: up! });
    st.exec([
      { cmd: 'rect', x: 0, y: 0, w: 8, h: 8, height: 0.12, level: up!, name: 'laje' },
      { cmd: 'wall', points: [[0, 0], [8, 0], [8, 8], [0, 8]], closed: true, level: up!, height: 2.6 },
    ]);
    st.setActiveLevel(up!);
    st.exec({ cmd: 'rooms' });
    const floors = st.scene.shapes.filter(x => x.level === up && x.material === 'wood' && x.profile === 'flat' && x.mode === 'solid');
    expect(floors.length).toBeGreaterThan(1); // piso cortado em volta do vão
    expect(floors.every(f => Math.abs(f.elevation - 0.12) < 1e-6)).toBe(true);
    const holeArea = 1 * 16 * 0.28, inner = (8 - 0.15) * (8 - 0.15);
    expect(area(st, floors.map(f => f.id))).toBeCloseTo(inner - holeArea, 0);
  });

  it('sem andar de cima avisa', () => {
    const st = new Store();
    expect(() => st.exec({ cmd: 'stairs', at: [0, 0] })).toThrow(/não há andar acima/);
  });
});

describe('laje desenhada depois da escada', () => {
  it('detectar cômodos também abre o vão na laje', () => {
    const st = new Store();
    const [up] = st.exec({ cmd: 'addLevel', elevation: 2.8 });
    st.exec({ cmd: 'stairs', at: [3, 2], dir: 0, to: up! });
    st.exec([{ cmd: 'rect', x: 0, y: 0, w: 8, h: 8, height: 0.12, level: up!, name: 'laje' }, { cmd: 'wall', points: [[0, 0], [8, 0], [8, 8], [0, 8]], closed: true, level: up! }]);
    st.setActiveLevel(up!); st.exec({ cmd: 'rooms' });
    expect(st.scene.shapes.filter(x => x.name === 'laje').length).toBeGreaterThan(1);
  });
});
