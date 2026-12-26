<template>
  <div class="blueprint-versions" data-blueprint-versions>
    <p v-if="!read || read.status === 'loading'" class="blueprint-versions__note">
      {{ t("versions.loading") }}
    </p>
    <VersionsBrokenNote
      v-else-if="read.status === 'error' && isVersionsBroken(read.error)"
      :target="target"
      :error="read.error"
    />
    <p v-else-if="read.status === 'error'" class="blueprint-versions__note">
      {{ messages.textFor({ error: read.error, fallback: t("versions.loadFailed") }) }}
    </p>
    <template v-else>
      <div class="blueprint-versions__head">
        <b>{{ t("blueprints.versions.title") }}</b>
        <small>{{ t("blueprints.versions.keepNote", { max: MAX_OWN_VERSIONS }) }}</small>
        <small
          v-if="read.view.isTrimmedForSize"
          class="blueprint-versions__trimmed"
          data-blueprint-trimmed
          >{{ t("blueprints.versions.trimmed") }}</small
        >
        <!-- Built from the files in HA: versions of another installation are not known (Fund 118) -->
        <small
          v-if="read.view.isRebuilt"
          class="blueprint-versions__trimmed"
          data-blueprint-rebuilt
          >{{ t("blueprints.versions.rebuilt") }}</small
        >
        <!-- Another app's frozen copies: named, read only, no buttons (Fund 118, finding 4) -->
        <small v-if="foreignText" class="blueprint-versions__trimmed" data-blueprint-foreign>{{
          foreignText
        }}</small>
        <!-- Changed outside HomeAce: the file is "jetzt", not the newest version (Fund 96) -->
        <small v-if="isChangedOutside" class="blueprint-versions__trimmed" data-blueprint-outside>{{
          t("blueprints.versions.changedOutside")
        }}</small>
      </div>

      <!-- A frozen copy nobody runs on any more: removing it is only offered (E3 d) -->
      <p
        v-for="item in unusedCopies"
        :key="item.number"
        class="blueprint-versions__offer"
        :data-blueprint-copy-unused="item.number"
      >
        <span class="mdi mdi-file-outline" />
        <span>{{ t("blueprints.versions.copyUnused", { number: item.number }) }}</span>
        <button
          class="btn btn--sm"
          type="button"
          :disabled="isRemoving"
          data-blueprint-copy-remove
          @click="remove(item.path)"
        >
          {{ t("blueprints.versions.removeCopy") }}
        </button>
      </p>

      <div class="blueprint-versions__list">
        <VersionRow
          v-for="item in newestFirst"
          :key="item.number"
          :data-blueprint-version="item.number"
          :version="asVersion(item)"
          :when="`${t('blueprints.versions.number', { number: item.number })} · ${timeOf(item)}`"
          :when-hint="hintOf(item)"
          :between="null"
          :summary="item.note"
          :is-newest="item.number === newestNumber && !isChangedOutside"
          :sub="subOf(item)"
          @open="emit('open', item.number)"
        />
      </div>
      <p class="blueprint-versions__foot">{{ t("blueprints.versions.foot") }}</p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";

import VersionRow from "@/components/versions/VersionRow.vue";
import { outsideFileOf } from "@/composables/blueprints/useOutsideFile";
import { useOwnVersionTime } from "@/composables/blueprints/useOwnVersionTime";
import {
  OWN_VERSION_SOURCE,
  type BlueprintRef,
  type OwnVersionRow,
} from "@/services/blueprintsService";
import { isVersionsBroken } from "@/services/ownHistoryService";
import type { Version } from "@/services/versionsService";
import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useMessagesStore } from "@/stores/messagesStore";

import VersionsBrokenNote from "./VersionsBrokenNote.vue";

/** Versions without a frozen copy the backend keeps per blueprint (`own-history.ts`). */
const MAX_OWN_VERSIONS = 30;

/**
 * The tab "Versionen" of an own blueprint (E3 a, dummy version 73): number, time, what changed and
 * who runs on each version, newest first. A click opens the compare dialog.
 */
