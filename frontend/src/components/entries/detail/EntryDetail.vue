<template>
  <section class="entry-detail">
    <div v-if="!entry" class="entry-detail__empty">
      <span class="mdi mdi-gesture-tap" />
      <p>{{ t("detail.empty") }}</p>
    </div>

    <template v-else>
      <!-- Header and tabs stay; only what is below them scrolls (owner's wish). -->
      <div class="entry-detail__top">
        <EntryDetailHeader
          :entry="entry"
          :is-technical-details-visible="isTechnicalDetailsVisible"
          :is-busy="isBusy"
          :back-label="backLabel"
          @back="emit('back')"
          @act="(action) => emit('act', action)"
          @toggle-favorite="emit('toggleFavorite')"
          @delete="emit('delete')"
          @enable="emit('save', { isDisabled: false })"
          :is-renaming="isRenaming"
          @start-rename="emit('startRename')"
          @duplicate="emit('duplicate')"
          @rename="(name) => emit('rename', name)"
          @cancel-rename="emit('cancelRename')"
          @show-folder="(path) => emit('showFolder', path)"
        />
      </div>

      <div class="entry-detail__scroll">
        <CheckupBanner
          v-if="findings.length"
          :findings="findings"
          :has-flow="hasFlow"
          :is-busy="isBusy"
          @show-flow="selectTab(DETAIL_TAB.flow)"
          @show-history="selectTab(DETAIL_TAB.history)"
          @turn-off="emit('act', ENTRY_ACTION.turnOff)"
          @delete="emit('delete')"
          @ignore="(key) => emit('ignoreFinding', key)"
        />

        <EntryDetailTabs
          :tabs="tabs"
          :active-tab="activeTab"
          :dependency-count="dependencyCount"
          @select="selectTab"
        >
          <EntryHaLink :path="entry.haPage" :is-view-only="isYamlElsewhere" />
        </EntryDetailTabs>

        <div
          v-if="hasFlow && activeTab === DETAIL_TAB.flow"
          class="entry-detail__body entry-detail__body--work"
        >
          <EntryFlowTab
            :entry="entry"
            :display-flow="displayFlow"
            :catalog="catalog"
            :is-technical-details-visible="isTechnicalDetailsVisible"
            @to-history="selectTab(DETAIL_TAB.history)"
          />
        </div>

        <div v-else-if="activeTab === DETAIL_TAB.history" class="entry-detail__body">
          <RunHistoryView
            :entry="entry"
            :flow="displayFlow"
            :is-technical-details-visible="isTechnicalDetailsVisible"
            :is-editable="editorStore.flow?.isEditable ?? false"
            :has-unsaved-changes="editorStore.isDirty"
            @show-on-flow="showRunOnFlow"
          />
        </div>

        <div v-else-if="activeTab === DETAIL_TAB.versions" class="entry-detail__body">
          <VersionsView :entry="entry" />
        </div>

        <div
          v-else-if="activeTab === DETAIL_TAB.states"
          class="entry-detail__body entry-detail__body--work"
        >
          <SceneEditorView
            :entry="entry"
            :is-technical-details-visible="isTechnicalDetailsVisible"
          />
        </div>

        <!-- A schedule's week is a work surface like the flow: 980 px (docs/ui/layout.md) -->
        <div
          v-else-if="activeTab === DETAIL_TAB.settings"
          class="entry-detail__body"
          :class="{ 'entry-detail__body--work': entry.domain === 'schedule' }"
        >
          <GroupSettingsView
            v-if="entry.isGroupHelper"
            :entry="entry"
            :is-technical-details-visible="isTechnicalDetailsVisible"
          />
          <SwitchAsSettingsView v-else-if="entry.switchAs" :entry="entry" />
          <TemplateSettingsView
            v-else-if="entry.isTemplateHelper"
            :entry="entry"
            :is-technical-details-visible="isTechnicalDetailsVisible"
          />
          <HelperSettingsView
            v-else
            :entry="entry"
            :is-technical-details-visible="isTechnicalDetailsVisible"
          />
        </div>

        <div v-else-if="activeTab === DETAIL_TAB.dependencies" class="entry-detail__body">
          <DependencyView
            :entity-id="entry.entityId"
            :kind="entry.kind"
            :has-finding-banner="hasProblemFinding"
            :is-technical-details-visible="isTechnicalDetailsVisible"
            @open="(id) => emit('open', id)"
          />
        </div>

        <div v-else class="entry-detail__body">
          <EntryProperties
            :entry="entry"
            :all-category-paths="allCategoryPaths"
            :areas="areas"
            :labels="labels"
            :is-busy="isBusy"
            :is-technical-details-visible="isTechnicalDetailsVisible"
            @move="(path) => emit('move', path)"
            @save="(changes) => emit('save', changes)"
            @save-note="(note) => emit('saveNote', note)"
            @ask-disable="emit('askDisable')"
            @rename-id="(preset) => emit('renameId', preset)"
          />
        </div>
      </div>

      <!-- The save footer: the flow's here, helper settings and scenes teleport theirs in. -->
      <div id="entry-detail-footer" class="entry-detail__footer">
        <SaveFooter
          v-if="hasFlow && editorStore.isDirty"
          :is-saving="editorStore.isSaving"
          :note="editorStore.hasRemoteChange ? t('save.remoteChanged') : null"
          @save="emit('saveFlow')"
          @discard="editorStore.discard()"
        />
        <VersionSaveNote v-if="!editorStore.isDirty" :entity-id="entry.entityId" />
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, toRef } from "vue";
import { useI18n } from "vue-i18n";

