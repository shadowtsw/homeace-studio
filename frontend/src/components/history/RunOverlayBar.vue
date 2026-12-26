<template>
  <div class="run-overlay" role="status">
    <span class="run-overlay__dot" :class="`run-overlay__dot--${tone}`">
      <span class="mdi" :class="icon" />
    </span>
    <span class="run-overlay__text">
      <b>{{ t("history.overlay.title", { when }) }}</b>
      · {{ t(`history.result.${run.result}`) }}. {{ text }}
    </span>
    <button class="btn" type="button" @click="emit('toHistory')">
      <span class="mdi mdi-history" />{{ t("history.overlay.toHistory") }}
    </button>
    <button class="btn run-overlay__hide" type="button" @click="emit('hide')">
      <span class="mdi mdi-close" />{{ t("history.overlay.hide") }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { useRunTexts } from "@/composables/texts/useRunTexts";
import type { Run } from "@/services/tracesService";
import { useSettingsStore } from "@/stores/settingsStore";
import type { RunGap } from "@/utils/runs/blueprintRunStates";
import type { RunFit } from "@/utils/runs/runFit";
import { clockTime, dayLabel } from "@/utils/runs/runTime";

/** Above the flow while a run is shown on its blocks. */
const props = defineProps<{
  run: Run;
  /** Whether the run goes onto the blocks shown (`tracesStore.fitOf`); if not, the bar says why. */
  fit: RunFit;
  /** An entry made from a blueprint: blocks the run could not surely be put on, said here. */
  gap?: RunGap | null;
}>();

const emit = defineEmits<{
  toHistory: [];
  hide: [];
}>();

const { t } = useI18n();
const settings = useSettingsStore();
const { fitText } = useRunTexts();

const when = computed(() => {
  const day = dayLabel({
    iso: props.run.startedAt,
    now: new Date(),
    locale: settings.locale,
    texts: {
      today: t("history.today"),
      yesterday: t("history.yesterday"),
    },
  });
  return `${day}, ${clockTime({ iso: props.run.startedAt, locale: settings.locale })}`;
});

/**
 * What the blocks show; where they show nothing, that and why (0.17.3, Fund 55, old runs, unsaved
 * edits).
 */
const text = computed(() => {
  if (props.fit !== "current") return fitText(props.fit);
  if (props.gap === "all") return t("history.overlay.noFit");
  const shows = t("history.overlay.text");
  return props.gap === "places" ? `${shows} ${t("history.overlay.placesOpen")}` : shows;
});

const tone = computed(() => {
  const result = props.run.result;
  if (result === "finished") return "ok";
  if (result === "conditionsFailed") return "warn";
  if (result === "error") return "err";
  if (result === "running") return "run";
  return "none";
});

const icon = computed(() => (tone.value === "ok" ? "mdi-check" : "mdi-history"));
</script>

<style scoped>
.run-overlay {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
  padding: 10px 14px;
  border-radius: 12px;
  background: var(--accent-soft);
  font-size: var(--font-size-13);
}

.run-overlay__text {
  flex: 1;
  min-width: 180px;
}

.run-overlay .btn {
  gap: 6px;
}

.run-overlay__hide {
  border-color: transparent;
  background: transparent;
}

.run-overlay__dot {
  display: grid;
  flex: none;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--sunken);
  font-size: var(--font-size-14);
}

.run-overlay__dot--ok {
  background: var(--ok-soft);
  color: var(--ok);
}

.run-overlay__dot--warn {
  background: var(--warn-soft);
  color: var(--warn);
}

.run-overlay__dot--err {
  background: var(--err-soft);
  color: var(--err);
}

.run-overlay__dot--run {
  background: var(--accent-soft);
  color: var(--accent);
}
</style>
