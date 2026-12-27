import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";

import { apiError } from "../common/api/api-response";
import { requireNewNamesPlain } from "../common/pipes/is-plain-name";
import type { FlowSetUpResult } from "../editor/editor.model";
import { FlowSetUp } from "../editor/flow-set-up";
import { applyExtras } from "../entries/entry-extras";
import type { EntryChanges } from "../entries/entry.model";
import {
  hasChanges,
  normalizeChanges,
  refused,
  userFlag,
  withoutAreaRule,
} from "../entries/registry-changes";
import { createDeviceContext } from "../ha/device-context";
import { HaCommandError } from "../ha/ha-command.error";
import { HaConnectionService } from "../ha/ha-connection.service";
import { HA_COMMAND, HA_ERROR_CODE } from "../ha/ha.constants";
import type {
  HaArea,
  HaDevice,
  HaEntitiesEvent,
  HaEntityRegistryEntry,
  HaEntityRegistryUpdateResult,
  HaState,
} from "../ha/ha.types";
import { requireLabelsFit } from "../labels/max-labels";
import { requireKnownLabels } from "../labels/require-labels";
import { MESSAGE_ID, type MessageId } from "../messages/message-ids";
import { OVERLAY_REPOSITORY } from "../overlay/overlay.constants";
import type { OverlayRepository } from "../overlay/repositories/overlay.repository";
import { afterEnable, wasEnabled, withFlowSetUps } from "./entity-enabling";
import {
  deviceClassChoices,
  domainOf,
  flagBy,
  hasOwnName,
  isPrecision,
  isUnitDomain,
  mergeDisplayOptions,
  toEntityProperties,
  type EntityProperties,
} from "./entity-properties";

/** Changes to one entity: what entries can change, plus "Show as". */
export type EntityChanges = EntryChanges & {
  /** null goes back to the integration's. */
  deviceClass?: string | null;
};

export type EntityDisplayChanges = {
  unit?: string | null;
  precision?: number | null;
};

export type EntityExtras = { isFavorite?: boolean; note?: string | null };

export type BulkEntityChanges = {
  areaId?: string | null;
  useDeviceArea?: boolean;
  addLabelIds?: string[];
  removeLabelIds?: string[];
  icon?: string | null;
  isHidden?: boolean;
  isDisabled?: boolean;
  deviceClass?: string | null;
  isFavorite?: boolean;
  note?: string | null;
};

/** What happened to one entity of several; the next one is tried either way. */
export type BulkEntityResult = {
  entityId: string;
  isOk: boolean;
  /** Set when it did not work, or worked differently (the device's area). */
  message?: MessageId;
  params?: Record<string, string | number>;
  /** An automation or script was enabled: what HA's reload for it came to. */
  flowSetUp?: FlowSetUpResult;
};

/** After enabling: when it is there. */
export type EntityUpdateResult = {
  properties: EntityProperties;
  /** Seconds until the integration has loaded it again (HA 2025.8 waits about 30 s). */
  reloadDelay: number | null;
  /** HA has to restart (or reload the YAML) before it is there. */
  requiresRestart: boolean;
  /** An automation or script was enabled: what HA's reload for it came to (`FlowSetUp`). */
  flowSetUp: FlowSetUpResult | null;
};

export type DeviceAreaResult = {
  deviceId: string;
  deviceName: string | null;
  /** Entities of the device that follow its area (no area of their own). */
  followingEntityIds: string[];
};

/** The device name, area and siblings of one entity, read once per call. */
type DeviceInfo = {
  device: HaDevice | undefined;
  deviceName: string | null;
  deviceAreaId: string | null;
  followingEntityIds: string[];
};

/**
 * Properties of plain entities (lights, sensors …) in HA's entity registry, the area of their device,
 * and favorite and note in HomeAce Studio's own data (docs/api.md, "Entities").
 *
 * Defence in depth: the request DTOs allow only known fields and fixed patterns; this service checks
 * each value against what HA offers for this entity; the registry field `options` (it can hold the
 * code of a lock or an alarm panel) is read only inside this service and never returned or logged.
 */
@Injectable()
export class EntitiesService {
  constructor(
    private readonly ha: HaConnectionService,
    @Inject(OVERLAY_REPOSITORY) private readonly overlay: OverlayRepository,
    private readonly flowSetUp: FlowSetUp,
  ) {}

