<template>
  <section class="entry-list">
    <EntryListHead
      :title="title"
      :is-real-category="isRealCategory"
      :scope-counts="scopeCounts"
      :scope-totals="scopeTotals"
      :disabled-entity-count="disabledEntityCount"
      :group-misfit-count="groupMisfitCount"
      :is-hiding-group-misfits="isHidingGroupMisfits"
      @open-nav="emit('openNav')"
      @create="(kind) => emit('create', kind)"
      @add-folder="addFolder"
      @from-blueprint="(opening) => emit('fromBlueprint', opening)"
    />

    <div
      class="entry-list__body"
      :class="{ 'entry-list__body--docked': isDocked }"
      :style="dockRoomStyle"
    >
      <GroupDraftRow
        v-if="groupDrafts.newGroup && isDraftHere"
        :draft="groupDrafts.newGroup"
        :is-selected="studio.selectedEntityId === NEW_GROUP_ID"
        :has-unsaved-changes="unsavedIds.has(NEW_GROUP_ID)"
        @select="(entityId) => emit('select', entityId)"
      />
      <!-- Left out for the open group: the row under the tabs says how many, so no "nothing found" -->
      <EntryListEmpty
        v-if="entries.length === 0 && entities.length === 0 && groupHiddenCount === 0"
        :scopes="studio.scopes"
        :counts="scopeCounts"
        :place="category === CATEGORY_FILTER.all ? null : title.name"
        :search="studio.search"
        :is-real-category="isRealCategory"
        :everywhere-counts="everywhereCounts"
        @select-scope="(scope) => studio.selectScope(scope)"
        @toggle-scope="(scope) => studio.toggleListScope(scope)"
        @clear-search="studio.search = ''"
        @search-everywhere="searchEverywhere"
      />

      <template v-for="group in groups" :key="group.path ?? ''">
        <ListGroupHead
          :name="groupLabel(group.path)"
          :count="group.entries.length + group.entities.length"
          :is-open="isOpen(group)"
          @toggle="toggleGroup(group)"
        />
        <EntryListRow
          v-for="entry in isOpen(group) ? group.entries : []"
          :key="entry.entityId"
          :entry="entry"
          :is-selected="entry.entityId === studio.selectedEntityId"
          :has-unsaved-changes="unsavedIds.has(entry.entityId)"
          :is-checked="studio.checkedIds.has(entry.entityId)"
          :is-check-active="studio.checkedIds.size > 0"
          :area-note="areaView ? (areaView.notes[entry.entityId] ?? '') : undefined"
          :is-renaming="entry.entityId === renamingId"
          :is-labels-visible="settings.isListLabelsVisible"
          :is-technical-details-visible="settings.isTechnicalDetailsVisible"
          @start-rename="studio.startRename({ entityId: entry.entityId, place: 'list' })"
          @duplicate="emit('duplicate', entry.entityId)"
          @rename="(name) => emit('rename', entry.entityId, name)"
          @cancel-rename="studio.stopRename()"
          @check="onCheck"
          @select="(entityId) => emit('select', entityId)"
          @act="(item, action) => emit('act', item, action)"
        />
        <ListGroupEntities
          v-if="isOpen(group) && group.entities.length > 0"
          :entities="shownEntities(group)"
          :hidden-count="group.entities.length - shownEntities(group).length"
          :hidden-open-name="hiddenOpenName(group)"
          :has-entries="group.entries.length > 0"
          :is-area-shown="!areaView"
          @select="(entityId) => emit('select', entityId)"
          @check="onEntityCheck"
          @more="showMoreEntities(group)"
        />
      </template>

      <p v-if="studio.isShowingEntities && isRealCategory && !hasEntities" class="entry-list__hint">
        <span class="mdi mdi-devices" />{{ t("list.noEntitiesHere") }}
      </p>
    </div>
    <!-- Floats over the list, so ticking never pushes the rows away from the pointer -->
    <div v-if="isDocked" ref="dock" class="entry-list__dock">
      <EntryBulkBar
        v-if="studio.checkedIds.size > 0"
        :count="studio.checkedIds.size"
        :is-waiting="isEntryMoveWaiting"
        @move="emit('moveChecked')"
        @set-area="emit('setAreaChecked')"
        @label="(bar) => emit('labelChecked', bar)"
        @take-out="emit('uncategorizeChecked')"
        @check-all="checkAll"
        @clear="clearChecked"
      />

      <EntityBulkBar
        v-else
        :count="studio.checkedEntityIds.size"
        :is-waiting="isEntityMoveWaiting"
        @move="emit('moveCheckedEntities')"
        @set-area="emit('setAreaCheckedEntities')"
        @label="(bar) => emit('labelCheckedEntities', bar)"
        @more="emit('moreCheckedEntities')"
        @take-out="emit('uncategorizeCheckedEntities')"
        @group="emit('groupCheckedEntities')"
        @check-all="checkAllEntities"
        @clear="clearCheckedEntities"
      />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, toRef, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import GroupDraftRow from "@/components/helpers/groups/GroupDraftRow.vue";
