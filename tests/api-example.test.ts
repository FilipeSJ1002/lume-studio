import { describe, it, expect } from 'vitest';
import { API_SPEC } from '../src/api/lume-api';
import { emptyScene } from '../src/core/scene';
import { apply } from '../src/core/commands';

describe('API_SPEC.example', () => {
  it('roda sem erros', () => {
    const scene = emptyScene();
    for (const c of API_SPEC.example as any[]) apply(scene, c, { recognize: {}, level: scene.levels[0].id } as any);
    const walls = scene.shapes.find(s => s.name === 'paredes')!;
    expect(walls.openings.length).toBe(2);
    expect(scene.shapes.find(s => s.name === 'escada')!.profile).toBe('stairs');
  });
});
