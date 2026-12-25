import {
  Color3,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  Vector3,
  VertexBuffer,
  type Observer,
  type PointLight,
  type Scene,
} from '@babylonjs/core';
import type { HAState, LightShape, LightSize } from '../types';
import { MAX_LIGHTS } from './ModelLoader';

export const CANDLE_DIAMETER = 0.1;
export const CANDLE_HEIGHT = 0.15;
/** Three candles of this size fit into a lantern with a base of 24 cm. */
export const TRIO_DIAMETER = 0.07;
export const TRIO_HEIGHT = 0.17;
/** Color of a candle without a color of its own, in Kelvin. */
export const CANDLE_WARMTH = 2000;
/** A candle lights far less than a lamp. */
const CANDLE_LIGHT = 0.3;
const TRIO_LIGHT = 0.6;
const LIGHT_RANGE = 3;

/** The flame itself is paler than the light it gives. */
const FLAME_CORE = new Color3(1, 0.88, 0.55);
const WAX = new Color3(0.93, 0.87, 0.74);
/** Keeps an unlit candle visible in the dark, about as bright as the furniture. */
const WAX_AT_NIGHT = WAX.scale(0.16);

/** Where the candles of a shape stand (in diameters) and how high they are (as a share of the height). */
const SINGLE = [{ x: 0, z: 0, height: 1 }];
const TRIO = [
  { x: -0.53, z: 0.43, height: 1 },
  { x: 0.53, z: 0.36, height: 0.85 },
  { x: 0, z: -0.57, height: 0.7 },
];

export function isCandleShape(shape?: LightShape | string): boolean {
  return shape === 'candle' || shape === 'candles';
}

const layout = (shape?: LightShape) => (shape === 'candles' ? TRIO : SINGLE);

export interface Candle {
  /** All wax bodies in one mesh. */
  body: Mesh;
  flames: Mesh[];
  wick: Mesh;
  /** How much light it gives compared to a lamp. */
  lightShare: number;
  /** Where the light of the flame starts. */
  lightPosition: Vector3;
  lightRange: number;
  /** Show the flame and let `light` flicker around `intensity`; `null` puts it out. */
  setLit: (lit: { color: Color3; intensity: number; light?: PointLight; flicker: boolean } | null) => void;
  dispose: () => void;
}

/** Size of one candle; of three, the height is that of the tallest. */
export function candleSize(size?: LightSize, shape?: LightShape): { diameter: number; height: number } {
  const trio = shape === 'candles';
  return {
    diameter: size?.diameter ?? (trio ? TRIO_DIAMETER : CANDLE_DIAMETER),
    height: size?.height ?? (trio ? TRIO_HEIGHT : CANDLE_HEIGHT),
  };
}

/** Width of the area the candles stand on. */
export function candleFootprint(size?: LightSize, shape?: LightShape): number {
  return candleSize(size, shape).diameter * (shape === 'candles' ? 2.15 : 1);
}

function merge(meshes: Mesh[], name: string): Mesh {
  if (meshes.length === 1) return meshes[0];
  const merged = Mesh.MergeMeshes(meshes, true, true)!;
  merged.name = name;
  return merged;
}

/** Candles in HA often have an effect for the flicker. Without effects, a candle always flickers. */
export function candleFlickers(state: HAState): boolean {
  const effect = state.attributes?.effect;
  return typeof effect !== 'string' || !/^(none|off)$/i.test(effect);
}

/** Wax body, or three in one mesh. Its origin is at the foot, so the position is where it stands. */
export function createCandleBody(scene: Scene, name: string, size?: LightSize, shape?: LightShape): Mesh {
  const { diameter, height } = candleSize(size, shape);
  return merge(layout(shape).map((spot) => {
    const wax = createWax(scene, name, diameter, height * spot.height);
    wax.position.set(spot.x * diameter, 0, spot.z * diameter);
    return wax;
  }), name);
}

function createWax(scene: Scene, name: string, diameter: number, height: number): Mesh {
  const r = diameter / 2;
  const edge = Math.min(r, height) * 0.2;
  // Rounded edge and a small hollow around the wick
  const profile = [
    new Vector3(0, 0, 0),
    new Vector3(r, 0, 0),
    new Vector3(r, height - edge, 0),
    new Vector3(r - edge * 0.3, height - edge * 0.3, 0),
    new Vector3(r - edge, height, 0),
    new Vector3(r * 0.6, height - edge * 0.6, 0),
    new Vector3(0, height - edge * 0.8, 0),
  ];
  return MeshBuilder.CreateLathe(name, { shape: profile, tessellation: 24 }, scene);
}