import { useDockRoom } from "@/composables/entryList/useDockRoom";
import { useListArrowKeys } from "@/composables/entryList/useListArrowKeys";
import { useListGroups } from "@/composables/entryList/useListGroups";
import { useListTicking } from "@/composables/entryList/useListTicking";
import type { MenuOpening } from "@/composables/blueprints/useFromBlueprint";
import { useListTitle } from "@/composables/entryList/useListTitle";
import {
  CATEGORY_FILTER,
  CATEGORY_SEPARATOR,
  ENTRY_KIND,
  SCOPE_ALL,
  type EntryAction,
  type ListScope,
  type NewEntryKind,
} from "@/constants/entries";
import { NEW_GROUP_ID } from "@/constants/groupHelpers";
import { useGroupDraftsStore } from "@/stores/groupDraftsStore";
import { useMoveProgressStore } from "@/stores/moveProgressStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useStudioStore } from "@/stores/studioStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";
import type { AreaListView } from "@/utils/areas/areaNotes";
import { isSpecialCategory } from "@/utils/entries/entryFilter";

import EntityBulkBar from "./EntityBulkBar.vue";
import EntryBulkBar from "./EntryBulkBar.vue";
import EntryListEmpty from "./EntryListEmpty.vue";
import EntryListHead from "./EntryListHead.vue";
import EntryListRow from "./EntryListRow.vue";
import ListGroupEntities from "./ListGroupEntities.vue";
import ListGroupHead from "./ListGroupHead.vue";

/**
 * The entries (and plain entities) of the picked folder or filter, in folder groups, with ticking
 * and the bars for ticked rows. Selection, ticks, scopes and search live in the studio store.
 */
const props = defineProps<{
  entries: Entry[];
  /** Plain entities of the view; empty unless the filter "Entitäten" is chosen. */
  entities: EntityOption[];
  /** Disabled entities of the view, also while "Deaktivierte ausblenden" hides them. */
  disabledEntityCount: number;
  /** Entities left out because they cannot join the open group (switch under the tabs). */
  groupHiddenCount: number;
  /** Entities of the tab that cannot join the open group, hidden or not. */
  groupMisfitCount: number;
  /** The switch for them under the tabs. */
  isHidingGroupMisfits: boolean;
  scopeCounts: Record<ListScope, number>;
  /** How many a tab holds where a filter hides some ("7/11"). */
  scopeTotals: Partial<Record<ListScope, number>>;
  /** The same counts in "Alle Einträge" while a search runs elsewhere ("Überall suchen (N)"). */
  everywhereCounts: Record<ListScope, number> | null;
  /** Entries whose flow has unsaved edits. */
  unsavedIds: ReadonlySet<string>;
  /** Set while an area of the area view is selected: its title and why each entry is in it. */
  areaView: AreaListView | null;
}>();

const emit = defineEmits<{
  select: [entityId: string];
  openNav: [];
  act: [entry: Entry, action: EntryAction];
  /** "Neu" was picked for this kind; the page opens the matching dialog. */
  create: [kind: NewEntryKind];
  /** New folder below `parent`; null for a top-level folder. */
  addFolder: [parent: string | null];
  /** "Aus Blueprint …" in "Neu": the blueprints open as a menu at the button. */
  fromBlueprint: [opening: MenuOpening];
  moveCheckedEntities: [];
  uncategorizeCheckedEntities: [];
  /** "Bereich" for the ticked entities. */
  setAreaCheckedEntities: [];
  /** "Label" for the ticked entities; the picker opens next to the bar. */
  labelCheckedEntities: [bar: HTMLElement];
  /** "Weitere …": everything else one entity can change, for all ticked. */
  moreCheckedEntities: [];
  /** "Als Gruppe zusammenfassen": a new group from the ticked entities. */
  groupCheckedEntities: [];
  moveChecked: [];
  uncategorizeChecked: [];
  /** "Bereich" for the ticked rows. */
  setAreaChecked: [];
  /** "Label" for the ticked rows; the picker opens next to the bar and never covers it. */
  labelChecked: [bar: HTMLElement];
  duplicate: [entityId: string];
  rename: [entityId: string, name: string];
}>();

