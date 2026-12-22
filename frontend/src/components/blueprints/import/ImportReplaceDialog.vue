<template>
  <ConfirmDialog
    :title="t('blueprints.import.replaceTitle')"
    :text="replaceText"
    :confirm-label="t('blueprints.import.replace')"
    :is-busy="isBusy || !isAnswered"
    @cancel="emit('cancel')"
    @confirm="emit('confirm')"
  >
    <!-- What HA says of each automation on it (Fund 82); one row each from the start, so the
         dialog keeps its height when the answer comes -->
    <ul v-if="rows.length > 0" class="import-replace__rows" data-import-replace-rows>
      <li v-for="row in rows" :key="row.entityId" :data-import-replace-row="row.entityId">
        <b>{{ row.name }}</b>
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
      v-else-if="rows.length > 0"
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

import { useWhyText } from "@/composables/blueprints/useWhyText";
import { isStillAfter, type ReplaceRow } from "@/services/blueprintImportService";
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
 * Own steps that ask for a trigger ID the new text lacks are named too, as a hint.
 */
defineProps<{ isBusy: boolean }>();
const emit = defineEmits<{ cancel: []; confirm: [] }>();

const { t } = useI18n();
const importStore = useBlueprintImportStore();
const blueprints = useBlueprintsStore();
const entriesStore = useEntriesStore();
const messages = useMessagesStore();
const whyOf = useWhyText();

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

type Hint = { tone: string; text: string };
const quoted = (names: string[]) =>
  names.map((name) => t("blueprints.own.quoted", { name })).join(", ");

/** Whether it stands still afterwards, in words; null when HA loads it. */
function stillOf(row: ReplaceRow, nameOf: (key: string) => string): Hint | null {
  const warn = (key: string, params: Record<string, unknown>): Hint => ({
    tone: "warn",
    text: t(`blueprints.import.${key}`, params),
  });
  if (row.missing.length > 0) {
    return warn("replaceMissing", { names: quoted(row.missing.map(nameOf)) });
  }
  if (row.refusal === null) return null;
  const why = whyOf(row.why);
  return why === null
    ? warn("replaceRefused", { reason: row.refusal })
    : warn("replaceWhy", { why });
}

/** What a row says; "Wird geprüft …" until HA answered. */
function hintsOf(row: ReplaceRow | undefined): Hint[] {
  if (!row) return [{ tone: "muted", text: t("blueprints.versions.target.loading") }];
  const preview = importStore.preview;
  const ingredients = preview?.isOk ? preview.recipe.ingredients : [];
  const nameOf = (key: string) => ingredients.find((item) => item.key === key)?.name ?? key;
  const still = stillOf(row, nameOf);
  const hints = still ? [still] : [];
  const asks = row.lostAsks ?? [];
  if (asks.length > 0) {
    const names = quoted(asks.map((item) => nameOf(item.key)));
    const ids = quoted([...new Set(asks.flatMap((item) => item.ids))]);
    hints.push({ tone: "warn", text: t("blueprints.import.replaceLostAsks", { names, ids }) });
  }
  return hints.length > 0 ? hints : [{ tone: "ok", text: t("blueprints.versions.target.fits") }];
}

const rows = computed(() => {
  const answered = new Map((importStore.replaceRows ?? []).map((row) => [row.entityId, row]));
  const ids = importStore.replaceRows === null ? users.value : [...answered.keys()];
  const byId = new Map(entriesStore.entries.map((entry) => [entry.entityId, entry]));
  return ids
    .map((entityId) => ({
      entityId,
      name: byId.get(entityId)?.name ?? entityId,
      hints: hintsOf(answered.get(entityId)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
});
</script>

<style scoped>
.import-replace__rows {
  display: grid;
  gap: 6px;
  max-height: 200px;
  margin: 12px 0 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
  font-size: 13px;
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

.import-replace__note {
  margin: 8px 0 0;
  color: var(--muted);
  font-size: 13px;
}

.import-replace__note.is-hidden {
  visibility: hidden;
}
</style>
