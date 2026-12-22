import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { changedInHa } from "src/common/api/save-guard";
import { sameConfig } from "src/common/utils/same-config";
import { hasUnsafeInteger } from "src/common/utils/unsafe-integer";
import { MESSAGE_ID } from "src/messages/message-ids";
import { createDeviceContext } from "../ha/device-context";
import { HaCommandError } from "../ha/ha-command.error";
import { HA_ERROR_CODE } from "../ha/ha.constants";
import type { HaEntityRegistryEntry, HaState } from "../ha/ha.types";
import { statePlacesOf } from "../ha/state-words";
import type { VersionUser } from "../versions/versions.model";
import { VersionsService } from "../versions/versions.service";
import { buildCatalog } from "./catalog.mapper";
import { collectDeviceRefs, deviceWordsByDomain, type DeviceRefs } from "./device-blocks";
import {
  EDITOR_REPOSITORY,
  CATALOG_CACHE_MS,
  CATALOG_LANGUAGES,
  DEFAULT_CATALOG_LANGUAGE,
  MAX_CACHED_DEVICE_WORDS,
} from "./editor.constants";
import {
  FLOW_KIND,
  type BlueprintUse,
  type DeviceWords,
  type EditorCatalog,
  type Flow,
  type FlowKind,
} from "./editor.model";
import { requireDescriptions } from "./descriptions";
import { orShownOfDisabled, orStoredOfDisabled } from "./disabled-stored";
import { collectEntityIds } from "./flow-entities";
import { OwnSaves } from "./own-saves";
import { toFlowError } from "./flow-errors";
import type { EditorRepository } from "./repositories/editor.repository";

type CachedCatalog = { catalog: EditorCatalog; loadedAt: number };
type CachedWords = { words: Record<string, string>; loadedAt: number };

/** What the device blocks of a flow refer to, as `Flow` carries it. */
type DeviceNames = Pick<Flow, "deviceNames" | "deviceEntities" | "entityNames">;

const NO_DEVICE_NAMES: DeviceNames = { deviceNames: {}, deviceEntities: {}, entityNames: {} };

const DOMAIN_SEPARATOR = ".";
const BLUEPRINT_KEY = "use_blueprint";

export type GetCatalogOptions = {
  /** One of CATALOG_LANGUAGES; anything else falls back to German. */
  language: string | undefined;
  now?: number;
};

export type GetDeviceWordsOptions = {
  /** One of CATALOG_LANGUAGES; anything else falls back to German. */
  language: string | undefined;
  /** Integrations, already checked (see `integrationDomainsIn`). */
  domains: string[];
  now?: number;
};

/** One of the UI languages; German for anything else. */
function catalogLanguage(language: string | undefined): string {
  return CATALOG_LANGUAGES.find((code) => code === language) ?? DEFAULT_CATALOG_LANGUAGE;
}

export type SaveFlowOptions = {
  entityId: string;
  config: Record<string, unknown>;
  /**
   * The config the edits started from (what the editor showed as HA's). When HA's differs, someone
   * else changed the flow meanwhile and the save is refused. Without it the save overwrites, as
   * before 0.17.0.
   */
  base?: Record<string, unknown>;
  /** Who saved, for the version list; missing outside HA's ingress. */
  user?: VersionUser;
  /** For tests: the time of the save. */
  now?: number;
};

export type SaveBlueprintInputOptions = {
  entityId: string;
  /** All values; inputs left out take the blueprint's default. */
  input: Record<string, unknown>;
  user?: VersionUser;
};

export type MoveToBlueprintOptions = SaveBlueprintInputOptions & {
  /** The blueprint file it runs on from now on, below `blueprints/<domain>/`. */
  path: string;
};

/** Added to the description for the middle one of the three saves of a move. */
const NUDGE = " ";

/** What an automation or script keeps of its own when it switches onto a blueprint. */
const ADOPT_KEPT_KEYS = ["id", "alias", "description"] as const;

type DescribeOptions = {
  entityId: string;
  kind: FlowKind;
  config: Record<string, unknown>;
  isEditable: boolean;
  blueprint: string | null;
  hasUnsafeNumber: boolean;
  ownMode?: string | null;
};

const SCRIPT_PREFIX = "script.";
const STATE_ON = "on";

/** In a run right now: HA counts runs in `current`; a script is `on` while one runs. */
function isRunning(state: HaState): boolean {
  const current = state.attributes.current;
  if (typeof current === "number" && current > 0) return true;
  return state.entity_id.startsWith(SCRIPT_PREFIX) && state.state === STATE_ON;
}

