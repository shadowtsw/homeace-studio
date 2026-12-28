import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
} from "@nestjs/common";

import { CATEGORY_SCOPE } from "../categories/categories.constants";
import { apiError } from "../common/api/api-response";
import { HaList } from "../common/api/ha-list";
import { EntityIdPipe } from "../common/pipes/entity-id.pipe";
import { entityIdsIn } from "../common/utils/entity-ids";
import { ENTITY_ID } from "../core/entityId";
import { isRecord } from "../common/utils/record";
import { MESSAGE_ID } from "../messages/message-ids";
import { HaConnectionService } from "../ha/ha-connection.service";
import { HA_COMMAND } from "../ha/ha.constants";
import { RecentRenames } from "../ha/recent-renames";
import { RestartProofStates } from "../ha/restart-proof-states";
import type {
  HaArea,
  HaCategory,
  HaDevice,
  HaEntitiesEvent,
  HaFloor,
  HaLabel,
  HaLovelaceResource,
  HaTag,
} from "../ha/ha.types";
import { toEntityOptions, type EntityOption } from "./entity-options";
import {
  EVENT_HISTORY_DAYS,
  EVENT_PREFIX,
  eventValueHistory,
  type EventValueHistory,
} from "./event-values";
import { iconResourceUrls } from "./icon-resources";
import type { Area, Floor, Label, Tag } from "./lookups.model";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Entities of one block are much alike, so the attributes of a few say what there is to choose. */
const MAX_ATTRIBUTE_ENTITIES = 20;

const byName = (first: { name: string }, second: { name: string }): number =>
  first.name.localeCompare(second.name, undefined, { sensitivity: "base" });

/**
 * HA's areas, floors, labels and entities, for the pickers in the detail view and the flow editor. Read-only and a plain mapping, so the
 * controller talks to the HA connection directly instead of going through a service.
 */
@Controller()
export class LookupsController {
  private readonly states: RestartProofStates;

  /** @param renames - Shared with the list of entries; without it (tests) no rename is known. */
  constructor(
    private readonly ha: HaConnectionService,
    private readonly renames: RecentRenames = new RecentRenames(ha),
  ) {
    this.states = new RestartProofStates(ha, { withRegistered: true });
  }

  @Get("areas")
  async areas(): Promise<Area[]> {
    const areas = await this.ha.call<HaArea[]>({ type: HA_COMMAND.areaRegistryList });
    const mapped = areas.map((area) => ({
      areaId: area.area_id,
      name: area.name,
      icon: area.icon,
    }));

    return mapped.sort(byName);
  }

  /**
   * Every entity HA has right now, with device, area, labels and its folder: for the flow editor's
   * picker and the entities in the list. `?withDisabled=true` adds the disabled ones (no state), for
   * the list only.
   */
  @Get("entities")
  async entities(@Query("withDisabled") withDisabled?: string): Promise<HaList<EntityOption>> {
    const [{ states, registry, isHaStarting }, devices, areas, labels, entityCategories] =
      await Promise.all([
        this.states.read(),
        this.ha.call<HaDevice[]>({ type: HA_COMMAND.deviceRegistryList }),
        this.ha.call<HaArea[]>({ type: HA_COMMAND.areaRegistryList }),
        this.ha.call<HaLabel[]>({ type: HA_COMMAND.labelRegistryList }),
        this.ha.call<HaCategory[]>({
          type: HA_COMMAND.categoryRegistryList,
          payload: {
            scope: CATEGORY_SCOPE.entities,
          },
        }),
      ]);

    const items = toEntityOptions({
      states,
      registry,
      devices,
      areas,
      labels,
      entityCategories,
      withDisabled: withDisabled === "true",
    });
    return new HaList({
      items,
      isHaStarting,
      renamed: this.renames.among({ registry, states }),
    });
  }

  /**
   * The names of the attributes these entities have right now (`?ids=light.a,light.b`), for choosing
   * one in the flow editor. Entities HA does not have are left out.
   */
  @Get("entities/attributes")
  async attributes(@Query("ids") ids?: string): Promise<Record<string, string[]>> {
    const entityIds = entityIdsIn(ids).slice(0, MAX_ATTRIBUTE_ENTITIES);

    // Without an ID HA would answer with every entity it has
    if (entityIds.length === 0) return {};

    const { a: entities = {} } = await this.ha.snapshot<HaEntitiesEvent>({
      type: HA_COMMAND.subscribeEntities,
      payload: {
        entity_ids: entityIds,
      },
    });
    const names = Object.entries(entities).map(([entityId, { a: attributes = {} }]) => [
      entityId,
      Object.keys(attributes),
    ]);

    return Object.fromEntries(names) as Record<string, string[]>;
  }

