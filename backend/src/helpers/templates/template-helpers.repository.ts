import type { HaDevice, HaEntityRegistryEntry, HaTranslations } from "../../ha/ha.types";
import type { ConfigEntryOf, FlowStep, FlowStepOptions } from "../config-flow/ha-config-flows";

export const TEMPLATE_HELPERS_REPOSITORY = Symbol("TEMPLATE_HELPERS_REPOSITORY");

/** Template helpers in HA: its dialogs for config entries of the integration `template`. */
export interface TemplateHelpersRepository {
  /** Starts the dialog for a new template helper; HA answers with the menu of kinds. */
  startCreate(): Promise<FlowStep>;
  continueCreate(options: FlowStepOptions): Promise<FlowStep>;
  /** Closes a dialog for a new template helper; one HA has closed already counts as closed. */
  closeCreate(flowId: string): Promise<void>;
  /** Opens the options dialog of a template helper's config entry; its form holds what is stored. */
  openOptions(entryId: string): Promise<FlowStep>;
  submitOptions(options: FlowStepOptions): Promise<FlowStep>;
  closeOptions(flowId: string): Promise<void>;
  /** Deletes a config entry; HA removes its entity too. */
  deleteEntry(entryId: string): Promise<void>;
  /** The config entries of the integration `template`. */
  templateEntries(): Promise<ConfigEntryOf[]>;
  registry(): Promise<HaEntityRegistryEntry[]>;
  /** One entity's registry entry with the fields only `get` has (`original_device_class` …). */
  registryEntry(entityId: string): Promise<HaEntityRegistryEntry>;
  devices(): Promise<HaDevice[]>;
  /** HA's texts of one category for these integrations, in one language. */
  translations(options: TranslationsOptions): Promise<HaTranslations>;
}

export type TranslationsOptions = {
  language: string;
  /** "config" (the dialogs' words) or "entity_component" (device and state classes). */
  category: "config" | "entity_component";
  integrations: string[];
};