/** Where HA keeps a flow: its key in automations.yaml / scripts.yaml and the config stored there. */
type StoredFlow = { key: string; stored: Record<string, unknown> };

/** Reads what the visual editor needs: the block catalog and the flow of one entry. */
@Injectable()
export class EditorService {
  private readonly logger = new Logger(EditorService.name);
  private readonly catalogs = new Map<string, CachedCatalog>();
  /** HA's words of device blocks by "language:domain". */
  private readonly deviceWords = new Map<string, CachedWords>();
  /** HomeAce's own recent saves, so HA still loading them is no change by someone else. */
  private readonly ownSaves = new OwnSaves();

  constructor(
    @Inject(EDITOR_REPOSITORY) private readonly editor: EditorRepository,
    private readonly versions: VersionsService,
  ) {}

  /**
   * The catalog of all trigger, condition and action types in one language. Cached for a while,
   * because it only changes when integrations are added or HA is updated.
   */
  async getCatalog({ language, now = Date.now() }: GetCatalogOptions): Promise<EditorCatalog> {
    const code = catalogLanguage(language);
    const cached = this.catalogs.get(code);

    if (cached && now - cached.loadedAt < CATALOG_CACHE_MS) return cached.catalog;

    const catalog = buildCatalog(await this.editor.loadCatalogSources(code));
    this.catalogs.set(code, { catalog, loadedAt: now });
    this.logger.log(`Loaded editor catalog (${code})`);

    return catalog;
  }

  /**
   * HA's words of device blocks for these integrations in one language. Each integration is asked
   * once and kept as long as the catalog; one call fetches all that are missing.
   */
  async getDeviceWords({
    language,
    domains,
    now = Date.now(),
  }: GetDeviceWordsOptions): Promise<DeviceWords> {
    const code = catalogLanguage(language);
    const keyOf = (domain: string): string => `${code}:${domain}`;
    const isFresh = (domain: string): boolean => {
      const cached = this.deviceWords.get(keyOf(domain));
      return cached !== undefined && now - cached.loadedAt < CATALOG_CACHE_MS;
    };
    const missing = domains.filter((domain) => !isFresh(domain));

    if (missing.length > 0) {
      const resources = await this.editor.loadDeviceWords({ language: code, domains: missing });
      const loaded = deviceWordsByDomain({ resources, domains: missing });

      // Integration names come from the request: never let them grow the cache without end.
      if (this.deviceWords.size + missing.length > MAX_CACHED_DEVICE_WORDS)
        this.deviceWords.clear();
      for (const domain of missing) {
        this.deviceWords.set(keyOf(domain), { words: loaded[domain] ?? {}, loadedAt: now });
      }
    }

    return Object.fromEntries(
      domains.map((domain) => [domain, this.deviceWords.get(keyOf(domain))?.words ?? {}]),
    );
  }

  /**
   * The config of an automation or script, with names for every entity it mentions and whether
   * HomeAce Studio can save it.
   *
   * @throws BadRequestException `FLOW_UNSUPPORTED` for anything but automations and scripts.
   * @throws NotFoundException `FLOW_GONE` when HA does not find it (see {@link loadConfig}); one
   *   disabled in HA is read from its file instead (0.17.3, Fund 109, see `shownOfDisabled`).
   */
  async getFlow(entityId: string): Promise<Flow> {
    const kind = requireFlowKind(entityId);
    const ref = { kind, entityId };
    const config = await orShownOfDisabled(this.editor, ref, this.loadConfig(ref));
    this.ownSaves.noteShown({ entityId, shown: config, now: Date.now() });
    const found = await this.findStoredFlow({ kind, entityId, config });
    const blueprint = found ? blueprintOf(found.stored) : null;
    const hasUnsafeNumber = found !== null && hasUnsafeInteger(found.stored);
    // HA hands the flow out filled in; only the stored one tells an own mode from the blueprint's
    const ownMode =
      found !== null && blueprint !== null && typeof found.stored.mode === "string"
        ? found.stored.mode
        : null;

    return this.describe({
      entityId,
      kind,
      config,
      isEditable: found !== null && blueprint === null && !hasUnsafeNumber,
      blueprint,
      hasUnsafeNumber,
      ownMode,
    });
  }

