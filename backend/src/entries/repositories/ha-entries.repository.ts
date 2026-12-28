import { Injectable } from "@nestjs/common";

import { CATEGORY_SCOPES, type CategoryScope } from "../../categories/categories.constants";
import { HaList } from "../../common/api/ha-list";
import { HaConnectionService } from "../../ha/ha-connection.service";
import { HaCommandError } from "../../ha/ha-command.error";
import { HA_COMMAND, HA_CONFIG_ENTRY_TYPE, HA_ERROR_CODE } from "../../ha/ha.constants";
import type {
  HaArea,
  HaCategory,
  HaConfigEntry,
  HaEntityRegistryEntry,
  HaLabel,
} from "../../ha/ha.types";
import { RecentRenames } from "../../ha/recent-renames";
import { RestartProofStates } from "../../ha/restart-proof-states";
import { mapToEntries } from "../entry.mapper";
import type { Entry, EntryDetails } from "../entry.model";
import { hasOwnName } from "../names/name-in-file";
import { userFlag } from "../registry-changes";
import type {
  CallServiceOptions,
  EntryNames,
  EntryRepository,
  UpdateEntryOptions,
} from "./entry.repository";
import { SWITCH_AS_INTEGRATION } from "../../helpers/switch-as/switch-as-kinds";
import { TEMPLATE_INTEGRATION } from "../../helpers/templates/template-kinds";

/** The integration of group helpers. */
const GROUP_DOMAIN = "group";

/** Reads entries straight from HA on every call; a cache follows once live updates exist. */
@Injectable()
export class HaEntriesRepository implements EntryRepository {
  private readonly states: RestartProofStates;

  /** @param renames - Shared with the entity list; without it (tests) no rename is known. */
  constructor(
    private readonly ha: HaConnectionService,
    private readonly renames: RecentRenames = new RecentRenames(ha),
  ) {
    this.states = new RestartProofStates(ha);
  }

  async findAll(): Promise<Entry[]> {
    return (await this.findList()).items;
  }

  async findList(): Promise<HaList<Entry>> {
    const helperFilter = { type_filter: [HA_CONFIG_ENTRY_TYPE.helper] };

    const [
      { registry, states, isHaStarting },
      helperConfigEntries,
      categoriesByScope,
      labels,
      areas,
    ] = await Promise.all([
      this.states.read(),
      this.ha.call<HaConfigEntry[]>({ type: HA_COMMAND.configEntriesGet, payload: helperFilter }),
      this.loadCategoriesByScope(),
      this.ha.call<HaLabel[]>({ type: HA_COMMAND.labelRegistryList }),
      this.ha.call<HaArea[]>({ type: HA_COMMAND.areaRegistryList }),
    ]);

    const helperConfigEntryIds = new Set(helperConfigEntries.map((entry) => entry.entry_id));
    const groupConfigEntryIds = new Set(
      helperConfigEntries
        .filter((entry) => entry.domain === GROUP_DOMAIN)
        .map((entry) => entry.entry_id),
    );
    const switchAsConfigEntryIds = new Set(
      helperConfigEntries
        .filter((entry) => entry.domain === SWITCH_AS_INTEGRATION)
        .map((entry) => entry.entry_id),
    );
    const templateConfigEntryIds = new Set(
      helperConfigEntries
        .filter((entry) => entry.domain === TEMPLATE_INTEGRATION)
        .map((entry) => entry.entry_id),
    );

    const items = mapToEntries({
      registryEntries: registry,
      states,
      helperConfigEntryIds,
      groupConfigEntryIds,
      switchAsConfigEntryIds,
      templateConfigEntryIds,
      categoriesByScope,
      labels,
      areas,
    });
    return new HaList({
      items,
      isHaStarting,
      renamed: this.renames.among({ registry, states }),
    });
  }

  async findOne(entityId: string): Promise<Entry | null> {
    const entries = await this.findAll();

    return entries.find((entry) => entry.entityId === entityId) ?? null;
  }

  async update({ entityId, changes }: UpdateEntryOptions): Promise<void> {
    const aliases = await this.aliasesToSave({ entityId, aliases: changes.aliases });

    // Only fields that are set go to HA; undefined means "leave as it is".
    const fields = {
      name: changes.name,
      icon: changes.icon,
      area_id: changes.areaId,
      labels: changes.labelIds,
      aliases,
      hidden_by: userFlag(changes.isHidden),
      disabled_by: userFlag(changes.isDisabled),
    };
    const definedFields = Object.entries(fields).filter(([, value]) => value !== undefined);

    await this.ha.call({
      type: HA_COMMAND.entityRegistryUpdate,
      payload: {
        entity_id: entityId,
        ...Object.fromEntries(definedFields),
      },
    });
  }

  async hasArea(areaId: string): Promise<boolean> {
    const areas = await this.ha.call<HaArea[]>({ type: HA_COMMAND.areaRegistryList });

    return areas.some((area) => area.area_id === areaId);
  }

  async findDetails(entityId: string): Promise<EntryDetails | null> {
    const entry = await this.findRegistered(entityId);
    if (!entry) return null;

    return {
      aliases: (entry.aliases ?? []).filter((alias): alias is string => typeof alias === "string"),
    };
  }

  async findNames(entityId: string): Promise<EntryNames> {
    const entry = await this.findRegistered(entityId);
    return {
      ownName: hasOwnName(entry?.name) ? entry.name : null,
      loadedName: hasOwnName(entry?.original_name) ? entry.original_name : null,
    };
  }

  /** One entry of HA's registry as it is now; null when HA has none for the entity. */
  private async findRegistered(entityId: string): Promise<HaEntityRegistryEntry | null> {
    try {
      return await this.ha.call<HaEntityRegistryEntry>({
        type: HA_COMMAND.entityRegistryGet,
        payload: { entity_id: entityId },
      });
    } catch (error) {
      if (error instanceof HaCommandError && error.code === HA_ERROR_CODE.notFound) return null;
      throw error;
    }
  }

  /**
   * The aliases to send, or undefined to leave them. HA's null in the aliases means "the name
   * itself"; it must survive our list of names, so HA is asked first (only when aliases change).
   */
  private async aliasesToSave({
    entityId,
    aliases,
  }: {
    entityId: string;
    aliases: string[] | undefined;
  }): Promise<(string | null)[] | undefined> {
    if (aliases === undefined) return undefined;

    const placeholders = await this.namePlaceholders(entityId);
    return [...placeholders, ...aliases];
  }

  private async namePlaceholders(entityId: string): Promise<null[]> {
    const entry = await this.ha.call<HaEntityRegistryEntry>({
      type: HA_COMMAND.entityRegistryGet,
      payload: {
        entity_id: entityId,
      },
    });

    return (entry.aliases ?? []).some((alias) => alias === null) ? [null] : [];
  }

  async callService({ domain, service, entityId }: CallServiceOptions): Promise<void> {
    await this.ha.call({
      type: HA_COMMAND.callService,
      payload: {
        domain,
        service,
        target: { entity_id: entityId },
      },
    });
  }

  private async loadCategoriesByScope(): Promise<Record<CategoryScope, HaCategory[]>> {
    const categoryLists = await Promise.all(
      CATEGORY_SCOPES.map((scope) =>
        this.ha.call<HaCategory[]>({ type: HA_COMMAND.categoryRegistryList, payload: { scope } }),
      ),
    );
    const pairs = CATEGORY_SCOPES.map((scope, index) => [scope, categoryLists[index]]);

    return Object.fromEntries(pairs) as Record<CategoryScope, HaCategory[]>;
  }
}
