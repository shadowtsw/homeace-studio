/** What is dragged (`Drag.kind`); every drop place answers by it. */
export const DRAG_KIND = {
  /** An entry of the list (automation, script, scene, helper). */
  entry: "entry",
  /** A plain entity (light, sensor …) of the "Entitäten" list. */
  entity: "entity",
  /** A folder of the tree, sorted among its siblings. */
  folder: "folder",
  /** A place of an own blueprint (0.17): `in:<key>` or `fx:<path>`, onto a group of its recipe. */
  place: "place",
  /**
   * A device of the fill list (0.17-Fund 2), by its device ID: only a tile that takes devices
   * takes it. Every other drop place refuses it by name, so a device ID never reaches HA as an
   * entity ID.
   */
  device: "device",
  /**
   * An area of the fill list (0.17.3, Fund 59), by its area ID: only a tile of a target takes it.
   * Every other drop place refuses it by name, as a device.
   */
  area: "area",
  /**
   * A blueprint of the list (0.17-Fund 4), by its key: only a folder of the navigation takes it
   * (fill in, landing there). Every other drop place refuses it by name.
   */
  blueprint: "blueprint",
  /**
   * A block of a flow (0.17.0, Fund 14), by its place ("actions.0.then.1"): only the flow it comes
   * from takes it. Every other drop place refuses it by name.
   */
  block: "block",
} as const;
export type DragKind = (typeof DRAG_KIND)[keyof typeof DRAG_KIND];

/**
 * Kinds that only one sort of place takes, with the text key of the grey refusal everywhere else:
 * a drop place that is not that sort answers with it and never acts on the ID.
 */
const ONLY_ELSEWHERE: Partial<Record<DragKind, string>> = {
  [DRAG_KIND.device]: "drag.why.deviceOnlyTile",
  [DRAG_KIND.area]: "drag.why.areaOnlyTile",
  [DRAG_KIND.blueprint]: "drag.why.blueprintOnlyFolder",
  [DRAG_KIND.block]: "drag.why.blockOnlyFlow",
};

/** The refusal's text key for a kind this place does not take by nature; null for the others. */
export function refusalKeyOf(kind: DragKind): string | null {
  return ONLY_ELSEWHERE[kind] ?? null;
}
