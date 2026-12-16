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
    v-else-if="isCheckup && !data.selectedEntry.value && !data.selectedEntity.value"
    :card="checkup.card"
    :all-category-paths="data.allCategoryPaths.value"
    @select="(entityId) => emit('select', entityId)"
    @back="emit('back')"
  />
  <!-- "Blueprint holen" (A5): link, file or text → check → preview → saved on a click -->
  <BlueprintImport
    v-else-if="
      importStore.isOpen && isBlueprints && !data.selectedEntry.value && !data.selectedEntity.value
    "
    :is-technical-details-visible="settings.isTechnicalDetailsVisible"
  />
  <!-- "Blueprint teilen" (0.17): an own blueprint's saved state, checked, each finding decided -->
  <BlueprintShare
    v-else-if="
      shareStore.open && isBlueprints && !data.selectedEntry.value && !data.selectedEntity.value
    "
  />
  <!-- Blueprints: the open one, until an entry made from it is opened -->
  <BlueprintDetail
    v-else-if="isBlueprints && !data.selectedEntry.value && !data.selectedEntity.value"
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
    :back-label="trail.backLabel ?? checkupBackLabel ?? blueprintBackLabel"
    @back="onBack"
    @open="(entityId) => jumpFromDependencies(entityId)"
  />
  <EntryDetail
    v-else
    :back-label="trail.backLabel ?? checkupBackLabel ?? blueprintBackLabel"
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
import type { useStudioData } from "@/composables/studio/useStudioData";
import { CATEGORY_FILTER, DETAIL_TAB, type EntryAction } from "@/constants/entries";
import { NEW_GROUP_ID } from "@/constants/groupHelpers";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useBlueprintImportStore } from "@/stores/blueprintImportStore";
import { useBlueprintShareStore } from "@/stores/blueprintShareStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useCheckupStore } from "@/stores/checkupStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useDetailTrailStore } from "@/stores/detailTrailStore";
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
import { cardTitleKey } from "@/utils/checkup/cards";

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
  /** Show the open entry's folder in the list; null: "Ohne Kategorie". */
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
const trail = useDetailTrailStore();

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
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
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

/**
 * Check-up: an entry or a plain entity opened from a card (or by a link from there) leads back to it
 * ("‹ Lange nicht gelaufen").
 */
const isCheckup = computed(() => studio.category === CATEGORY_FILTER.checkup);
const checkupBackLabel = computed(() =>
  isCheckup.value && (props.data.selectedEntry.value || props.data.selectedEntity.value)
    ? t(cardTitleKey(checkup.card))
    : null,
);

/**
 * A link in "Abhängigkeiten" opens another detail; "← <this one>" leads back to this tab
 * (detailTrailStore). Entries and plain entities alike.
 */
function jumpFromDependencies(to: string): void {
  const here = props.data.selectedEntry.value ?? props.data.selectedEntity.value;
  if (!here) return;

  trail.jump({
    from: { entityId: here.entityId, name: here.name, tab: DETAIL_TAB.dependencies },
    to,
  });
}

/**
 * Blueprints: an entry opened from "Benutzt von" leads back to its blueprint ("‹ Bewegungslicht"),
 * like an entry opened from a check-up card.
 */
const blueprints = useBlueprintsStore();
const fillStore = useBlueprintFillStore();
const own = useOwnBlueprintStore();
const importStore = useBlueprintImportStore();
const shareStore = useBlueprintShareStore();
const entriesStore = useEntriesStore();
const isBlueprints = computed(() => studio.category === CATEGORY_FILTER.blueprints);
// Leaving the blueprints drops a half-done import (nothing of it was saved) and the share page
watch(isBlueprints, (isShown) => {
  if (!isShown) {
    importStore.close();
    shareStore.close();
  }
});
const blueprintBackLabel = computed(() =>
  isBlueprints.value && (props.data.selectedEntry.value || props.data.selectedEntity.value)
    ? (blueprints.selected?.name ?? null)
    : null,
);

/** "← <entry>" on a blueprint opened by "Aus Blueprint: …": back to that entry, where it was. */
/** The new entry from a blueprint opens in its folder, like an entry made with "+ Neu". */
function openCreated(entityId: string): void {
  const path = entriesStore.entries.find((entry) => entry.entityId === entityId)?.categoryPath;
  studio.selectCategory(path ?? CATEGORY_FILTER.all);
  emit("select", entityId);
}

function returnFromBlueprint(): void {
  const from = blueprints.returnTo;
  if (!from) return;
  blueprints.returnTo = null;
  studio.selectCategory(from.category);
  emit("select", from.entityId);
}

function onBack(): void {
  // After a jump by link: one step back. Else back to the card or the blueprint, still in the
  // detail column; elsewhere back to the list (phones)
  if (trail.back()) return;
  if (checkupBackLabel.value || blueprintBackLabel.value) {
    studio.selectEntry(null);
    return;
  }
  emit("back");
}
</script>