  /**
   * Everything the detail view shows. Without a registry entry only favorite, note and state.
   *
   * @throws NotFoundException `ENTITY_NOT_FOUND` when HA has neither a state nor a registry entry.
   */
  async properties(entityId: string): Promise<EntityProperties> {
    const [entry, state] = await Promise.all([this.findEntry(entityId), this.findState(entityId)]);
    if (!entry && !state) throw notFound(entityId);

    const [deviceInfo, overlay] = await Promise.all([this.deviceInfo(entry), this.overlay.read()]);
    const properties = toEntityProperties({
      entityId,
      entry,
      state,
      ...deviceInfo,
      deviceEntityCount: deviceInfo.followingEntityIds.length,
      isFavorite: overlay.favorites.includes(entityId),
      note: overlay.notes[entityId] ?? null,
    });

    return {
      ...properties,
      display: {
        ...properties.display,
        unitChoices: entry ? await this.unitChoices({ entityId, entry, state }) : [],
      },
    };
  }

  /**
   * Name, icon, area, labels, aliases, hidden, disabled and "Show as".
   *
   * @throws BadRequestException `ENTRY_NOT_IN_REGISTRY`, `ENTITY_ENABLE_BLOCKED_*` (device or
   *   integration off), `ENTITY_ENABLE_NO_EFFECT` (HA said yes and did nothing),
   *   `ENTITY_DEVICE_CLASS_NOT_OFFERED`, `ENTRY_AREA_NEEDS_NAME(_REST_SAVED)`, `ENTRY_UPDATE_REFUSED`,
   *   `TOO_MANY_LABELS` for more than 50 labels and more than it has now (`requireLabelsFit`).
   * @throws NotFoundException `ENTITY_NOT_FOUND`, `AREA_NOT_FOUND`, `LABEL_NOT_FOUND`.
   */
  async update({
    entityId,
    changes,
  }: {
    entityId: string;
    changes: EntityChanges;
  }): Promise<EntityUpdateResult> {
    const entry = await this.requireEntry(entityId);
    const wanted = normalizeChanges(changes) as EntityChanges;

    await this.checkChanges({ entry, changes: wanted });
    const result = await this.save({ entityId, changes: wanted });

    return {
      flowSetUp: await afterEnable({ entry, wanted, result, flowSetUp: this.flowSetUp }),
      properties: await this.properties(result?.entity_entry.entity_id ?? entityId),
      reloadDelay: result?.reload_delay ?? null,
      requiresRestart: result?.require_restart === true,
    };
  }

  /**
   * Unit (sensors, numbers) and decimal places (sensors), only from HA's own lists. HA replaces a
   * domain's options as a whole, so they are read, changed and written back complete.
   *
   * @throws BadRequestException `ENTITY_UNIT_NOT_OFFERED`, `ENTITY_PRECISION_NOT_OFFERED`.
   */
  async updateDisplay({
    entityId,
    changes,
  }: {
    entityId: string;
    changes: EntityDisplayChanges;
  }): Promise<EntityProperties> {
    const entry = await this.requireEntry(entityId);
    const before = await this.properties(entityId);
    const domain = domainOf(entityId);
    const { unit, precision } = changes;

    if (unit !== undefined) {
      const isOffered = unit === null || before.display.unitChoices.includes(unit);
      if (!isUnitDomain(domain) || !isOffered) {
        throw badRequest(MESSAGE_ID.entityUnitNotOffered, { unit: unit ?? "" });
      }
    }
    if (precision !== undefined && (!before.display.canSetPrecision || !isPrecision(precision))) {
      throw badRequest(MESSAGE_ID.entityPrecisionNotOffered);
    }
    if (unit === undefined && precision === undefined) return before;

    try {
      await this.ha.call({
        type: HA_COMMAND.entityRegistryUpdate,
        payload: {
          entity_id: entityId,
          // From the entity ID, never from the request
          options_domain: domain,
          options: mergeDisplayOptions({ current: entry.options?.[domain], unit, precision }),
        },
      });
    } catch (error) {
      throw error instanceof HaCommandError ? refused(error) : error;
    }

    return this.properties(entityId);
  }

  /**
   * The area of the entity's device: it applies to every entity of the device without an area of its
   * own. Only `area_id` is written, and only on the device HA's registry names for this entity.
   *
   * @throws BadRequestException `ENTITY_NO_DEVICE`, `ENTITY_DEVICE_AREA_MISSING`.
   * @throws NotFoundException `AREA_NOT_FOUND`.
   */
  async updateDeviceArea({
    entityId,
    areaId,
  }: {
    entityId: string;
    areaId: string | null | undefined;
  }): Promise<DeviceAreaResult> {
    if (areaId === undefined) throw badRequest(MESSAGE_ID.entityDeviceAreaMissing);

    const entry = await this.requireEntry(entityId);
    if (!entry.device_id) throw badRequest(MESSAGE_ID.entityNoDevice);
    if (areaId !== null) await this.requireArea(areaId);

    return this.setDeviceArea({ deviceId: entry.device_id, areaId });
  }

