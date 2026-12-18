import { BoxGeometry, Mesh, MeshLambertMaterial, Scene } from 'three';

/** Bruchstücke beim Abbauen: kleine Würfel in der Farbe des Blocks, die kurz fliegen und dann verschwinden. */
export const PARTICLE_LIFE = 0.6;
/** Höchstzahl gleichzeitig sichtbarer Bruchstücke. */
export const PARTICLE_CAP = 240;
const GRAVITY = 14;
const geometry = new BoxGeometry(0.1, 0.1, 0.1);
const materials = new Map<number, MeshLambertMaterial>();

interface Particle {
  mesh: Mesh;
  vel: [number, number, number];
  life: number;
}

function materialFor(color: number): MeshLambertMaterial {
  let m = materials.get(color);
  if (!m) {
    m = new MeshLambertMaterial({ color });
    materials.set(color, m);
  }
  return m;
}

export class BreakParticles {
  readonly list: Particle[] = [];

  constructor(private scene: Scene) {}

  /** Lässt `count` Bruchstücke an dieser Stelle auffliegen. */
  burst(x: number, y: number, z: number, color: number, count = 10): void {
    for (let i = 0; i < count && this.list.length < PARTICLE_CAP; i++) {
      const mesh = new Mesh(geometry, materialFor(color));
      mesh.position.set(x + (Math.random() - 0.5) * 0.6, y + (Math.random() - 0.5) * 0.6, z + (Math.random() - 0.5) * 0.6);
      this.scene.add(mesh);
      this.list.push({
        mesh,
        vel: [(Math.random() - 0.5) * 3, 1 + Math.random() * 2.5, (Math.random() - 0.5) * 3],
        life: PARTICLE_LIFE,
      });
    }
  }

  update(dt: number): void {
    for (const p of [...this.list]) {
      p.life -= dt;
      if (p.life <= 0) {
        this.list.splice(this.list.indexOf(p), 1);
        this.scene.remove(p.mesh);
        continue;
      }
      p.vel[1] -= GRAVITY * dt;
      p.mesh.position.x += p.vel[0] * dt;
      p.mesh.position.y += p.vel[1] * dt;
      p.mesh.position.z += p.vel[2] * dt;
    }
  }

  clear(): void {
    for (const p of this.list) this.scene.remove(p.mesh);
    this.list.length = 0;
  }
}
