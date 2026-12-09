<template>
  <section class="entity-detail">
    <div class="entity-detail__top">
      <header class="entity-detail__header">
        <!-- After a jump by link: "← <where it came from>", like EntryDetailHeader -->
        <button v-if="backLabel" class="entity-detail__crumb" type="button" @click="emit('back')">
          <span class="mdi mdi-arrow-left" />{{ backLabel }}
        </button>
        <button
          v-else
          class="icon-btn entity-detail__back"
          type="button"
          :aria-label="t('detail.back')"
          @click="emit('back')"
        >
          <span class="mdi mdi-arrow-left" />
        </button>
        <span
          class="entity-detail__icon"
          :class="{ 'entity-detail__icon--off': entity.isDisabled }"
        >
          <AppIcon :icon="properties?.icon ?? null" :fallback="fallbackIcon" />
        </span>
        <div class="entity-detail__title">
          <div class="entity-detail__kind">
            {{ t("entity.kind") }}
            <span aria-hidden="true">·</span>
            {{ domainLabel }}
            <template v-if="entity.categoryPath">
              <span aria-hidden="true">·</span>
              <span class="entity-detail__folder">
                <span class="mdi mdi-folder-outline" />{{ entity.categoryPath }}
              </span>
            </template>
          </div>
          <h1>{{ properties?.displayName ?? entity.name }}</h1>
          <p class="entity-detail__state">
            <span v-if="entity.isDisabled" class="entity-detail__badge">
              {{ t("entityRow.disabled") }}
            </span>
            <span v-if="entity.isHidden" class="entity-detail__badge">
              {{ t("entityRow.hidden") }}
            </span>
            {{ stateLine }}
          </p>
          <div v-if="isTechnicalDetailsVisible" class="entity-detail__entity-id mono">
            {{ entity.entityId }}
          </div>
        </div>
        <div class="entity-detail__actions">
          <button
            class="icon-btn"
            :class="{ 'entity-detail__star--on': isFavorite }"
            type="button"
            :aria-pressed="isFavorite"
            :aria-label="t('detail.favorite')"
            :title="t('detail.favorite')"
            :disabled="entityActions.isBusy.value"
            @click="entityActions.toggleFavorite({ entityId: entity.entityId, name: entity.name })"
          >
            <span class="mdi" :class="isFavorite ? 'mdi-star' : 'mdi-star-outline'" />
          </button>
        </div>
      </header>
    </div>

    <div class="entity-detail__scroll">
      <EntryDetailTabs
        :tabs="TABS"
        :active-tab="activeTab"
        :dependency-count="dependencyCount"
        @select="(tab) => (activeTab = tab)"
      />

      <div class="entity-detail__body">
        <DependencyView
          v-if="activeTab === DETAIL_TAB.dependencies"
          :entity-id="entity.entityId"
          :kind="null"
          :has-finding-banner="false"
          :is-technical-details-visible="isTechnicalDetailsVisible"
          @open="(id) => emit('open', id)"
        />
        <p v-else-if="detail.hasError && !properties" class="entity-detail__note">
          {{ t("entity.loadFailed") }}
          <button class="btn btn--small" type="button" @click="detail.refresh()">
            {{ t("errors.retry") }}
          </button>
        </p>
        <p v-else-if="!properties" class="entity-detail__note">{{ t("entity.loading") }}</p>
        <EntityProperties
          v-else
          :properties="properties"
          :category-path="entity.categoryPath"
          :all-category-paths="allCategoryPaths"
          :areas="lookups.areas"
          :labels="lookups.labels"
          :fallback-icon="fallbackIcon"
          :state-text="stateText"
          :state="entity.isDisabled ? null : entity.state"
          :flow-names="flowNames"
          :is-busy="entityActions.isBusy.value"
          :is-technical-details-visible="isTechnicalDetailsVisible"
          :save-changes="(changes) => entityActions.save({ entityId: entity.entityId, changes })"
          :save-display="saveDisplay"
          @move="(path) => entityMove.move({ entityIds: [entity.entityId], categoryPath: path })"
          @save-note="(note) => entityActions.saveNote({ entityId: entity.entityId, note })"
          @ask-disable="entityActions.askDisable({ entityId: entity.entityId, name: entity.name })"
          @device-area="entityActions.askDeviceArea(properties)"
          @switch-as="
            entityActions.askSwitchAs({
              entityId: entity.entityId,
              name: properties?.displayName ?? entity.name,
              categoryPath: entity.categoryPath,
            })
          "
          @open-helper="openHelper"
          @undo-switch-as="undoSwitchAs"
          @rename-id="
            (preset) =>
              entryActions.startRenameId({
                entry: { entityId: entity.entityId, name: properties?.displayName ?? entity.name },
                preset,
              })
          "
        />
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import AppIcon from "@/components/common/AppIcon.vue";
import DependencyView from "@/components/dependencies/DependencyView.vue";
import EntryDetailTabs from "@/components/entries/detail/EntryDetailTabs.vue";
import type { useEntityActions } from "@/composables/actions/useEntityActions";
import type { useEntityBulkMove } from "@/composables/actions/useEntityBulkMove";
import type { useEntryActions } from "@/composables/actions/useEntryActions";
import { useCurrentStateText } from "@/composables/texts/useCurrentStateText";
import { DOMAIN_ICON, FALLBACK_DOMAIN_ICON } from "@/constants/domainIcons";
import { DETAIL_TAB, type DetailTab } from "@/constants/entries";
import { useDependenciesStore } from "@/stores/dependenciesStore";
import { useDetailTrailStore } from "@/stores/detailTrailStore";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import { useEntityExtrasStore } from "@/stores/entityExtrasStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";
import type { EntityDisplayChanges, EntityProperties as Properties } from "@/types/entity";
import type { Entry } from "@/types/entry";

