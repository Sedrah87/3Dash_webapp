import { Vector3, type AbstractMesh, type Material, type Scene, type TransformNode } from '@babylonjs/core';

/**
 * Garden, roof and car are model parts whose name (or a parent's name) starts with "Außen", "Outdoor",
 * "Auto" or "Car". They never change how the rooms are framed or lit by the lamps indoors.
 *
 * A tag in brackets says when a part shows: `[Sommer]`, `[Herbst]`, `[Winter]` (several with commas),
 * `[Schnee]` only while snow lies, `[Dach]` only with the roof switched on. A material named
 * `X [Sommer]` replaces the material `X` in that season. It only has to be used somewhere in the model.
 */
const OUTDOOR_NAME = /^(außen|outdoor|auto|car)(?![\p{L}])/iu;
/** Holds one face for every seasonal material, so that they are exported. Never shown. */
const SAMPLES = /^(außen materialmuster|outdoor materials)/i;

export type Season = 'summer' | 'autumn' | 'winter';

const TAGS: Record<string, Season | 'snow' | 'roof'> = {
  sommer: 'summer', summer: 'summer', herbst: 'autumn', autumn: 'autumn', winter: 'winter',
  schnee: 'snow', snow: 'snow', dach: 'roof', roof: 'roof',
};

export interface OutdoorView {
  season: Season;
  snow: boolean;
  roof: boolean;
  /** False hides everything outdoors. */
  visible: boolean;
}

export const MODEL_VIEW: OutdoorView = { season: 'winter', snow: false, roof: false, visible: true };

const clean = (name: string) => name.normalize('NFC');

export function isOutdoor(mesh: AbstractMesh): boolean {
  let node: { name: string; parent: unknown } | null = mesh;
  while (node) {
    if (OUTDOOR_NAME.test(clean(node.name))) return true;
    node = node.parent as { name: string; parent: unknown } | null;
  }
  return false;
}

function tagsOf(name: string): Set<Season | 'snow' | 'roof'> {
  const list = /\[([^\]]+)\]/.exec(clean(name))?.[1].split(',') ?? [];
  return new Set(list.map((t) => TAGS[t.trim().toLowerCase()]).filter(Boolean));
}

const allNodes = (scene: Scene): TransformNode[] => [...scene.transformNodes, ...scene.meshes];

export function seasonOf(date: Date): Season {
  const month = date.getMonth() + 1;
  if (month >= 4 && month <= 9) return 'summer';
  return month === 10 || month === 11 ? 'autumn' : 'winter';
}

/** Show the outdoor parts that fit the season, the snow and the roof switch. */
export function applyOutdoor(scene: Scene, view: OutdoorView): void {
  for (const node of allNodes(scene)) {
    const name = clean(node.name);
    // Parts with several materials have one mesh per material below them, named alike
    if (!OUTDOOR_NAME.test(name) || /_primitive\d+$/.test(name)) continue;
    const tags = tagsOf(name);
    const seasons = (['summer', 'autumn', 'winter'] as const).filter((s) => tags.has(s));
    const fits = !SAMPLES.test(name)
      && (seasons.length === 0 || seasons.includes(view.season))
      && (!tags.has('snow') || view.snow)
      && (!tags.has('roof') || view.roof);
    node.metadata = { ...node.metadata, outdoorHidden: !(fits && view.visible) };
    refresh(node);
  }

  const bySeason = new Map<string, Material>();
  for (const mat of scene.materials) {
    if (tagsOf(mat.name).has(view.season)) bySeason.set(clean(mat.name).replace(/\s*\[[^\]]*\]$/, ''), mat);
  }
  for (const mesh of scene.meshes) {
    if (!mesh.material || !isOutdoor(mesh) || tagsOf(mesh.material.name).size && !mesh.metadata?.modelMaterial) continue;
    const base: Material = mesh.metadata?.modelMaterial ?? mesh.material;
    mesh.metadata = { ...mesh.metadata, modelMaterial: base };
    mesh.material = bySeason.get(clean(base.name)) ?? base;
  }
}

/** A part shows only if neither the season nor its entity hides it. */
function refresh(node: TransformNode): void {
  node.setEnabled(!node.metadata?.outdoorHidden && !node.metadata?.partHidden);
}

/** Show or hide one part of the model, for example the car. Returns true if that changed something. */
export function setPartShown(scene: Scene, name: string, shown: boolean): boolean {
  const node = allNodes(scene).find((n) => clean(n.name) === clean(name));
  if (!node || !!node.metadata?.partHidden === !shown) return false;
  node.metadata = { ...node.metadata, partHidden: !shown };
  refresh(node);
  return true;
}

/** Whether the part shows in this state, or null while the state is not known. */
export function partShown(part: { states?: string; inverted?: boolean }, state: string | undefined): boolean | null {
  if (!state || state === 'unavailable' || state === 'unknown') return null;
  const wanted = (part.states || 'home, on').split(',').map((s) => s.trim().toLowerCase());
  return wanted.includes(state.toLowerCase()) !== !!part.inverted;
}

/** Parts of the model a device can show and hide, the closest to `p` first. */
export function listParts(scene: Scene, p: { x: number; y: number; z: number }): { name: string; distance: number }[] {
  const found = new Map<string, number>();
  const at = new Vector3(p.x, p.y, p.z);
  for (const mesh of scene.meshes) {
    if (mesh.getTotalVertices() === 0 || !mesh.isEnabled() && !mesh.metadata?.partHidden && !mesh.parent?.metadata?.partHidden) continue;
    const node = /_primitive\d+$/.test(mesh.name) && mesh.parent ? mesh.parent : mesh;
    // Only what came with the model: its root is named so by the glTF loader
    let root = node;
    while (root.parent) root = root.parent;
    if (root.name !== '__root__' || root === node) continue;
    mesh.computeWorldMatrix(true);
    const { minimumWorld: lo, maximumWorld: hi } = mesh.getBoundingInfo().boundingBox;
    const distance = Vector3.Distance(at, Vector3.Clamp(at, lo, hi));
    found.set(node.name, Math.min(distance, found.get(node.name) ?? Infinity));
  }
  return [...found].map(([name, distance]) => ({ name, distance })).sort((a, b) => a.distance - b.distance).slice(0, 60);
}
