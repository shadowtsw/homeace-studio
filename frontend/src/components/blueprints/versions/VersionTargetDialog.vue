<template>
  <DialogFrame
    :title="t('blueprints.versions.target.title', { number })"
    is-fixed-height
    data-version-target
    @close="emit('cancel')"
    @submit="confirm"
  >
    <p class="version-target__intro">{{ intro }}</p>
    <!-- From one automation's head: the way to move several (demo finding 4, owner 12.12.) -->
    <p v-if="mode === 'move' && isFromEntry" class="version-target__intro" data-version-several>
      {{ t("blueprints.versions.target.several") }}
    </p>
    <!-- Known from the plan asked while editing, so they are there when the dialog opens -->
    <div v-if="notices && notices.length > 0" class="version-target__notices">
      <p
        v-for="notice in notices"
        :key="notice.kind"
        class="version-target__notice"
        :data-version-notice="notice.kind"
      >
        <span class="mdi" :class="notice.icon" />
        <span>{{ notice.text }}</span>
      </p>
    </div>
    <p v-if="rows && rows.length > 1" class="version-target__all">
      <button type="button" class="version-target__link" data-version-all @click="pickAll">
        {{ t("blueprints.versions.target.all") }}
      </button>
      <button type="button" class="version-target__link" data-version-none @click="picked.clear()">
        {{ t("blueprints.versions.target.none") }}
      </button>
    </p>

    <div class="version-target__list">
      <p v-if="!rows" class="version-target__state">
        {{ t("blueprints.versions.target.loading") }}
      </p>
      <p v-else-if="rows.length === 0" class="version-target__state">
        {{ t("blueprints.versions.target.empty") }}
      </p>
      <label
        v-for="row in shown"
        :key="row.entityId"
        class="version-target__row"
        :class="{ 'is-picked': picked.has(row.entityId), 'is-locked': !row.canPick }"
        :data-version-row="row.entityId"
      >
        <input
          type="checkbox"
          :checked="picked.has(row.entityId)"
          :disabled="!row.canPick || isBusy"
          :aria-label="t('blueprints.versions.target.toggle', { name: row.name })"
          @change="toggle(row.entityId)"
        />
        <span class="version-target__icon" :class="`kind-${row.kind}`">
          <span class="mdi" :class="ENTRY_KIND_ICON[row.kind]" />
        </span>
        <span class="version-target__main">
          <b>{{ row.name }}</b>
          <small>{{ row.sub }}</small>
          <small
            v-for="(hint, index) in row.texts"
            :key="index"
            class="version-target__hint"
            :class="`is-${hint.tone}`"
            :data-version-hint="hint.kind"
            >{{ hint.text }}</small
          >
          <button
            v-if="mode === 'move' && !row.canPick"
            type="button"
            class="version-target__link"
            data-version-fill
            @click="emit('fill', row.entityId)"
          >
            {{ t("blueprints.versions.target.fill") }}
          </button>
        </span>
      </label>
    </div>

    <p v-if="changes.length > 0" class="version-target__changes" data-version-changes>
      <b>{{ changesTitle }}</b> {{ changes.join(" · ") }}
    </p>

    <template #buttons>
      <button class="btn" type="button" :disabled="isBusy" @click="emit('cancel')">
        {{ t("common.cancel") }}
      </button>
      <button
        class="btn btn--primary"
        type="submit"
        :disabled="isBusy || !rows || (mode === 'move' && picked.size === 0)"
        :aria-busy="isBusy"
        data-version-confirm
      >
        <span class="mdi" :class="mode === 'move' ? 'mdi-arrow-up-bold' : 'mdi-check'" />{{
          confirmLabel
        }}
      </button>
    </template>
  </DialogFrame>
</template>

<script setup lang="ts">
import { computed, reactive, watch } from "vue";
import { useI18n } from "vue-i18n";

import DialogFrame from "@/components/common/DialogFrame.vue";
import { ENTRY_KIND_ICON } from "@/constants/entries";
import { useEntriesStore } from "@/stores/entriesStore";
import type { EntryKind } from "@/types/entry";
import {
  startPicks,
  TARGET_HINT,
  type PlanNotice,
  type TargetHint,
  type TargetRow,
} from "@/utils/blueprints/versionTargets";

