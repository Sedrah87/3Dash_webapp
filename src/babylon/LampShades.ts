import { Color3, StandardMaterial, Vector3, type AbstractMesh, type BaseTexture, type Material } from '@babylonjs/core';
import type { LightConfig } from '../types';

/**
 * Lamp shades are model meshes whose name starts with "Lampenschirm" or "Lampshade".
 * They cast no shadows, so the light inside them reaches the room, and they glow
 * in the color of the lamp that is placed inside them.
 */
export function isLampShade(mesh: AbstractMesh): boolean {
  return /^(lampenschirm|lampshade)/i.test(mesh.name);
}

/** The glow layer adds to this; more would wash out the paper pattern. */
const GLOW_STRENGTH = 0.5;

interface ShadeState {
  entityId: string;
  glow: StandardMaterial;
  /** Material while the lamp is off. */
  base: Material | null;
  on: boolean;
}

const shades = new WeakMap<AbstractMesh, ShadeState>();

/** Link every shade to the lamp inside it. A tap on the shade then works like a tap on the lamp. */
export function bindLampShades(meshes: AbstractMesh[], lights: LightConfig[]): void {
  for (const mesh of meshes) {
    if (!isLampShade(mesh)) continue;
    mesh.computeWorldMatrix(true);
    const { minimumWorld: min, maximumWorld: max } = mesh.getBoundingInfo().boundingBox;
    const inside = (p: { x: number; y: number; z: number }) =>
      p.x >= min.x && p.x <= max.x && p.y >= min.y && p.y <= max.y && p.z >= min.z && p.z <= max.z;
    const center = Vector3.Center(min, max);
    const distance = (l: LightConfig) =>
      Vector3.DistanceSquared(center, new Vector3(l.position.x, l.position.y, l.position.z));
    const lamp = lights
      .filter((l) => (l.parts?.length ? l.parts.some((p) => inside(p.position)) : inside(l.position)))
      .sort((a, b) => distance(a) - distance(b))[0];
    if (!lamp) continue;

    const glow = new StandardMaterial(`shade_${lamp.entityId}`, mesh.getScene());
    glow.disableLighting = true;
    glow.backFaceCulling = false;
    shades.set(mesh, { entityId: lamp.entityId, glow, base: mesh.material, on: false });
    mesh.metadata = { ...mesh.metadata, entityId: lamp.entityId };
  }
}

/** All shades that belong to one lamp. */
export function lampShadesOf(meshes: AbstractMesh[], entityId: string): AbstractMesh[] {
  return meshes.filter((m) => shades.get(m)?.entityId === entityId);
}

/** Let the shades of one lamp glow in `color`, or show their normal material with `null`. */
export function setLampShadeGlow(meshes: AbstractMesh[], entityId: string, color: Color3 | null): void {
  for (const mesh of meshes) {
    const shade = shades.get(mesh);
    if (shade?.entityId !== entityId) continue;
    shade.on = color !== null;
    if (color) shade.glow.emissiveColor = color.scale(GLOW_STRENGTH);
    applyShade(mesh, shade);
  }
}

/** Call after the materials of the model were swapped (textures on or off). */
export function refreshLampShades(meshes: AbstractMesh[]): void {
  for (const mesh of meshes) {
    const shade = shades.get(mesh);
    if (shade) applyShade(mesh, shade);
  }
}

function applyShade(mesh: AbstractMesh, shade: ShadeState): void {
  if (mesh.material !== shade.glow) shade.base = mesh.material;
  // Keep the paper pattern of the model while it glows
  shade.glow.diffuseTexture = (shade.base as { albedoTexture?: BaseTexture } | null)?.albedoTexture ?? null;
  mesh.material = shade.on ? shade.glow : shade.base;
}
