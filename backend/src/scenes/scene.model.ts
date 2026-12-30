/**
 * What a scene sets for one device: HA's state plus attributes, as scenes.yaml keeps them. The
 * browser gets a password helper's with `HIDDEN_STATE_FIELD` in the place of `state`.
 */
export type SceneValue = Record<string, unknown> & { state?: unknown };

/** One device of a scene. */
export type SceneDevice = {
  entityId: string;
  /** Its name in HA (friendly_name), else the entity ID. */
  name: string;
  domain: string;
  /** What the scene sets; null for scenes HomeAce Studio cannot read (not in scenes.yaml). */
  values: SceneValue | null;
  /** What the device does right now, with its attributes (e.g. the colour modes a light has). */
  current: SceneDeviceNow | null;
  /** A text helper whose value stays hidden because HA does not know it any more. */
  isHelperGone?: true;
};

export type SceneDeviceNow =
  | { state: string; attributes: Record<string, unknown> }
  /** A password helper: its state sealed, to take it into the scene without seeing it. */
  | { hiddenState: string; attributes: Record<string, unknown> };

/** What a preview did not show: devices whose hidden value HomeAce cannot read since its restart. */
export type ScenePreview = { leftOut: string[] };

export type SceneView = {
  entityId: string;
  /** In scenes.yaml with an id, so HomeAce Studio can change it. */
  isEditable: boolean;
  devices: SceneDevice[];
  /** The unit HA shows temperatures in ("°C" or "°F"), for thermostats. */
  temperatureUnit: string;
};