import EntityProperties from "./EntityProperties.vue";

/**
 * The details of a plain entity (0.16): a click on its row opens them, like an entry's. Tabs
 * "Eigenschaften" and "Abhängigkeiten"; the properties come from the backend for the open one.
 */
const props = defineProps<{
  entity: EntityOption;
  isTechnicalDetailsVisible: boolean;
  allCategoryPaths: string[];
  entityActions: ReturnType<typeof useEntityActions>;
  entityMove: ReturnType<typeof useEntityBulkMove>;
  /** "Entity-ID ändern" is the entries' dialog, with references in flows and groups. */
  entryActions: ReturnType<typeof useEntryActions>;
  /** Opened by a link from another detail: its name for "← …"; null otherwise. */
  backLabel?: string | null;
}>();

const emit = defineEmits<{
  /** "← …" after a jump by link; on phones without one: back to the list. */
  back: [];
  /** Open an entry that uses it (from the dependencies). */
  open: [entityId: string];
}>();

const TABS: DetailTab[] = [DETAIL_TAB.properties, DETAIL_TAB.dependencies];

const { t, te } = useI18n();
const detail = useEntityDetailStore();
const extras = useEntityExtrasStore();
const deps = useDependenciesStore();
const trail = useDetailTrailStore();
const lookups = useLookupsStore();
const entriesStore = useEntriesStore();
const currentStateText = useCurrentStateText();

const activeTab = ref<DetailTab>(DETAIL_TAB.properties);

// Another entity: its properties and who uses it; the tab stays, like between entries. "← …"
// after a jump by link returns to the tab the jump started from.
watch(
  () => props.entity.entityId,
  (entityId) => {
    const returnTab = trail.takeReturnTab(entityId);
    if (returnTab && TABS.includes(returnTab)) activeTab.value = returnTab;
    void detail.load(entityId);
    void deps.load(entityId);
  },
  { immediate: true },
);
// Left for an entry or another view: live updates no longer read this entity
onBeforeUnmount(() => detail.close(props.entity.entityId));

