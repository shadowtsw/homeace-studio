<template>
  <div class="versions-view">
    <p v-if="versions.isLoading && !view" class="versions-view__note">
      {{ t("versions.loading") }}
    </p>
    <p v-else-if="versions.hasError" class="versions-view__note">{{ t("versions.loadFailed") }}</p>

    <template v-else-if="view">
      <VersionsGuide />
      <div class="versions-view__head">
        <b>{{ t("detail.tabs.versions") }}</b>
        <small>{{ countText }}</small>
        <span class="versions-view__spacer" />
        <SegmentedControl
          v-model="filter"
          :options="filterOptions"
          :label="t('versions.filterLabel')"
        />
      </div>

      <div v-if="openVersion" class="versions-view__open">
        <span class="versions-view__dot" />
        <span class="versions-view__open-text">
          <b>{{ t("versions.openSince", { time: clock(openVersion.at) }) }}</b>
          · {{ t("versions.saves", { count: openVersion.saves ?? 1 }, openVersion.saves ?? 1) }} ·
          {{ t("versions.closesAt", { time: closesAt }) }}
        </span>
        <button class="btn" type="button" @click="closeNow">
          {{ t("versions.closeNow") }}
        </button>
        <button class="btn" type="button" @click="openId = openVersion.id">
          {{ t("versions.view") }}
        </button>
      </div>

      <div class="versions-view__list">
        <VersionRow
          v-for="item in shown"
          :key="item.version.id"
          :version="item.version"
          :when="whenOf(item.version.at)"
          :between="betweenOf(item.version)"
          :summary="summaryOf({ versions: view.versions, index: item.index })"
          :is-newest="item.index === view.versions.length - 1"
          @open="openId = item.version.id"
        />
        <!-- Only about kept versions: under "Alle" the open version may be the only one, in its own row -->
        <p v-if="!shown.length && filter === 'named'" class="versions-view__empty">
          {{ t("versions.emptyNamed") }}
        </p>
      </div>
      <p v-if="!surroundings.isContainerUnread" class="versions-view__foot">{{ storageNote }}</p>
      <!-- Only the demo app has a size limit; said here once, never as a warning while saving -->
      <p v-if="surroundings.isDemoAddon" class="versions-view__foot" data-versions-demo-storage>
        {{ t("versions.demoStorage") }}
      </p>
    </template>

    <VersionCompareDialog
      v-if="view && openId"
      :entry="entry"
      :view="view"
      :version-id="openId"
      @pick="(id) => (openId = id)"
      @close="openId = null"
    />
  </div>
</template>

<script setup lang="ts">
import { useIntervalFn } from "@vueuse/core";
import { computed, ref, toRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import SegmentedControl from "@/components/common/SegmentedControl.vue";
import { useVersionLines } from "@/composables/versions/useVersionLines";
import { VERSION_LIMITS } from "@/constants/versions";
import type { Version } from "@/services/versionsService";
import { useMessagesStore } from "@/stores/messagesStore";
import { useSurroundingsStore } from "@/stores/surroundingsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useToastStore } from "@/stores/toastStore";
import { useVersionsStore } from "@/stores/versionsStore";
import type { Entry } from "@/types/entry";
import type { SegmentedOption } from "@/types/segmented";
import { clockTime } from "@/utils/runs/runTime";

import VersionCompareDialog from "./VersionCompareDialog.vue";
import VersionRow from "./VersionRow.vue";
import VersionsGuide from "./VersionsGuide.vue";

const FILTERS = ["all", "named"] as const;
const MINUTE_MS = 60_000;

const props = defineProps<{ entry: Entry }>();

const { t } = useI18n();
const messages = useMessagesStore();
const surroundings = useSurroundingsStore();
const versions = useVersionsStore();
const settings = useSettingsStore();
const toasts = useToastStore();
const { whenOf, summaryOf } = useVersionLines({ entry: toRef(props, "entry") });
// The time moves on twice a minute: enough for "noch N min".
const now = ref(new Date());
useIntervalFn(() => (now.value = new Date()), 30_000);

/** HA's backups do not cover HomeAce's own container, so there the folder to back up is named. */
const storageNote = computed(() =>
  surroundings.container
    ? t("versions.storageNoteContainer", { folder: surroundings.container.dataFolder })
    : t("versions.storageNote"),
);

const filter = ref<(typeof FILTERS)[number]>("all");
const filterOptions = computed<SegmentedOption<(typeof FILTERS)[number]>[]>(() =>
  FILTERS.map((option) => ({ value: option, label: t(`versions.filter.${option}`) })),
);
const openId = ref<string | null>(null);

watch(
  () => props.entry.entityId,
  (entityId) => {
    openId.value = null;
    void versions.load(entityId);
  },
  { immediate: true },
);

// One store for all entries: a save of another one that ends late loads that one's versions into it
watch(
  () => versions.current?.ref.entityId,
  (shownId) => {
    if (shownId && shownId !== props.entry.entityId) void versions.load(props.entry.entityId);
  },
);

const view = computed(() =>
  versions.current?.ref.entityId === props.entry.entityId ? versions.current : null,
);
const openVersion = computed(() => {
  const id = view.value?.openVersionId;
  return view.value?.versions.find((version) => version.id === id) ?? null;
});

async function closeNow(): Promise<void> {
  try {
    await versions.closeOpen();
  } catch (error) {
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
  }
}

/** Newest first; the open version has its own row above. */
const shown = computed(() => {
  const list = view.value?.versions ?? [];
  const indexed = list.map((version, index) => ({ version, index })).reverse();
  return indexed.filter(
    (item) =>
      item.version.id !== openVersion.value?.id && (filter.value === "all" || item.version.name),
  );
});

const countText = computed(() => {
  const list = view.value?.versions ?? [];
  const named = list.filter((version) => version.name).length;
  return t("versions.count", {
    unnamed: list.length - named,
    max: VERSION_LIMITS.unnamed,
    named,
    maxNamed: VERSION_LIMITS.named,
  });
});

const clock = (iso: string): string => clockTime({ iso, locale: settings.locale });
const closesAt = computed(() => {
  const until = openVersion.value?.openUntil ?? now.value.getTime();
  return clock(new Date(Math.max(until, now.value.getTime() + MINUTE_MS)).toISOString());
});

function betweenOf(version: Version): { from: string; to: string } | null {
  if (version.source !== "offline" || !version.since) return null;
  return { from: whenOf(version.since), to: whenOf(version.at) };
}
</script>

<style scoped>
.versions-view {
  display: grid;
  gap: 10px;
}

.versions-view__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}

.versions-view__head b {
  font: 700 var(--font-size-16)/1.2 var(--font-display);
}

.versions-view__head small,
.versions-view__note,
.versions-view__foot,
.versions-view__empty {
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

.versions-view__spacer {
  flex: 1;
}

.versions-view__open {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border: 1px dashed var(--accent);
  border-radius: 12px;
  background: var(--accent-soft);
  font-size: var(--font-size-13);
}

.versions-view__open-text {
  flex: 1;
  min-width: 180px;
}

.versions-view__dot {
  flex: none;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--accent);
}

.versions-view__list {
  display: grid;
  gap: 6px;
}
</style>