  /**
   * Writes the whole config of an automation or script back to HA (automations.yaml /
   * scripts.yaml). HA validates it and reloads the flow on its own.
   *
   * @returns The saved flow, as `getFlow` would return it.
   * @throws BadRequestException `FLOW_NOT_EDITABLE` when the flow is not stored in those files
   *   or comes from a blueprint; `FLOW_INVALID` when HA rejects the config.
   * @throws ConflictException `FLOW_CHANGED_IN_HA` when HA's config is no longer `base` (see
   *   {@link SaveFlowOptions.base}); nothing is written.
   */
  async saveFlow({
    entityId,
    config,
    base,
    user,
    now = Date.now(),
  }: SaveFlowOptions): Promise<Flow> {
    const { kind, key: storageKey, stored, current } = await this.loadStoredFlow(entityId);

    // HA hands out a blueprint automation already filled in (WS `automation/config`); only the
    // stored config still names the blueprint. Saving the filled-in one would cut the link.
    if (blueprintOf(stored) !== null || isFromBlueprint(config)) {
      throw new BadRequestException(
        apiError({ message: MESSAGE_ID.flowNotEditable, details: { params: { entityId } } }),
      );
    }

    // Someone else changed the flow since the editor loaded it (HA's editor, another tab): never
    // overwrite that unseen. HA still loading HomeAce's own last saves is no such change.
    this.ownSaves.noteShown({ entityId, shown: current, now });
    if (
      base !== undefined &&
      !sameConfig(base, current) &&
      !this.ownSaves.isStillLoading({ entityId, base, current, now })
    ) {
      throw changedInHa(entityId);
    }

    // A block's description typed in HomeAce (Fund 17): one line, at most 100 characters
    requireDescriptions({ config, before: [current, stored], prefix: "config" });

    // The id ties the automation to its entity; it must not change through an edit.
    const configWithId = { ...config, id: storageKey };
    const toSave = kind === FLOW_KIND.automation ? configWithId : config;

    await this.editor
      .saveConfig({ kind, key: storageKey, config: toSave })
      .catch((error: unknown) => {
        throw toFlowError(error);
      });

    this.logger.log(`Saved flow of ${entityId}`);
    // HA writes the file before it answers, in its own spelling: a flow in the old one (trigger,
    // condition, action) comes back with today's keys. That is what HA runs once it reloaded the
    // flow, so the save guard and the editor go on from it, not from what was sent (0.17.0,
    // Session 27). Reading it back failing must not turn a successful save into an error.
    const written =
      (await this.editor.loadStoredConfig({ kind, key: storageKey }).catch(() => null)) ?? toSave;
    this.ownSaves.record({ entityId, before: current, saved: written, now });
    // Never throws: a missing version must not turn a successful save into an error.
    await this.versions.recordSaved({ entityId, user });

    // HA reloads the flow in the background, so its running config could still be the old one;
    // the file already has the saved one.
    return this.describe({
      entityId,
      kind,
      config: written,
      isEditable: true,
      blueprint: null,
      hasUnsafeNumber: false,
    });
  }

  /**
   * Which of these automations and scripts are in a run right now (HA's `current`; a script is also
   * `on` while it runs). Saving one ends that run, so the app says so before (probe11/12).
   */
  async runningOf(entityIds: readonly string[]): Promise<string[]> {
    if (entityIds.length === 0) return [];
    const wanted = new Set(entityIds);
    const states = await this.editor.loadStates();
    return states
      .filter((state) => wanted.has(state.entity_id) && isRunning(state))
      .map((state) => state.entity_id);
  }

  /**
   * The blueprint a stored automation or script is made from, and its values as stored.
   *
   * @throws BadRequestException `BLUEPRINT_NOT_USED` for a flow of its own; see also
   *   {@link requireStoredFlow}.
   */
  async getBlueprintUse(entityId: string): Promise<BlueprintUse> {
    const { kind, stored } = await this.requireStoredFlow(entityId);
    const use = stored[BLUEPRINT_KEY];
    const path = blueprintOf(stored);

    if (path === null || path === "?" || !isRecord(use)) {
      throw new BadRequestException(
        apiError({ message: MESSAGE_ID.blueprintNotUsed, details: { params: { entityId } } }),
      );
    }

    return { kind, path, input: isRecord(use.input) ? use.input : {}, stored };
  }