  /**
   * Favorite and note; any entity HA knows, with or without a registry entry.
   *
   * @throws NotFoundException `ENTITY_NOT_FOUND`.
   */
  async updateExtras({
    entityId,
    extras,
  }: {
    entityId: string;
    extras: EntityExtras;
  }): Promise<void> {
    const [entry, state] = await Promise.all([this.findEntry(entityId), this.findState(entityId)]);
    if (!entry && !state) throw notFound(entityId);

    await this.overlay.update((overlay) => applyExtras({ overlay, entityId, extras }));
  }

  /** Favorites and notes of all entities, for the list (entries carry their own). */
  async extras(): Promise<{ favorites: string[]; notes: Record<string, string> }> {
    const { favorites, notes } = await this.overlay.read();

    return { favorites: [...favorites], notes: { ...notes } };
  }

  /**
   * The same change for several entities, one after the other: each gets its own result, a refusal
   * does not stop the rest. Labels are added or taken away, never replaced. Devices are changed once
   * each when `useDeviceArea` is set. Flows enabled here are set up together (`withFlowSetUps`).
   */
  async updateMany({
    entityIds,
    changes,
  }: {
    entityIds: string[];
    changes: BulkEntityChanges;
  }): Promise<BulkEntityResult[]> {
    if (changes.areaId) await this.requireArea(changes.areaId);
    await this.requireLabels([...(changes.addLabelIds ?? []), ...(changes.removeLabelIds ?? [])]);

    const [registry, devices] = await Promise.all([
      this.ha.call<HaEntityRegistryEntry[]>({ type: HA_COMMAND.entityRegistryList }),
      this.ha.call<HaDevice[]>({ type: HA_COMMAND.deviceRegistryList }),
    ]);
    const entries = new Map(registry.map((entry) => [entry.entity_id, entry]));
    const deviceNames = createDeviceContext(devices);
    const deviceById = new Map(devices.map((device) => [device.id, device]));
    const movedDevices = new Set<string>();
    const enabled = new Set<string>();
    const results: BulkEntityResult[] = [];
    const extrasFor: string[] = [];

    for (const entityId of entityIds) {
      const entry = entries.get(entityId);
      const device = entry?.device_id ? deviceById.get(entry.device_id) : undefined;
      const result = await this.updateOne({
        entityId,
        entry,
        changes,
        deviceName: device ? deviceNames.nameOf(device) : null,
        movedDevices,
        enabled,
      });
      results.push(result);
      if (result.isOk || result.message === MESSAGE_ID.entryNotInRegistry) extrasFor.push(entityId);
    }

    await this.saveManyExtras({ entityIds: extrasFor, changes });
    return withFlowSetUps({ flowSetUp: this.flowSetUp, enabled, results });
  }

  private async updateOne({
    entityId,
    entry,
    changes,
    deviceName,
    movedDevices,
    enabled,
  }: {
    entityId: string;
    entry: HaEntityRegistryEntry | undefined;
    changes: BulkEntityChanges;
    deviceName: string | null;
    movedDevices: Set<string>;
    enabled: Set<string>;
  }): Promise<BulkEntityResult> {
    const registryChanges = toRegistryChanges({ entry, changes });
    if (!registryChanges) return { entityId, isOk: true };
    if (!entry) return { entityId, isOk: false, message: MESSAGE_ID.entryNotInRegistry };

    try {
      const goesToDevice =
        changes.useDeviceArea === true &&
        changes.areaId !== undefined &&
        Boolean(entry.device_id) &&
        !hasOwnName({ entry, deviceName });

      if (goesToDevice && entry.device_id) {
        const { areaId, ...rest } = registryChanges;
        if (!movedDevices.has(entry.device_id)) {
          await this.setDeviceArea({ deviceId: entry.device_id, areaId: areaId ?? null });
          movedDevices.add(entry.device_id);
        }
        // Its own area goes, so it follows the device
        await this.checkChanges({ entry, changes: rest, hasCheckedAreaAndLabels: true });
        const result = await this.save({ entityId, changes: { ...rest, areaId: null } });
        if (wasEnabled({ entry, wanted: rest, result })) enabled.add(entityId);
        return {
          entityId,
          isOk: true,
          message: MESSAGE_ID.entityDeviceAreaSaved,
          params: { device: deviceName ?? "" },
        };
      }

      // Area and labels were checked once for all in updateMany
      await this.checkChanges({ entry, changes: registryChanges, hasCheckedAreaAndLabels: true });
      const result = await this.save({ entityId, changes: registryChanges });
      if (wasEnabled({ entry, wanted: registryChanges, result })) enabled.add(entityId);
      return { entityId, isOk: true };
    } catch (error) {
      return { entityId, isOk: false, ...messageOf(error) };
    }
  }

