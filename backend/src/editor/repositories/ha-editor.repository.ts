import { Injectable } from "@nestjs/common";
import { Subject } from "rxjs";

import { HaConnectionService } from "../../ha/ha-connection.service";
import { HaRestService } from "../../ha/ha-rest.service";
import { HA_COMMAND, HA_FLOW_ANSWER_MAX_BYTES, HA_REST_PATH } from "../../ha/ha.constants";
import type { HaDevice, HaEntityRegistryEntry, HaState, HaTranslations } from "../../ha/ha.types";
import type { CatalogSources, HaPlatformDescription, HaServices } from "../catalog.mapper";
import { FLOW_KIND, type FlowKind } from "../editor.model";
import type {
  EditorRepository,
  LoadConfigOptions,
  LoadStorageKeyOptions,
  LoadStoredConfigOptions,
  SaveConfigOptions,
  DeleteConfigOptions,
  FillBlueprintOptions,
  FindEntityIdOptions,
  LoadCategoryIdOptions,
  LoadDeviceWordsOptions,
  ReloadFlowsOptions,
  StoredRef,
} from "./editor.repository";

const TRANSLATION_CATEGORY = {
  triggers: "triggers",
  conditions: "conditions",
  services: "services",
  selectors: "selector",
  /** The words of domains and device classes, those for states and attributes among them. */
  components: "entity_component",
  /** The words of integrations for their own entities. */
  entities: "entity",
  /** What device triggers, conditions and actions are called ("{entity_name} turned on"). */
  deviceBlocks: "device_automation",
} as const;

const CONFIG_COMMAND: Record<FlowKind, string> = {
  [FLOW_KIND.automation]: HA_COMMAND.automationConfig,
  [FLOW_KIND.script]: HA_COMMAND.scriptConfig,
};

const REST_PATH: Record<FlowKind, string> = {
  [FLOW_KIND.automation]: HA_REST_PATH.automationConfig,
  [FLOW_KIND.script]: HA_REST_PATH.scriptConfig,
};

/** `automation.reload` / `script.reload`. */
const FLOW_RELOAD_SERVICE = "reload";

@Injectable()
export class HaEditorRepository implements EditorRepository {
  readonly storedWritten$ = new Subject<StoredRef>();

  constructor(
    private readonly ha: HaConnectionService,
    private readonly rest: HaRestService,
  ) {}

  async loadCatalogSources(language: string): Promise<CatalogSources> {
    const [triggers, conditions, services, translations, haVersion] = await Promise.all([
      this.ha.snapshot<Record<string, HaPlatformDescription>>({
        type: HA_COMMAND.triggerPlatformsSubscribe,
      }),
      this.ha.snapshot<Record<string, HaPlatformDescription>>({
        type: HA_COMMAND.conditionPlatformsSubscribe,
      }),
      this.ha.call<HaServices>({ type: HA_COMMAND.getServices }),
      this.loadAllTranslations(language),
      this.loadHaVersion(),
    ]);

    return { triggers, conditions, services, translations, ...(haVersion ? { haVersion } : {}) };
  }

  /** HA's version ("2026.12.0"); undefined when HA does not say, the catalog works without it. */
  private async loadHaVersion(): Promise<string | undefined> {
    try {
      const config = await this.ha.call<{ version?: unknown }>({ type: HA_COMMAND.getConfig });
      return typeof config.version === "string" ? config.version : undefined;
    } catch {
      return undefined;
    }
  }

  async loadConfig({ kind, entityId }: LoadConfigOptions): Promise<Record<string, unknown>> {
    const result = await this.ha.call<{ config: Record<string, unknown> }>({
      type: CONFIG_COMMAND[kind],
      payload: {
        entity_id: entityId,
      },
      maxAnswerBytes: HA_FLOW_ANSWER_MAX_BYTES,
    });

    return result.config;
  }

  async fillBlueprint({
    kind,
    path,
    input,
  }: FillBlueprintOptions): Promise<Record<string, unknown>> {
    const answer = await this.ha.call<{ substituted_config: Record<string, unknown> }>({
      type: HA_COMMAND.blueprintSubstitute,
      payload: { domain: kind, path, input },
      maxAnswerBytes: HA_FLOW_ANSWER_MAX_BYTES,
    });

    return answer.substituted_config;
  }

  async reloadFlows({ kind, uniqueId }: ReloadFlowsOptions): Promise<void> {
    await this.ha.call({
      type: HA_COMMAND.callService,
      payload: {
        domain: kind,
        service: FLOW_RELOAD_SERVICE,
        ...(uniqueId ? { service_data: { id: uniqueId } } : {}),
      },
    });
  }

  loadStates(): Promise<HaState[]> {
    return this.ha.call<HaState[]>({ type: HA_COMMAND.getStates });
  }

