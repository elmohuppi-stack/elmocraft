import { BufferGeometry, Mesh, Scene, ShaderMaterial } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { FADE_MS, Fader } from '../../src/cubes/fade';
import type { ChunkMaterials } from '../../src/world/ChunkMaterials';

function setup() {
  const base = new ShaderMaterial({ uniforms: { uFade: { value: 1 } } });
  const materials = { fading: () => new ShaderMaterial({ uniforms: { uFade: { value: 1 } } }) } as unknown as ChunkMaterials;
  const scene = new Scene();
  let time = 0;
  const fader = new Fader(scene, materials, () => time);
  const mesh = new Mesh(new BufferGeometry(), base);
  const fade = () => (mesh.material as ShaderMaterial).uniforms.uFade.value as number;
  return { base, scene, fader, mesh, fade, wait: (ms: number) => { time += ms; fader.update(); } };
}

describe('Überblenden', () => {
  it('blendet ein und gibt dem Mesh danach sein Material zurück', () => {
    const { base, scene, fader, mesh, fade, wait } = setup();
    fader.in(mesh);
    expect(mesh.parent).toBe(scene);
    wait(FADE_MS / 4);
    expect(fade()).toBeCloseTo(0.25);
    wait(FADE_MS);
    expect(mesh.material).toBe(base);
    expect(fader.running).toBe(0);
  });

  it('blendet aus und räumt erst danach weg', () => {
    const { scene, fader, mesh, fade, wait } = setup();
    scene.add(mesh);
    const done = vi.fn();
    fader.out(mesh, 0, 0, 0, done);
    wait(FADE_MS / 4);
    expect(fade()).toBeCloseTo(-0.25);
    expect(done).not.toHaveBeenCalled();
    wait(FADE_MS);
    expect(mesh.parent).toBeNull();
    expect(done).toHaveBeenCalledOnce();
  });

  it('kehrt mittendrin um, ohne zu springen und ohne wegzuräumen', () => {
    const { scene, fader, mesh, fade, wait } = setup();
    scene.add(mesh);
    const done = vi.fn();
    fader.out(mesh, 0, 0, 0, done);
    wait(FADE_MS / 4); // noch zu drei Vierteln zu sehen
    fader.in(mesh);
    wait(1);
    expect(fade()).toBeCloseTo(0.75, 1);
    wait(FADE_MS);
    expect(mesh.parent).toBe(scene);
    expect(done).not.toHaveBeenCalled();
  });
});