  private async saveManyExtras({
    entityIds,
    changes,
  }: {
    entityIds: string[];
    changes: BulkEntityChanges;
  }): Promise<void> {
    const extras: EntityExtras = { isFavorite: changes.isFavorite, note: changes.note };
    if (!hasChanges(extras)) return;

    // Favorite and note need no registry entry
    const known = await this.knownIds(entityIds);
    await this.overlay.update((overlay) =>
      [...known].reduce(
        (current, entityId) => applyExtras({ overlay: current, entityId, extras }),
        overlay,
      ),
    );
  }

  /** The IDs HA has a state or a registry entry for. */
  private async knownIds(entityIds: string[]): Promise<Set<string>> {
    const [registry, states] = await Promise.all([
      this.ha.call<HaEntityRegistryEntry[]>({ type: HA_COMMAND.entityRegistryList }),
      this.ha.call<HaState[]>({ type: HA_COMMAND.getStates }),
    ]);
    const known = new Set([
      ...registry.map((entry) => entry.entity_id),
      ...states.map((state) => state.entity_id),
    ]);

    return new Set(entityIds.filter((entityId) => known.has(entityId)));
  }

  /**
   * Checks against HA before anything is written: area, labels, "Show as", enabling. Several at once
   * check area and labels once before the first (`hasCheckedAreaAndLabels`); the labels an entity
   * already has are HA's own.
   */
  private async checkChanges({
    entry,
    changes,
    hasCheckedAreaAndLabels = false,
  }: {
    entry: HaEntityRegistryEntry;
    changes: EntityChanges;
    hasCheckedAreaAndLabels?: boolean;
  }): Promise<void> {
    if (!hasCheckedAreaAndLabels) {
      if (changes.areaId) await this.requireArea(changes.areaId);
      if (changes.labelIds) await this.requireLabels(changes.labelIds);
    }
    // For each entity on its own, also of several: one with more from HA may lose some, never grow
    if (changes.labelIds) requireLabelsFit({ next: changes.labelIds, current: entry.labels });
    if (changes.aliases) requireNewNamesPlain({ next: changes.aliases, current: entry.aliases });

    if (changes.isDisabled === false) {
      const by = flagBy(entry.disabled_by);
      if (by === "device") throw badRequest(MESSAGE_ID.entityEnableBlockedDevice);
      if (by === "config_entry") throw badRequest(MESSAGE_ID.entityEnableBlockedIntegration);
    }

    if (changes.deviceClass) {
      const choices = deviceClassChoices({
        domain: domainOf(entry.entity_id),
        deviceClass: entry.original_device_class ?? entry.device_class ?? null,
        platform: entry.platform,
        configEntryId: entry.config_entry_id,
      });
      if (!choices.includes(changes.deviceClass)) {
        throw badRequest(MESSAGE_ID.entityDeviceClassNotOffered, {
          deviceClass: changes.deviceClass,
        });
      }
    }
  }

  /**
   * Writes the changes. HA (2026.11 and newer) takes an area of its own only with a name of its own
   * and refuses everything in the same call with it: then the rest is saved without that part.
   */
  private async save({
    entityId,
    changes,
  }: {
    entityId: string;
    changes: EntityChanges;
  }): Promise<HaEntityRegistryUpdateResult | null> {
    if (!hasChanges(changes)) return null;

    try {
      return await this.write({ entityId, changes });
    } catch (error) {
      if (!(error instanceof HaCommandError)) throw error;

      const rest = withoutAreaRule(changes);
      const isAreaRule = error.code === HA_ERROR_CODE.invalidInfo && rest !== null;
      if (!isAreaRule) throw refused(error);

      const hasRest = hasChanges(rest);
      if (hasRest) {
        try {
          await this.write({ entityId, changes: rest });
        } catch (restError) {
          throw restError instanceof HaCommandError ? refused(restError) : restError;
        }
      }

      throw badRequest(
        hasRest ? MESSAGE_ID.entryAreaNeedsNameRestSaved : MESSAGE_ID.entryAreaNeedsName,
      );
    }
  }