import { DETAIL_TAB, ENTRY_ACTION, type EntryAction } from "@/constants/entries";
import CheckupBanner from "@/components/checkup/CheckupBanner.vue";
import DependencyView from "@/components/dependencies/DependencyView.vue";
import RunHistoryView from "@/components/history/RunHistoryView.vue";
import SaveFooter from "@/components/common/SaveFooter.vue";
import GroupSettingsView from "@/components/helpers/groups/GroupSettingsView.vue";
import SwitchAsSettingsView from "@/components/helpers/switchAs/SwitchAsSettingsView.vue";
import HelperSettingsView from "@/components/helpers/HelperSettingsView.vue";
import TemplateSettingsView from "@/components/helpers/templates/TemplateSettingsView.vue";
import SceneEditorView from "@/components/scenes/SceneEditorView.vue";
import VersionSaveNote from "@/components/versions/VersionSaveNote.vue";
import VersionsView from "@/components/versions/VersionsView.vue";
import { useDetailTabs } from "@/composables/useDetailTabs";
import type { CheckupFinding } from "@/services/checkupService";
import { useEditorStore } from "@/stores/editorStore";
import type { DisplayFlow, EditorCatalog } from "@/types/editor";
import type { Area, Entry, EntryChanges, Label } from "@/types/entry";

import EntryDetailHeader from "./EntryDetailHeader.vue";
import EntryDetailTabs from "./EntryDetailTabs.vue";
import EntryFlowTab from "./EntryFlowTab.vue";
import EntryHaLink from "./EntryHaLink.vue";
import EntryProperties from "./EntryProperties.vue";

const props = defineProps<{
  /** The title is being renamed in place. */
  isRenaming: boolean;
  /** Opened from a check-up card: the header shows the way back to it. */
  backLabel?: string | null;
  entry: Entry | null;
  isTechnicalDetailsVisible: boolean;
  /** All folder paths, as suggestions for moving. */
  allCategoryPaths: string[];
  areas: Area[];
  labels: Label[];
  /** A request is running; the controls are locked meanwhile. */
  isBusy: boolean;
  /** The flow of the open automation or script; null while loading or for other kinds. */
  displayFlow: DisplayFlow | null;
  /** Block types for adding; null until HA sent them. */
  catalog: EditorCatalog | null;
  /** Check-up findings for this entry, shown above the tabs. */
  findings: CheckupFinding[];
}>();

const emit = defineEmits<{
  back: [];
  move: [path: string | null];
  save: [changes: EntryChanges];
  act: [action: EntryAction];
  toggleFavorite: [];
  saveNote: [note: string];
  delete: [];
  saveFlow: [];
  ignoreFinding: [key: string];
  /** "Deaktivieren?" asks first, because flows may still use the entry. */
  askDisable: [];
  startRename: [];
  duplicate: [];
  rename: [name: string];
  cancelRename: [];
  /** "Entity-ID ändern"; `preset` is a suggested ID or null. */
  renameId: [preset: string | null];
  /** Open another entry (from the dependencies). */
  open: [entityId: string];
  /** The folder in the header was clicked: show it in the list; null: "Ohne Kategorie". */
  showFolder: [path: string | null];
}>();

const { t } = useI18n();

const editorStore = useEditorStore();

const { hasFlow, tabs, activeTab, selectTab, showRunOnFlow, dependencyCount } = useDetailTabs({
  entry: toRef(props, "entry"),
});

/** The flow comes from a package or other YAML, where HA cannot edit it either. */
const isYamlElsewhere = computed(() => {
  const { flow } = editorStore;
  if (!flow || flow.entityId !== props.entry?.entityId) return false;

  return !flow.isEditable && !flow.blueprint && !flow.hasUnsafeNumber;
});

/** Gone or unavailable things are already named in the check-up banner. */
const hasProblemFinding = computed(() =>
  props.findings.some((finding) => finding.kind === "gone" || finding.kind === "unavailable"),
);
</script>

<style scoped>
/* Header and tabs on top, the content scrolls in between, the save footer at the bottom. */
.entry-detail {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.entry-detail__top,
.entry-detail__footer {
  flex: none;
}

.entry-detail__scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

.entry-detail__empty {
  display: grid;
  place-content: center;
  height: 100%;
  padding: 40px;
  color: var(--muted);
  text-align: center;
}

.entry-detail__empty .mdi {
  color: var(--faint);
  font-size: 34px;
}

.entry-detail__body {
  padding: 22px 28px 60px;
}

/* Flow and scene are work surfaces: their rows keep "⋮" and "+ Option" near the text, so they
   stay at 980 px for now (owner 12.12.). The other tabs use the width (docs/ui/layout.md →
   "Wide screens"). */
.entry-detail__body--work {
  max-width: 980px;
}

@media (max-width: 820px) {
  .entry-detail__body {
    padding-left: max(16px, env(safe-area-inset-left, 0px));
    padding-right: max(16px, env(safe-area-inset-right, 0px));
  }
}
</style>
