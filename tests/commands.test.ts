import { describe, it, expect, beforeEach } from 'vitest';
import { Store } from '../src/core/store';
import { segmentLength, outline } from '../src/core/scene';
import { offsetPolyline, offsetClosed, signedArea, v } from '../src/core/geometry';

let st: Store;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const polyOut = (): any => st.toJSON().shapes[0];
beforeEach(() => { st = new Store(); });

describe('comandos', () => {
  it('rect cria polígono fechado com coordenadas exatas', () => {
    const [id] = st.exec({ cmd: 'rect', x: 0, y: 0, w: 4, h: 2 });
    expect(polyOut()).toMatchObject({ id, shape: 'poly', closed: true, points: [[0, 0], [4, 0], [4, 2], [0, 2]] });
  });

  it('lote é atômico: um erro desfaz tudo', () => {
    expect(() => st.exec([{ cmd: 'rect', x: 0, y: 0, w: 1, h: 1 }, { cmd: 'remove', id: 'nao-existe' }])).toThrow(/não encontrada/);
    expect(st.scene.shapes).toHaveLength(0);
    expect(st.canUndo).toBe(false);
  });

  it('valida cor e números', () => {
    expect(() => st.exec({ cmd: 'rect', x: 0, y: 0, w: 1, h: 1, color: 'verde' })).toThrow(/cor/);
    expect(() => st.exec({ cmd: 'rect', x: 0, y: 0, w: 1, h: 1, height: -1 })).toThrow(/height/);
  });

  it('movePoint, insertPoint e removePoint', () => {
    const [id] = st.exec({ cmd: 'add', shape: 'poly', points: [[0, 0], [4, 0]] });
    st.exec({ cmd: 'movePoint', id: id!, index: 1, to: [6, 0] });
    st.exec({ cmd: 'insertPoint', id: id!, after: 0, at: [3, 2] });
    expect(polyOut().points).toEqual([[0, 0], [3, 2], [6, 0]]);
    st.exec({ cmd: 'removePoint', id: id!, index: 1 });
    expect(polyOut().points).toEqual([[0, 0], [6, 0]]);
    expect(() => st.exec({ cmd: 'removePoint', id: id!, index: 0 })).toThrow(/mínimo/);
  });

  it('bend transforma reta em curva (mais longa) e volta', () => {
    const [id] = st.exec({ cmd: 'add', shape: 'poly', points: [[0, 0], [4, 0]] });
    st.exec({ cmd: 'bend', id: id!, segment: 0, control: [2, 4] });
    expect(segmentLength(st.find(id!)!, 0)).toBeGreaterThan(5);
    expect(polyOut().curves).toEqual([[0, [2, 4]]]);
    st.exec({ cmd: 'bend', id: id!, segment: 0, control: null });
    expect(segmentLength(st.find(id!)!, 0)).toBeCloseTo(4);
  });

  it('curvas sobrevivem a rotação (coordenadas locais)', () => {
    const [id] = st.exec({ cmd: 'add', shape: 'poly', points: [[0, 0], [4, 0]], curves: [[0, [2, 2]]] });
    st.exec({ cmd: 'update', id: id!, rotation: 90 });
    const s = polyOut() as { points: number[][]; curves: [number, number[]][] };
    expect(s.points).toEqual([[2, -2], [2, 2]]);
    expect(s.curves[0][1]).toEqual([0, 0]); // controle (2,2) gira 90° em torno do centro (2,0)
  });

  it('desfazer/refazer e gestos agrupados', () => {
    const [id] = st.exec({ cmd: 'rect', x: 0, y: 0, w: 1, h: 1 });
    st.beginGesture();
    for (let i = 0; i < 10; i++) st.exec({ cmd: 'move', id: id!, dx: 0.1 });
    st.endGesture();
    expect(st.find(id!)!.x).toBeCloseTo(1.5);
    st.undo();
    expect(st.find(id!)!.x).toBeCloseTo(0.5);
    st.undo();
    expect(st.scene.shapes).toHaveLength(0);
    st.redo(); st.redo();
    expect(st.find(id!)!.x).toBeCloseTo(1.5);
  });

  it('sketch usa o reconhecimento e wall cria paredes', () => {
    const pts: [number, number][] = Array.from({ length: 40 }, (_, i) => [i * 0.2, 0.03 * Math.sin(i)]);
    const [a] = st.exec({ cmd: 'sketch', points: pts });
    expect(st.find(a!)!.points).toHaveLength(2);
    const [b] = st.exec({ cmd: 'wall', points: [[0, 0], [5, 0], [5, 5]], closed: true });
    expect(st.find(b!)).toMatchObject({ mode: 'walls', closed: true, height: 2.5 });
  });

  it('duplicate cria cópia deslocada com novo id', () => {
    const [id] = st.exec({ cmd: 'add', shape: 'circle', center: [0, 0], radius: 1 });
    const [c] = st.exec({ cmd: 'duplicate', id: id!, dx: 3, dy: 0 });
    expect(c).not.toBe(id);
    expect(st.find(c!)!.x).toBe(3);
  });
});

describe('geometria de paredes', () => {
  it('offsetPolyline gera contorno com a largura certa', () => {
    const o = offsetPolyline([v(0, 0), v(10, 0)], 0.2);
    expect(Math.abs(signedArea(o))).toBeCloseTo(2);
  });
  it('offsetClosed cresce para fora independente do sentido', () => {
    const sq = [v(0, 0), v(4, 0), v(4, 4), v(0, 4)];
    for (const p of [sq, [...sq].reverse()]) {
      expect(Math.abs(signedArea(offsetClosed(p, 0.5)))).toBeCloseTo(25);
      expect(Math.abs(signedArea(offsetClosed(p, -0.5)))).toBeCloseTo(9);
    }
  });
  it('outline amostra curvas', () => {
    const st2 = new Store();
    const [id] = st2.exec({ cmd: 'add', shape: 'poly', points: [[0, 0], [4, 0]], curves: [[0, [2, 3]]] });
    expect(outline(st2.find(id!)!, 8)).toHaveLength(9);
  });
});
