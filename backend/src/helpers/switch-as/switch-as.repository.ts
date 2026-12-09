import type { HaEntityRegistryEntry } from "../../ha/ha.types";
import type { FlowStep, FlowStepOptions } from "../config-flow/ha-config-flows";

export const SWITCH_AS_REPOSITORY = Symbol("SWITCH_AS_REPOSITORY");

/** "Schalter als …" in HA: the dialog of the integration `switch_as_x` and what it touches. */
export interface SwitchAsRepository {
  /** Starts the dialog for a new entry; HA answers with its one form. */
  startCreate(): Promise<FlowStep>;
  continueCreate(options: FlowStepOptions): Promise<FlowStep>;
  /** Closes the dialog; one HA has closed already counts as closed. */
  closeCreate(flowId: string): Promise<void>;
  /** Deletes a config entry; HA removes its entity and shows the switch again. */
  deleteEntry(entryId: string): Promise<void>;
  /** The IDs of the config entries of the integration `switch_as_x`. */
  entryIds(): Promise<string[]>;
  registry(): Promise<HaEntityRegistryEntry[]>;
}
