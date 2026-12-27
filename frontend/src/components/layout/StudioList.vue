<template>
  <!-- A blueprint being filled in, or a marked thing of a finished one: what can go in (A3, A4) -->
  <BlueprintFillList
    v-if="fillStore.isListShown"
    @open-nav="emit('openNav')"
    @open-detail="emit('openDetail')"
  />
  <CheckupList
    v-else-if="studio.category === CATEGORY_FILTER.checkup"
    :is-card-shown="isPageShown"
    @open-card="emit('openCard')"
    @open-nav="emit('openNav')"
  />
  <BlueprintList
    v-else-if="studio.category === CATEGORY_FILTER.blueprints"
    :is-blueprint-shown="isPageShown && !importStore.isOpen"
    @open="openBlueprint"
    @fetch="openImport"
    @open-nav="emit('openNav')"
  />
  <EntryList
    v-else
    :entries="data.visibleEntries.value"
    :entities="data.visibleEntities.value"
    :disabled-entity-count="data.disabledEntityCount.value"
    :group-hidden-count="data.groupHiddenCount.value"
    :group-misfit-count="data.groupMisfitCount.value"
    :is-hiding-group-misfits="data.isHidingGroupMisfits.value"
    :scope-counts="data.scopeCounts.value"
    :scope-totals="data.scopeTotals.value"
    :everywhere-counts="data.everywhereCounts.value"
    :unsaved-ids="unsavedIds"
    :area-view="areaView"
    @duplicate="duplicateFromList"
    @rename="(entityId, name) => entryActions.renameInPlace({ entityId, name })"
    @select="(entityId) => emit('select', entityId)"
    @open-nav="emit('openNav')"
    @create="onCreate"
    @add-folder="create.startFolder"
    @from-blueprint="(opening) => emit('fromBlueprint', opening)"
    @move-checked-entities="entityMove.start([...studio.checkedEntityIds])"
    @uncategorize-checked-entities="
      entityMove.move({ entityIds: [...studio.checkedEntityIds], categoryPath: null })
    "
    @set-area-checked-entities="entityActions.openBulkArea([...studio.checkedEntityIds])"
    @label-checked-entities="(bar) => emit('labelCheckedEntities', bar)"
    @more-checked-entities="entityActions.openBulkMore([...studio.checkedEntityIds])"
    @group-checked-entities="newGroup.startFrom([...studio.checkedEntityIds])"
    @move-checked="actions.startMoveMany([...studio.checkedIds])"
    @uncategorize-checked="
      actions.moveEntries({ entityIds: [...studio.checkedIds], categoryPath: null })
    "
    @set-area-checked="areas.startSetArea([...studio.checkedIds])"
    @act="(entry, action) => entryActions.act({ entry, action })"
    @label-checked="(bar) => emit('labelChecked', bar)"
  />
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import BlueprintFillList from "@/components/blueprints/fill/BlueprintFillList.vue";
import BlueprintList from "@/components/blueprints/BlueprintList.vue";
import CheckupList from "@/components/checkup/CheckupList.vue";
import EntryList from "@/components/entries/list/EntryList.vue";
import type { useCategoryActions } from "@/composables/actions/useCategoryActions";
import type { useCreateActions } from "@/composables/actions/useCreateActions";
import type { useEntityActions } from "@/composables/actions/useEntityActions";
import type { useEntityBulkMove } from "@/composables/actions/useEntityBulkMove";
import type { useEntryActions } from "@/composables/actions/useEntryActions";
import type { MenuOpening } from "@/composables/blueprints/useFromBlueprint";
import type { useStudioData } from "@/composables/studio/useStudioData";
import { useNewGroup } from "@/composables/groups/useNewGroup";
import { CATEGORY_FILTER, NEW_ENTRY_KIND, type NewEntryKind } from "@/constants/entries";
import type { BlueprintListRow } from "@/services/blueprintsService";
import { useAreasStore } from "@/stores/areasStore";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useBlueprintImportStore } from "@/stores/blueprintImportStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useEntryAreasStore } from "@/stores/entryAreasStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { areaNote, type AreaListView } from "@/utils/areas/areaNotes";
import { areaOfFilter } from "@/utils/entries/entryFilter";

