<template>
  <header class="entry-detail-header">
    <button v-if="backLabel" class="entry-detail-header__crumb" type="button" @click="emit('back')">
      <span class="mdi mdi-arrow-left" />{{ backLabel }}
    </button>
    <button
      v-else
      class="icon-btn entry-detail-header__back"
      type="button"
      :aria-label="t('detail.back')"
      @click="emit('back')"
    >
      <span class="mdi mdi-arrow-left" />
    </button>
    <span class="entry-detail-header__icon" :class="`kind-${entry.kind}`">
      <AppIcon :icon="entry.icon" :fallback="ENTRY_KIND_ICON[entry.kind]" />
    </span>
    <div class="entry-detail-header__title">
      <div class="entry-detail-header__kind">
        {{ t(`kind.${entry.kind}`) }}
        <span class="entry-detail-header__sep" aria-hidden="true">·</span>
        <!-- Where it lives: one click shows that folder in the list (owner 28.11.) -->
        <button
          class="entry-detail-header__folder"
          type="button"
          :title="folderTitle"
          :aria-label="folderTitle"
          @click="emit('showFolder', entry.categoryPath)"
        >
          <span
            class="mdi"
            :class="entry.categoryPath ? 'mdi-folder-outline' : 'mdi-folder-off-outline'"
          />
          <span class="entry-detail-header__folder-text">{{ folderText }}</span>
        </button>
        <span v-if="entry.isDisabled" class="entry-detail-header__disabled">
          <span class="mdi mdi-power-plug-off-outline" />{{ t("visibility.badge") }}
        </span>
      </div>
      <InlineNameInput
        v-if="isRenaming"
        class="entry-detail-header__rename-input"
        :value="entry.name"
        :label="t('detail.rename')"
        @save="(name) => emit('rename', name)"
        @cancel="emit('cancelRename')"
      />
      <h1 v-else @dblclick="entry.isInRegistry && emit('startRename')">
        {{ entry.name }}
        <span v-if="entry.isInRegistry" class="entry-detail-header__title-tools">
          <button
            class="icon-btn"
            type="button"
            :title="t('detail.rename')"
            :aria-label="t('detail.rename')"
            @click="emit('startRename')"
          >
            <span class="mdi mdi-pencil-outline" />
          </button>
          <button
            v-if="canDuplicate"
            class="icon-btn"
            type="button"
            :title="t('detail.duplicate')"
            :aria-label="t('detail.duplicate')"
            :disabled="isBusy"
            :aria-busy="busy.isBusy(BUSY_KEY.duplicate(entry.entityId))"
            @click="emit('duplicate')"
          >
            <span class="mdi mdi-content-copy" />
          </button>
        </span>
      </h1>
      <!-- Made from a blueprint (0.17 scene A1): the way to it, "← <this entry>" leads back -->
      <!-- With its version for own blueprints (E3 b); an older one may stay, so no warning -->
      <div v-if="blueprintRow" class="entry-detail-header__blueprint-row">
        <button
          class="entry-detail-header__blueprint"
          type="button"
          data-blueprint-link
          @click="openBlueprint"
        >
          <span class="mdi mdi-floor-plan" />
          <span>{{ t("blueprints.link", { name: blueprintName }) }}</span>
          <span v-if="blueprintVersion" data-blueprint-link-version>
            · {{ t("blueprints.versions.number", { number: blueprintVersion.number }) }}</span
          >
          <span v-if="isBehind" class="entry-detail-header__newer">{{
            t("blueprints.versions.newerExists", { number: blueprintVersion?.latest })
          }}</span>
          <span class="mdi mdi-chevron-right" />
        </button>
        <button
          v-if="isBehind && !filling"
          class="btn btn--sm"
          type="button"
          data-blueprint-move-one
          @click="moveOn"
        >
          <span class="mdi mdi-arrow-up-bold" />{{
            t("blueprints.versions.moveTo", { number: blueprintVersion?.latest })
          }}
        </button>
      </div>
      <p v-if="filling" class="entry-detail-header__filling" data-blueprint-filling>
        {{ t("blueprints.versions.filling", { number: filling.number }) }}
      </p>
      <div v-if="isTechnicalDetailsVisible" class="entry-detail-header__entity-id mono">
        {{ entry.entityId }}
      </div>
    </div>

    <div class="entry-detail-header__actions">
      <button
        v-if="entry.isDisabled"
        class="btn btn--primary"
        type="button"
        :disabled="isBusy"
        :aria-busy="busy.isBusy(BUSY_KEY.save(entry.entityId))"
        @click="emit('enable')"
      >
        <span class="mdi mdi-power-plug-outline" /> {{ t("visibility.enable") }}
      </button>
      <label v-else-if="canToggle(entry)" class="entry-detail-header__switch">
        <span>{{ isOn(entry) ? t("detail.on") : t("detail.off") }}</span>
        <SwitchToggle
          :model-value="isOn(entry)"
          :label="t('detail.switch')"
          :disabled="pendingAction !== undefined"
          @update:model-value="emit('act', toggleAction(entry))"
        />
      </label>
      <button
        v-if="supportsAction({ entry, action: ENTRY_ACTION.run })"
        class="btn"
        type="button"
        :disabled="isBusy || pendingAction !== undefined"
        :aria-busy="pendingAction === ENTRY_ACTION.run"
        @click="emit('act', ENTRY_ACTION.run)"
      >
        <span class="mdi mdi-play" /> {{ t(`detail.run.${entry.domain}`) }}
      </button>
      <!-- 0.17 scene B: an own blueprint from this flow; the flow itself stays as it is -->
      <button
        v-if="canMakeBlueprint"
        class="btn"
        type="button"
        :disabled="own.isStarting"
        :aria-busy="own.isStarting"
        data-make-blueprint
        @click="makeBlueprint"
      >
        <span class="mdi mdi-floor-plan" /> {{ t("blueprints.own.make") }}
      </button>
      <button
        class="icon-btn"
        :class="{ 'entry-detail-header__star--on': entry.isFavorite }"
        type="button"
        :aria-pressed="entry.isFavorite"
        :aria-label="t('detail.favorite')"
        :title="t('detail.favorite')"
        @click="emit('toggleFavorite')"
      >
        <span class="mdi" :class="entry.isFavorite ? 'mdi-star' : 'mdi-star-outline'" />
      </button>
      <button
        v-if="canDelete(entry)"
        class="icon-btn"
        type="button"
        :aria-label="t('detail.delete')"
        :title="t('detail.delete')"
        @click="emit('delete')"
      >
        <span class="mdi mdi-delete-outline" />
      </button>
    </div>
  </header>
