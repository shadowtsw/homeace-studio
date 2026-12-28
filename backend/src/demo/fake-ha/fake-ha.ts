import { HaCommandError } from "../../ha/ha-command.error";
import { HA_COMMAND, HA_REST_PATH } from "../../ha/ha.constants";
import type { DemoHome } from "../demo-home";
import { createArea, deleteArea, updateArea } from "./areas";
import {
  blueprintUsers,
  deleteBlueprint,
  isBlueprintSearch,
  listBlueprints,
  saveBlueprint,
  substituteBlueprint,
} from "./blueprints";
import { categoryList, createCategory, deleteCategory, renameCategory } from "./categories";
import { createData, type FakeHaData } from "./data";
import {
  deleteFlow,
  flowConfigOf,
  getTrace,
  keepConfigsOfRuns,
  listTraces,
  readFlow,
  saveFlow,
} from "./flows";
import { deleteConfigEntryPath, isConfigEntryPath, postConfigEntryFlow, seedGroup } from "./groups";
import { seedTemplate } from "./template-helpers";
import { DISPLAY_UNITS } from "./display";
import { helperCommand } from "./helpers";
import { historyDuringPeriod } from "./history";
import { validateConfig } from "./loading";
import { renderDemoTemplate } from "./templates";
import { createLabel, deleteLabel, updateLabel } from "./labels";
import {
  addEntity,
  entitiesEvent,
  entriesOf,
  requireEntity,
  updateDevice,
  updateEntity,
} from "./registry";
import { deleteScene, readScene, saveScene } from "./scenes";
import { callService } from "./services";
import { demoNamesAnswer } from "../../blueprints/repositories/names-question";
import { TEMPLATES_HA_COMMAND } from "../../templates/templates.constants";
import { DEMO_HA_VERSION } from "../demo.constants";
import { ERROR_CODE, text, type EventHandler, type Payload } from "./shared";

const FALLBACK_LANGUAGE = "en";

export type CallOptions = {
  type: string;
  payload?: Payload;
};

export type SubscribeOptions = {
  eventType: string;
  handler: EventHandler;
};

export type RestPostOptions = {
  path: string;
  body: unknown;
};

/**
 * A small Home Assistant in memory for demo mode.
 *
 * Answers the WebSocket commands and REST calls HomeAce Studio uses, with HA's shapes and the
 * same rules where they matter (one category list per scope, duplicate names refused, saving a new
 * automation registers its entity). Changes fire HA's events, so live updates work as well.
 * This class only routes; one module per topic next to it does the work on the shared data.
 */
export class FakeHa {
  private readonly ha: FakeHaData;
  /** The unit HA shows temperatures in (its general settings); tests switch it to °F. */
  temperatureUnit = "°C";

  /**
   * Like HA before 2026.5: a template binary sensor's options dialog has no device class, HA takes
   * it only when the helper is created. Tests switch it on.
   */
  set binaryDeviceClassOnlyOnCreate(value: boolean) {
    this.ha.binaryDeviceClassOnlyOnCreate = value;
  }

  constructor(home: DemoHome) {
    this.ha = createData(home);

    for (const entity of home.entities) {
      addEntity({ ha: this.ha, entity });
      seedGroup({ ha: this.ha, entity });
      seedTemplate({ ha: this.ha, entity });
    }
    keepConfigsOfRuns(this.ha);
    this.ha.isSeeded = true;
  }

  /** Dialogs of group helpers that are still open; HA keeps them until they are closed. */
  get openGroupDialogs(): number {
    return this.ha.groupFlows.size;
  }

