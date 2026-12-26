<template>
  <DurationFields
    v-model:duration="parts"
    :parts="['hours', 'minutes', 'seconds']"
    :directions="[]"
    :label="label"
    :is-invalid="isInvalid"
  />
</template>

<script setup lang="ts">
import { reactive, watch } from "vue";

import DurationFields from "@/components/flow/DurationFields.vue";
import type { DurationParts } from "@/composables/flow/useDurationInput";
import type { HelperSettings } from "@/constants/helpers";
import { joinDuration, splitDuration, toMilliseconds } from "@/utils/flow/duration";

/**
 * A timer's duration (0.17.3, Fund 76): the fields of the flow, hours, minutes and seconds, instead
 * of "hh:mm:ss" to type. HA keeps it as text ("0:05:00", the form gets "00:05:00"), so the fields
 * write that text back: "01:30:00". Looking changes nothing: the text is only written when the
 * fields hold another length than it does, so "0:05:00" from HA stays as it is.
 */
defineProps<{
  label: string;
  isInvalid?: boolean;
}>();

const duration = defineModel<HelperSettings[string] | undefined>({ required: true });

/** HA's text of a timer, as the fields write it. */
const CLOCK = /^\d+:\d{2}:\d{2}$/;

/** What the fields hold; a text the app cannot read starts them at zero and stays until changed. */
const parts = reactive<DurationParts>(partsOf(duration.value));

function partsOf(value: unknown): DurationParts {
  const split = splitDuration({ value });
  return {
    days: 0,
    hours: split?.hours ?? 0,
    minutes: split?.minutes ?? 0,
    seconds: split?.seconds ?? 0,
    milliseconds: 0,
  };
}

/** The fields as HA's text; an emptied field is zero. */
function textOf({ hours, minutes, seconds }: DurationParts): string {
  const [h = 0, m = 0, s = 0] = [hours || 0, minutes || 0, seconds || 0];
  // A part that is no whole number is written as typed: the form's check refuses it and says why
  const isWhole = [h, m, s].every((part) => Number.isInteger(part) && part >= 0);
  if (!isWhole) return `${h}:${m}:${s}`;
  return String(joinDuration({ hours: h, minutes: m, seconds: s, original: "00:00:00" }));
}

const isSameLength = (first: unknown, second: unknown): boolean =>
  toMilliseconds(first) === toMilliseconds(second);

watch(parts, (next) => {
  const text = textOf(next);
  // The same length in a clean form already ("0:05:00" for 0 h 5 min): left as it is
  if (CLOCK.test(text) && isSameLength(text, duration.value)) return;
  duration.value = text;
});

// Another timer, or HA's settings loaded anew: the fields follow, unless they say the same already
watch(duration, (value) => {
  if (!isSameLength(value, textOf(parts))) Object.assign(parts, partsOf(value));
});
</script>
