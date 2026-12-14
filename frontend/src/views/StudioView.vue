<template>
  <div
    class="studio-view"
    :class="{
      'studio-view--nav-open': isNavOpen,
      'studio-view--detail-open': isDetailOpen,
      'studio-view--detail-folded': layout.isDetailFolded,
    }"
    :style="{
      '--w-nav': `${layout.paneWidths.nav}px`,
      '--w-list': `${layout.paneWidths.list}px`,
    }"
  >
    <AppTopBar :is-live="isLive" :has-skipped-message="hasSkippedMessage" />

    <div v-if="entriesStore.hasLoadError" class="studio-view__error" role="alert">
      <span class="mdi mdi-lan-disconnect" />
      {{ t("errors.loadFailed") }}
      <button class="btn" type="button" @click="entriesStore.load()">
        {{ t("errors.retry") }}
      </button>
    </div>

    <main class="studio-view__panes">
      <aside class="studio-view__nav">
        <StudioNav
          :data="data"
          :actions="actions"
          :create="create"
          :area-actions="areaActions"
          :entity-move="entityMove"
          @select="selectCategory"
          @pick-color="(path) => (colorPath = path)"
        />
      </aside>
      <PaneSplitter
        v-model="navWidth"
        class="studio-view__splitter-nav"
        :label="t('nav.resize')"
        :min="PANE_WIDTH_LIMITS.nav.min"
        :max="PANE_WIDTH_LIMITS.nav.max"
        @reset="layout.resetPaneWidth(PANE.nav)"
      />

      <div class="studio-view__list">
        <StudioList
          :data="data"
          :actions="actions"
          :create="create"
          :entry-actions="entryActions"
          :entity-move="entityMove"
          :entity-actions="entityActions"
          :unsaved-ids="unsavedIds"
          @select="selectEntry"
          @open-card="openCard"
          @open-nav="isNavOpen = true"
          @open-detail="showDetail"
          @label-checked="(bar) => toggleBarLabels('entries', bar)"
          @label-checked-entities="(bar) => toggleBarLabels('entities', bar)"
          @from-blueprint="openFromBlueprint"
        />
      </div>
      <PaneSplitter
        v-model="listWidth"
        class="studio-view__splitter-list"
        :label="t('list.resize')"
        :min="PANE_WIDTH_LIMITS.list.min"
        :max="PANE_WIDTH_LIMITS.list.max"
        @reset="layout.resetPaneWidth(PANE.list)"
      >
        <DetailFoldButton />
      </PaneSplitter>

      <div class="studio-view__detail">
        <StudioDetail
          :data="data"
          :actions="actions"
          :entry-actions="entryActions"
          :entity-actions="entityActions"
          :entity-move="entityMove"
          :display-flow="displayFlow"
          :catalog="catalog"
          @back="isDetailOpen = false"
          @select="selectEntry"
          @show-folder="showFolder"
        />
      </div>
      <DetailFoldRail v-if="layout.isDetailFolded" class="studio-view__rail" />
    </main>

    <div class="studio-view__scrim" @click="isNavOpen = false" />

    <BulkLabelPicker
      v-if="labelTarget?.kind === 'entries' && labelIds(labelTarget).length > 0"
      :field="labelTarget.field"
      :entity-ids="labelIds(labelTarget)"
      @close="labelTarget = null"
    />
    <EntityBulkLabelPicker
      v-if="labelTarget?.kind === 'entities' && labelIds(labelTarget).length > 0"
      :field="labelTarget.field"
      :entity-ids="labelIds(labelTarget)"
      :entity-actions="entityActions"
      @close="labelTarget = null"
    />
    <EntityDialogs :entity-actions="entityActions" />
    <QuickMenu
      v-if="contextMenu.current"
      :key="contextMenu.current.key"
      :anchor="contextMenu.current.anchor"
      :point="contextMenu.current.point"
      :title="contextMenu.current.title"
      :items="contextMenu.current.items"
      :is-keyboard="contextMenu.current.isKeyboard"
      :empty-text="t('contextMenu.empty')"
      :footer="contextMenu.current.isTouch ? undefined : t('contextMenu.browserHint')"
      @pick="contextMenu.pick"
      @close="contextMenu.close({ refocus: contextMenu.current?.isKeyboard })"
    />
    <StudioDialogs
      :all-paths="data.allCategoryPaths.value"
      :current-folder="data.currentFolder.value"
      :color-path="colorPath"
      :actions="actions"
      :create="create"
      :entry-actions="entryActions"
      :area-actions="areaActions"
      :entity-move="entityMove"
      @close-color="colorPath = null"
      @created="selectEntry"
      @open="selectEntry"
      @folder-created="selectCategory"
      @tidied="onTidied"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import QuickMenu from "@/components/common/QuickMenu.vue";
