/** Mirrors `OwnVersionRow` of `backend/src/blueprints/own/own-blueprints.model.ts`. */

export const OWN_VERSION_SOURCE = { outside: "outside" } as const;

/** One version as the tab "Versionen" lists it (E3 a). */
export type OwnVersionRow = {
  number: number;
  /** When it was saved, ISO 8601; with `isTimeUnknown` only the order, never shown. */
  at: string;
  /** The save line's words of that save; plain text. */
  note: string;
  user?: { id: string; name: string };
  /** `outside`: the state of a main file changed outside HomeAce, kept before the next save. */
  source?: typeof OWN_VERSION_SOURCE.outside;
  /**
   * Built from a file in HA or kept from a change outside HomeAce (0.17.3, Fund 119): when it was
   * saved is not known to this app, so it shows "Zeit unbekannt" instead of a time (`useOwnVersionTime`).
   */
  isTimeUnknown?: true;
  /** The file in HA that holds it: the main file for the newest, its frozen copy, or null. */
  path: string | null;
  users: string[];
};

/** Stands in where a version is asked for that the list does not have. */
export const BLANK_VERSION: OwnVersionRow = {
  number: 0,
  at: new Date(0).toISOString(),
  note: "",
  path: null,
  users: [],
};