/** HA marks an automation or script it cannot set up as unavailable. */
const UNAVAILABLE = "unavailable";

/**
 * "Für welche Automationen soll Version N gelten?" (0.17 package 6, dummy versions 70, 72, 73).
 * Saving a new version (`save`): the picked ones run it, the others stay on the version so far.
 * Moving on later (`move`, E3 c): the picked ones move onto version N. A row with a missing required
 * value is never picked, so nothing stands still; while moving, "Wert eintragen …" opens it.
 */
const props = defineProps<{
  mode: "save" | "move";
  /** The version they get. */
  number: number;
  /** Saving: the version so far (the others stay on it). */
  from?: number;
  /** Null while the plan loads. */
  rows: TargetRow[] | null;
  /** Saving: the file changed outside HomeAce, versions that drop out (said before saving). */
  notices?: PlanNotice[];
  /** What changes, in the save line's words. */
  changes: string[];
  /** Moving: the oldest version moved from, for "Was sich ändert seit Version N". */
  changesFrom?: number;
  /** Moving, opened from one automation's head (not from "Benutzt von"). */
  isFromEntry?: boolean;
  isBusy: boolean;
}>();

const emit = defineEmits<{
  cancel: [];
  /** The picked entity IDs. */
  confirm: [picked: string[]];
  /** "Wert eintragen …": open the automation to fill in what the version needs. */
  fill: [entityId: string];
}>();

const { t } = useI18n();
const entriesStore = useEntriesStore();
const picked = reactive(new Set<string>());

// The rows arrive after the plan; every row that can be is picked at the start
watch(
  () => props.rows,
  (rows) => {
    picked.clear();
    for (const id of startPicks(rows ?? [])) picked.add(id);
  },
  { immediate: true },
);

const intro = computed(() =>
  props.mode === "save"
    ? t("blueprints.versions.target.saveIntro", { from: props.from ?? props.number - 1 })
    : t("blueprints.versions.target.moveIntro"),
);

const changesTitle = computed(() =>
  props.mode === "move" && props.changesFrom !== undefined
    ? t("blueprints.versions.target.changesSince", { number: props.changesFrom })
    : t("blueprints.versions.target.changes"),
);

const quoted = (names: string[]) =>
  names.map((name) => t("blueprints.own.quoted", { name })).join(", ");

type HintText = { kind: TargetHint["kind"]; tone: "ok" | "warn" | "muted"; text: string };

function hintText(hint: TargetHint): HintText {
  switch (hint.kind) {
    case TARGET_HINT.missing:
      return {
        kind: hint.kind,
        tone: "warn",
        text: t("blueprints.versions.target.missing", { names: quoted(hint.names) }),
      };
    case TARGET_HINT.unused:
      return {
        kind: hint.kind,
        tone: "muted",
        text: t("blueprints.versions.target.unused", {
          names: quoted(hint.names),
          number: props.number,
        }),
      };
    case TARGET_HINT.lostSteps:
      // Saving keeps the steps stored without effect; moving leaves them behind (a version keeps
      // the state before)
      return {
        kind: hint.kind,
        tone: "warn",
        text: t(
          props.mode === "save"
            ? "blueprints.versions.target.lostStepsSave"
            : "blueprints.versions.target.lostStepsMove",
          { names: quoted(hint.names), number: props.number },
        ),
      };
    case TARGET_HINT.emptiedSteps:
      // A new empty place where the version it runs on has fixed steps (0.17-Fund 15)
      return {
        kind: hint.kind,
        tone: "warn",
        text: t(
          props.mode === "save"
            ? "blueprints.versions.target.emptiedStepsSave"
            : "blueprints.versions.target.emptiedStepsMove",
          { names: quoted(hint.names), number: props.number },
        ),
      };
    case TARGET_HINT.running:
      return {
        kind: hint.kind,
        tone: "warn",
        text:
          props.mode === "save"
            ? t("blueprints.versions.target.runningSave")
            : t("blueprints.versions.target.runningMove"),
      };
    default:
      return { kind: hint.kind, tone: "ok", text: t("blueprints.versions.target.fits") };
  }
}

