import { TransformNode, Vector3, VertexBuffer, type Node, type Observer, type Scene } from '@babylonjs/core';
import type { LightPosition, OpeningConfig } from '../types';

/**
 * Door leaves and window sashes are model parts with one of these names (the names of Blender's
 * door and window objects, or their German counterparts). A device can swing one of them.
 */
const LEAF = /^(door (slab|leaf)|window leaf|sash|t(ü|ue)rblatt|fensterfl(ü|ue)gel)/i;
const HANDLE = /knob|handle|griff|klinke|knauf/i;

const SWING_MS = 700;

interface Leaf {
  name: string;
  node: TransformNode;
  handles: TransformNode[];
  parent: Node | null;
  /** The two vertical ends of the leaf as modelled, on the floor plan, at half its thickness. */
  ends: [Vector3, Vector3];
  thickness: number;
  /** End that carries the hinges, as far as the model tells. */
  hinge: 0 | 1;
  min: Vector3;
  max: Vector3;
  pivot?: TransformNode;
  /** Settings the pivot was built for. */
  pivotKey?: string;
  target?: number;
  swing?: Observer<Scene> | null;
}

const leavesOf = new WeakMap<Scene, Map<string, Leaf>>();

function points(node: TransformNode): Vector3[] {
  const meshes = node.getChildMeshes(false);
  const all = 'getVerticesData' in node ? [node as (typeof meshes)[number], ...meshes] : meshes;
  return all.flatMap((mesh) => {
    const data = mesh.getVerticesData(VertexBuffer.PositionKind);
    if (!data) return [];
    const world = mesh.computeWorldMatrix(true);
    const out: Vector3[] = [];
    for (let i = 0; i < data.length; i += 3) out.push(Vector3.TransformCoordinates(new Vector3(data[i], data[i + 1], data[i + 2]), world));
    return out;
  });
}

function extent(pts: Vector3[], x: number, z: number): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of pts) {
    const d = p.x * x + p.z * z;
    if (d < lo) lo = d;
    if (d > hi) hi = d;
  }
  return [lo, hi];
}

const flatDistance = (a: Vector3, b: Vector3) => Math.hypot(a.x - b.x, a.z - b.z);
const middle = (pts: Vector3[]) => pts.reduce((sum, p) => sum.addInPlace(p), new Vector3()).scaleInPlace(1 / pts.length);

function measure(node: TransformNode): Leaf | null {
  const pts = points(node);
  if (pts.length === 0) return null;
  // A leaf may be modelled at any angle: the direction in which it is thinnest is its normal
  let best = { width: Infinity, x: 1, z: 0 };
  for (let deg = 0; deg < 180; deg += 0.5) {
    const x = Math.cos((deg * Math.PI) / 180);
    const z = Math.sin((deg * Math.PI) / 180);
    const [lo, hi] = extent(pts, x, z);
    if (hi - lo < best.width - 1e-6) best = { width: hi - lo, x, z };
  }
  const [n0, n1] = extent(pts, best.x, best.z);
  const [a0, a1] = extent(pts, -best.z, best.x);
  const mid = (n0 + n1) / 2;
  const end = (a: number) => new Vector3(best.x * mid - best.z * a, 0, best.z * mid + best.x * a);
  return {
    name: node.name,
    node,
    handles: [],
    parent: node.parent,
    ends: [end(a0), end(a1)],
    thickness: n1 - n0,
    hinge: 0,
    min: pts.reduce((m, p) => Vector3.Minimize(m, p), pts[0]),
    max: pts.reduce((m, p) => Vector3.Maximize(m, p), pts[0]),
  };
}

function collect(scene: Scene): Map<string, Leaf> {
  const known = leavesOf.get(scene);
  if (known) return known;
  const found = new Map<string, Leaf>();
  // Parts with several materials are a node with one mesh per material below it
  const nodes = [...scene.transformNodes, ...scene.meshes].filter((n) => !/_primitive\d+$/.test(n.name));
  for (const node of nodes) {
    if (!LEAF.test(node.name) || HANDLE.test(node.name) || found.has(node.name)) continue;
    const leaf = measure(node);
    if (leaf) found.set(leaf.name, leaf);
  }
  const all = [...found.values()];
  const toHandle = new Map<Leaf, Vector3>();
  for (const node of nodes) {
    if (!HANDLE.test(node.name) || all.some((l) => node.isDescendantOf(l.node))) continue;
    const pts = points(node);
    if (pts.length === 0) continue;
    const at = middle(pts);
    // Handles of furniture are not next to a leaf
    const leaf = all.reduce<Leaf | null>((best, l) => (!best || distanceTo(l, at) < distanceTo(best, at) ? l : best), null);
    if (!leaf || distanceTo(leaf, at) > 0.15) continue;
    leaf.handles.push(node);
    toHandle.set(leaf, at);
  }
  for (const leaf of all) {
    // The hinges are opposite the handle. Without one, the leaf of a pair hangs on its outer end.
    const neighbor = all.find((l) => l !== leaf && l.parent === leaf.parent
      && l.min.y < leaf.max.y && leaf.min.y < l.max.y
      && Math.min(...leaf.ends.flatMap((a) => l.ends.map((b) => flatDistance(a, b)))) < 0.3);
    const inner = toHandle.get(leaf) ?? (neighbor && Vector3.Center(neighbor.ends[0], neighbor.ends[1]));
    if (inner) leaf.hinge = flatDistance(leaf.ends[0], inner) > flatDistance(leaf.ends[1], inner) ? 0 : 1;
  }
  leavesOf.set(scene, found);
  return found;
}

