import {
  Mesh,
  StandardMaterial,
  VertexBuffer,
  VertexData,
  Vector3,
  type AbstractMesh,
  type Scene,
} from '@babylonjs/core';
import type { LightConfig } from '../types';

/**
 * Room floors are model meshes whose name (or a parent's name) starts with "Boden" or "Floor".
 * Each one gets an invisible ceiling of the same shape at the top of the surrounding walls.
 * The ceilings cast shadows only: the sun no longer shines into the rooms from above,
 * and lamps with shadows light less into neighboring rooms over the walls.
 */
const FLOOR_NAME = /^(boden|floor)/i;
const WALL_NAME = /^(wall|wand)/i;
/** Walls this far outside a floor still count as its walls (wall thickness). */
const WALL_MARGIN = 0.3;
/** Keep a lamp at least this far below its ceiling. */
const LAMP_CLEARANCE = 0.05;

function nameChain(mesh: AbstractMesh): string[] {
  const names: string[] = [];
  let node: { name: string; parent: unknown } | null = mesh;
  while (node) {
    names.push(node.name);
    node = node.parent as { name: string; parent: unknown } | null;
  }
  return names;
}

const matches = (mesh: AbstractMesh, re: RegExp) => nameChain(mesh).some((n) => re.test(n));

interface Box { minX: number; maxX: number; minZ: number; maxZ: number }

function footprint(mesh: AbstractMesh): Box & { maxY: number } {
  mesh.computeWorldMatrix(true);
  const { minimumWorld: min, maximumWorld: max } = mesh.getBoundingInfo().boundingBox;
  return { minX: min.x, maxX: max.x, minZ: min.z, maxZ: max.z, maxY: max.y };
}

const overlaps = (a: Box, b: Box, margin: number) =>
  a.minX - margin <= b.maxX && a.maxX + margin >= b.minX &&
  a.minZ - margin <= b.maxZ && a.maxZ + margin >= b.minZ;

const inside = (b: Box, p: { x: number; z: number }) =>
  p.x >= b.minX && p.x <= b.maxX && p.z >= b.minZ && p.z <= b.maxZ;

/** Height of every lamp (and of each part of a lamp). */
function lampSpots(lights: LightConfig[]): Array<{ x: number; y: number; z: number }> {
  return lights.flatMap((l) => (l.parts?.length ? l.parts.map((p) => p.position) : [l.position]));
}

/**
 * Create one invisible ceiling per room floor. Hidden from the camera like the shadow walls,
 * but included in the shadow generators. Returns no meshes if the model has no named floors.
 */
export function createCeilings(scene: Scene, meshes: AbstractMesh[], lights: LightConfig[]): Mesh[] {
  const solid = meshes.filter((m) => m.getTotalVertices?.() > 0);
  const floors = solid.filter((m) => matches(m, FLOOR_NAME));
  if (floors.length === 0) return [];

  const walls = solid.filter((m) => matches(m, WALL_NAME)).map(footprint);
  const modelTop = Math.max(...solid.map((m) => footprint(m).maxY));
  const lamps = lampSpots(lights);

  const mat = new StandardMaterial('ceiling_mat', scene);
  mat.disableLighting = true;
  mat.backFaceCulling = false;

  const ceilings: Mesh[] = [];
  for (const floor of floors) {
    const positions = floor.getVerticesData(VertexBuffer.PositionKind);
    const indices = floor.getIndices();
    if (!positions || !indices) continue;

    const area = footprint(floor);
    const wallTops = walls.filter((w) => overlaps(area, w, WALL_MARGIN)).map((w) => w.maxY);
    let y = wallTops.length ? Math.max(...wallTops) : modelTop;
    // Never close a lamp in above its own ceiling
    for (const lamp of lamps) {
      if (inside(area, lamp) && lamp.y > y - LAMP_CLEARANCE) y = lamp.y + LAMP_CLEARANCE;
    }

    // The floor's outline in world space, flattened to the ceiling height
    const world = floor.getWorldMatrix();
    const flat = new Float32Array(positions.length);
    const v = new Vector3();
    for (let i = 0; i < positions.length; i += 3) {
      Vector3.TransformCoordinatesFromFloatsToRef(positions[i], positions[i + 1], positions[i + 2], world, v);
      flat[i] = v.x;
      flat[i + 1] = y;
      flat[i + 2] = v.z;
    }

    const ceiling = new Mesh(`ceiling_${floor.name}`, scene);
    const data = new VertexData();
    data.positions = flat;
    data.indices = indices;
    data.applyToMesh(ceiling);
    ceiling.material = mat;
    ceiling.isPickable = false;
    ceiling.receiveShadows = false;
    ceiling.applyFog = false;
    // Hidden from camera but visible to the shadow generators
    ceiling.layerMask = 0x10000000;
    ceilings.push(ceiling);
  }
  return ceilings;
}
