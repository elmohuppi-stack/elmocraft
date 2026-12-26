import { Color, Vector3, DataArrayTexture, GLSL3, NearestFilter, NearestMipmapLinearFilter, RepeatWrapping, RGBAFormat, ShaderMaterial, UnsignedByteType } from 'three';
import { generateAllTiles, TILE_NAMES, TILE_SIZE } from '../blocks/TextureAtlas';

// Die logdepthbuf-Teile tun nur etwas, wenn der Renderer die Tiefe im Logarithmus rechnet (Versuch hohe Berge)
const vertexShader = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
in float layer;
in float shade;
in float light;
out vec2 vUv;
out float vLayer;
out float vShade;
out float vLight;
out float vDepth;
void main() {
  vUv = uv;
  vLayer = layer;
  vShade = shade;
  vLight = light;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDepth = length(mv.xyz);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`;

// Licht: oberes Nibble Himmel (0-15), unteres Nibble Block (0-15), siehe world/Lighting.ts.
// Tageslicht ist ein Faktor auf das Himmelslicht (Tag/Nacht folgt in Sprint 6b).
const fragmentShader = /* glsl */ `
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray uTex;
#include <logdepthbuf_pars_fragment>
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uDaylight;
uniform float uLamp;
// 1: ganz zu sehen. Zwischen 0 und 1 kommt das Mesh, unter 0 geht es (cubes/fade.ts)
uniform float uFade;
in vec2 vUv;
in float vLayer;
in float vShade;
in float vLight;
in float vDepth;
out highp vec4 pc_fragColor;
void main() {
  #include <logdepthbuf_fragment>
  if (uFade < 1.0) {
    // Festes Muster über die Bildpunkte: was kommt und was geht, ergänzt sich genau
    float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (uFade >= 0.0 ? n >= uFade : n < -uFade) discard;
  }
  vec4 c = texture(uTex, vec3(vUv, vLayer));
  if (c.a < 0.02) discard;
  float sky = floor(vLight / 16.0) / 15.0;
  float blk = mod(vLight, 16.0) / 15.0;
  float skyB = pow(sky, 1.3) * uDaylight;
  float blkB = pow(blk, 1.2);
  vec3 lit = max(vec3(skyB), blkB * vec3(1.0, 0.78, 0.5));
  lit = max(lit, vec3(uLamp * (1.0 - smoothstep(16.0, 96.0, vDepth))));
  vec3 col = c.rgb * vShade * (0.07 + 0.93 * lit);
  float f = smoothstep(uFogNear, uFogFar, vDepth);
  pc_fragColor = vec4(mix(col, uFogColor, f), c.a);
}`;

export interface ChunkMaterials {
  opaque: ShaderMaterial;
  transparent: ShaderMaterial;
  texture: DataArrayTexture;
  /** Eine Kopie für ein einzelnes Mesh mit eigenem `uFade`; wer sie holt, gibt sie mit `dispose` wieder frei. */
  fading(base: ShaderMaterial): ShaderMaterial;
  setFog(color: [number, number, number], near: number, far: number): void;
  /** Faktor auf das Himmelslicht (Tag/Nacht), 0 bis 1. */
  setDaylight(factor: number): void;
  /** Lampe am Betrachter, 0 = aus. Nur die Würfelwelt nutzt sie. */
  setLamp(strength: number): void;
  dispose(): void;
}

export function createChunkMaterials(): ChunkMaterials {
  const texture = new DataArrayTexture(generateAllTiles(), TILE_SIZE, TILE_SIZE, TILE_NAMES.length);
  texture.format = RGBAFormat;
  texture.type = UnsignedByteType;
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestMipmapLinearFilter;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;

  const uniforms = {
    uTex: { value: texture },
    uFogColor: { value: new Vector3(0.6, 0.78, 0.95) },
    uFogNear: { value: 60 },
    uFogFar: { value: 100 },
    uDaylight: { value: 1 },
    uLamp: { value: 0 },
    uFade: { value: 1 },
  };
  const fog = new Color();
  const make = (transparent: boolean) =>
    new ShaderMaterial({
      glslVersion: GLSL3,
      uniforms, // gemeinsam genutzt
      vertexShader,
      fragmentShader,
      transparent,
      depthWrite: !transparent,
    });
  const opaque = make(false);
  const transp = make(true);
  transp.side = 2; // DoubleSide (Glas/Wasser von beiden Seiten)

  return {
    opaque,
    transparent: transp,
    texture,
    fading(base) {
      return new ShaderMaterial({
        glslVersion: GLSL3,
        uniforms: { ...uniforms, uFade: { value: 1 } },
        vertexShader,
        fragmentShader,
        transparent: base.transparent,
        depthWrite: base.depthWrite,
        side: base.side,
      });
    },
    setFog(color, near, far) {
      // Die Farbe kommt linear; der eigene Shader schreibt ohne Umrechnung, der Himmel mit
      fog.setRGB(color[0], color[1], color[2]).convertLinearToSRGB();
      uniforms.uFogColor.value.set(fog.r, fog.g, fog.b);
      uniforms.uFogNear.value = near;
      uniforms.uFogFar.value = far;
    },
    setDaylight(factor) {
      uniforms.uDaylight.value = factor;
    },
    setLamp(strength) {
      uniforms.uLamp.value = strength;
    },
    dispose() {
      opaque.dispose();
      transp.dispose();
      texture.dispose();
    },
  };
}