/** The list column: the check-up, or the entries and entities of the pick, with ticking. */
const props = defineProps<{
  data: ReturnType<typeof useStudioData>;
  actions: ReturnType<typeof useCategoryActions>;
  create: ReturnType<typeof useCreateActions>;
  entryActions: ReturnType<typeof useEntryActions>;
  /** Several ticked entities into a folder at once. */
  entityMove: ReturnType<typeof useEntityBulkMove>;
  /** Area and "Weitere …" for ticked entities. */
  entityActions: ReturnType<typeof useEntityActions>;
  /** Entries with unsaved edits: flows, helper settings and scenes. */
  unsavedIds: Set<string>;
}>();

const emit = defineEmits<{
  select: [entityId: string];
  /** A check-up card was picked; the page shows its content in the detail column. */
  openCard: [];
  /** Narrow screens: show the navigation as a drawer. */
  openNav: [];
  /** A click in the fill list changed the flow: phones show the detail layer. */
  openDetail: [];
  /** The labels button of the bulk bar: the picker opens (or closes) at the bar. */
  labelChecked: [bar: HTMLElement];
  /** The same for ticked plain entities. */
  labelCheckedEntities: [bar: HTMLElement];
  /** "Neu → Aus Blueprint …": the page opens the blueprints as a menu at the button. */
  fromBlueprint: [opening: MenuOpening];
}>();

const { t } = useI18n();
const studio = useStudioStore();
const areas = useAreasStore();
const entriesStore = useEntriesStore();
const entryAreas = useEntryAreasStore();
const lookups = useLookupsStore();
const blueprints = useBlueprintsStore();
const fillStore = useBlueprintFillStore();
const importStore = useBlueprintImportStore();
const detailTabs = useDetailTabsStore();

/** The details show the picked card or blueprint: no entry is open, no empty tab in front of it. */
const isPageShown = computed(() => !studio.selectedEntityId && !detailTabs.isEmptyInFront);

/** A blueprint row: it shows in the detail column like a check-up card, no entry open. */
function openBlueprint(row: BlueprintListRow): void {
  importStore.close();
  blueprints.pick(row);
  emit("openCard");
}

/** "Blueprint holen" (A5): the import page in the detail column, nothing saved until confirmed. */
function openImport(): void {
  importStore.open();
  studio.selectEntry(null);
  emit("openCard");
}

/** Title and per-row reasons while an area is selected. */
const areaView = computed((): AreaListView | null => {
  const areaId = areaOfFilter(studio.category);

  if (areaId === undefined) return null;
  if (areaId === null)
    return { name: t("areas.none"), subtitle: t("areas.noneSubtitle"), notes: {} };

  const name =
    props.data.areaNav.value.find((area) => area.areaId === areaId)?.name ??
    lookups.areas.find((area) => area.areaId === areaId)?.name ??
    areaId;
  const texts = {
    via: (source: "uses" | "usedBy", via: string) => t(`areas.via.${source}`, { name: via }),
    alsoIn: (names: string) => t("areas.alsoIn", { names }),
  };
  const notes = Object.fromEntries(
    props.data.visibleEntries.value.map((entry) => [
      entry.entityId,
      areaNote({ links: entryAreas.linksOf(entry.entityId), areaId, texts }),
    ]),
  );

  const isEmpty = !props.data.areaNav.value.some(
    (area) => area.areaId === areaId && area.count > 0,
  );

  return { name, subtitle: isEmpty ? t("areas.emptySubtitle") : t("areas.subtitle"), notes };
});

/** A group not in HA yet: from "Neu", or from ticked entities. */
const newGroup = useNewGroup({
  select: (entityId) => emit("select", entityId),
  currentFolder: () => props.data.currentFolder.value,
});

/**
 * "Neu" in the list: automations, scripts and scenes get a name dialog, helpers their own; a group
 * opens as a draft in the detail column.
 */
function onCreate(kind: NewEntryKind): void {
  if (kind === NEW_ENTRY_KIND.group) newGroup.start();
  else if (kind === NEW_ENTRY_KIND.helper) props.create.openHelperDialog();
  else props.create.openFlowDialog(kind);
}

function duplicateFromList(entityId: string): void {
  const entry = entriesStore.entries.find((item) => item.entityId === entityId);
  if (entry) void props.entryActions.duplicate({ entry, place: "list" });
}
</script>