/** Drop-shaped flame with its origin at the bottom. Vertex colors run from the bright core to the orange tip. */
function createFlame(scene: Scene, name: string, width: number, height: number): Mesh {
  const profile: Array<[number, number]> = [
    [0, 0], [0.55, 0.08], [0.9, 0.2], [1, 0.32], [0.86, 0.48], [0.6, 0.66], [0.3, 0.84], [0.1, 0.95], [0, 1],
  ];
  const flame = MeshBuilder.CreateLathe(name, {
    shape: profile.map(([x, y]) => new Vector3((x * width) / 2, y * height, 0)),
    tessellation: 16,
  }, scene);
  const positions = flame.getVerticesData(VertexBuffer.PositionKind)!;
  const colors: number[] = [];
  for (let i = 1; i < positions.length; i += 3) {
    const t = positions[i] / height;
    colors.push(1, 1 - 0.45 * t * t, 1 - 0.75 * t, 1);
  }
  flame.setVerticesData(VertexBuffer.ColorKind, colors);
  return flame;
}

/**
 * A candle, or three as one light: wax body, wick and flame. `flameMat` colors the flame. With `animate`, the flame
 * moves and its light flickers.
 */
export function createCandle(
  scene: Scene,
  id: string,
  position: Vector3,
  size: LightSize | undefined,
  flameMat: StandardMaterial,
  animate: boolean,
  shape?: LightShape,
): Candle {
  const { diameter, height } = candleSize(size, shape);
  const spots = layout(shape).map((s) => new Vector3(s.x * diameter, height * s.height, s.z * diameter));
  const flameHeight = Math.min(diameter * 1.1, height * 1.2);
  const wickHeight = flameHeight * 0.2;

  const waxMat = new StandardMaterial(`candlewax_${id}`, scene);
  waxMat.diffuseColor = WAX;
  waxMat.specularColor = new Color3(0.08, 0.08, 0.08);
  waxMat.maxSimultaneousLights = MAX_LIGHTS;

  const wickMat = new StandardMaterial(`candlewick_${id}`, scene);
  wickMat.disableLighting = true;
  wickMat.emissiveColor = new Color3(0.08, 0.06, 0.05);

  const body = createCandleBody(scene, `bulb_${id}`, size, shape);
  body.position = position.clone();
  body.material = waxMat;

  const wick = merge(spots.map((top) => {
    const mesh = MeshBuilder.CreateCylinder(`candlewick_${id}`, {
      diameter: diameter * 0.06, height: wickHeight * 2, tessellation: 6,
    }, scene);
    mesh.position = top.clone();
    return mesh;
  }), `candlewick_${id}`);
  wick.position.addInPlace(position);
  wick.material = wickMat;

  const flames = spots.map((top, i) => {
    const flame = createFlame(scene, `candleflame_${id}_${i}`, flameHeight * 0.45, flameHeight);
    flame.position = position.add(top).add(new Vector3(0, wickHeight * 0.5, 0));
    flame.material = flameMat;
    return flame;
  });

  let lit: Parameters<Candle['setLit']>[0] = null;
  let observer: Observer<Scene> | null = null;
  const still = () => {
    for (const flame of flames) {
      flame.scaling.set(1, 1, 1);
      flame.rotation.set(0, 0, 0);
    }
  };
  const stop = () => {
    if (observer) scene.onBeforeRenderObservable.remove(observer);
    observer = null;
  };

  // Every flame starts somewhere else, so they do not flicker together
  const phases = flames.map(() => Math.random() * 1000);
  const flicker = () => {
    if (!lit) return;
    const now = performance.now() / 1000;
    let total = 0;
    flames.forEach((flame, i) => {
      const t = now + phases[i];
      const slow = Math.sin(t * 2.1) + Math.sin(t * 3.7 + 1.3);
      const fast = Math.sin(t * 9.3 + 0.7) + Math.sin(t * 14.9 + 2.1);
      const level = 1 + 0.05 * slow + 0.035 * fast; // about 0.83 to 1.17
      flame.scaling.set(2 - level, 1 + (level - 1) * 1.6, 2 - level);
      flame.rotation.x = 0.05 * Math.sin(t * 1.7) + 0.03 * Math.sin(t * 6.1);
      flame.rotation.z = 0.05 * Math.sin(t * 2.3 + 2) + 0.03 * Math.sin(t * 7.3);
      total += level;
    });
    if (lit.light) lit.light.intensity = (lit.intensity * total) / flames.length;
  };

  return {
    body,
    flames,
    wick,
    lightShare: shape === 'candles' ? TRIO_LIGHT : CANDLE_LIGHT,
    lightPosition: position.add(new Vector3(0, height + flameHeight * 0.6, 0)),
    lightRange: LIGHT_RANGE,
    setLit: (next) => {
      lit = next;
      for (const flame of flames) flame.setEnabled(next !== null);
      if (next) flameMat.emissiveColor = Color3.Lerp(next.color, FLAME_CORE, 0.6);
      // Warm light shines through the wax
      waxMat.emissiveColor = next ? Color3.Lerp(next.color, FLAME_CORE, 0.6).multiply(WAX).scale(0.35) : WAX_AT_NIGHT;
      if (next && next.flicker && animate) {
        observer ??= scene.onBeforeRenderObservable.add(flicker);
      } else {
        stop();
        still();
      }
    },
    dispose: () => {
      stop();
      waxMat.dispose();
      wickMat.dispose();
    },
  };
}
