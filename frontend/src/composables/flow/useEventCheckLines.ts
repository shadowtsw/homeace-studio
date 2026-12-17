import { computed, inject, type ComputedRef, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { FLOW_TEMPLATES } from "@/components/flow/flowEditing";
import { useEventValuesStore } from "@/stores/eventValuesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { ConfigPath, DisplayFlow, EntityOption, FlowChange } from "@/types/editor";
import { eventTypesAt } from "@/utils/flow/eventCheckKinds";
import { allBlocks, checksOf, eventTriggerOf, triggerIdOf } from "@/utils/flow/eventChecks";
import { keysOfEntity, keysOfType, sendsEventValues } from "@/utils/flow/eventValues";
import { idNameOf, readsTriggerId, staleTriggerIdPart } from "@/utils/flow/ownTriggerIds";

import { useEventValuePicker } from "./useEventValuePicker";
import type { OpenMenuOptions } from "./useFlowPopover";

/** Shown for a value that is still to be filled in. */
const MISSING = "…";
/** The value name for which the link speaks of a button ("Weitere Taste prüfen …"). */
const BUTTON_KEY = "button";

/** The line under an event trigger, and the link that checks one more value (Fund 29). */
export type EventCheckLine = {
  text: string;
  more?: { label: string; open: (anchor: HTMLElement) => void };
};

/** What a flow hands down about event values: the lines, and the kinds a check is for. */
export type EventCheckLines = {
  lines: ComputedRef<Map<string, EventCheckLine>>;
  /** The kinds of event a condition's value at this path is checked for; null for any kind. */
  typesAt: (options: { path: ConfigPath; entityId: string }) => string[] | null;
};

/** The value names of this kind of event, else of the entity at all. */
function keysSeen(options: Parameters<typeof keysOfType>[0]): string[] {
  const ofType = keysOfType(options);
  return ofType.length > 0
    ? ofType
    : keysOfEntity({ entity: options.entity, history: options.history });
}

/**
 * The line under an "Ereignis empfangen" trigger of an entity that sends values (0.17.0, Fund 18):
 * never silently for every value. It names what "Dann" checks ("Geprüft in „Dann“: up; down") or
 * that it comes for every value and where that value is. By block id; nothing for other blocks.
 * Given the flow's menu (`openMenu`, `send`), a trigger of the flow itself gets a link that opens
 * the value menu of Fund 18 for it ("Weitere Taste prüfen …", 0.17.0, Fund 29).
 */
export function useEventCheckLines({
  flow,
  isLane = false,
  blockId = (id: string): string => id,
  openMenu,
  send,
}: {
  flow: Ref<DisplayFlow | null>;
  /** A blueprint place: its triggers are checked in the steps after it, not in its own "Dann". */
  isLane?: boolean;
  /** The id a block has on the page, where it differs from its id in the flow (a lane's steps). */
  blockId?: (id: string) => string;
  openMenu?: (options: OpenMenuOptions) => void;
  send?: (change: FlowChange) => void;
}): EventCheckLines {
  const { t } = useI18n();
  const lookups = useLookupsStore();
  const eventValues = useEventValuesStore();
  const picker = openMenu && send && !isLane ? useEventValuePicker({ flow, openMenu, send }) : null;

  // #region Link to one more value
  /** The link to one more value; "Weitere …" once one is checked, "Taste" only for a button. */
  function moreOf(options: {
    entity: EntityOption;
    eventType: string;
    keys: string[];
    hasChecks: boolean;
  }): EventCheckLine["more"] {
    if (!picker) return undefined;
    const { entity, eventType, keys, hasChecks } = options;
    const word = keys.includes(BUTTON_KEY) ? "button" : "other";

    return {
      label: t(`flow.eventCheck.${hasChecks ? "more" : "first"}.${word}`),
      open: (anchor) => picker.offer({ entity, eventType, anchor }),
    };
  }
  // #endregion Link to one more value

  // #region ID that stays
  /** The formulas of an automation whose trigger IDs follow kind and device (Fund 33). */
  const templates = inject(FLOW_TEMPLATES, null);
  /** The names event entities give a trigger ID, to tell another device's name. */
  const eventNames = computed(() =>
    lookups.entities.filter((item) => item.entityId.startsWith("event.")).map(idNameOf),
  );

  /**
   * " Die ID nennt noch „press“. …" when the ID HomeAce gave no longer fits and a formula reads it:
   * it stayed on purpose (owner 17.12., "ja b"). Empty otherwise.
   */
  function keptNote({ id, kinds, entity }: { id: string; kinds: string[]; entity?: EntityOption }) {
    if (!templates || !readsTriggerId({ templates: templates.value, id })) return "";
    const old = staleTriggerIdPart({
      id,
      kinds,
      knownKinds: entity?.attributeValues?.event_type ?? [],
      name: entity ? idNameOf(entity) : null,
      otherNames: eventNames.value,
    });
    return old ? ` ${t("flow.eventCheck.idKept", { old })}` : "";
  }
  // #endregion ID that stays

  // #region Lines
  const lines = computed(() => {
    const result = new Map<string, EventCheckLine>();
    const current = flow.value;
    if (!current) return result;

    const topIds = new Set(current.triggers.map((block) => block.id));
    const triggers = allBlocks([...current.triggers, ...current.actions]).filter(
      (block) => block.section === "trigger",
    );
    for (const block of triggers) {
      const trigger = eventTriggerOf(block.raw);
      if (!trigger) continue;
      const { entityId, types } = trigger;
      const entity = lookups.entities.find((item) => item.entityId === entityId);
      const isTop = !isLane && topIds.has(block.id);

      // What "Dann" checks for this trigger (only the flow's own triggers have such checks)
      const triggerId = triggerIdOf(block.raw);
      const checks =
        isTop && triggerId ? checksOf({ actions: current.actions, triggerId, entityId }) : [];
      const checkedKeys = [...new Set(checks.flatMap(({ combo }) => Object.keys(combo)))];
      const kept = isTop && triggerId ? keptNote({ id: triggerId, kinds: types, entity }) : "";

      const history = eventValues.historyOf(entityId);
      const [eventType = ""] = types;
      const sends = entity !== undefined && sendsEventValues(entity);
      const knownKeys = sends ? keysSeen({ entity, history, eventType }) : [];
      const keys = checkedKeys.length > 0 ? checkedKeys : knownKeys;
      if (keys.length === 0) continue;
      const keysText = keys.join(", ");

      // Only for one kind: for several, a pick would add a trigger of its own instead of this one
      const canAsk = sends && isTop && types.length === 1;
      const more = canAsk
        ? moreOf({ entity, eventType, keys, hasChecks: checks.length > 0 })
        : null;
      const withMore = more ? { more } : {};

      if (checks.length > 0) {
        const values = checks.map(({ combo }) =>
          keys.length === 1
            ? combo[keys[0] ?? ""] || MISSING
            : keys.map((key) => `${key} ${combo[key] || MISSING}`).join(" · "),
        );
        const text = t("flow.eventCheck.checked", {
          keys: keysText,
          values: [...new Set(values)].join("; "),
        });
        result.set(blockId(block.id), { text: text + kept, ...withMore });
        continue;
      }

      // The last value, when the last event was of this kind
      const lastValues =
        entity?.eventType && types.includes(entity.eventType)
          ? keys.map((key) => entity.eventValues?.[key]).filter(Boolean)
          : [];
      const last =
        lastValues.length > 0 ? t("flow.eventCheck.last", { values: lastValues.join(", ") }) : "";
      const key = isTop ? "flow.eventCheck.every" : "flow.eventCheck.everyAfter";
      const everyText = t(key, { keys: keysText, last }) + kept;
      result.set(blockId(block.id), { text: everyText, ...withMore });
    }

    return result;
  });
  // #endregion Lines

  // #region Kinds of a check
  function typesAt({ path, entityId }: { path: ConfigPath; entityId: string }): string[] | null {
    return flow.value ? eventTypesAt({ flow: flow.value, path, entityId }) : null;
  }
  // #endregion Kinds of a check

  return { lines, typesAt };
}