const props = defineProps<{ target: BlueprintRef }>();
const emit = defineEmits<{ open: [number: number] }>();

const { t, locale } = useI18n();
const messages = useMessagesStore();
const versions = useBlueprintVersionsStore();
// "Heute 12:51", or "Zeit unbekannt" for a version whose time this app does not know (Fund 119)
const { timeOf, hintOf } = useOwnVersionTime();
const isRemoving = ref(false);

const read = computed(() => versions.readOf(props.target));
const list = computed(() => (read.value?.status === "ok" ? read.value.view.versions : []));
const newestFirst = computed(() => [...list.value].reverse());
const newestNumber = computed(() => list.value.at(-1)?.number ?? 0);

// The file as HA hands it now, read again on opening the tab: HA says nothing live when a blueprint
// file changes. Changed outside HomeAce, no version is "= jetzt" (Fund 96, as the version dialog).
const blueprints = useBlueprintsStore();
onMounted(() => void blueprints.read(props.target, { force: true }));
const isChangedOutside = computed(() => {
  const written = read.value?.status === "ok" ? (read.value.view.fileHash ?? null) : null;
  return outsideFileOf(blueprints.readOf(props.target), written) !== null;
});

/**
 * "In Home Assistant liegen außerdem die Versionen 6 und 7 …": frozen copies another app froze that
 * the history here does not hold (Fund 118). One version or several: the word before the list, so
 * the form never follows a count (in Russian 21 would pick the form of 1).
 */
const foreignText = computed(() => {
  const copies = read.value?.status === "ok" ? (read.value.view.foreignCopies ?? []) : [];
  const numbers = [...new Set(copies.map((copy) => String(copy.number)))];
  if (numbers.length === 0) return "";
  const list = new Intl.ListFormat(locale.value, { type: "conjunction" }).format(numbers);
  return t("blueprints.versions.foreign", { numbers: list }, numbers.length === 1 ? 1 : 2);
});

/** Frozen copies still in HA that no automation runs on. */
const unusedCopies = computed(() =>
  list.value.filter(
    (item): item is OwnVersionRow & { path: string } =>
      item.path !== null && item.path !== props.target.path && item.users.length === 0,
  ),
);

function asVersion(item: OwnVersionRow): Version {
  const source = item.source === OWN_VERSION_SOURCE.outside ? "outside" : "homeace";
  return { id: String(item.number), at: item.at, source, config: {} };
}

/**
 * "1 Automation · eigene Datei bad_komplett_v2.yaml", "keine Automation"; a version from outside
 * starts with "außerhalb von HomeAce".
 */
function subOf(item: OwnVersionRow): string {
  const count = item.users.length;
  const users =
    count === 0
      ? t("blueprints.versions.noUsers")
      : t("blueprints.versions.users", { count }, count);
  const file =
    item.path && item.path !== props.target.path
      ? t("blueprints.versions.ownFile", { file: item.path.split("/").pop() ?? item.path })
      : "";
  // A version kept from a file changed outside HomeAce says so (the line stands in for the source)
  const outside = item.source === OWN_VERSION_SOURCE.outside ? t("versions.source.outside") : "";
  return [outside, users, file, item.user?.name].filter((part) => part).join(" · ");
}

async function remove(path: string): Promise<void> {
  isRemoving.value = true;
  try {
    await versions.removeCopies(props.target, [path]);
  } finally {
    isRemoving.value = false;
  }
}
</script>

<style scoped>
.blueprint-versions {
  display: grid;
  gap: 10px;
}

.blueprint-versions__note,
.blueprint-versions__foot {
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

.blueprint-versions__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px 12px;
}

.blueprint-versions__head b {
  font: 700 var(--font-size-17)/1.2 var(--font-display);
}

.blueprint-versions__trimmed {
  flex-basis: 100%;
}

.blueprint-versions__head small {
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

.blueprint-versions__list {
  display: grid;
  gap: 8px;
}

.blueprint-versions__offer {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 8px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--sunken);
  color: var(--muted);
  font-size: var(--font-size-13);
}

.blueprint-versions__offer > span:nth-child(2) {
  flex: 1;
}
</style>
