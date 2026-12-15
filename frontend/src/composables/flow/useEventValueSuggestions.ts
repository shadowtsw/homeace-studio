import { computed, inject, watch, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { FLOW_EVENT_LINES } from "@/components/flow/flowEditing";
import { useStateText } from "@/composables/texts/useStateText";
import { useEventValuesStore } from "@/stores/eventValuesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { ChoiceOption, ConfigPath, ValueEditor } from "@/types/editor";
import { keysOfEntity, sendsEventValues, valuesOfKey } from "@/utils/flow/eventValues";

/** The value name for which the note speaks of a button ("Fehlt eine Taste?"). */
const BUTTON_KEY = "button";
/** Days of history the backend reads (`EVENT_HISTORY_DAYS`), for the notes. */
const HISTORY_DAYS = 10;

/**
 * The values an attribute of an event entity had (0.17.0, Fund 29): the window of "Attribut button
 * ist …" offers what the menu of Fund 18 offers, as suggestions to click. From HA's history, for
 * the kind the Wenn / Dann checks (else every kind), and what comes live while it is open ("Gerade
 * gekommen"). Nothing for any other value.
 */
export function useEventValueSuggestions({
  editor,
  path,
}: {
  editor: Ref<ValueEditor>;
  path: Ref<ConfigPath>;
}) {
  const { t } = useI18n();
  const lookups = useLookupsStore();
  const store = useEventValuesStore();
  const stateText = useStateText();
  const checks = inject(FLOW_EVENT_LINES, null);

  /** The one event entity and its value name, when the value is one it sends. */
  const source = computed(() => {
    const current = editor.value;
    const key = current.type === "values" ? current.stateOf?.attribute : undefined;
    const ids = current.type === "values" ? (current.stateOf?.entityIds ?? []) : [];
    if (!key || ids.length !== 1) return null;

    const entity = lookups.entities.find((item) => item.entityId === ids[0]);
    if (!entity || !sendsEventValues(entity)) return null;
    const history = store.historyOf(entity.entityId);
    const of = { entityIds: [entity.entityId], attribute: key };

    return keysOfEntity({ entity, history }).includes(key) ? { entity, key, history, of } : null;
  });

  // Reads the history once the window knows the entity (cached for a while, like the menu's)
  watch(
    () => source.value?.entity.entityId,
    (entityId) => {
      if (entityId) void store.load(entityId);
    },
    { immediate: true },
  );

  const options = computed((): ChoiceOption[] => {
    if (!source.value) return [];
    const { entity, key, history, of } = source.value;
    const eventTypes = checks?.typesAt({ path: path.value, entityId: entity.entityId }) ?? null;
    const learned = store.learnedOf(entity.entityId);

    return valuesOfKey({ entity, history, learned, key, eventTypes }).map(
      ({ value, isLearned }) => ({
        value,
        // In the words the chosen values have above, so one value reads the same in both places
        label: stateText({ state: value, of }),
        ...(isLearned ? { sub: t("flow.drop.eventValues.learned") } : {}),
      }),
    );
  });

  /** "Fehlt eine Taste? Drück sie jetzt …", first, as in the menu. */
  const learnNote = computed(() => {
    if (!source.value) return null;
    const isButton = source.value.key === BUTTON_KEY;

    return t(`flow.drop.eventValues.${isButton ? "learnButton" : "learnOther"}`);
  });

  /** Where the values come from, last: being read, read, or not readable. */
  const sourceNote = computed(() => {
    if (!source.value) return null;
    const status = store.statusOf(source.value.entity.entityId);
    if (status === "failed") return t("flow.drop.eventValues.failed");
    const key = status === "loading" && !source.value.history ? "loading" : "history";

    return t(`flow.drop.eventValues.${key}`, { days: HISTORY_DAYS });
  });

  return { options, learnNote, sourceNote };
}