  /**
   * Replaces the values of a blueprint automation or script (A4 "Werte ändern"). Everything else
   * stored stays, own keys too (they replace the blueprint's, probe9). HA reloads the flow, which
   * ends a run in progress (probe11/12); the app says so before.
   *
   * @throws BadRequestException `BLUEPRINT_NOT_USED`, `FLOW_INVALID` when HA rejects the values.
   */
  async saveBlueprintInput({ entityId, input, user }: SaveBlueprintInputOptions): Promise<void> {
    const { kind, key, stored } = await this.requireStoredFlow(entityId);
    const use = stored[BLUEPRINT_KEY];

    if (!isRecord(use) || blueprintOf(stored) === null) {
      throw new BadRequestException(
        apiError({ message: MESSAGE_ID.blueprintNotUsed, details: { params: { entityId } } }),
      );
    }

    const config = { ...stored, [BLUEPRINT_KEY]: { ...use, input } };
    await this.editor.saveConfig({ kind, key, config }).catch((error: unknown) => {
      throw toFlowError(error);
    });

    this.logger.log(`Saved blueprint values of ${entityId}`);
    await this.versions.recordSaved({ entityId, user });
  }

  /**
   * Puts a blueprint flow onto another blueprint file (a frozen copy, or a newer version) with these
   * values. HA compares the filled-in flow and keeps the old one when both fill in the same (seen on
   * 2026.12, `moveToBlueprint` in scripts/ha-check): one save with a changed description and one
   * back make HA build it anew. The flow's state before is kept as a version of its own first.
   *
   * @throws BadRequestException `BLUEPRINT_NOT_USED`, `FLOW_INVALID` when HA refuses.
   */
  async moveToBlueprint({ entityId, path, input, user }: MoveToBlueprintOptions): Promise<void> {
    const { kind, key, stored } = await this.requireStoredFlow(entityId);
    const use = stored[BLUEPRINT_KEY];

    if (!isRecord(use) || blueprintOf(stored) === null) {
      throw new BadRequestException(
        apiError({ message: MESSAGE_ID.blueprintNotUsed, details: { params: { entityId } } }),
      );
    }

    await this.keepVersionBefore(entityId);
    const config = { ...stored, [BLUEPRINT_KEY]: { ...use, path, input } };
    const description = typeof stored.description === "string" ? stored.description : "";
    const nudged = { ...config, description: description + NUDGE };

    for (const step of [config, nudged, config]) {
      await this.editor.saveConfig({ kind, key, config: step }).catch((error: unknown) => {
        throw toFlowError(error);
      });
    }

    this.logger.log(`Moved ${entityId} onto blueprint ${path}`);
    await this.versions.recordSaved({ entityId, user });
  }

  /**
   * Puts a plain automation or script onto a blueprint file with these values ("Automation auf die
   * Blueprint umstellen", scene B). Its ID, name and description stay; area, labels and folder live
   * in HA's registries and stay anyway. Everything else comes from the blueprint. Saved three times
   * like a move, since HA keeps the old flow when the blueprint fills in the same. The state before
   * is kept as a version of its own first.
   *
   * @throws BadRequestException `BLUEPRINT_ALREADY_USED`, `FLOW_INVALID` when HA refuses.
   */
  async adoptBlueprint({ entityId, path, input, user }: MoveToBlueprintOptions): Promise<void> {
    const { kind, key, stored } = await this.requireStoredFlow(entityId);

    if (stored[BLUEPRINT_KEY] !== undefined) {
      throw new BadRequestException(
        apiError({ message: MESSAGE_ID.blueprintAlreadyUsed, details: { params: { entityId } } }),
      );
    }

    await this.keepVersionBefore(entityId);
    const head = Object.fromEntries(
      ADOPT_KEPT_KEYS.filter((name) => stored[name] !== undefined).map((name) => [
        name,
        stored[name],
      ]),
    );
    const config = { ...head, [BLUEPRINT_KEY]: { path, input } };
    const description = typeof stored.description === "string" ? stored.description : "";
    const nudged = { ...config, description: description + NUDGE };

    for (const step of [config, nudged, config]) {
      await this.editor.saveConfig({ kind, key, config: step }).catch((error: unknown) => {
        throw toFlowError(error);
      });
    }

    this.logger.log(`Put ${entityId} onto blueprint ${path}`);
    await this.versions.recordSaved({ entityId, user });
  }