/** Distance from a point to the leaf as modelled, in meters. */
function distanceTo(leaf: Leaf, p: LightPosition): number {
  const off = (v: number, lo: number, hi: number) => Math.max(lo - v, 0, v - hi);
  return Math.hypot(off(p.x, leaf.min.x, leaf.max.x), off(p.y, leaf.min.y, leaf.max.y), off(p.z, leaf.min.z, leaf.max.z));
}

/** All door leaves and window sashes of the model, the closest to `p` first. */
export function listLeaves(scene: Scene, p: LightPosition): { name: string; distance: number }[] {
  return [...collect(scene).values()]
    .map((l) => ({ name: l.name, distance: distanceTo(l, p) }))
    .sort((a, b) => a.distance - b.distance);
}

/** Hang the leaf and its handles on their hinges. Only valid while the leaf stands as modelled. */
function hang(scene: Scene, leaf: Leaf, cfg: OpeningConfig): TransformNode {
  const key = `${!!cfg.swapHinge}|${!!cfg.reverse}`;
  if (leaf.pivot && leaf.pivotKey === key) return leaf.pivot;
  const parts = [leaf.node, ...leaf.handles];
  if (leaf.pivot) {
    leaf.pivot.rotation.y = 0;
    leaf.pivot.computeWorldMatrix(true);
    for (const part of parts) part.setParent(leaf.parent);
    leaf.pivot.dispose();
  }
  const from = cfg.swapHinge ? 1 - leaf.hinge : leaf.hinge;
  const hinge = leaf.ends[from];
  const along = leaf.ends[1 - from].subtract(hinge).normalize();
  // The hinges sit on the side the leaf turns to, so it swings out of its frame
  const s = cfg.reverse ? -1 : 1;
  const pivot = new TransformNode(`hinge_${leaf.name}`, scene);
  pivot.position.set(hinge.x + along.z * s * leaf.thickness / 2, 0, hinge.z - along.x * s * leaf.thickness / 2);
  pivot.computeWorldMatrix(true);
  for (const part of parts) part.setParent(pivot);
  leaf.pivot = pivot;
  leaf.pivotKey = key;
  leaf.target = 0;
  return pivot;
}

export interface SwingOptions {
  /** Swing instead of jumping there. */
  animate?: boolean;
  /** Called while the leaf moves, for views that draw few frames. */
  onMove?: () => void;
  /** Called once the leaf has reached its place. */
  onDone?: () => void;
}

/** Bring a leaf into its open or closed position. Does nothing if it is there already. */
export function setLeafOpen(scene: Scene, cfg: OpeningConfig, open: boolean, options: SwingOptions = {}): void {
  const leaf = collect(scene).get(cfg.leaf);
  if (!leaf) return;
  const pivot = hang(scene, leaf, cfg);
  const angle = (((cfg.angle ?? 90) * Math.PI) / 180) * (cfg.reverse ? -1 : 1);
  // The model shows one of the two positions; the angle leads to the other
  const target = open === !!cfg.modelOpen ? 0 : angle;
  if (leaf.target !== undefined && Math.abs(leaf.target - target) < 1e-4) return;
  leaf.target = target;
  if (leaf.swing) scene.onBeforeRenderObservable.remove(leaf.swing);
  leaf.swing = null;
  if (!options.animate) {
    pivot.rotation.y = target;
    options.onDone?.();
    return;
  }
  const start = pivot.rotation.y;
  const t0 = performance.now();
  options.onMove?.();
  leaf.swing = scene.onBeforeRenderObservable.add(() => {
    const t = Math.min(1, (performance.now() - t0) / SWING_MS);
    pivot.rotation.y = start + (target - start) * t * t * (3 - 2 * t);
    if (t < 1) { options.onMove?.(); return; }
    if (leaf.swing) scene.onBeforeRenderObservable.remove(leaf.swing);
    leaf.swing = null;
    options.onDone?.();
  });
}

/** Put a leaf back the way the model shows it. */
export function resetLeaf(scene: Scene, name: string): void {
  const leaf = leavesOf.get(scene)?.get(name);
  if (!leaf?.pivot) return;
  if (leaf.swing) scene.onBeforeRenderObservable.remove(leaf.swing);
  leaf.swing = null;
  leaf.pivot.rotation.y = 0;
  leaf.target = 0;
}

/** True or false for a contact sensor or cover with a known state, otherwise null. */
export function openState(state: string | undefined): boolean | null {
  if (state === 'on' || state === 'open' || state === 'opening') return true;
  if (state === 'off' || state === 'closed' || state === 'closing') return false;
  return null;
}
