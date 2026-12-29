<template>
  <!-- Only for the next run, so only while it can be started from the beginning -->
  <FormField v-if="isIdle" :label="t('helperValue.otherDuration')" :problem="problem" is-group>
    <TimerDurationField
      v-model="duration"
      :label="t('helperValue.otherDuration')"
      :is-invalid="problem !== undefined"
    />
  </FormField>
  <HelperValueReaction :text="reaction" />
  <div class="helper-value-timer">
    <button
      v-for="action in actions"
      :key="action.button"
      type="button"
      class="btn"
      :class="{
        'btn--primary': action.isPrimary,
        'btn--dimmed': action.isPrimary && problem !== undefined,
      }"
      :aria-disabled="(action.isPrimary && problem !== undefined) || undefined"
      :aria-busy="pending === action.button || undefined"
      :disabled="pending !== null"
      :title="action.title"
      :data-helper-command="action.button"
      @click="act(action.button)"
    >
      {{ action.label }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import FormField from "@/components/common/FormField.vue";
import TimerDurationField from "@/components/helpers/TimerDurationField.vue";
import {
  HELPER_VALUE_COMMAND,
  TIMER_STATE,
  type TimerHelperValue,
} from "@/core/helpers/helperValue";
import { useFormProblem } from "@/composables/helpers/useFormProblem";
import type { SendHelperValue } from "@/composables/helpers/useHelperValue";
import { checkTimerStart, type HelperValueDraft } from "@/utils/helpers/helperValueForm";

import HelperValueReaction from "./HelperValueReaction.vue";

/** The buttons of a timer for the state it is in; no time that runs down. */
const props = defineProps<{
  current: TimerHelperValue;
  pending: string | null;
  reaction: string | null;
}>();

const emit = defineEmits<{ send: [request: SendHelperValue] }>();

const draft = defineModel<HelperValueDraft>("draft", { required: true });

const { t } = useI18n();
const problemText = useFormProblem();

const { start, pause, cancel, finish } = HELPER_VALUE_COMMAND;
/** "Fortsetzen" is HA's "start" without a duration. */
const RESUME = "resume";

const isIdle = computed(() => (props.current.now ?? TIMER_STATE.idle) === TIMER_STATE.idle);
const duration = computed({
  get: () => draft.value.duration ?? props.current.duration,
  set: (typed) => (draft.value = { ...draft.value, duration: String(typed) }),
});
const startCheck = computed(() => checkTimerStart({ current: props.current, draft: draft.value }));
const problem = computed(() =>
  isIdle.value ? (problemText({ check: startCheck.value }) ?? undefined) : undefined,
);

type TimerButton = typeof start | typeof pause | typeof cancel | typeof finish | typeof RESUME;

const actions = computed(() => {
  const button = (name: TimerButton, label: string, title?: string) => ({
    button: name,
    label,
    title,
    isPrimary: name === start || name === pause || name === RESUME,
  });
  if (isIdle.value) return [button(start, t("helperValue.start"), problem.value)];

  const first =
    props.current.now === TIMER_STATE.paused
      ? button(RESUME, t("helperValue.resume"))
      : button(pause, t("helperValue.pause"));

  return [
    first,
    button(cancel, t("helperValue.cancel"), t("helperValue.cancelTitle")),
    button(finish, t("helperValue.finish"), t("helperValue.finishTitle")),
  ];
});

function act(button: TimerButton): void {
  if (button === RESUME) return emit("send", { command: start, button });
  if (button !== start) return emit("send", { command: button });
  if (startCheck.value.state !== "ok") return;
  emit("send", { command: start, value: startCheck.value.value });
}
</script>

<style scoped>
.helper-value-timer {
  display: flex;
  grid-column: 1 / -1;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
</style>