  /** The current state as a closed version, so the next save starts a new one (never throws). */
  private async keepVersionBefore(entityId: string): Promise<void> {
    await this.versions.recordSaved({ entityId });
    try {
      await this.versions.closeOpen(entityId);
    } catch (error) {
      this.logger.warn(`Version of ${entityId} before the move not closed: ${String(error)}`);
    }
  }

  /**
   * Kind, storage key and stored config of a flow kept in automations.yaml / scripts.yaml. Blueprint
   * flows count too: they may be deleted, duplicated and have references renamed (all of that
   * keeps `use_blueprint`); only `saveFlow` refuses them.
   *
   * @throws BadRequestException `FLOW_UNSUPPORTED` for other entries, `FLOW_NOT_EDITABLE` for flows
   *   outside automations.yaml / scripts.yaml.
   * @throws NotFoundException `FLOW_GONE` when HA does not find it.
   */
  async requireStoredFlow(entityId: string): Promise<StoredFlow & { kind: FlowKind }> {
    const { kind, key, stored } = await this.loadStoredFlow(entityId);
    return { kind, key, stored };
  }

  /**
   * {@link requireStoredFlow}, plus the config HA runs now (what the editor shows); for a flow
   * disabled in HA, which HA does not set up, the stored one (0.17.3, Fund 85 b).
   */
  private async loadStoredFlow(
    entityId: string,
  ): Promise<StoredFlow & { kind: FlowKind; current: Record<string, unknown> }> {
    const kind = requireFlowKind(entityId);
    const ref = { kind, entityId };
    const current = await orStoredOfDisabled(this.editor, ref, this.loadConfig(ref));
    const found = await this.findStoredFlow({ kind, entityId, config: current });
    if (found === null) {
      throw new BadRequestException(
        apiError({ message: MESSAGE_ID.flowNotEditable, details: { params: { entityId } } }),
      );
    }

    return { kind, ...found, current };
  }

  /**
   * The config HA runs. HA does not find a flow that was deleted, nor one while it reloads its
   * automations; that is no error of the app, so it becomes 404 `FLOW_GONE` (no error in the log).
   */
  private async loadConfig({
    kind,
    entityId,
  }: {
    kind: FlowKind;
    entityId: string;
  }): Promise<Record<string, unknown>> {
    try {
      return await this.editor.loadConfig({ kind, entityId });
    } catch (error) {
      if (error instanceof HaCommandError && error.code === HA_ERROR_CODE.notFound) {
        throw new NotFoundException(
          apiError({ message: MESSAGE_ID.flowGone, details: { params: { entityId } } }),
        );
      }
      throw error;
    }
  }

  /** Key and stored config when the flow is kept in automations.yaml / scripts.yaml, else null. */
  private async findStoredFlow({
    kind,
    entityId,
    config,
  }: {
    kind: FlowKind;
    entityId: string;
    config: Record<string, unknown>;
  }): Promise<StoredFlow | null> {
    const key = await this.editor.loadStorageKey({ kind, entityId, config });
    if (key === null) return null;
    const stored = await this.editor.loadStoredConfig({ kind, key });
    return stored === null ? null : { key, stored };
  }

  private async describe({
    entityId,
    kind,
    config,
    isEditable,
    blueprint,
    hasUnsafeNumber,
    ownMode,
  }: DescribeOptions): Promise<Flow> {
    const states = await this.editor.loadStates();
    const statesById = new Map(states.map((state) => [state.entity_id, state]));
    const mentioned = collectEntityIds({ config, knownEntityIds: new Set(statesById.keys()) });
    const entityNames = Object.fromEntries(
      mentioned.map((id) => [id, statesById.get(id)?.attributes.friendly_name ?? id]),
    );
    const registryEntries = await this.loadRegistryEntries(mentioned);
    const places = mentioned.map((id): [string, string[]] => {
      const attributes = statesById.get(id)?.attributes;
      return [id, statePlacesOf({ entityId: id, attributes, registryEntry: registryEntries[id] })];
    });
    const statePlaces = Object.fromEntries(places.filter(([, list]) => list.length > 0));
    const devices = await this.describeDevices({ refs: collectDeviceRefs(config), statesById });

    return {
      entityId,
      kind,
      config,
      entityNames: { ...devices.entityNames, ...entityNames },
      statePlaces,
      isEditable,
      blueprint,
      ...(ownMode ? { ownMode } : {}),
      hasUnsafeNumber,
      deviceNames: devices.deviceNames,
      deviceEntities: devices.deviceEntities,
    };
  }