  private async write({
    entityId,
    changes,
  }: {
    entityId: string;
    changes: EntityChanges;
  }): Promise<HaEntityRegistryUpdateResult> {
    const placeholders = changes.aliases ? await this.namePlaceholders(entityId) : [];
    const aliases = changes.aliases && [...placeholders, ...changes.aliases];
    // Only fields that are set go to HA; undefined means "leave as it is"
    const fields = {
      name: changes.name,
      icon: changes.icon,
      area_id: changes.areaId,
      labels: changes.labelIds,
      aliases,
      hidden_by: userFlag(changes.isHidden),
      disabled_by: userFlag(changes.isDisabled),
      device_class: changes.deviceClass,
    };
    const defined = Object.entries(fields).filter(([, value]) => value !== undefined);

    return this.ha.call<HaEntityRegistryUpdateResult>({
      type: HA_COMMAND.entityRegistryUpdate,
      payload: { entity_id: entityId, ...Object.fromEntries(defined) },
    });
  }

  /** HA's null in the aliases stands for the name itself and must stay. */
  private async namePlaceholders(entityId: string): Promise<null[]> {
    const entry = await this.findEntry(entityId);

    return (entry?.aliases ?? []).some((alias) => alias === null) ? [null] : [];
  }

  private async setDeviceArea({
    deviceId,
    areaId,
  }: {
    deviceId: string;
    areaId: string | null;
  }): Promise<DeviceAreaResult> {
    const devices = await this.ha.call<HaDevice[]>({ type: HA_COMMAND.deviceRegistryList });
    const device = devices.find((candidate) => candidate.id === deviceId);
    if (!device) throw badRequest(MESSAGE_ID.entityNoDevice);

    try {
      await this.ha.call({
        type: HA_COMMAND.deviceRegistryUpdate,
        payload: { device_id: deviceId, area_id: areaId },
      });
    } catch (error) {
      throw error instanceof HaCommandError ? refused(error) : error;
    }

    const registry = await this.ha.call<HaEntityRegistryEntry[]>({
      type: HA_COMMAND.entityRegistryList,
    });

    return {
      deviceId,
      deviceName: createDeviceContext(devices).nameOf(device),
      followingEntityIds: followersOf({ registry, deviceId }),
    };
  }

  /** The units HA can show it in, with the current one; empty when it cannot be changed. */
  private async unitChoices({
    entityId,
    entry,
    state,
  }: {
    entityId: string;
    entry: HaEntityRegistryEntry;
    state: HaState | undefined;
  }): Promise<string[]> {
    const domain = domainOf(entityId);
    const deviceClass = entry.device_class ?? entry.original_device_class ?? null;
    const unit = state?.attributes.unit_of_measurement;
    if (!isUnitDomain(domain) || !deviceClass || typeof unit !== "string") return [];

    try {
      const { units } = await this.ha.call<{ units?: unknown }>({
        type:
          domain === "sensor"
            ? HA_COMMAND.sensorConvertibleUnits
            : HA_COMMAND.numberConvertibleUnits,
        payload: { device_class: deviceClass },
      });
      const offered = Array.isArray(units)
        ? units.filter((item): item is string => typeof item === "string")
        : [];

      // Like HA: only when the current unit is one of them
      return offered.includes(unit) ? offered : [];
    } catch {
      // HA 2025.8 has no list for numbers: then the unit stays
      return [];
    }
  }

  private async deviceInfo(entry: HaEntityRegistryEntry | undefined): Promise<DeviceInfo> {
    const none: DeviceInfo = {
      device: undefined,
      deviceName: null,
      deviceAreaId: null,
      followingEntityIds: [],
    };
    if (!entry?.device_id) return none;

    const [devices, registry] = await Promise.all([
      this.ha.call<HaDevice[]>({ type: HA_COMMAND.deviceRegistryList }),
      this.ha.call<HaEntityRegistryEntry[]>({ type: HA_COMMAND.entityRegistryList }),
    ]);
    const device = devices.find((candidate) => candidate.id === entry.device_id);
    if (!device) return none;

    const context = createDeviceContext(devices);
    return {
      device,
      deviceName: context.nameOf(device),
      deviceAreaId: context.areaIdOf(device),
      followingEntityIds: followersOf({ registry, deviceId: device.id }),
    };
  }

