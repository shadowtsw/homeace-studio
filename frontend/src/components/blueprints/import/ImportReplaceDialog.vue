<template>
  <ConfirmDialog
    :title="t('blueprints.import.replaceTitle')"
    :text="replaceText"
    :confirm-label="t('blueprints.import.replace')"
    :is-busy="isBusy || !isAnswered"
    :is-waiting="!isBusy && !isAnswered"
    @cancel="emit('cancel')"
    @confirm="emit('confirm')"
  >
    <!-- What HA says of each automation on it (Fund 82). The dialog keeps its size when the answer
         comes (0.17.3, Fund 6 of the counter-review): the rows scroll in an area of one height,
         however many sentences a row gets, and the note below has its room from the start -->
    <ul v-if="rows.length > 0" class="import-replace__rows" data-import-replace-rows>
      <li v-for="row in rows" :key="row.entityId" :data-import-replace-row="row.entityId">
        <b>{{ row.name }}</b>
        <!-- Replacing reloads the automation, which ends a run in progress: said before the click,
             never a lock (0.17.3, Frage 8 of Session 150) -->
        <small
          v-if="running.has(row.entityId)"
          class="is-warn import-replace__running"
          data-import-replace-running
        >
          <span class="mdi mdi-play-circle-outline" />{{ t("blueprints.import.replaceRunning") }}
        </small>
        <small
          v-for="hint in row.hints"
          :key="hint.text"
          :class="`is-${hint.tone}`"
          :data-import-replace-hint="hint.tone"
        >
          {{ hint.text }}
        </small>
      </li>
    </ul>
    <p v-if="errorText" class="import-replace__note is-warn" data-import-replace-error>
      {{ errorText }}
    </p>
    <p
      v-else
      class="import-replace__note"
      :class="{ 'is-hidden': !hasStill }"
      data-import-replace-goes-on
    >
      {{ t("blueprints.import.replaceGoesOn") }}
    </p>
    <ImportOrigin />
  </ConfirmDialog>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { useReplaceHints } from "@/composables/blueprints/useReplaceHints";
import { useRunningRows } from "@/composables/checkup/useRunningRows";
import { isStillAfter } from "@/services/blueprintImportService";
import { useBlueprintImportStore } from "@/stores/blueprintImportStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useMessagesStore } from "@/stores/messagesStore";

import ConfirmDialog from "@/components/common/ConfirmDialog.vue";

import ImportOrigin from "./ImportOrigin.vue";

/**
 * "Bisherige Blueprint ersetzen?" (A5-2): HA is asked about every automation on it before (0.17.3,
 * Fund 82), like before an own blueprint's next version is saved; each row says what replacing does
 * to it. Replacing stays possible (there is no version to stay on); the button waits for HA's word.
 * Own steps that no longer run with the new text (their place is gone, or they ask for a trigger ID it
 * lacks) are named too, as a hint (`useReplaceHints`). An automation in a run right now says so as
 * the first line of its row (`useRunningRows`): replacing ends that run, a hint and no lock.
 */
defineProps<{ isBusy: boolean }>();
const emit = defineEmits<{ cancel: []; confirm: [] }>();

const { t } = useI18n();
const importStore = useBlueprintImportStore();
const blueprints = useBlueprintsStore();
const entriesStore = useEntriesStore();
const messages = useMessagesStore();
const hintsOf = useReplaceHints();

/** The automations on the blueprint there, as the list knows them. */
const users = computed(() => {
  const preview = importStore.preview;
  if (!preview?.isOk || !preview.existingPath) return [];
  const row = blueprints.rows.find(
    (item) => item.domain === preview.recipe.domain && item.path === preview.existingPath,
  );
  return row?.users ?? [];
});

const replaceText = computed(() =>
  users.value.length > 0
    ? t("blueprints.import.replaceText", { count: users.value.length }, users.value.length)
    : t("blueprints.import.replaceTextUnused"),
);

const isAnswered = computed(
  () => importStore.replaceRows !== null || importStore.replaceError !== null,
);
const errorText = computed(() =>
  importStore.replaceError === null
    ? ""
    : messages.textFor({ error: importStore.replaceError, fallback: t("errors.actionFailed") }),
);
const hasStill = computed(() => (importStore.replaceRows ?? []).some(isStillAfter));

const rows = computed(() => {
  const answered = new Map((importStore.replaceRows ?? []).map((row) => [row.entityId, row]));
  const ids = importStore.replaceRows === null ? users.value : [...answered.keys()];
  const byId = new Map(entriesStore.entries.map((entry) => [entry.entityId, entry]));
  const preview = importStore.preview;
  const ingredients = preview?.isOk ? preview.recipe.ingredients : [];
  return ids
    .map((entityId) => ({
      entityId,
      name: byId.get(entityId)?.name ?? entityId,
      hints: hintsOf(answered.get(entityId), ingredients),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
});

const running = useRunningRows(() => rows.value.map((row) => row.entityId));
</script>

<style scoped>
.import-replace__rows {
  display: grid;
  gap: 6px;
  align-content: start;
  height: min(200px, 30vh);
  margin: 12px 0 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
  font-size: var(--font-size-13);
}

.import-replace__rows li {
  display: grid;
  gap: 1px;
}

.import-replace__rows small {
  color: var(--muted);
}

.import-replace__rows small.is-ok {
  color: var(--ok);
}

.import-replace__rows small.is-warn,
.import-replace__note.is-warn {
  color: var(--warn);
}

.import-replace__rows small.import-replace__running {
  display: flex;
  gap: 6px;
  align-items: center;
}

.import-replace__note {
  /* Room for two lines, taken or not: an error or the sentence above never moves the buttons */
  min-height: 2.8em;
  margin: 8px 0 0;
  color: var(--muted);
  font-size: var(--font-size-13);
  line-height: 1.4;
}

.import-replace__note.is-hidden {
  visibility: hidden;
}
</style>
