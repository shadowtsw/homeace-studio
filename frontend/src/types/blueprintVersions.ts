import type { BlueprintRef, OwnVersionsView } from "@/services/blueprintsService";
import type { TargetHint, TargetRow } from "@/utils/blueprints/versionTargets";

/** The versions of one own blueprint, or why they could not be read. */
export type VersionsRead =
  | { status: "loading" }
  | { status: "ok"; view: OwnVersionsView }
  | { status: "error"; error: unknown };

/** The dialog "Für welche Automationen soll Version N gelten?" while moving on (E3 c). */
export type MoveDialog = {
  target: BlueprintRef;
  /** The newest version: where they move to. */
  number: number;
  /** Only these (the head of one automation); null: every one on an older version. */
  only: string[] | null;
  /**
   * Opened for one automation (its head, a check-up card), not from "Benutzt von": the dialog says
   * where several move at once.
   */
  isFromEntry: boolean;
  rows: TargetRow[] | null;
  changes: string[];
  changesFrom: number | undefined;
};

/**
 * "Wert eintragen …": the automation that moves once its values are saved (E3 c). `hints`: what
 * its row in the dialog said, so the head says what to fill in (0.17.3, Fund 83).
 */
export type FillingMove = {
  entityId: string;
  target: BlueprintRef;
  number: number;
  hints: TargetHint[];
};