  /** Answers one WebSocket command like HA would, or throws {@link HaCommandError}. */
  call({ type, payload = {} }: CallOptions): unknown {
    const { ha } = this;

    switch (type) {
      case HA_COMMAND.getStates:
        return structuredClone([...ha.states.values()]);
      case HA_COMMAND.entityRegistryList:
        return structuredClone([...ha.registry.values()]);
      case HA_COMMAND.entityRegistryGet:
        return structuredClone(requireEntity({ ha, entityId: String(payload.entity_id) }));
      case HA_COMMAND.entityRegistryGetEntries:
        return structuredClone(entriesOf({ ha, entityIds: payload.entity_ids }));
      case HA_COMMAND.entityRegistryUpdate:
        return updateEntity({ ha, payload });
      case HA_COMMAND.categoryRegistryList:
        return structuredClone(categoryList({ ha, scope: payload.scope }));
      case HA_COMMAND.categoryRegistryCreate:
        return createCategory({ ha, payload });
      case HA_COMMAND.categoryRegistryUpdate:
        return renameCategory({ ha, payload });
      case HA_COMMAND.categoryRegistryDelete:
        return deleteCategory({ ha, payload });
      case HA_COMMAND.labelRegistryList:
        return structuredClone(ha.labels);
      case HA_COMMAND.labelRegistryCreate:
        return createLabel({ ha, payload });
      case HA_COMMAND.labelRegistryUpdate:
        return updateLabel({ ha, payload });
      case HA_COMMAND.labelRegistryDelete:
        return deleteLabel({ ha, payload });
      case HA_COMMAND.deviceRegistryList:
        return structuredClone([...ha.devices.values()]);
      case HA_COMMAND.deviceRegistryUpdate:
        return updateDevice({ ha, payload });
      case HA_COMMAND.sensorConvertibleUnits:
      case HA_COMMAND.numberConvertibleUnits:
        return { units: [...(DISPLAY_UNITS[String(payload.device_class)] ?? [])] };
      case HA_COMMAND.areaRegistryList:
        return structuredClone(ha.areas);
      case HA_COMMAND.floorRegistryList:
        return structuredClone(ha.home.floors);
      case HA_COMMAND.tagList:
        return structuredClone(ha.home.tags);
      // A card, no icon pack: the demo runs outside HA, where packs cannot load anyway
      case HA_COMMAND.lovelaceResources:
        return [{ id: "1", type: "module", url: "/local/community/lovelace-mushroom/mushroom.js" }];
      case HA_COMMAND.traceList:
        return listTraces({ ha, payload });
      case HA_COMMAND.traceGet:
        return getTrace({ ha, payload });
      case HA_COMMAND.historyDuringPeriod:
        return historyDuringPeriod({ ha, payload });
      case HA_COMMAND.areaRegistryCreate:
        return createArea({ ha, payload });
      case HA_COMMAND.areaRegistryUpdate:
        return updateArea({ ha, payload });
      case HA_COMMAND.areaRegistryDelete:
        return deleteArea({ ha, payload });
      case HA_COMMAND.configEntriesGet:
        return structuredClone(
          ha.configEntries.filter(
            (entry) => !payload.domain || entry.domain === text(payload.domain),
          ),
        );
      case HA_COMMAND.manifestList:
        return structuredClone(ha.home.integrations);
      case HA_COMMAND.callService:
        return callService({ ha, payload });
      case HA_COMMAND.getServices:
        return structuredClone(ha.home.services);
      case HA_COMMAND.getTranslations:
        return { resources: this.translations(payload) };
      case HA_COMMAND.automationConfig:
        return {
          config: flowConfigOf({ ha, kind: "automation", entityId: String(payload.entity_id) }),
        };
      case HA_COMMAND.scriptConfig:
        return {
          config: flowConfigOf({ ha, kind: "script", entityId: String(payload.entity_id) }),
        };
      case HA_COMMAND.getConfig:
        // The demo's schedules run on the server's clock (fake-ha/schedules.ts), so its zone is HA's
        return {
          // The demo's HA is never starting
          state: "RUNNING",
          version: DEMO_HA_VERSION,
          unit_system: { temperature: this.temperatureUnit },
          time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        };
      case HA_COMMAND.unsubscribeEvents:
        return null;
      case HA_COMMAND.blueprintList:
        return listBlueprints({ ha, payload });
      case HA_COMMAND.blueprintSubstitute:
        return substituteBlueprint({ ha, payload });
      case HA_COMMAND.blueprintSave:
        return saveBlueprint({ ha, payload });
      case HA_COMMAND.validateConfig:
        return validateConfig({ ha, payload });
      case HA_COMMAND.blueprintDelete:
        return deleteBlueprint({ ha, payload });
      case HA_COMMAND.searchRelated:
        if (isBlueprintSearch(payload)) return blueprintUsers({ ha, payload });
        return helperCommand({ ha, type, payload });
      default:
        return helperCommand({ ha, type, payload });
    }
  }

  /** First event of a subscription command: which kinds of triggers there are, states … */
  snapshot({ type, payload = {} }: CallOptions): unknown {
    switch (type) {
      case HA_COMMAND.triggerPlatformsSubscribe:
        return structuredClone(this.ha.home.triggers);
      case HA_COMMAND.conditionPlatformsSubscribe:
        return structuredClone(this.ha.home.conditions);
      case HA_COMMAND.subscribeEntities:
        return structuredClone(entitiesEvent({ ha: this.ha, entityIds: payload.entity_ids }));
      case TEMPLATES_HA_COMMAND.renderTemplate: {
        const names = demoNamesAnswer(text(payload.template), payload.variables);
        if (names !== null) return { result: names, listeners: {} };
        return renderDemoTemplate({ template: text(payload.template), states: this.ha.states });
      }
      default:
        throw new HaCommandError(ERROR_CODE.unknownCommand, `Unknown command ${type}`);
    }
  }

  subscribe({ eventType, handler }: SubscribeOptions): void {
    this.ha.handlers.set(eventType, [...(this.ha.handlers.get(eventType) ?? []), handler]);
  }

  /** REST GET below `/api`; null for unknown resources, like HA's 404. */
  restGet(path: string): unknown {
    if (path.startsWith(HA_REST_PATH.sceneConfig)) return readScene({ ha: this.ha, path });
    return readFlow({ ha: this.ha, path });
  }

  /**
   * REST POST below `/api`: saves a scene, automation or script (a new key creates its entity), or
   * goes a step in a group helper's dialog.
   */
  restPost({ path, body }: RestPostOptions): unknown {
    if (isConfigEntryPath(path)) return postConfigEntryFlow({ ha: this.ha, path, body });
    if (path.startsWith(HA_REST_PATH.sceneConfig)) return saveScene({ ha: this.ha, path, body });
    return saveFlow({ ha: this.ha, path, body });
  }

  /** REST DELETE below `/api`: removes a scene, automation, script or config entry, or closes a dialog. */
  restDelete(path: string): void {
    if (isConfigEntryPath(path)) return deleteConfigEntryPath({ ha: this.ha, path });
    if (path.startsWith(HA_REST_PATH.sceneConfig)) return deleteScene({ ha: this.ha, path });
    deleteFlow({ ha: this.ha, path });
  }

  private translations(payload: Payload): Record<string, string> {
    const { translations } = this.ha.home;
    const category = String(payload.category);
    const texts =
      translations[String(payload.language)]?.[category] ??
      translations[FALLBACK_LANGUAGE]?.[category] ??
      {};

    return structuredClone(texts);
  }
}