const { t } = useI18n();
const studio = useStudioStore();
const moves = useMoveProgressStore();
/** Ticked rows on their way into a folder: the bar waits until they are there (0.17.0). */
const isEntryMoveWaiting = computed(() => [...studio.checkedIds].some(moves.isMoving));
const isEntityMoveWaiting = computed(() => [...studio.checkedEntityIds].some(moves.isMoving));
const settings = useSettingsStore();
const groupDrafts = useGroupDraftsStore();

const { dockRoomStyle } = useDockRoom(useTemplateRef<HTMLElement>("dock"));
/** Rows are ticked, so a bar floats over the list. */
const isDocked = computed(() => studio.checkedIds.size > 0 || studio.checkedEntityIds.size > 0);

const category = computed(() => studio.category);
const selectedEntityId = computed(() => studio.selectedEntityId);
const isRealCategory = computed(() => !isSpecialCategory(studio.category));
const isSearching = computed(() => studio.search.trim() !== "");
const hasEntities = computed(() => props.entities.length > 0);
/** The group not in HA yet shows where a helper in its folder would. */
const isDraftHere = computed(() => {
  const draft = groupDrafts.newGroup;
  if (!draft) return false;
  if (!studio.scopes.some((scope) => scope === SCOPE_ALL || scope === ENTRY_KIND.helper))
    return false;
  const search = studio.search.trim().toLowerCase();
  if (search && !draft.name.toLowerCase().includes(search)) return false;

  const folder = draft.categoryPath.trim();
  if (studio.category === CATEGORY_FILTER.all) return true;
  if (studio.category === CATEGORY_FILTER.uncategorized) return folder === "";
  if (!isRealCategory.value) return false;
  return folder === studio.category || folder.startsWith(studio.category + CATEGORY_SEPARATOR);
});
/** The row whose name is being edited in place. */
const renamingId = computed(() =>
  studio.renaming?.place === "list" ? studio.renaming.entityId : null,
);

const {
  groups,
  isOpen,
  toggleGroup,
  shownEntities,
  hiddenOpenName,
  showMoreEntities,
  openEntries,
  openEntities,
} = useListGroups({
  entries: toRef(props, "entries"),
  entities: toRef(props, "entities"),
  category,
  selectedEntityId,
  isSearching,
  search: computed(() => studio.search.trim()),
});
const { title, groupLabel } = useListTitle({
  category,
  areaView: toRef(props, "areaView"),
  isRealCategory,
  isTechnicalDetailsVisible: computed(() => settings.isTechnicalDetailsVisible),
});
const { onCheck, onEntityCheck, checkAll, clearChecked, checkAllEntities, clearCheckedEntities } =
  useListTicking({ openEntries, openEntities });
useListArrowKeys({
  entries: openEntries,
  selectedEntityId,
  select: (entityId) => emit("select", entityId),
});

/** Inside a folder the button makes a subfolder; elsewhere a top-level folder. */
function addFolder(): void {
  emit("addFolder", isRealCategory.value ? studio.category : null);
}

/**
 * "Überall suchen": to "Alle Einträge", the search stays; with hits only in other filters, the
 * filters widen to show them (the button names what it brings).
 */
function searchEverywhere(scopes: ListScope[] | null): void {
  if (scopes) studio.setScopes(scopes);
  studio.selectCategory(CATEGORY_FILTER.all);
}
</script>

<style scoped>
.entry-list {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
}

/* The selection bar floats at the bottom; an opaque ground, so rows behind do not shine through. */
.entry-list__dock {
  position: absolute;
  /* Leaves the list's scrollbar free */
  right: 18px;
  bottom: 10px;
  left: 10px;
  z-index: 5;
  border-radius: 10px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

.entry-list__hint {
  display: flex;
  gap: 8px;
  margin: 12px 6px;
  padding: 9px 11px;
  border-radius: 10px;
  background: var(--sunken);
  color: var(--muted);
  font-size: 12.5px;
  line-height: 1.45;
}

.entry-list__body {
  flex: 1;
  overflow: auto;
  padding: 6px 10px 30px;
}

/* Room at the end, so the floating bar never hides the last rows. The scroll padding keeps a row
   that arrow keys or Tab scroll to above the bar, not under it. --dock-room is the bar's measured
   height (dockRoomStyle); the fallback covers the bar on three lines until it is measured. */
.entry-list__body--docked {
  padding-bottom: var(--dock-room, 140px);
  scroll-padding-bottom: var(--dock-room, 140px);
}
</style>
