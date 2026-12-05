import { describe, it, expect, beforeEach } from 'vitest';
import { Store } from '../src/core/store';
import { openingPlacement, findOpening } from '../src/core/scene';
import { clipHalfPlane, signedArea, v } from '../src/core/geometry';
import { parseProject } from '../src/core/project';

let st: Store;
beforeEach(() => { st = new Store(); });
const wall = () => st.exec({ cmd: 'wall', points: [[0, 0], [8, 0], [8, 6]], height: 3 })[0]!;

describe('portas e janelas', () => {
  it('addOpening gruda na linha da parede e usa os padrões do tipo', () => {
    const w = wall();
    const [d] = st.exec({ cmd: 'addOpening', wall: w, at: [3, 0.3] }) as string[];
    const [j] = st.exec({ cmd: 'addOpening', wall: w, kind: 'window', at: [8.1, 3] }) as string[];
    const s = st.find(w)!;
    expect(s.openings.map(o => [o.kind, o.width, o.height, o.sill])).toEqual([['door', 0.9, 2.1, 0], ['window', 1.2, 1.1, 1]]);
    const pd = openingPlacement(s, findOpening(st.scene, d!)!.opening)!;
    expect(pd.segment).toBe(0); expect(pd.pos.x).toBeCloseTo(3); expect(pd.pos.y).toBeCloseTo(0);
    const pj = openingPlacement(s, findOpening(st.scene, j!)!.opening)!;
    expect(pj.segment).toBe(1); expect(pj.pos.x).toBeCloseTo(8); expect(pj.tangent.y).toBeCloseTo(1);
  });

  it('recusa abertura longe da parede, fora de parede e medidas inválidas', () => {
    const w = wall();
    expect(() => st.exec({ cmd: 'addOpening', wall: w, at: [3, 5] })).toThrow(/longe/);
    const [r] = st.exec({ cmd: 'rect', x: 0, y: 0, w: 2, h: 2 }) as string[];
    expect(() => st.exec({ cmd: 'addOpening', wall: r!, at: [1, 0] })).toThrow(/paredes/);
    expect(() => st.exec({ cmd: 'addOpening', wall: w, at: [3, 0], width: -1 })).toThrow(/largura/);
  });

  it('abertura acompanha a parede quando ela move/gira', () => {
    const w = wall();
    const [d] = st.exec({ cmd: 'addOpening', wall: w, at: [2, 0] }) as string[];
    st.exec({ cmd: 'move', id: w, dx: 10, dy: 0 });
    const s = st.find(w)!;
    expect(openingPlacement(s, findOpening(st.scene, d!)!.opening)!.pos.x).toBeCloseTo(12);
  });

  it('updateOpening troca tipo, medidas e posição; removeOpening apaga', () => {
    const w = wall();
    const [d] = st.exec({ cmd: 'addOpening', wall: w, at: [2, 0] }) as string[];
    st.exec({ cmd: 'updateOpening', id: d!, kind: 'window', at: [5, 0.2] });
    const o = findOpening(st.scene, d!)!.opening;
    expect(o).toMatchObject({ kind: 'window', sill: 1, width: 0.9 });
    expect(openingPlacement(st.find(w)!, o)!.pos).toMatchObject({ x: 5, y: 0 });
    st.exec({ cmd: 'removeOpening', id: d! });
    expect(st.find(w)!.openings).toHaveLength(0);
  });

  it('duplicar cria aberturas com ids novos; unir linhas preserva aberturas', () => {
    const w = wall();
    st.exec({ cmd: 'addOpening', wall: w, at: [2, 0] });
    const [c] = st.exec({ cmd: 'duplicate', id: w }) as string[];
    expect(st.find(c!)!.openings[0].id).not.toBe(st.find(w)!.openings[0].id);
    const [b] = st.exec({ cmd: 'wall', points: [[8, 6], [0, 6]] }) as string[];
    st.exec({ cmd: 'addOpening', wall: b!, kind: 'window', at: [4, 6] });
    st.exec({ cmd: 'connect', from: [w, 2], to: [b!, 0], merge: true });
    expect(st.find(b!)!.openings).toHaveLength(2);
  });

  it('wall com openings no próprio comando, e ida e volta pelo formato de troca', () => {
    st.exec({ cmd: 'wall', points: [[0, 0], [6, 0]], openings: [{ kind: 'window', at: [3, 0], width: 2 }] });
    const sc = parseProject(JSON.parse(JSON.stringify(st.toJSON())));
    expect(sc.shapes[0].openings[0]).toMatchObject({ kind: 'window', width: 2 });
  });
});

describe('perfis: escada, rampa, telhado', () => {
  it('valida perfil, degraus e normaliza direção', () => {
    const [r] = st.exec({ cmd: 'rect', x: 0, y: 0, w: 4, h: 1, profile: 'stairs', steps: 16, dir: 100 }) as string[];
    expect(st.find(r!)).toMatchObject({ profile: 'stairs', steps: 16, dir: 90 });
    expect(() => st.exec({ cmd: 'update', id: r!, profile: 'escada' as never })).toThrow(/perfil/);
    expect(() => st.exec({ cmd: 'update', id: r!, steps: 1 })).toThrow(/steps/);
  });
  it('clipHalfPlane corta um quadrado ao meio', () => {
    const sq = [v(0, 0), v(4, 0), v(4, 4), v(0, 4)];
    expect(Math.abs(signedArea(clipHalfPlane(sq, v(1, 0), 1)))).toBeCloseTo(12);
    expect(clipHalfPlane(sq, v(1, 0), 5)).toHaveLength(0);
  });
});
