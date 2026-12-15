import { computed, type ComputedRef, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useEventValuesStore } from "@/stores/eventValuesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { DisplayFlow } from "@/types/editor";
import { allBlocks, checksOf, eventTriggerOf } from "@/utils/flow/eventChecks";
import { keysOfEntity, keysOfType, sendsEventValues } from "@/utils/flow/eventValues";

/** Shown for a value that is still to be filled in. */
const MISSING = "…";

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
 */
export function useEventCheckLines({
  flow,
  isLane = false,
}: {
  flow: Ref<DisplayFlow | null>;
  /** A blueprint place: its triggers are checked in the steps after it, not in its own "Dann". */
  isLane?: boolean;
}): ComputedRef<Map<string, string>> {
  const { t } = useI18n();
  const lookups = useLookupsStore();
  const eventValues = useEventValuesStore();

  return computed(() => {
    const lines = new Map<string, string>();
    const current = flow.value;
    if (!current) return lines;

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
      const raw = block.raw as Record<string, unknown>;
      const triggerId = typeof raw.id === "string" && raw.id !== "" ? raw.id : null;
      const checks =
        isTop && triggerId ? checksOf({ actions: current.actions, triggerId, entityId }) : [];
      const checkedKeys = [...new Set(checks.flatMap(({ combo }) => Object.keys(combo)))];

      const history = eventValues.historyOf(entityId);
      const [eventType = ""] = types;
      const knownKeys =
        entity && sendsEventValues(entity) ? keysSeen({ entity, history, eventType }) : [];
      const keys = checkedKeys.length > 0 ? checkedKeys : knownKeys;
      if (keys.length === 0) continue;
      const keysText = keys.join(", ");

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
        lines.set(block.id, text);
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
      lines.set(block.id, t(key, { keys: keysText, last }));
    }

    return lines;
  });
}
