/**
 * Mirrors `VersionMark` of `backend/src/blueprints/own/own-version-marks.ts`: the version of an own
 * blueprint a file holds (E3 b), the newest or the frozen one of a copy.
 */
export type VersionMark = {
  number: number;
  /** The newest version of that blueprint. */
  latest: number;
  /** Its main file; a copy names the file it was frozen from. */
  mainPath: string;
  /** The blueprint's name in its newest version. */
  name: string;
  /**
   * A frozen copy another app froze (Fund 118): no history of this app holds it, so nothing here
   * moves an automation on from it ("Auf Version N umstellen" is not offered); its number is that
   * app's.
   */
  isForeign?: boolean;
};

/**
 * Someone on an older version of an own blueprint, with the version they run on; `isForeign` on a
 * copy another app froze (Fund 118).
 */
export type OlderUser = { entityId: string; number: number; isForeign?: boolean };

/** A frozen copy another app froze (Fund 118): its version there and its file. */
export type ForeignCopy = { number: number; path: string };

/**
 * Part of `OwnVersionsView`: the frozen copies of the blueprint in HA that its history here does not
 * hold (another app's, oldest first). The tab "Versionen" names them, read only.
 */
export type ForeignCopies = { foreignCopies?: ForeignCopy[] };
