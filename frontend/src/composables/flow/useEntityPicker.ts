import { computed, reactive, ref, watch, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import type { EntityOption } from "@/types/editor";
import { isMatchWord } from "@/utils/flow/entityMatch";
import {
  CRITERIA_KEYS,
  NO_AREA,
  countByDevice,
  criterionOptions,
  groupByDevice,
  matchesCriteria,
  matchesQuery,
  suggestEntities,
  type CriterionKey,
  type PickerCriteria,
} from "@/utils/entities/entityPicker";

/** What the entity picker gets from its field. */
export type EntityPickerInput = {
  entities: EntityOption[];
  selected: string[];
  /** HA's requirement for this field; empty means any entity. */
  domains: string[];
  /** Of these domains only one device class, e.g. of all sensors only timestamps. */
  deviceClasses?: Record<string, string>;
  /** Entities the flow already uses, suggested first. */
  usedIds: string[];
  /** The automation's own area, for suggestions. */
  areaId: string | null;
  /** Action targets can take a whole area ("all lights in the living room"). */
  canPickArea: boolean;
};

/** A picked ID without an entity behind it: HA's word for every or no entity, or one that is gone. */
export type HeldRow = {
  id: string;
  name: string;
  /** The grey line under the name: why the row is there. */
  note: string;
  icon: string;
  /** The look of a row for something gone (red); "" for a word of HA. */
  rowClass: string;
};

type UseEntityPickerOptions = {
  /** The picker's props (reactive). */
  picker: Readonly<EntityPickerInput>;
  query: Ref<string>;
};

/**
 * The entity picker's state: what HA allows here, the criteria (area, label, kind) that combine
 * with "and", the search, and what the list shows (an area by device, results, or suggestions).
 */
export function useEntityPicker({ picker, query }: UseEntityPickerOptions) {
  const { t, te } = useI18n();

  const criteria = reactive<PickerCriteria>({ area: null, label: null, kind: null });
  /** The area criterion starts open: choosing an area is the usual way in. */
  const openCriterion = ref<CriterionKey | null>("area");

  const kindLabel = (domain: string): string =>
    te(`picker.kinds.${domain}`) ? t(`picker.kinds.${domain}`) : domain;

  /** "Lichter" for the filter hint; kinds without a plural keep their name. */
  const pluralKind = (domain: string): string =>
    te(`picker.plural.${domain}`) ? t(`picker.plural.${domain}`) : kindLabel(domain);

  // What HA allows, and which view the list shows
  /** Only what HA allows for this field. */
  const allowed = computed(() => picker.entities.filter(isAllowed));
  const deviceCounts = computed(() => countByDevice(picker.entities));
  const hasCriteria = computed(() => CRITERIA_KEYS.some((key) => criteria[key] !== null));
  const onlyArea = computed(() => {
    const isOnlyArea =
      !query.value.trim() && criteria.area !== null && !criteria.label && !criteria.kind;

    return isOnlyArea ? criteria.area : null;
  });
  const mode = computed(() => {
    if (onlyArea.value !== null) return "area";

    return query.value.trim() || hasCriteria.value ? "results" : "start";
  });

  // The lists
  const criterionChoices = computed(() =>
    openCriterion.value
      ? criterionOptions({ entities: allowed.value, key: openCriterion.value })
      : [],
  );
  const results = computed(() =>
    allowed.value.filter(
      (entity) =>
        matchesCriteria({ entity, criteria }) &&
        matchesQuery({ entity, query: query.value, kindLabel }),
    ),
  );
  const inArea = computed(() =>
    allowed.value.filter((entity) => matchesCriteria({ entity, criteria })),
  );
  const deviceGroups = computed(() => groupByDevice(inArea.value));
  /** What was chosen when the picker opened: what does not show cannot be taken away again. */
  const chosenIds = new Set(picker.selected);
  const suggested = computed(() => {
    const chosen = allowed.value.filter(({ entityId }) => chosenIds.has(entityId));
    const usedIds = new Set(picker.usedIds);
    const others = suggestEntities({ entities: allowed.value, usedIds, areaId: picker.areaId });

    return [...chosen, ...others.filter(({ entityId }) => !chosenIds.has(entityId))];
  });
  const areaName = computed(
    () => picker.entities.find((entity) => entity.areaId === picker.areaId)?.areaName ?? null,
  );

  /** "All lights · Living room": only for action targets with a known kind and a real area. */
  const areaTarget = computed(() => {
    const canTargetArea = picker.canPickArea && picker.domains.length > 0;
    if (!canTargetArea || onlyArea.value === NO_AREA) return null;

    const first = inArea.value.find((entity) => entity.areaId);

    return first?.areaId && first.areaName
      ? { areaId: first.areaId, areaName: first.areaName, count: inArea.value.length }
      : null;
  });
  const pluralKinds = computed(() =>
    picker.domains.length === 1 && te(`picker.plural.${picker.domains[0]}`)
      ? t(`picker.plural.${picker.domains[0]}`)
      : t("picker.plural.other"),
  );

  /**
   * Picked IDs without an entity, so they can still be seen and removed: HA's words for every and
   * no entity in the app's words, saying before the click that a pick beside them replaces them
   * (Fund 64, owner 21.12.), and entities HA no longer has.
   */
  const heldRows = computed((): HeldRow[] =>
    picker.selected
      .filter((id) => !picker.entities.some((entity) => entity.entityId === id))
      .map((id) =>
        isMatchWord(id)
          ? {
              id,
              name: t(`picker.matchWords.${id.toLowerCase()}`),
              note: t("picker.alone"),
              icon: "mdi-select-all",
              rowClass: "",
            }
          : {
              id,
              name: id,
              note: t("picker.gone"),
              icon: "mdi-link-variant-off",
              rowClass: "entity-picker__row--gone",
            },
      ),
  );

  function isAllowed({ domain, deviceClass }: EntityOption): boolean {
    const isOfDomain = picker.domains.length === 0 || picker.domains.includes(domain);
    const needed = picker.deviceClasses?.[domain];

    return isOfDomain && (needed === undefined || needed === deviceClass);
  }

  // Criteria chips
  /** Opens a criterion's values, or closes them when it is open already. */
  function toggleOpen(key: CriterionKey): void {
    openCriterion.value = openCriterion.value === key ? null : key;
  }

  /**
   * One value per criterion, like radio buttons: another chip switches, the chosen one clears.
   * Choosing closes the values, so the results below get the room (the chip still shows the choice).
   */
  function toggleCriterion({ key, value }: { key: CriterionKey; value: string }): void {
    criteria[key] = criteria[key] === value ? null : value;
    if (criteria[key] !== null) openCriterion.value = null;
  }

  function resetCriteria(): void {
    for (const key of CRITERIA_KEYS) criteria[key] = null;
  }

  // Typing searches everything; the open chips would only push the results down.
  watch(query, (text) => {
    if (text.trim() && openCriterion.value === "area" && criteria.area === null) {
      openCriterion.value = null;
    }
  });

  return {
    criteria,
    openCriterion,
    kindLabel,
    pluralKind,
    deviceCounts,
    hasCriteria,
    mode,
    criterionChoices,
    results,
    deviceGroups,
    suggested,
    areaName,
    areaTarget,
    pluralKinds,
    heldRows,
    toggleOpen,
    toggleCriterion,
    resetCriteria,
  };
}
