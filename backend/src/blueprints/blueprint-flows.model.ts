import type { BlueprintDomain } from "../core/blueprints/import/blueprintFormat";
import type { ValueProblem } from "../core/blueprints/form/formModel";
import type { Raw } from "../core/blueprints/import/tree";
import type { VersionUser } from "../versions/versions.model";

/** A value that does not fit; the flow is made or saved anyway (core `buildForm`, probe8). */
export type ValueWarning = { key: string; problems: ValueProblem[] };

/**
 * What saving the values of a flow answers: the warnings, and the file they are on now with its
 * version of an own blueprint (null for any other file). A version saved in another tab meanwhile may
 * have moved the flow onto a frozen copy (0.17.3, Fund 81); the app then names the version.
 */
export type SavedValues = { warnings: ValueWarning[]; path: string; version: number | null };

export type CreateFromBlueprintOptions = {
  domain: BlueprintDomain;
  path: string;
  name: string;
  categoryPath?: string | null;
  /** "mdi:…"; null or missing: the default icon. */
  icon?: string | null;
  areaId?: string | null;
  labelIds?: string[];
  values: unknown;
  /** "Gleich einschalten"; false switches a new automation off right away. Scripts ignore it. */
  isOn?: boolean;
};

export type CreatedFromBlueprint = {
  entityId: string;
  warnings: ValueWarning[];
  /**
   * Icon, area and labels are set after HA made the flow; false when that failed. The flow is
   * there, its icon, area and labels can be set in the detail view.
   */
  isPlaced: boolean;
  /** "Gleich einschalten" was off, but HA did not switch the new automation off; it runs. */
  isLeftOn: boolean;
};

export type BlueprintValues = { domain: BlueprintDomain; path: string; values: Raw };

export type ChangeValuesOptions = {
  entityId: string;
  values: unknown;
  /**
   * The values the edits started from (what the page showed as HA's). When HA's differ, someone
   * changed them meanwhile and nothing is saved. Without it the save overwrites, as before 0.17.3.
   */
  base?: unknown;
  user?: VersionUser;
};
