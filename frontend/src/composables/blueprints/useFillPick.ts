import { computed, type Ref } from "vue";

import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { BlockSection, EditorCatalog } from "@/types/editor";
import {
  helperCandidatesFor,
  stepCandidatesFor,
  type FillCandidates,
  type FillRow,
  type FillScope,
} from "@/utils/blueprints/fillCandidates";
import { hasThing, isPickable, withoutThing, withThing } from "@/utils/blueprints/fillValues";
import { groupNotesOf, NO_GROUP_NOTES, type GroupNotes } from "@/utils/blueprints/groupNotes";
import { helperIdOf, helperValue, type HelperUse } from "@/utils/blueprints/helperValues";
import { kindOfRow, thingCandidatesFor } from "@/utils/blueprints/targetCandidates";

/**
 * What the fill list offers for the marked ingredient, which rows are ticked, and what a click
 * does (moved out of `BlueprintFillList`, 0.17.3): things (a target also its areas and devices,
 * Fund 59), the steps a place for own steps takes, or helpers for a value.
 */
export function useFillPick({
  ingredient,
  value,
  scope,
  search,
  catalog,
  slotSection,
  isSlot,
  helperUse,
  appendStep,
}: {
  ingredient: Readonly<Ref<Ingredient | null>>;
  value: Readonly<Ref<unknown>>;
  scope: Readonly<Ref<FillScope>>;
  search: Readonly<Ref<string>>;
  catalog: Readonly<Ref<EditorCatalog | null>>;
  slotSection: Readonly<Ref<BlockSection | null>>;
  isSlot: Readonly<Ref<boolean>>;
  helperUse: Readonly<Ref<HelperUse | null>>;
  /** A click in the list of a place for own steps: the step goes at its end (Fund 21). */
  appendStep: (key: string, entityId: string) => unknown;
}) {
  const fillStore = useBlueprintFillStore();
  const lookups = useLookupsStore();

  const candidates = computed((): FillCandidates | null => {
    const item = ingredient.value;
    if (!item) return null;
    const where = {
      entities: lookups.entitiesWithFolders,
      scope: scope.value,
      search: search.value,
    };
    if (isPickable(item)) {
      return thingCandidatesFor({
        ingredient: item,
        devices: fillStore.devices,
        home: fillStore.home,
        areas: lookups.areas,
        // A value of another domain set before stays ticked, so a click takes it out (owner 26.12.)
        isKept: (row) =>
          hasThing({ ingredient: item, value: value.value, id: row.id, kind: kindOfRow(row) }),
        ...where,
      });
    }
    if (isSlot.value && slotSection.value) {
      return stepCandidatesFor({ section: slotSection.value, catalog: catalog.value, ...where });
    }
    const use = helperUse.value;
    return use ? helperCandidatesFor({ domains: use.domains, ...where }) : null;
  });

  /** The quiet sentences about groups (0.17.3); only a thing's filter asks for a class. */
  const groupNotes = computed((): GroupNotes => {
    const item = ingredient.value;
    const rows = candidates.value;
    if (!item || !rows || !isPickable(item)) return NO_GROUP_NOTES;
    return groupNotesOf({ candidates: rows, ingredient: item, home: fillStore.home });
  });

  /** The helper the value takes now, for a value; else null. */
  const helperId = computed(() => {
    const item = ingredient.value;
    return item && helperUse.value ? helperIdOf({ field: item.field, value: value.value }) : null;
  });

  /** Ticked: what the value names. Steps can repeat, so nothing in a place's list is ticked. */
  function isChosen(row: FillRow): boolean {
    const item = ingredient.value;
    if (!item || isSlot.value) return false;
    if (helperUse.value) return helperId.value === row.id;
    return hasThing({ ingredient: item, value: value.value, id: row.id, kind: kindOfRow(row) });
  }

  /** A click takes it, or gives it back when it is in already (a value then has its default). */
  function toggle(row: FillRow): void {
    const item = ingredient.value;
    const session = fillStore.session;
    if (!item || !session) return;
    if (isSlot.value) {
      void appendStep(item.key, row.id);
      return;
    }
    const use = helperUse.value;
    if (use) {
      const next = isChosen(row)
        ? undefined
        : helperValue({ field: item.field, entityId: row.id, as: use.as });
      if (next !== null) session.setValue(item.key, next);
      return;
    }
    const change = { ingredient: item, value: value.value, id: row.id, kind: kindOfRow(row) };
    session.setValue(item.key, isChosen(row) ? withoutThing(change) : withThing(change));
  }

  return { candidates, groupNotes, isChosen, toggle };
}