  async loadRegistryEntries(
    entityIds: string[],
  ): Promise<Record<string, HaEntityRegistryEntry | null>> {
    if (entityIds.length === 0) return {};

    return this.ha.call<Record<string, HaEntityRegistryEntry | null>>({
      type: HA_COMMAND.entityRegistryGetEntries,
      payload: {
        entity_ids: entityIds,
      },
    });
  }

  async loadStorageKey({ kind, entityId, config }: LoadStorageKeyOptions): Promise<string | null> {
    if (kind === FLOW_KIND.automation) {
      return typeof config.id === "string" && config.id !== "" ? config.id : null;
    }

    // A script's unique ID is its key in scripts.yaml.
    try {
      const registration = await this.ha.call<HaEntityRegistryEntry>({
        type: HA_COMMAND.entityRegistryGet,
        payload: {
          entity_id: entityId,
        },
      });
      return registration.unique_id || null;
    } catch {
      return null;
    }
  }

  loadStoredConfig({
    kind,
    key,
  }: LoadStoredConfigOptions): Promise<Record<string, unknown> | null> {
    return this.rest.get<Record<string, unknown>>(REST_PATH[kind] + encodeURIComponent(key), {
      maxAnswerBytes: HA_FLOW_ANSWER_MAX_BYTES,
    });
  }

  async saveConfig({ kind, key, config }: SaveConfigOptions): Promise<void> {
    try {
      await this.rest.post({ path: REST_PATH[kind] + encodeURIComponent(key), body: config });
    } finally {
      // Also after an error: a request that ran into the time limit may have been written
      this.storedWritten$.next({ kind, key });
    }
  }

  async deleteConfig({ kind, key }: DeleteConfigOptions): Promise<void> {
    try {
      await this.rest.delete(REST_PATH[kind] + encodeURIComponent(key));
    } finally {
      this.storedWritten$.next({ kind, key });
    }
  }

  async findEntityId({ kind, key }: FindEntityIdOptions): Promise<string | null> {
    const entries = await this.ha.call<HaEntityRegistryEntry[]>({
      type: HA_COMMAND.entityRegistryList,
    });
    // Automations and scripts are their own platform; the storage key is the unique_id.
    const match = entries.find((entry) => entry.platform === kind && entry.unique_id === key);

    return match?.entity_id ?? null;
  }

  async loadCategoryId({ kind, entityId }: LoadCategoryIdOptions): Promise<string | null> {
    try {
      const entry = await this.ha.call<HaEntityRegistryEntry>({
        type: HA_COMMAND.entityRegistryGet,
        payload: {
          entity_id: entityId,
        },
      });
      return entry.categories[kind] ?? null;
    } catch {
      return null;
    }
  }

  loadDevices(): Promise<HaDevice[]> {
    return this.ha.call<HaDevice[]>({ type: HA_COMMAND.deviceRegistryList });
  }

  loadEntityRegistry(): Promise<HaEntityRegistryEntry[]> {
    return this.ha.call<HaEntityRegistryEntry[]>({ type: HA_COMMAND.entityRegistryList });
  }

  async loadDeviceWords({ language, domains }: LoadDeviceWordsOptions): Promise<HaTranslations> {
    // Without integrations HA would answer with the words of all of them.
    if (domains.length === 0) return {};

    const result = await this.ha.call<{ resources: HaTranslations }>({
      type: HA_COMMAND.getTranslations,
      payload: {
        language,
        category: TRANSLATION_CATEGORY.deviceBlocks,
        integration: domains,
      },
    });

    return result.resources;
  }

  private async loadAllTranslations(language: string): Promise<CatalogSources["translations"]> {
    const [triggers, conditions, services, selectors, components, integrations] = await Promise.all(
      [
        this.loadTranslations({ language, category: TRANSLATION_CATEGORY.triggers }),
        this.loadTranslations({ language, category: TRANSLATION_CATEGORY.conditions }),
        this.loadTranslations({ language, category: TRANSLATION_CATEGORY.services }),
        this.loadTranslations({ language, category: TRANSLATION_CATEGORY.selectors }),
        this.loadTranslations({ language, category: TRANSLATION_CATEGORY.components }),
        this.loadTranslations({ language, category: TRANSLATION_CATEGORY.entities }),
      ],
    );
    const entities = { ...components, ...integrations };

    return { triggers, conditions, services, selectors, entities };
  }

  private async loadTranslations({
    language,
    category,
  }: {
    language: string;
    category: string;
  }): Promise<HaTranslations> {
    const result = await this.ha.call<{ resources: HaTranslations }>({
      type: HA_COMMAND.getTranslations,
      payload: {
        language,
        category,
      },
    });

    return result.resources;
  }
}