  /**
   * Names the devices and entities of the flow's device blocks, and which of them HA no longer has.
   * Newer HA names the entity by its registry ID, older by its entity ID; HA's own editor reads both.
   * The registries are only read when there is something to look up; without them the flow still
   * opens, the blocks then show IDs.
   */
  private async describeDevices({
    refs,
    statesById,
  }: {
    refs: DeviceRefs;
    statesById: ReadonlyMap<string, HaState>;
  }): Promise<DeviceNames> {
    if (refs.deviceIds.length === 0 && refs.entityRefs.length === 0) return NO_DEVICE_NAMES;

    const isEntityId = (ref: string): boolean => ref.includes(DOMAIN_SEPARATOR);
    // An entity ID with a state exists; the others need the registry (disabled entities have none).
    const needsRegistry = refs.entityRefs.some((ref) => !isEntityId(ref) || !statesById.has(ref));

    try {
      const [devices, registry] = await Promise.all([
        refs.deviceIds.length > 0 ? this.editor.loadDevices() : Promise.resolve([]),
        needsRegistry ? this.editor.loadEntityRegistry() : Promise.resolve([]),
      ]);
      const devicesById = new Map(devices.map((device) => [device.id, device]));
      const { nameOf } = createDeviceContext(devices);
      const byRegistryId = new Map(registry.map((entry) => [entry.id, entry]));
      const byEntityId = new Map(registry.map((entry) => [entry.entity_id, entry]));
      const entryOf = (ref: string): HaEntityRegistryEntry | undefined =>
        isEntityId(ref) ? byEntityId.get(ref) : byRegistryId.get(ref);
      const entityIdOf = (ref: string): string | null =>
        isEntityId(ref) && statesById.has(ref) ? ref : (entryOf(ref)?.entity_id ?? null);
      // Like HA: the state's name, else the one set in the registry, else the entity ID.
      const nameOfEntity = (entityId: string): string =>
        statesById.get(entityId)?.attributes.friendly_name ??
        byEntityId.get(entityId)?.name ??
        byEntityId.get(entityId)?.original_name ??
        entityId;

      const deviceNames = refs.deviceIds.map((id): [string, string | null] => {
        const device = devicesById.get(id);
        return [id, device ? (nameOf(device) ?? id) : null];
      });
      const deviceEntities = refs.entityRefs.map((ref): [string, string | null] => [
        ref,
        entityIdOf(ref),
      ]);
      const found = deviceEntities.flatMap(([, entityId]) => (entityId ? [entityId] : []));

      return {
        deviceNames: Object.fromEntries(deviceNames),
        deviceEntities: Object.fromEntries(deviceEntities),
        entityNames: Object.fromEntries(found.map((id) => [id, nameOfEntity(id)])),
      };
    } catch (error) {
      this.logger.warn(`Reading devices of device blocks failed: ${String(error)}`);
      return NO_DEVICE_NAMES;
    }
  }

  /** Only words depend on them, so a flow opens without them as well. */
  private async loadRegistryEntries(
    entityIds: string[],
  ): Promise<Record<string, HaEntityRegistryEntry | null>> {
    try {
      return await this.editor.loadRegistryEntries(entityIds);
    } catch (error) {
      this.logger.warn(`Reading registry entries failed: ${String(error)}`);
      return {};
    }
  }
}

/** @throws BadRequestException `FLOW_UNSUPPORTED` for anything but automations and scripts. */
export function requireFlowKind(entityId: string): FlowKind {
  const domain = entityId.split(DOMAIN_SEPARATOR)[0];

  if (domain === FLOW_KIND.automation) return FLOW_KIND.automation;
  if (domain === FLOW_KIND.script) return FLOW_KIND.script;

  throw new BadRequestException(
    apiError({ message: MESSAGE_ID.flowUnsupported, details: { params: { entityId } } }),
  );
}

/** A flow made from a blueprint holds `use_blueprint` with its values, not steps of its own. */
function isFromBlueprint(config: Record<string, unknown>): boolean {
  return BLUEPRINT_KEY in config;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The blueprint's path ("homeassistant/motion_light.yaml") of a stored config, else null. */
function blueprintOf(stored: Record<string, unknown>): string | null {
  if (!isFromBlueprint(stored)) return null;
  const use = stored[BLUEPRINT_KEY];
  const path = typeof use === "object" && use !== null ? (use as { path?: unknown }).path : null;

  return typeof path === "string" && path !== "" ? path : "?";
}
