import type { HaEntityRegistryEntry, HaState } from "../../ha/ha.types";
import type { FlowStep, FlowStepOptions } from "../config-flow/ha-config-flows";

export type { FlowStep, FlowStepOptions } from "../config-flow/ha-config-flows";

export const GROUPS_REPOSITORY = Symbol("GROUPS_REPOSITORY");

/** A config entry of the integration `group`. */
export type GroupEntry = { entryId: string; title: string };

export type SetHiddenByOptions = { entityId: string; hiddenBy: "user" | null };

/** Group helpers in HA: its dialogs for config entries of the integration `group`, and what they touch. */
export interface GroupsRepository {
  /** Starts the dialog for a new group; HA answers with the menu of kinds. */
  startCreate(): Promise<FlowStep>;
  continueCreate(options: FlowStepOptions): Promise<FlowStep>;
  /** Closes a dialog for a new group; one HA has closed already counts as closed. */
  closeCreate(flowId: string): Promise<void>;
  /** Opens the options dialog of a group's config entry; its form holds what HA has stored. */
  openOptions(entryId: string): Promise<FlowStep>;
  submitOptions(options: FlowStepOptions): Promise<FlowStep>;
  closeOptions(flowId: string): Promise<void>;
  /** Deletes a config entry; HA removes its entity too. */
  deleteEntry(entryId: string): Promise<void>;
  /** The config entries of the integration `group`. */
  groupEntries(): Promise<GroupEntry[]>;
  registry(): Promise<HaEntityRegistryEntry[]>;
  states(): Promise<HaState[]>;
  setHiddenBy(options: SetHiddenByOptions): Promise<void>;
  /** HA's version, e.g. "2026.12.0". */
  haVersion(): Promise<string>;
}
