<template>
  <VersionDialogFrame
    v-model:show="show"
    :title="title"
    :subtitle="subtitle"
    :diff-count="diffCount"
    @close="emit('close')"
  >
    <template #above>
      <VersionPicker
        :mode="mode"
        :versions="view.versions"
        :version-id="versionId"
        :label-of="labelOf"
        @pick="(id) => emit('pick', id)"
      />

      <VersionCompareHead
        :mode="mode"
        :version="version"
        :previous="previous"
        :versions="view.versions"
        :when-of="whenOf"
        @name="nameVersion"
      />
    </template>

    <p v-if="!diffCount && mode !== 'prev'" class="version-dialog__same">
      {{ t("versions.compare.sameAsNow") }}
    </p>
    <VersionCompareRows
      :rows="rows"
      :show="show"
      :is-restore="mode === 'restore'"
      :older-side="sides.olderSide"
      :newer-side="sides.newerSide"
      :only-old-text="sides.onlyOld"
      :only-new-text="sides.onlyNew"
    />
    <VersionRestoreNotes v-if="mode === 'restore'" :entry="entry" />

    <template #foot>
      <template v-if="mode === 'restore'">
        <span class="version-dialog__spacer" />
        <button class="btn" type="button" @click="mode = 'view'">
          {{ t("versions.compare.cancel") }}
        </button>
        <button
          class="btn btn--primary"
          type="button"
          :disabled="isBusy"
          :aria-busy="isBusy"
          @click="restore"
        >
          <span class="mdi mdi-history" />{{ t("versions.compare.restoreConfirm") }}
        </button>
      </template>
      <template v-else-if="mode === 'prev'">
        <button class="btn" type="button" @click="mode = 'view'">
          <span class="mdi mdi-arrow-left" />{{ t("versions.compare.back") }}
        </button>
      </template>
      <template v-else>
        <button v-if="previous" class="btn" type="button" @click="mode = 'prev'">
          <span class="mdi mdi-compare-horizontal" />{{ t("versions.compare.withPrevious") }}
        </button>
        <span class="version-dialog__spacer" />
        <button
          class="btn btn--primary"
          type="button"
          :disabled="!diffCount || isNewest"
          @click="mode = 'restore'"
        >
          <span class="mdi mdi-history" />{{ restoreLabel }}
        </button>
      </template>
    </template>
  </VersionDialogFrame>
</template>

