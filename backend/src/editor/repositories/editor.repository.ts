import type { Observable } from "rxjs";

import type { HaDevice, HaEntityRegistryEntry, HaState, HaTranslations } from "../../ha/ha.types";
import type { CatalogSources } from "../catalog.mapper";
import type { FlowKind } from "../editor.model";

export type LoadConfigOptions = {
  kind: FlowKind;
  entityId: string;
};

export type LoadStorageKeyOptions = {
  kind: FlowKind;
  entityId: string;
  config: Record<string, unknown>;
};

export type LoadStoredConfigOptions = {
  kind: FlowKind;
  key: string;
};

/** A flow in its file: the kind and the key it is stored under. */
export type StoredRef = LoadStoredConfigOptions;

export type SaveConfigOptions = {
  kind: FlowKind;
  key: string;
  config: Record<string, unknown>;
};

export type DeleteConfigOptions = {
  kind: FlowKind;
  key: string;
};

export type FillBlueprintOptions = {
  kind: FlowKind;
  /** The blueprint file below `blueprints/<domain>/`. */
  path: string;
  input: Record<string, unknown>;
};

export type ReloadFlowsOptions = {
  kind: FlowKind;
  /** Automations only: sets up just the one with this `id` and leaves every other one alone. */
  uniqueId?: string;
};

export type FindEntityIdOptions = {
  kind: FlowKind;
  key: string;
};

export type LoadCategoryIdOptions = {
  kind: FlowKind;
  entityId: string;
};

export interface EditorRepository {
  /** HA's descriptions and translations of triggers, conditions and actions in one language. */
  loadCatalogSources(language: string): Promise<CatalogSources>;
  /** The config of an automation or script as HA runs it. */
  loadConfig(options: LoadConfigOptions): Promise<Record<string, unknown>>;
  /**
   * A blueprint's body filled with these values, as HA does it for a flow it sets up
   * (`blueprint/substitute`). Only for a flow HA has not set up: `loadConfig` has it filled in.
   */
  fillBlueprint(options: FillBlueprintOptions): Promise<Record<string, unknown>>;
  /**
   * Lets HA load its automations or scripts from the files again (`<kind>.reload`): what was enabled
   * in the registry or changed in a file is only set up then. Runs of unchanged flows go on.
   */
  reloadFlows(options: ReloadFlowsOptions): Promise<void>;
  loadStates(): Promise<HaState[]>;
  /** The registry entries of these entities, by entity ID; null for those that have none. */
  loadRegistryEntries(entityIds: string[]): Promise<Record<string, HaEntityRegistryEntry | null>>;
  /**
   * The key the config file stores the flow under: the `id` of an automation, the object key of a
   * script. Null when there is none (e.g. a YAML automation without `id`).
   */
  loadStorageKey(options: LoadStorageKeyOptions): Promise<string | null>;
  /**
   * The flow as automations.yaml / scripts.yaml holds it; null when it lives elsewhere
   * (packages, other YAML files). Only those files can be written.
   */
  loadStoredConfig(options: LoadStoredConfigOptions): Promise<Record<string, unknown> | null>;
  /**
   * Writes the whole flow into its file (adds it when the key is new); HA validates and reloads.
   */
  saveConfig(options: SaveConfigOptions): Promise<void>;
  /** Removes the flow from its file; HA removes the entity. */
  deleteConfig(options: DeleteConfigOptions): Promise<void>;
  /**
   * Each flow this repository wrote into its file or removed from it, at once: HA's own sign (the
   * reload it calls) may come a moment later, and who keeps what a file holds must not serve the
   * old one meanwhile (`DisabledFlowFiles`).
   */
  readonly storedWritten$: Observable<StoredRef>;
  /** The entity of a flow by its storage key, or null while HA has not registered it yet. */
  findEntityId(options: FindEntityIdOptions): Promise<string | null>;
  /** The entity's category in the flow's own scope (automation / script), if any. */
  loadCategoryId(options: LoadCategoryIdOptions): Promise<string | null>;
  /** Every device HA has (device registry). */
  loadDevices(): Promise<HaDevice[]>;
  /** Every entity HA has registered, also those without a state (disabled ones). */
  loadEntityRegistry(): Promise<HaEntityRegistryEntry[]>;
  /** HA's words of device blocks of these integrations in one language, as HA's flat keys. */
  loadDeviceWords(options: LoadDeviceWordsOptions): Promise<HaTranslations>;
}

export type LoadDeviceWordsOptions = {
  language: string;
  /** Integrations, e.g. ["light", "mobile_app"]. */
  domains: string[];
};