import EntityDialogs from "@/components/entities/EntityDialogs.vue";
import BulkLabelPicker from "@/components/labels/BulkLabelPicker.vue";
import EntityBulkLabelPicker from "@/components/labels/EntityBulkLabelPicker.vue";
import AppTopBar from "@/components/layout/AppTopBar.vue";
import DetailFoldButton from "@/components/layout/DetailFoldButton.vue";
import DetailFoldRail from "@/components/layout/DetailFoldRail.vue";
import PaneSplitter from "@/components/layout/PaneSplitter.vue";
import StudioDetail from "@/components/layout/StudioDetail.vue";
import StudioDialogs from "@/components/layout/StudioDialogs.vue";
import StudioList from "@/components/layout/StudioList.vue";
import StudioNav from "@/components/layout/StudioNav.vue";
import { useAreaActions } from "@/composables/actions/useAreaActions";
import { useCategoryActions } from "@/composables/actions/useCategoryActions";
import { useCreateActions } from "@/composables/actions/useCreateActions";
import { useEntityActions } from "@/composables/actions/useEntityActions";
import { useEntityBulkMove } from "@/composables/actions/useEntityBulkMove";
import { useEntryActions } from "@/composables/actions/useEntryActions";
import { useFromBlueprint, type MenuOpening } from "@/composables/blueprints/useFromBlueprint";
import { useDisplayFlow } from "@/composables/flow/useDisplayFlow";
import { useContextMenuTriggers } from "@/composables/contextMenu/useContextMenuTriggers";
import {
  useStudioContextMenu,
  type LabelTarget,
} from "@/composables/contextMenu/useStudioContextMenu";
import { useEntityMenu } from "@/composables/useEntityMenu";
import { useLiveUpdates } from "@/composables/useLiveUpdates";
import { useGoneEntries } from "@/composables/studio/useGoneEntries";
import { useStudioData } from "@/composables/studio/useStudioData";
import { useStudioLoading } from "@/composables/studio/useStudioLoading";
import { useStudioSelection } from "@/composables/studio/useStudioSelection";
import { useStudioWindowEvents } from "@/composables/studio/useStudioWindowEvents";
import { CATEGORY_FILTER, CATEGORY_SEPARATOR, NAV_MODE } from "@/constants/entries";
import { NEW_GROUP_ID } from "@/constants/groupHelpers";
import { PANE, PANE_WIDTH_LIMITS } from "@/constants/layout";
import { useCheckupStore } from "@/stores/checkupStore";
import { useContextMenuStore } from "@/stores/contextMenuStore";
import { useDraftsStore } from "@/stores/draftsStore";
import { useGroupDraftsStore } from "@/stores/groupDraftsStore";
import { useEditorStore } from "@/stores/editorStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLayoutStore } from "@/stores/layoutStore";
import { useStudioStore } from "@/stores/studioStore";

const { t } = useI18n();
const entriesStore = useEntriesStore();
const layout = useLayoutStore();
const studio = useStudioStore();
const data = useStudioData();
const actions = useCategoryActions();
const create = useCreateActions();
const entryActions = useEntryActions();
const { isLive, hasSkippedMessage } = useLiveUpdates();
const editorStore = useEditorStore();
const draftsStore = useDraftsStore();
const groupDrafts = useGroupDraftsStore();
/** Several ticked entities into a folder, with its own folder dialog. */
const entityMove = useEntityBulkMove();
const areaActions = useAreaActions();
/** Plain entities: their details, favorite and note, several at once (0.16). */
const entityActions = useEntityActions();

// "Alles rückgängig" of a scene only reaches back while that scene stays open.
watch(
  () => data.selectedEntry.value?.entityId,
  (entityId) => draftsStore.forgetUndo(entityId),
  { immediate: true },
);

const { displayFlow, catalog } = useDisplayFlow({ entry: data.selectedEntry });

