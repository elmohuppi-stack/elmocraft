/**
 * Weiches Überblenden zwischen den Stufen der Ferne (ROADMAP, Schritt 3). Was kommt und was geht, wird für kurze
 * Zeit beides gezeichnet, jedes in einem Teil der Bildpunkte: Ein festes Muster entscheidet je Punkt, und die
 * beiden Teile ergänzen sich (world/ChunkMaterials.ts). So gibt es weder Löcher noch ein Umspringen.
 */
import type { Mesh, Scene, ShaderMaterial } from 'three';
import { localX, localZ } from '../core/RenderOrigin';
import type { ChunkMaterials } from '../world/ChunkMaterials';

export const FADE_MS = 500;

interface Fade {
  /** Das Material, das das Mesh außerhalb des Überblendens hat. */
  base: ShaderMaterial;
  material: ShaderMaterial;
  start: number;
  /** Nur beim Gehen: Lage in der Welt (in Blöcken) und was danach geschieht. */
  leave: { x: number; y: number; z: number; done: () => void } | null;
}

export class Fader {
  private readonly fades = new Map<Mesh, Fade>();

  constructor(
    private readonly scene: Scene,
    private readonly materials: ChunkMaterials,
    private readonly now: () => number = () => performance.now(),
  ) {}

  get running(): number {
    return this.fades.size;
  }

  /** Das Mesh erscheint nach und nach. */
  in(mesh: Mesh): void {
    this.begin(mesh, null);
    this.scene.add(mesh);
  }

  /**
   * Das Mesh, an der Stelle (x, y, z) der Welt, verschwindet nach und nach. Danach kommt es aus der Szene und
   * `done` wird gerufen. Bis dahin gehört es dem Überblenden.
   */
  out(mesh: Mesh, x: number, y: number, z: number, done: () => void = () => {}): void {
    this.begin(mesh, { x, y, z, done });
  }

  /** Sofort fertig, etwa weil das Mesh ersetzt wird. */
  end(mesh: Mesh): void {
    const f = this.fades.get(mesh);
    if (!f) return;
    this.fades.delete(mesh);
    mesh.material = f.base;
    f.material.dispose();
    if (f.leave) {
      this.scene.remove(mesh);
      f.leave.done();
    }
  }

  /** Einmal je Bild. */
  update(): void {
    const time = this.now();
    for (const [mesh, f] of [...this.fades]) {
      const p = (time - f.start) / FADE_MS;
      if (p >= 1) {
        this.end(mesh);
        continue;
      }
      // Nie genau 0: das Vorzeichen sagt dem Shader, ob es kommt oder geht
      const q = Math.max(p, 1e-4);
      f.material.uniforms.uFade.value = f.leave ? -q : q;
      if (f.leave) mesh.position.set(localX(f.leave.x), f.leave.y, localZ(f.leave.z));
    }
  }

  private begin(mesh: Mesh, leave: Fade['leave']): void {
    const running = this.fades.get(mesh);
    // Mitten im Überblenden umgekehrt: an der erreichten Stelle weitermachen
    const done = running ? Math.min(1, (this.now() - running.start) / FADE_MS) : 1;
    const base = running?.base ?? (mesh.material as ShaderMaterial);
    const material = running?.material ?? this.materials.fading(base);
    this.fades.set(mesh, { base, material, leave, start: this.now() - (1 - done) * FADE_MS });
    material.uniforms.uFade.value = leave ? -1e-4 : 1e-4;
    mesh.material = material;
  }
}