</template>

<script setup lang="ts">
import { canDuplicate as canDuplicateEntry } from "@/utils/entries/entryActions";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import InlineNameInput from "@/components/common/InlineNameInput.vue";
import SwitchToggle from "@/components/common/SwitchToggle.vue";
import {
  CATEGORY_FILTER,
  CATEGORY_SEPARATOR,
  ENTRY_ACTION,
  ENTRY_KIND_ICON,
  type EntryAction,
} from "@/constants/entries";
import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";
import { canMakeBlueprintOf } from "@/utils/blueprints/blueprintList";
import { BUSY_KEY, useBusyStore } from "@/stores/busyStore";
import { useStudioStore } from "@/stores/studioStore";
import { useEntriesStore } from "@/stores/entriesStore";
import type { Entry } from "@/types/entry";
import {
  canDelete,
  canToggle,
  isOn,
  supportsAction,
  toggleAction,
} from "@/utils/entries/entryActions";
import AppIcon from "@/components/common/AppIcon.vue";

const props = defineProps<{
  entry: Entry;
  /** The title is an input right now. */
  isRenaming?: boolean;
  isTechnicalDetailsVisible: boolean;
  isBusy: boolean;
  /** Opened from a check-up card: a visible way back to it, on every screen ("‹ Lange nicht gelaufen"). */
  backLabel?: string | null;
}>();

const emit = defineEmits<{
  back: [];
  act: [action: EntryAction];
  toggleFavorite: [];
  /** Disabled entries get an "Aktivieren" button instead of on/off. */
  enable: [];
  startRename: [];
  duplicate: [];
  rename: [name: string];
  cancelRename: [];
  delete: [];
  /** Show the entry's folder in the list; null: "Ohne Kategorie". */
  showFolder: [path: string | null];
}>();

const { t } = useI18n();
const entriesStore = useEntriesStore();
const busy = useBusyStore();
const blueprints = useBlueprintsStore();
const studio = useStudioStore();
const own = useOwnBlueprintStore();

const blueprintVersions = useBlueprintVersionsStore();
/** The file it runs on: for an older version its frozen copy. */
const blueprintRow = computed(() => blueprints.byUser.get(props.entry.entityId) ?? null);
const blueprintVersion = computed(() => blueprintRow.value?.version ?? null);
/** The blueprint itself: a frozen copy leads to its main file and name. */
const blueprintName = computed(
  () => blueprintVersion.value?.name ?? blueprintRow.value?.name ?? "",
);
const isBehind = computed(
  () =>
    blueprintVersion.value !== null &&
    blueprintVersion.value.number < blueprintVersion.value.latest,
);
const filling = computed(() => blueprintVersions.fillingFor(props.entry.entityId));

/** "Auf Version N umstellen …" for this automation only (E3 c). */
function moveOn(): void {
  const row = blueprintRow.value;
  const version = blueprintVersion.value;
  if (!row || !version) return;
  void blueprintVersions.openMove(
    { domain: row.domain, path: version.mainPath },
    [props.entry.entityId],
    { isFromEntry: true },
  );
}

/** Automations and scripts of their own (not made from a blueprint) can become one. */
const canMakeBlueprint = computed(() => canMakeBlueprintOf(props.entry, blueprintRow.value));

