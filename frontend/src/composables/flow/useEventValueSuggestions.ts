import { computed, inject, watch, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { FLOW_EVENT_LINES } from "@/composables/flow/flowEditing";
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

  /** The kinds its Wenn / Dann checks ("Auslöser ist …" beside it); null for every kind. */
  const eventTypes = computed((): string[] | null => {
    if (!source.value) return null;
    return checks?.typesAt({ path: path.value, entityId: source.value.entity.entityId }) ?? null;
  });

  const options = computed((): ChoiceOption[] => {
    if (!source.value) return [];
    const { entity, key, history, of } = source.value;
    const learned = store.learnedOf(entity.entityId);

    return valuesOfKey({ entity, history, learned, key, eventTypes: eventTypes.value }).map(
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

  /**
   * Where the values come from, last: being read, read, or not readable. Filtered by kind, the
   * line names it in HA's word ("… für „Einfachdruck“"), so values of other kinds are not missed
   * silently (owner 15.12.).
   */
  const sourceNote = computed(() => {
    if (!source.value) return null;
    const status = store.statusOf(source.value.entity.entityId);
    if (status === "failed") return t("flow.drop.eventValues.failed");
    if (status === "loading" && !source.value.history) {
      return t("flow.drop.eventValues.loading", { days: HISTORY_DAYS });
    }
    const of = { ...source.value.of, attribute: "event_type" };
    const kinds = eventTypes.value?.map((eventType) => stateText({ state: eventType, of }));
    if (!kinds) return t("flow.drop.eventValues.history", { days: HISTORY_DAYS });

    return t("flow.drop.eventValues.historyFor", { days: HISTORY_DAYS, kinds: kinds.join(", ") });
  });

  return { options, learnNote, sourceNote };
}