const properties = computed(() =>
  detail.current?.entityId === props.entity.entityId ? detail.current : null,
);
const isFavorite = computed(() => extras.favorites.has(props.entity.entityId));
const fallbackIcon = computed(() => DOMAIN_ICON[props.entity.domain] ?? FALLBACK_DOMAIN_ICON);
const domainLabel = computed(() => {
  const key = `picker.kinds.${props.entity.domain}`;
  return te(key) ? t(key) : props.entity.domain;
});

const stateText = computed(() =>
  props.entity.isDisabled ? null : currentStateText(props.entity) || null,
);
const areaName = computed(() => props.entity.areaName);
/** "Zustand: Aus · Flur", or why there is none. */
const stateLine = computed(() => {
  const state = props.entity.isDisabled
    ? t("entity.noStateDisabled")
    : t("entity.stateLine", { state: stateText.value ?? t("detail.none") });
  return [state, areaName.value].filter(Boolean).join(" · ");
});

const users = computed(() =>
  deps.current?.entityId === props.entity.entityId ? deps.current.usedBy : [],
);
const dependencyCount = computed(() => users.value.length);
/** Automations and scripts that use it: a new unit changes the value they compare. */
const flowNames = computed(() =>
  users.value
    .filter((user) => {
      const kind = entriesStore.entries.find((entry) => entry.entityId === user.entityId)?.kind;
      return kind === "automation" || kind === "script";
    })
    .map((user) => user.name ?? user.entityId),
);

/** "Zum Helfer": its details, with "← <switch>" back here. */
function openHelper(entityId: string): void {
  trail.jump({
    from: {
      entityId: props.entity.entityId,
      name: properties.value?.displayName ?? props.entity.name,
      tab: activeTab.value,
    },
    to: entityId,
  });
}

/**
 * "Wieder als Schalter …": deleting the helper, like in HA. Its details open first, so the dialog
 * names who uses the helper; after deleting, the switch opens again.
 */
function undoSwitchAs(helper: Entry): void {
  openHelper(helper.entityId);
  props.entryActions.askDelete(helper);
}

function saveDisplay(changes: EntityDisplayChanges): Promise<Properties | null> {
  return props.entityActions.saveDisplay({ entityId: props.entity.entityId, changes });
}
</script>

<style scoped>
.entity-detail {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.entity-detail__top {
  flex: none;
}

.entity-detail__scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

/* The same frame as an entry's header (EntryDetailHeader) */
.entity-detail__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
  padding: 18px 28px;
  border-bottom: 1px solid var(--line);
  background: var(--surface);
}

.entity-detail__back {
  display: none;
  margin-left: -8px;
}

/* The line "← …" above the title, as in EntryDetailHeader */
.entity-detail__crumb {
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

.entity-detail__icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 46px;
  height: 46px;
  border-radius: 12px;
  background: var(--sunken);
  color: var(--muted);
  font-size: 26px;
}

.entity-detail__icon--off {
  color: var(--faint);
}

.entity-detail__title {
  flex: 1;
  min-width: 180px;
}

.entity-detail__kind {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  color: var(--faint);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.entity-detail__folder {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--muted);
  font-weight: 600;
  letter-spacing: normal;
  text-transform: none;
}

.entity-detail__title h1 {
  margin: 1px 0 2px;
  font: 700 26px/1.15 var(--font-display);
  letter-spacing: -0.02em;
  text-wrap: balance;
}

.entity-detail__state {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: var(--muted);
  font-size: 13px;
}

.entity-detail__badge {
  padding: 0 7px;
  border-radius: 6px;
  background: var(--sunken);
  color: var(--muted);
  font-size: 11.5px;
  font-weight: 600;
}

.entity-detail__entity-id {
  color: var(--muted);
}

.entity-detail__actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.entity-detail__star--on {
  color: var(--kind-automation);
}

.entity-detail__body {
  max-width: 980px;
  padding: 22px 28px 60px;
}

.entity-detail__note {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--muted);
}

@media (max-width: 820px) {
  .entity-detail__back {
    display: inline-grid;
  }

  .entity-detail__header,
  .entity-detail__body {
    padding-left: max(16px, env(safe-area-inset-left, 0px));
    padding-right: max(16px, env(safe-area-inset-right, 0px));
  }
}
</style>