  /**
   * What an event entity sent in the last {@link EVENT_HISTORY_DAYS} days, by kind of event: which
   * values each kind brought (a remote's `button`: up, down …; 0.17.0, Fund 18). Read only, from
   * HA's history; at most {@link EVENT_HISTORY_MAX} events, values cut by the same rules as
   * everywhere. 400 for anything that is no event entity ID, 404 when HA does not have it.
   */
  @Get("entities/:entityId/event-values")
  async eventValues(@Param("entityId", EntityIdPipe) entityId: string): Promise<EventValueHistory> {
    if (!ENTITY_ID.test(entityId) || !entityId.startsWith(EVENT_PREFIX)) {
      throw new BadRequestException(
        apiError({
          message: MESSAGE_ID.validationFailed,
          details: { fields: [{ field: "entityId", message: MESSAGE_ID.validationFailed }] },
        }),
      );
    }

    // Asks for this one entity only; HA answers without it when it has none
    const { a: entities = {} } = await this.ha.snapshot<HaEntitiesEvent>({
      type: HA_COMMAND.subscribeEntities,
      payload: { entity_ids: [entityId] },
    });
    if (!Object.hasOwn(entities, entityId)) {
      throw new NotFoundException(
        apiError({ message: MESSAGE_ID.entityNotFound, details: { params: { entityId } } }),
      );
    }

    const end = Date.now();
    const history = await this.ha.call<Record<string, unknown>>({
      type: HA_COMMAND.historyDuringPeriod,
      payload: {
        start_time: new Date(end - EVENT_HISTORY_DAYS * DAY_MS).toISOString(),
        end_time: new Date(end).toISOString(),
        entity_ids: [entityId],
        include_start_time_state: false,
        minimal_response: false,
        no_attributes: false,
        significant_changes_only: false,
      },
    });

    return eventValueHistory({ entityId, rows: isRecord(history) ? history[entityId] : [] });
  }

  /** Floors in HA's order (by level, then name), for flows that target a floor. */
  @Get("floors")
  async floors(): Promise<Floor[]> {
    const floors = await this.ha.call<HaFloor[]>({ type: HA_COMMAND.floorRegistryList });
    const level = (floor: HaFloor): number => floor.level ?? Number.MAX_SAFE_INTEGER;
    const sorted = [...floors].sort(
      (first, second) => level(first) - level(second) || byName(first, second),
    );

    return sorted.map((floor) => ({
      floorId: floor.floor_id,
      name: floor.name,
      icon: floor.icon,
    }));
  }

  /**
   * Dashboard resources that look like icon packs, for the frontend to load when HA has not yet
   * (see icon-resources.ts). Without dashboards set up HA refuses the command: then there are none.
   */
  @Get("icon-packs/resources")
  async iconPackResources(): Promise<string[]> {
    try {
      const resources = await this.ha.call<HaLovelaceResource[]>({
        type: HA_COMMAND.lovelaceResources,
      });
      return iconResourceUrls(resources);
    } catch {
      return [];
    }
  }

  @Get("labels")
  async labels(): Promise<Label[]> {
    const labels = await this.ha.call<HaLabel[]>({ type: HA_COMMAND.labelRegistryList });
    const mapped = labels.map((label) => ({
      labelId: label.label_id,
      name: label.name,
      icon: label.icon,
      color: label.color,
    }));

    return mapped.sort(byName);
  }

  /** HA's tags by name, for triggers that wait for one. Without its integration "tag" there are none. */
  @Get("tags")
  async tags(): Promise<Tag[]> {
    try {
      const tags = await this.ha.call<HaTag[]>({ type: HA_COMMAND.tagList });
      const named = tags.map(({ id, name }) => ({ tagId: id, name: name ?? id }));

      return named.sort(byName);
    } catch {
      return [];
    }
  }
}