/** Entries with unsaved edits: flows, helper settings, scenes, groups and a group not in HA yet. */
const unsavedIds = computed(
  () => new Set([...editorStore.unsavedIds, ...draftsStore.unsavedIds, ...groupDrafts.unsavedIds]),
);

// A new group nothing was put into is not kept once something else is opened.
watch(
  () => studio.selectedEntityId,
  (entityId) => {
    if (entityId !== NEW_GROUP_ID) groupDrafts.dropUnstarted();
  },
);

useStudioWindowEvents({ entry: data.selectedEntry, unsavedIds });

const { isNavOpen, isDetailOpen, selectCategory, selectEntry, showDetail, openCard } =
  useStudioSelection();
// The open entry deleted (here or in HA): its details close, the list stays where it was
useGoneEntries({ closeDetail: () => (isDetailOpen.value = false) });

// A check-up card shown from elsewhere ("Was ist neu → Zeigen") opens like a click on the card
const checkup = useCheckupStore();
watch(
  () => checkup.showRequests,
  () => openCard(),
);
/** The folder whose color dialog is open; null when closed. */
const colorPath = ref<string | null>(null);
/**
 * The open label picker: at the bulk bar for the ticked rows (`ids` null), or at a row for the rows
 * of a context menu.
 */
const labelTarget = ref<(Omit<LabelTarget, "ids"> & { ids: string[] | null }) | null>(null);

function toggleBarLabels(kind: LabelTarget["kind"], bar: HTMLElement): void {
  labelTarget.value = labelTarget.value ? null : { kind, field: bar, ids: null };
}

function labelIds(target: { kind: LabelTarget["kind"]; ids: string[] | null }): string[] {
  if (target.ids) return target.ids;
  return [...(target.kind === "entries" ? studio.checkedIds : studio.checkedEntityIds)];
}

const navWidth = computed({
  get: () => layout.paneWidths.nav,
  set: (width: number) => layout.setPaneWidth({ pane: PANE.nav, width }),
});
const listWidth = computed({
  get: () => layout.paneWidths.list,
  set: (width: number) => layout.setPaneWidth({ pane: PANE.list, width }),
});

/** After sorting by area the new folders are what the user wants to see. */
function onTidied(path: string): void {
  layout.navMode = NAV_MODE.folders;
  selectCategory(path);
}

/**
 * The folder in the detail header: the list shows that folder (the folder view, also from
 * "Bereiche"), the entry stays open and its row comes into view; on phones the list comes up.
 */
function showFolder(path: string | null): void {
  const entityId = studio.selectedEntityId;
  layout.navMode = NAV_MODE.folders;
  selectCategory(path ?? CATEGORY_FILTER.uncategorized);
  isDetailOpen.value = false;
  if (!entityId) return;
  void nextTick(() =>
    document
      .querySelector(`[data-entity-id="${CSS.escape(entityId)}"]`)
      ?.scrollIntoView({ block: "center" }),
  );
}

/** The part of an entity's context menu about the open flow. */
const entityMenu = useEntityMenu({
  displayFlow,
  flowId: computed(() => editorStore.flow?.entityId ?? null),
  flowName: computed(() => data.selectedEntry.value?.name ?? null),
  flowKind: computed(() => editorStore.flow?.kind ?? null),
  isFlowEditable: computed(
    () => editorStore.flow?.isEditable === true && displayFlow.value !== null,
  ),
  isSceneOpen: computed(() => data.selectedEntry.value?.kind === "scene"),
  catalog,
  applyChange: (change) => editorStore.applyChange(change),
  showDetail,
});

/**
 * "Aus Blueprint …" (0.17): the filling shows in the detail column; when it cannot start, the
 * Blueprints page shows the blueprint and why.
 */
const fromBlueprint = useFromBlueprint({
  showDetail,
  showBlueprint: () => {
    selectCategory(CATEGORY_FILTER.blueprints);
    openCard();
  },
});

/** "+ Neu → Aus Blueprint …": into the folder the list shows, outside one without a folder. */
function openFromBlueprint(opening: MenuOpening): void {
  const categoryPath = data.currentFolder.value;
  const name = categoryPath?.split(CATEGORY_SEPARATOR).at(-1);
  void fromBlueprint.openAt({ ...opening, place: { categoryPath, name } });
}

