<template>
  <!-- A blueprint being filled in, until it is created or dropped (0.17 scene A3) -->
  <BlueprintFill
    v-if="fillStore.fill"
    :all-paths="data.allCategoryPaths.value"
    :is-technical-details-visible="settings.isTechnicalDetailsVisible"
    @created="openCreated"
  />
  <!-- "Blueprint daraus machen" (0.17 scene B): until it is dropped or left after saving -->
  <OwnBlueprintNew
    v-else-if="own.fresh"
    :is-technical-details-visible="settings.isTechnicalDetailsVisible"
    @back="(entityId) => emit('select', entityId)"
  />
  <!-- A group that is not in HA yet ("+ Neu → Gruppe") -->
  <NewGroupView
    v-else-if="isNewGroup"
    :all-paths="data.allCategoryPaths.value"
    :is-technical-details-visible="settings.isTechnicalDetailsVisible"
    @back="emit('back')"
    @created="(entityId) => emit('select', entityId)"
    @discarded="studio.selectEntry(null)"
  />
  <!-- Check-up: the chosen card's content, until an entry or a plain entity is opened from it -->
  <CheckupCardView
    v-else-if="isCheckup && isPageShown"
    :card="checkup.card"
    :all-category-paths="data.allCategoryPaths.value"
    @select="(entityId) => emit('select', entityId)"
    @back="emit('back')"
  />
  <!-- "Blueprint holen" (A5): link, file or text → check → preview → saved on a click -->
  <BlueprintImport
    v-else-if="importStore.isOpen && isBlueprints && isPageShown"
    :is-technical-details-visible="settings.isTechnicalDetailsVisible"
  />
  <!-- "Blueprint teilen" (0.17): an own blueprint's saved state, checked, each finding decided -->
  <BlueprintShare v-else-if="shareStore.open && isBlueprints && isPageShown" />
  <!-- Blueprints: the open one, until an entry made from it is opened -->
  <BlueprintDetail
    v-else-if="isBlueprints && isPageShown"
    :is-technical-details-visible="settings.isTechnicalDetailsVisible"
    @back="emit('back')"
    @return="returnFromBlueprint"
    @select="(entityId) => emit('select', entityId)"
  />
  <EntityDetail
    v-else-if="data.selectedEntity.value"
    :entity="data.selectedEntity.value"
    :is-technical-details-visible="settings.isTechnicalDetailsVisible"
    :all-category-paths="data.allCategoryPaths.value"
    :entity-actions="entityActions"
    :entity-move="entityMove"
    :entry-actions="entryActions"
    :back-label="backLabel"
    @back="onBack"
    @show-folder="(path) => emit('showFolder', path)"
    @open="(entityId) => jumpFromDependencies(entityId)"
  />
  <EntryDetail
    v-else
    :back-label="backLabel"
    :entry="data.selectedEntry.value"
    :is-technical-details-visible="settings.isTechnicalDetailsVisible"
    :all-category-paths="data.allCategoryPaths.value"
    :areas="lookups.areas"
    :labels="lookups.labels"
    :is-busy="isBusy"
    :display-flow="displayFlow"
    :catalog="catalog"
    :findings="checkup.findingsFor(data.selectedEntry.value?.entityId)"
    :is-renaming="
      studio.renaming?.place === 'title' &&
      studio.renaming.entityId === data.selectedEntry.value?.entityId
    "
    @back="onBack"
    @show-folder="(path) => emit('showFolder', path)"
    @move="onMove"
    @save="onSave"
    @act="onAct"
    @toggle-favorite="onToggleFavorite"
    @save-note="onSaveNote"
    @delete="onDelete"
    @save-flow="onSaveFlow"
    @ignore-finding="ignoreFinding"
    @open="(entityId) => jumpFromDependencies(entityId)"
    @ask-disable="onAskDisable"
    @start-rename="startTitleRename"
    @duplicate="onDuplicate"
    @rename="
      (name) =>
        entryActions.renameInPlace({ entityId: data.selectedEntry.value?.entityId ?? '', name })
    "
    @cancel-rename="studio.stopRename()"
    @rename-id="onRenameId"
  />
</template>

<script setup lang="ts">
import { computed, watch } from "vue";
import { useI18n } from "vue-i18n";

import BlueprintDetail from "@/components/blueprints/BlueprintDetail.vue";
import BlueprintFill from "@/components/blueprints/BlueprintFill.vue";
import BlueprintImport from "@/components/blueprints/BlueprintImport.vue";
import BlueprintShare from "@/components/blueprints/BlueprintShare.vue";
import OwnBlueprintNew from "@/components/blueprints/own/OwnBlueprintNew.vue";
import CheckupCardView from "@/components/checkup/CheckupCardView.vue";
import EntityDetail from "@/components/entities/EntityDetail.vue";
import EntryDetail from "@/components/entries/detail/EntryDetail.vue";
import NewGroupView from "@/components/helpers/groups/NewGroupView.vue";
import type { useCategoryActions } from "@/composables/actions/useCategoryActions";
import type { useEntityActions } from "@/composables/actions/useEntityActions";
import type { useEntityBulkMove } from "@/composables/actions/useEntityBulkMove";
import type { useEntryActions } from "@/composables/actions/useEntryActions";
import { useSaveRefusal } from "@/composables/forms/useSaveRefusal";
import { useDetailBack } from "@/composables/studio/useDetailBack";
import type { useStudioData } from "@/composables/studio/useStudioData";
import { CATEGORY_FILTER, type EntryAction } from "@/constants/entries";
import { NEW_GROUP_ID } from "@/constants/groupHelpers";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useBlueprintImportStore } from "@/stores/blueprintImportStore";
import { useBlueprintShareStore } from "@/stores/blueprintShareStore";
import { useCheckupStore } from "@/stores/checkupStore";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useEditorStore } from "@/stores/editorStore";
import { useGroupDraftsStore } from "@/stores/groupDraftsStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { DisplayFlow, EditorCatalog } from "@/types/editor";
import type { Entry, EntryChanges } from "@/types/entry";

