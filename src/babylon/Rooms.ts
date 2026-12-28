import { Vector3, VertexBuffer, type AbstractMesh, type PointLight } from '@babylonjs/core';
import type { LightMeshEntry, MeshMap } from './LightMeshFactory';
import { isOutdoor } from './Outdoor';

/**
 * Rooms come from the model's floors: meshes whose name (or a parent's name) starts with
 * "Boden" or "Floor". A floor whose name continues another floor's name belongs to that room
 * ("Boden Kammer Podest" is part of "Boden Kammer").
 *
 * Lamps only light their own room and, if they cast shadows, the rooms next to it. The shadows
 * then keep the light behind the walls and let it fall through open doors.
 */
export const FLOOR_NAME = /^(boden|floor)/i;

/** Rooms closer than this (a wall in between) are neighbors. */
const NEIGHBOR_GAP = 0.4;
/**
 * A lamp this close to a room, but not above its floor, still belongs to it: half the largest gap
 * between two rooms. A lamp further away stands outside.
 */
const LAMP_REACH = NEIGHBOR_GAP / 2;
/** A wall, door or window belongs to every room this close to its middle line (beyond half its thickness). */
const WALL_REACH = 0.1;
/** Walls, doors and windows border rooms; everything else stands in one. */
const BORDER_NAME = /^(wall|wand|door|t\u00fcr|window|fenster|sash)/i;

export function floorName(mesh: AbstractMesh): string | null {
  let node: { name: string; parent: unknown } | null = mesh;
  while (node) {
    if (FLOOR_NAME.test(node.name)) return node.name;
    node = node.parent as { name: string; parent: unknown } | null;
  }
  return null;
}

interface Box { minX: number; maxX: number; minZ: number; maxZ: number }

export interface Room {
  name: string;
  /** Floor triangles in world space as x/z pairs, six numbers per triangle. */
  triangles: number[];
  box: Box;
  floors: AbstractMesh[];
}

export interface RoomMap {
  rooms: Room[];
  /** Indices of the rooms next to each room. */
  neighbors: number[][];
  /** Rooms of each model mesh. Meshes outside every room are missing. */
  meshRooms: Map<AbstractMesh, number[]>;
  /** Walls, doors and windows with a side that faces outside. */
  facade: Set<AbstractMesh>;
  /** Garden, roof and car: lit by lamps outside only. */
  outdoor: AbstractMesh[];
}

function xzBox(mesh: AbstractMesh): Box {
  mesh.computeWorldMatrix(true);
  const { minimumWorld: min, maximumWorld: max } = mesh.getBoundingInfo().boundingBox;
  return { minX: min.x, maxX: max.x, minZ: min.z, maxZ: max.z };
}

function nameMatches(mesh: AbstractMesh, re: RegExp): boolean {
  let node: { name: string; parent: unknown } | null = mesh;
  while (node) {
    if (re.test(node.name)) return true;
    node = node.parent as { name: string; parent: unknown } | null;
  }
  return false;
}

/** Rooms along the middle line of a flat box, such as a wall between two rooms. */
function roomsAlong(rooms: Room[], box: Box): number[] {
  const width = box.maxX - box.minX;
  const depth = box.maxZ - box.minZ;
  const reach = Math.min(width, depth) / 2 + WALL_REACH;
  const points: Array<[number, number]> = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    points.push(width >= depth
      ? [box.minX + t * width, (box.minZ + box.maxZ) / 2]
      : [(box.minX + box.maxX) / 2, box.minZ + t * depth]);
  }
  return rooms.flatMap((room, i) =>
    boxesOverlap(box, room.box, reach) && points.some(([x, z]) => roomDistance(room, x, z) <= reach) ? [i] : [],
  );
}

/** True if one side of a flat box, such as a wall, mostly has no room in front of it. */
function facesOutside(rooms: Room[], box: Box): boolean {
  const width = box.maxX - box.minX;
  const depth = box.maxZ - box.minZ;
  const off = Math.min(width, depth) / 2 + LAMP_REACH;
  return [-off, off].some((side) => {
    let open = 0;
    for (let i = 0; i <= 8; i++) {
      // Stay away from the ends: there, an inner wall touches the facade
      const t = 0.1 + i / 10;
      const [x, z] = width >= depth
        ? [box.minX + t * width, (box.minZ + box.maxZ) / 2 + side]
        : [(box.minX + box.maxX) / 2 + side, box.minZ + t * depth];
      if (!rooms.some((room) => insideRoom(room, x, z))) open++;
    }
    return open > 4;
  });
}