/** The one context menu: right click, long press, "⋮", menu key (0.16). */
const contextMenu = useContextMenuStore();
useContextMenuTriggers(
  useStudioContextMenu({
    data,
    actions,
    create,
    entryActions,
    entityActions,
    entityMove,
    entityMenu,
    select: selectEntry,
    openLabels: (target) => (labelTarget.value = target),
    pickColor: (path) => (colorPath.value = path),
    fromBlueprint,
  }),
);

useStudioLoading();
</script>

<style scoped>
.studio-view {
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr);
  height: 100%;
}

/*
 * Fixed rows: without them the panes slid into the banner's row whenever there is no error, and
 * the empty last row left a strip at the bottom.
 */
.studio-view__error {
  grid-row: 2;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 16px;
  background: var(--err-soft);
  color: var(--err);
  font-weight: 600;
}

/*
 * nav | splitter | list | splitter | detail; splitters take no width of their own.
 * min() keeps at least 380px for the detail, whatever width the list was dragged to.
 */
.studio-view__panes {
  /* Width of the strip that names the open entry while the details are folded (DetailFoldRail). */
  --fold-rail: 38px;

  grid-row: 3;
  display: grid;
  grid-template-columns:
    var(--w-nav) 0 min(var(--w-list), calc(100vw - var(--w-nav) - 380px))
    0 minmax(0, 1fr);
  min-height: 0;
}

.studio-view__nav {
  min-height: 0;
  overflow: auto;
  padding: 14px 12px 24px max(12px, env(safe-area-inset-left, 0px));
  border-right: 1px solid var(--line);
  background: var(--surface-2);
}

.studio-view__list {
  min-height: 0;
  overflow: hidden;
  border-right: 1px solid var(--line);
}

.studio-view__detail {
  min-height: 0;
  overflow: hidden;
  padding-right: env(safe-area-inset-right, 0px);
}

.studio-view__scrim {
  display: none;
}

/* Folded, the details and their splitter give way to a slim strip at the right edge that names the
   open entry (DetailFoldRail); it covers nothing of the list (neither its scrollbar nor the counts). */
.studio-view--detail-folded .studio-view__panes {
  grid-template-columns: var(--w-nav) 0 minmax(0, 1fr) var(--fold-rail);
}

.studio-view--detail-folded .studio-view__detail,
.studio-view--detail-folded .studio-view__splitter-list {
  display: none;
}

.studio-view__rail {
  min-height: 0;
}

/* Tablet: categories become a drawer. */
@media (max-width: 1180px) {
  .studio-view__panes {
    grid-template-columns: min(var(--w-list), calc(100vw - 380px)) 0 minmax(0, 1fr);
  }

  .studio-view--detail-folded .studio-view__panes {
    grid-template-columns: minmax(0, 1fr) var(--fold-rail);
  }

  .studio-view__nav {
    position: fixed;
    top: 0;
    bottom: 0;
    left: 0;
    z-index: 60;
    width: min(var(--w-nav), 86vw);
    padding-top: calc(14px + env(safe-area-inset-top, 0px));
    box-shadow: var(--shadow);
    transform: translateX(-102%);
    transition: transform 0.22s ease;
  }

  .studio-view--nav-open .studio-view__nav {
    transform: none;
  }

  .studio-view__splitter-nav {
    display: none;
  }

  .studio-view--nav-open .studio-view__scrim {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 55;
    background: var(--scrim);
  }
}

/* Phone: list first, the detail slides in full screen. */
@media (max-width: 820px) {
  .studio-view__panes {
    grid-template-columns: minmax(0, 1fr);
  }

  .studio-view__list {
    border-right: 0;
  }

  .studio-view__splitter-list {
    display: none;
  }

  /* Folding exists only next to the list: a phone always shows the details as a layer */
  .studio-view--detail-folded .studio-view__panes {
    grid-template-columns: minmax(0, 1fr);
  }

  .studio-view--detail-folded .studio-view__detail {
    display: block;
  }

  .studio-view__rail {
    display: none;
  }

  .studio-view__detail {
    position: fixed;
    inset: 0;
    z-index: 40;
    padding-top: env(safe-area-inset-top, 0px);
    background: var(--bg);
    transform: translateX(102%);
    transition: transform 0.24s ease;
  }

  .studio-view--detail-open .studio-view__detail {
    transform: none;
  }
}
</style>