/** The detail column: the open entry with its flow, wired to the page's actions. */
const props = defineProps<{
  data: ReturnType<typeof useStudioData>;
  actions: ReturnType<typeof useCategoryActions>;
  entryActions: ReturnType<typeof useEntryActions>;
  /** Plain entities: their details and dialogs (0.16). */
  entityActions: ReturnType<typeof useEntityActions>;
  entityMove: ReturnType<typeof useEntityBulkMove>;
  /** The open flow as shown; null while loading or for other kinds. */
  displayFlow: DisplayFlow | null;
  /** Block types in the UI language; null until HA sent them. */
  catalog: EditorCatalog | null;
}>();

const emit = defineEmits<{
  /** Narrow screens: back from the detail layer to the list. */
  back: [];
  /** Open another entry (from the dependencies). */
  select: [entityId: string];
  showFolder: [path: string | null];
}>();

const { t } = useI18n();
const studio = useStudioStore();
const settings = useSettingsStore();
const lookups = useLookupsStore();
const editorStore = useEditorStore();
const checkup = useCheckupStore();
const toasts = useToastStore();
const messages = useMessagesStore();
const groupDrafts = useGroupDraftsStore();
const detailTabs = useDetailTabsStore();
const saveRefusal = useSaveRefusal();

const isNewGroup = computed(
  () => studio.selectedEntityId === NEW_GROUP_ID && groupDrafts.newGroup !== null,
);
const isBusy = computed(() => props.actions.isBusy.value || props.entryActions.isBusy.value);

/**
 * Wraps a detail handler so it only runs while an entry is open (the detail is empty otherwise).
 */
function onSelected<Args extends unknown[]>(
  handler: (entry: Entry, ...args: Args) => Promise<unknown> | void,
): (...args: Args) => void {
  return (...args) => {
    const entry = props.data.selectedEntry.value;

    if (entry) void handler(entry, ...args);
  };
}

const onMove = onSelected((entry, path: string | null) =>
  props.actions.moveEntry({ entityId: entry.entityId, categoryPath: path }),
);
const onSave = onSelected((entry, changes: EntryChanges) =>
  props.entryActions.save({ entityId: entry.entityId, changes }),
);
const onAct = onSelected((entry, action: EntryAction) => props.entryActions.act({ entry, action }));
const onToggleFavorite = onSelected((entry) => props.entryActions.toggleFavorite(entry));
const onSaveNote = onSelected((entry, note: string) =>
  props.entryActions.saveNote({ entry, note }),
);
const onDelete = onSelected((entry) => props.entryActions.askDelete(entry));
const onAskDisable = onSelected((entry) => props.entryActions.askDisable(entry));
const onDuplicate = onSelected((entry) => props.entryActions.duplicate({ entry }));
const onRenameId = onSelected((entry, preset: string | null) =>
  props.entryActions.startRenameId({ entry, preset }),
);
const onSaveFlow = onSelected(async (entry) => {
  try {
    // Not saved because HA's version changed meanwhile: the footer says so, no toast
    if (await editorStore.save()) toasts.show({ text: t("toast.flowSaved", { name: entry.name }) });
  } catch (error) {
    saveRefusal.show({ error, entityId: entry.entityId });
  }
});

async function ignoreFinding(key: string): Promise<void> {
  try {
    await checkup.ignore(key);
    toasts.show({ text: t("toast.findingIgnored") });
  } catch (error) {
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
  }
}

function startTitleRename(): void {
  const entityId = props.data.selectedEntry.value?.entityId;
  if (entityId) studio.startRename({ entityId, place: "title" });
}

const fillStore = useBlueprintFillStore();
const own = useOwnBlueprintStore();
const importStore = useBlueprintImportStore();
const shareStore = useBlueprintShareStore();
const entriesStore = useEntriesStore();
const isCheckup = computed(() => studio.category === CATEGORY_FILTER.checkup);
const isBlueprints = computed(() => studio.category === CATEGORY_FILTER.blueprints);
const opened = computed(() => props.data.selectedEntry.value ?? props.data.selectedEntity.value);
/** The page of these nodes, until something is open or the user turns to an empty tab. */
const isPageShown = computed(() => !opened.value && !detailTabs.isEmptyInFront);
// Leaving the blueprints drops a half-done import (nothing of it was saved) and the share page
watch(isBlueprints, (isShown) => {
  if (!isShown) {
    importStore.close();
    shareStore.close();
  }
});
/** The new entry from a blueprint opens in its folder, like an entry made with "+ Neu". */
function openCreated(entityId: string): void {
  const path = entriesStore.entries.find((entry) => entry.entityId === entityId)?.categoryPath;
  studio.selectCategory(path ?? CATEGORY_FILTER.all);
  emit("select", entityId);
}

const { backLabel, onBack, jumpFromDependencies, returnFromBlueprint } = useDetailBack({
  openDetail: opened,
  select: (entityId) => emit("select", entityId),
  toList: () => emit("back"),
});
</script>