function makeBlueprint(): void {
  void own.startFromEntry(props.entry.entityId);
}

/** Shows the blueprint in its place (the navigation node "Blueprints"), with the way back. */
function openBlueprint(): void {
  const row = blueprintRow.value;
  if (!row) return;
  const mainPath = blueprintVersion.value?.mainPath ?? row.path;
  blueprints.jump({
    target: { domain: row.domain, path: mainPath },
    from: { entityId: props.entry.entityId, name: props.entry.name, category: studio.category },
  });
  studio.selectCategory(CATEGORY_FILTER.blueprints);
  studio.selectEntry(null);
}
/** "Ausführen" or the switch waiting for HA (stores/entriesStore.ts). */
const pendingAction = computed(() => entriesStore.pendingActions[props.entry.entityId]);

/** Long paths keep their last two folders: "… / Küche / Licht"; the whole path is the title. */
const FOLDER_PARTS_SHOWN = 2;
const folderParts = computed(() => props.entry.categoryPath?.split(CATEGORY_SEPARATOR) ?? []);
const folderText = computed(() => {
  const parts = folderParts.value;
  if (!parts.length) return t("detail.noFolder");
  const shown = parts.slice(-FOLDER_PARTS_SHOWN).join(" / ");
  return parts.length > FOLDER_PARTS_SHOWN ? `… / ${shown}` : shown;
});
const folderTitle = computed(() =>
  t("detail.showFolder", {
    path: folderParts.value.length ? folderParts.value.join(" / ") : t("detail.noFolder"),
  }),
);

/** Copies automations, scripts and storage helpers; scenes and template/group helpers not yet. */
const canDuplicate = computed(() => canDuplicateEntry(props.entry));
</script>

<style scoped>
.entry-detail-header {
  position: sticky;
  top: 0;
  z-index: 5;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
  padding: 18px 28px;
  border-bottom: 1px solid var(--line);
  background: var(--surface);
}

.entry-detail-header__back {
  display: none;
  margin-left: -8px;
}

.entry-detail-header__crumb {
  display: inline-flex;
  flex: 1 0 100%;
  align-items: center;
  gap: 4px;
  margin-bottom: -6px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.entry-detail-header__icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 46px;
  height: 46px;
  border-radius: 12px;
  font-size: 26px;
}

.entry-detail-header__title {
  flex: 1;
  min-width: 180px;
}

.entry-detail-header__kind {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: var(--faint);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.entry-detail-header__folder {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  max-width: 100%;
  padding: 1px 4px;
  overflow: hidden;
  border: 0;
  border-radius: 5px;
  background: none;
  color: var(--muted);
  font: inherit;
  font-weight: 600;
  letter-spacing: normal;
  text-transform: none;
  white-space: nowrap;
  cursor: pointer;
}

/* A narrow column cuts the path with "…" instead of a letter */
.entry-detail-header__folder-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.entry-detail-header__folder:hover {
  background: var(--sunken);
  color: var(--accent);
}

.entry-detail-header__title h1 {
  margin: 1px 0 2px;
  font: 700 26px/1.15 var(--font-display);
  letter-spacing: -0.02em;
  text-wrap: balance;
}

.entry-detail-header__blueprint {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 2px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.entry-detail-header__blueprint-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
}

.entry-detail-header__newer {
  color: var(--muted);
  font-weight: 500;
}

.entry-detail-header__filling {
  margin: 4px 0 0;
  color: var(--muted);
  font-size: 13px;
}

.entry-detail-header__entity-id {
  color: var(--muted);
}

.entry-detail-header__actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.entry-detail-header__switch {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-right: 4px;
  color: var(--muted);
  font-size: 13px;
  font-weight: 600;
}

.entry-detail-header__star--on {
  color: var(--kind-automation);
}

@media (max-width: 820px) {
  .entry-detail-header__back {
    display: inline-grid;
  }

  .entry-detail-header {
    padding-left: max(16px, env(safe-area-inset-left, 0px));
    padding-right: max(16px, env(safe-area-inset-right, 0px));
  }
}

.entry-detail-header__disabled {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: 8px;
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--warn-soft);
  color: var(--warn);
  font-size: 11px;
  letter-spacing: 0.04em;
}

.entry-detail-header__title-tools {
  display: inline-flex;
  gap: 2px;
  margin-left: 6px;
  vertical-align: middle;
  opacity: 0;
}

.entry-detail-header__title-tools .icon-btn {
  width: 30px;
  height: 30px;
  font-size: 17px;
}

.entry-detail-header__title:hover .entry-detail-header__title-tools,
.entry-detail-header__title-tools:focus-within {
  opacity: 1;
}

@media (hover: none) {
  .entry-detail-header__title-tools {
    opacity: 1;
  }
}

.entry-detail-header__rename-input {
  height: 40px;
  font: 700 22px/1.1 var(--font-display);
}
</style>