<script setup lang="ts">
import { computed, ref, toRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { useVersionLines } from "@/composables/versions/useVersionLines";
import type { Version, VersionsView } from "@/services/versionsService";
import { BUSY_KEY, useBusyStore } from "@/stores/busyStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import { VERSION_LIMITS } from "@/constants/versions";
import { useVersionsStore } from "@/stores/versionsStore";
import type { Entry } from "@/types/entry";
import { alignLines } from "@/utils/versions/compareLines";

import VersionCompareHead from "./VersionCompareHead.vue";
import VersionCompareRows from "./VersionCompareRows.vue";
import VersionDialogFrame, { type CompareShow } from "./VersionDialogFrame.vue";
import VersionPicker from "./VersionPicker.vue";
import VersionRestoreNotes from "./VersionRestoreNotes.vue";

/** Only shown for a moment while a version that just dropped out is still open. */
const NO_VERSION: Version = { id: "", at: new Date(0).toISOString(), source: "base", config: {} };
type Mode = "view" | "prev" | "restore";

const props = defineProps<{ entry: Entry; view: VersionsView; versionId: string }>();
const emit = defineEmits<{ pick: [versionId: string]; close: [] }>();

const { t } = useI18n();
const versions = useVersionsStore();
const toasts = useToastStore();
const busy = useBusyStore();
const messages = useMessagesStore();
const { linesFor, whenOf, labelOf, whenInText, summaryOf } = useVersionLines({
  entry: toRef(props, "entry"),
});

const show = ref<CompareShow>("sideBySide");
const mode = ref<Mode>("view");
const isBusy = ref(false);
watch(
  () => props.versionId,
  () => (mode.value = mode.value === "prev" ? "view" : mode.value),
);

const index = computed(() => props.view.versions.findIndex((item) => item.id === props.versionId));
const version = computed((): Version => props.view.versions[index.value] ?? NO_VERSION);
const previous = computed((): Version | null => props.view.versions[index.value - 1] ?? null);
const newest = computed(
  (): Version => props.view.versions[props.view.versions.length - 1] ?? NO_VERSION,
);
const isNewest = computed(() => version.value.id === newest.value.id);

/** Always in time order: the older version left, the newer (or "Jetzt") right (owner rule). */
const rows = computed(() => {
  if (mode.value === "prev" && previous.value) {
    return alignLines({
      older: linesFor(previous.value.config),
      newer: linesFor(version.value.config),
    });
  }
  return alignLines({
    older: linesFor(version.value.config),
    newer: linesFor(newest.value.config),
  });
});
const diffCount = computed(() => rows.value.filter((row) => row.change !== "same").length);

const sides = computed(() => {
  if (mode.value === "prev" && previous.value) {
    return {
      olderSide: t("versions.compare.before"),
      newerSide: t("versions.compare.after"),
      onlyOld: t("versions.compare.removed"),
      onlyNew: t("versions.compare.added"),
    };
  }
  const isRestore = mode.value === "restore";
  return {
    olderSide: isRestore ? t("versions.compare.isFetchedShort") : t("versions.compare.past"),
    newerSide: t("versions.compare.nowShort"),
    onlyOld: isRestore ? t("versions.compare.comesBack") : t("versions.compare.onlyThen"),
    onlyNew: isRestore ? t("versions.compare.goesAway") : t("versions.compare.onlyNow"),
  };
});

/** "Version von heute 07:30" or "Version „läuft stabil“": one word for what is kept (owner 28.11.). */
const versionName = computed(() =>
  version.value.name
    ? t("versions.compare.titleNamed", { name: labelOf(version.value) })
    : t("versions.compare.titleVersion", { label: whenInText(version.value.at) }),
);
const title = computed(() => {
  if (mode.value === "prev") {
    return t("versions.compare.titlePrev", { when: whenInText(version.value.at) });
  }
  const name = versionName.value;
  return mode.value === "restore" ? t("versions.compare.titleRestore", { name }) : name;
});
/** The button names what comes back, so it is clear it is the left side. */
const restoreLabel = computed(() =>
  version.value.name
    ? t("versions.compare.restoreNamed", { name: labelOf(version.value) })
    : t("versions.compare.restoreAt", { when: whenInText(version.value.at) }),
);
const subtitle = computed(() => {
  const who = version.value.user ? ` · ${version.value.user.name}` : "";
  const source = t(`versions.source.${version.value.source}`);
  // The starting point says so already; no "Ausgangsstand · Ausgangsstand".
  if (version.value.source === "base") return source + who;
  const summary = summaryOf({ versions: props.view.versions, index: index.value });
  return `${source}${who} · ${summary}`;
});

async function nameVersion(change: { name: string | null; confirmDrop?: boolean }): Promise<void> {
  const { name, confirmDrop } = change;
  const oldName = version.value.name ?? "";
  try {
    await busy.track(BUSY_KEY.versionName(version.value.id), () =>
      versions.name({ versionId: version.value.id, name, confirmDrop }),
    );
    if (name) {
      toasts.show({ text: t("versions.named", { name }) });
    } else if (confirmDrop) {
      // The version is gone; nothing left to show here
      toasts.show({
        text: t("versions.droppedUnpinned", { name: oldName, max: VERSION_LIMITS.unnamed }),
      });
      emit("close");
    } else {
      toasts.show({ text: t("versions.unnamed", { max: VERSION_LIMITS.unnamed }) });
    }
  } catch (error) {
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
  }
}

async function restore(): Promise<void> {
  isBusy.value = true;
  try {
    const restored = await versions.restore(version.value.id);
    const renamed = restored?.renamed ?? [];
    const list = renamed.map((item) => `${item.from} → ${item.to}`).join(", ");
    const text = list ? t("versions.restoredRenamed", { list }) : t("versions.restored");
    toasts.show({ text });
    emit("close");
  } catch (error) {
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
  } finally {
    isBusy.value = false;
  }
}
</script>