  /** The registry entry, with the fields only `get` has; undefined when HA has none. */
  private async findEntry(entityId: string): Promise<HaEntityRegistryEntry | undefined> {
    try {
      return await this.ha.call<HaEntityRegistryEntry>({
        type: HA_COMMAND.entityRegistryGet,
        payload: { entity_id: entityId },
      });
    } catch (error) {
      if (error instanceof HaCommandError && error.code === HA_ERROR_CODE.notFound)
        return undefined;
      throw error;
    }
  }

  /** The state of this one entity only (not every state of the home). */
  private async findState(entityId: string): Promise<HaState | undefined> {
    const { a: entities = {} } = await this.ha.snapshot<HaEntitiesEvent>({
      type: HA_COMMAND.subscribeEntities,
      payload: { entity_ids: [entityId] },
    });
    const compressed = entities[entityId];

    return compressed
      ? { entity_id: entityId, state: compressed.s, attributes: compressed.a ?? {} }
      : undefined;
  }

  private async requireEntry(entityId: string): Promise<HaEntityRegistryEntry> {
    const entry = await this.findEntry(entityId);
    if (entry) return entry;

    const state = await this.findState(entityId);
    if (!state) throw notFound(entityId);
    throw badRequest(MESSAGE_ID.entryNotInRegistry, { entityId });
  }

  /** 2025.8 and 2026.11 would store an area that does not exist. */
  private async requireArea(areaId: string): Promise<void> {
    const areas = await this.ha.call<HaArea[]>({ type: HA_COMMAND.areaRegistryList });

    if (!areas.some((area) => area.area_id === areaId)) {
      throw new NotFoundException(apiError({ message: MESSAGE_ID.areaNotFound }));
    }
  }

  /** HA leaves unknown labels out without a word; here they are refused (LABEL_NOT_FOUND). */
  private requireLabels(labelIds: string[]): Promise<void> {
    return requireKnownLabels({ ha: this.ha, labelIds });
  }
}

/** Entities of a device that follow its area: no area of their own. */
function followersOf({
  registry,
  deviceId,
}: {
  registry: HaEntityRegistryEntry[];
  deviceId: string;
}): string[] {
  return registry
    .filter((entry) => entry.device_id === deviceId && !entry.area_id)
    .map((entry) => entry.entity_id);
}

/**
 * The registry part of a change for several: labels added or taken away from what this entity has.
 * Null when nothing in the registry changes.
 */
function toRegistryChanges({
  entry,
  changes,
}: {
  entry: HaEntityRegistryEntry | undefined;
  changes: BulkEntityChanges;
}): EntityChanges | null {
  const hasLabelChange = Boolean(changes.addLabelIds?.length || changes.removeLabelIds?.length);
  const remove = new Set(changes.removeLabelIds ?? []);
  const current = entry?.labels ?? [];
  const labelIds = hasLabelChange
    ? [...new Set([...current, ...(changes.addLabelIds ?? [])])].filter((id) => !remove.has(id))
    : undefined;
  const result: EntityChanges = normalizeChanges({
    areaId: changes.areaId,
    icon: changes.icon,
    labelIds:
      labelIds && labelIds.join("\u0000") === current.join("\u0000") && entry
        ? undefined
        : labelIds,
    isHidden: changes.isHidden,
    isDisabled: changes.isDisabled,
  });
  if (changes.deviceClass !== undefined) result.deviceClass = changes.deviceClass;

  return hasChanges(result) ? result : null;
}

function notFound(entityId: string): NotFoundException {
  return new NotFoundException(
    apiError({ message: MESSAGE_ID.entityNotFound, details: { params: { entityId } } }),
  );
}

function badRequest(message: MessageId, params?: Record<string, string>): BadRequestException {
  return new BadRequestException(apiError({ message, ...(params ? { details: { params } } : {}) }));
}

/** The message of a refusal, for the result of one of several. */
function messageOf(error: unknown): Pick<BulkEntityResult, "message" | "params"> {
  if (error instanceof BadRequestException || error instanceof NotFoundException) {
    const body = error.getResponse() as {
      message?: MessageId;
      params?: Record<string, string | number>;
    };
    if (body.message) return { message: body.message, params: body.params };
  }
  if (error instanceof HaCommandError) {
    return { message: MESSAGE_ID.entryUpdateRefused, params: { reason: error.message } };
  }

  return { message: MESSAGE_ID.entryUpdateRefused, params: { reason: "" } };
}