const boxesOverlap = (a: Box, b: Box, margin: number) =>
  a.minX - margin <= b.maxX && a.maxX + margin >= b.minX &&
  a.minZ - margin <= b.maxZ && a.maxZ + margin >= b.minZ;

function inTriangle(px: number, pz: number, t: number[], i: number): boolean {
  const [ax, az, bx, bz, cx, cz] = [t[i], t[i + 1], t[i + 2], t[i + 3], t[i + 4], t[i + 5]];
  const d1 = (px - bx) * (az - bz) - (ax - bx) * (pz - bz);
  const d2 = (px - cx) * (bz - cz) - (bx - cx) * (pz - cz);
  const d3 = (px - ax) * (cz - az) - (cx - ax) * (pz - az);
  const neg = d1 < 0 || d2 < 0 || d3 < 0;
  const pos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(neg && pos);
}

export function insideRoom(room: Room, x: number, z: number): boolean {
  const b = room.box;
  if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) return false;
  for (let i = 0; i < room.triangles.length; i += 6) {
    if (inTriangle(x, z, room.triangles, i)) return true;
  }
  return false;
}

function segmentDistance(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const len = dx * dx + dz * dz;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

/** Distance from a point to a room's floor (0 inside). */
export function roomDistance(room: Room, x: number, z: number): number {
  if (insideRoom(room, x, z)) return 0;
  const t = room.triangles;
  let best = Infinity;
  for (let i = 0; i < t.length; i += 6) {
    for (let k = 0; k < 6; k += 2) {
      const n = (k + 2) % 6;
      best = Math.min(best, segmentDistance(x, z, t[i + k], t[i + k + 1], t[i + n], t[i + n + 1]));
    }
  }
  return best;
}

function roomsTouch(a: Room, b: Room): boolean {
  if (!boxesOverlap(a.box, b.box, NEIGHBOR_GAP)) return false;
  const near = (from: Room, to: Room) => {
    for (let i = 0; i < from.triangles.length; i += 2) {
      if (roomDistance(to, from.triangles[i], from.triangles[i + 1]) <= NEIGHBOR_GAP) return true;
    }
    return false;
  };
  return near(a, b) || near(b, a);
}

function floorTriangles(mesh: AbstractMesh): number[] {
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
  const indices = mesh.getIndices();
  if (!positions || !indices) return [];
  const world = mesh.getWorldMatrix();
  const v = new Vector3();
  const out: number[] = [];
  for (const index of indices) {
    Vector3.TransformCoordinatesFromFloatsToRef(
      positions[index * 3], positions[index * 3 + 1], positions[index * 3 + 2], world, v,
    );
    out.push(v.x, v.z);
  }
  return out;
}

/** Find the rooms of the model. Returns no rooms if the model has no named floors. */
export function findRooms(meshes: AbstractMesh[]): RoomMap {
  const all = meshes.filter((m) => m.getTotalVertices?.() > 0);
  const outdoor = all.filter(isOutdoor);
  const solid = all.filter((m) => !outdoor.includes(m));

  // Group floors by room name; "Boden Kammer Podest" joins "Boden Kammer"
  const byName = new Map<string, AbstractMesh[]>();
  for (const mesh of solid) {
    const name = floorName(mesh);
    if (!name) continue;
    byName.set(name, [...(byName.get(name) ?? []), mesh]);
  }
  const names = [...byName.keys()].sort((a, b) => a.length - b.length);
  const roomName = (name: string) =>
    names.find((other) => other !== name && name.startsWith(other + ' ')) ?? name;

  const grouped = new Map<string, AbstractMesh[]>();
  for (const name of names) {
    let root = name;
    for (let next = roomName(root); next !== root; next = roomName(root)) root = next;
    grouped.set(root, [...(grouped.get(root) ?? []), ...byName.get(name)!]);
  }

  const rooms: Room[] = [];
  for (const [name, floors] of grouped) {
    const triangles = floors.flatMap(floorTriangles);
    if (triangles.length === 0) continue;
    const box: Box = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    for (let i = 0; i < triangles.length; i += 2) {
      box.minX = Math.min(box.minX, triangles[i]);
      box.maxX = Math.max(box.maxX, triangles[i]);
      box.minZ = Math.min(box.minZ, triangles[i + 1]);
      box.maxZ = Math.max(box.maxZ, triangles[i + 1]);
    }
    rooms.push({ name, triangles, box, floors });
  }

  const neighbors = rooms.map((room, i) =>
    rooms.flatMap((other, k) => (k !== i && roomsTouch(room, other) ? [k] : [])),
  );

  // Furniture belongs to the room it stands in; walls, doors and windows to every room they border
  const meshRooms = new Map<AbstractMesh, number[]>();
  const facade = new Set<AbstractMesh>();
  rooms.forEach((room, i) => room.floors.forEach((f) => meshRooms.set(f, [i])));
  for (const mesh of solid) {
    if (meshRooms.has(mesh)) continue;
    const box = xzBox(mesh);
    const cx = (box.minX + box.maxX) / 2;
    const cz = (box.minZ + box.maxZ) / 2;
    const standing = rooms.flatMap((room, i) => (insideRoom(room, cx, cz) ? [i] : []));
    const found = nameMatches(mesh, BORDER_NAME) || standing.length === 0
      ? [...new Set([...standing, ...roomsAlong(rooms, box)])]
      : standing;
    if (found.length) meshRooms.set(mesh, found);
    if (nameMatches(mesh, BORDER_NAME) && facesOutside(rooms, box)) facade.add(mesh);
  }

  return { rooms, neighbors, meshRooms, facade, outdoor };
}

/** The room a point belongs to, or -1 outside every room. */
export function roomAt(map: RoomMap, x: number, z: number): number {
  let best = -1;
  let bestDistance = LAMP_REACH;
  map.rooms.forEach((room, i) => {
    const d = roomDistance(room, x, z);
    if (d < bestDistance || (d === 0 && best === -1)) {
      best = i;
      bestDistance = d;
    }
  });
  return best;
}

function lightsOf(entry: LightMeshEntry): PointLight[] {
  const all = [...(entry.light ? [entry.light] : []), ...entry.stripLights, ...entry.partLights];
  return [...new Set(all)];
}

/**
 * Keep every lamp to its room. A light with shadows also reaches the rooms next to it:
 * its shadows stop it at the walls and let it through open doors. A light without shadows
 * stays in its own room, because it would shine through every wall. A lamp outside lights
 * the whole facade, but nothing indoors.
 */
export function confineLightsToRooms(map: RoomMap, meshMap: MeshMap): void {
  if (map.rooms.length === 0) return;
  // Candles are lit by the lamps like furniture, so they belong to a room as well
  const candles = Object.values(meshMap).flatMap(({ candle }) =>
    candle ? [{ meshes: [candle.body, candle.wick], room: roomAt(map, candle.body.position.x, candle.body.position.z) }] : [],
  );
  for (const entry of Object.values(meshMap)) {
    const shadowLight = entry.shadowGen?.getLight();
    for (const light of lightsOf(entry)) {
      const room = roomAt(map, light.position.x, light.position.z);
      if (room === -1) {
        light.excludedMeshes = [
          ...[...map.meshRooms.keys()].filter((mesh) => !map.facade.has(mesh)),
          ...candles.flatMap((candle) => (candle.room === -1 ? [] : candle.meshes)),
        ];
        continue;
      }
      const reach = new Set([room, ...(light === shadowLight ? map.neighbors[room] : [])]);
      const excluded: AbstractMesh[] = [...map.outdoor];
      for (const [mesh, rooms] of map.meshRooms) {
        if (!rooms.some((r) => reach.has(r))) excluded.push(mesh);
      }
      for (const candle of candles) {
        if (!reach.has(candle.room)) excluded.push(...candle.meshes);
      }
      light.excludedMeshes = excluded;
    }
  }
}