type ShownRow = TargetRow & { name: string; kind: EntryKind; sub: string; texts: HintText[] };

const shown = computed<ShownRow[]>(() => {
  const byId = new Map(entriesStore.entries.map((entry) => [entry.entityId, entry]));
  return (props.rows ?? [])
    .map((row): ShownRow => {
      const entry = byId.get(row.entityId);
      const kind: EntryKind = row.entityId.startsWith("script.") ? "script" : "automation";
      const parts = [entry?.categoryPath ?? t("blueprints.users.noFolder")];
      if (props.mode === "move") {
        parts.push(t("blueprints.versions.target.now", { number: row.from }));
      }
      if (entry?.state === "off") parts.push(t("blueprints.users.off"));
      if (entry?.state === UNAVAILABLE) parts.push(t("blueprints.users.still"));
      return {
        ...row,
        name: entry?.name ?? row.entityId,
        kind: entry?.kind ?? kind,
        sub: parts.join(" · "),
        texts: row.hints.map(hintText),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
});

const confirmLabel = computed(() => {
  const count = picked.size;
  const total = props.rows?.length ?? 0;
  if (props.mode === "move") {
    return count === 0
      ? t("blueprints.versions.target.moveNone")
      : t("blueprints.versions.target.moveFor", { count, total });
  }
  return count === 0
    ? t("blueprints.versions.target.saveNone", { from: props.from ?? props.number - 1 })
    : t("blueprints.versions.target.saveFor", { count, total });
});

function toggle(entityId: string): void {
  if (picked.has(entityId)) picked.delete(entityId);
  else picked.add(entityId);
}

function pickAll(): void {
  for (const row of props.rows ?? []) if (row.canPick) picked.add(row.entityId);
}

function confirm(): void {
  if (props.isBusy || !props.rows) return;
  if (props.mode === "move" && picked.size === 0) return;
  emit("confirm", [...picked]);
}
</script>

<style scoped>
.version-target__intro {
  margin: 0;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.45;
}

.version-target__notices {
  display: grid;
  flex: none;
  gap: 6px;
}

.version-target__notice {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  padding: 8px 10px;
  border: 1px solid var(--warn);
  border-radius: 10px;
  background: var(--warn-soft);
  font-size: 13px;
  line-height: 1.45;
}

.version-target__notice .mdi {
  color: var(--warn);
}

.version-target__all {
  display: flex;
  gap: 12px;
  margin: 0;
}

.version-target__link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent);
  font: inherit;
  font-size: 13px;
  text-decoration: underline;
  cursor: pointer;
}

/* The list takes the room between intro and changes; the dialog keeps its height */
.version-target__list {
  display: grid;
  flex: 1 1 auto !important;
  align-content: start;
  gap: 8px;
  min-height: 0;
  overflow: auto;
}

.version-target__state {
  margin: 0;
  padding: 18px 0;
  color: var(--muted);
  text-align: center;
}

.version-target__row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  cursor: pointer;
}

.version-target__row.is-picked {
  border-color: var(--accent);
}

.version-target__row.is-locked {
  cursor: default;
}

.version-target__row input {
  margin-top: 8px;
}

.version-target__icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  font-size: 17px;
}

.version-target__main {
  display: grid;
  flex: 1;
  gap: 2px;
  min-width: 0;
  justify-items: start;
}

.version-target__main small {
  color: var(--muted);
  font-size: 12.5px;
  line-height: 1.4;
}

.version-target__main .version-target__hint.is-ok {
  color: var(--ok);
}

.version-target__main .version-target__hint.is-warn {
  color: var(--warn);
}

.version-target__changes {
  margin: 0;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--sunken);
  color: var(--muted);
  font-size: 13px;
  line-height: 1.45;
}

.version-target__changes b {
  color: var(--fg);
}
</style>
