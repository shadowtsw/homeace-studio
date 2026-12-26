<template>
  <div class="duration-fields">
    <SegmentedControl
      v-if="directions.length > 0"
      v-model="direction"
      class="chip-editor__direction"
      :options="directions"
      :label="label"
    />
    <div class="chip-editor__duration">
      <label v-for="part in parts" :key="part">
        <input
          v-model.number="duration[part]"
          class="field-input"
          :class="{ 'is-invalid': isInvalid }"
          type="number"
          min="0"
          :disabled="isOff"
          :aria-invalid="isInvalid || undefined"
          @keydown.enter="emit('enter')"
        />
        <span>{{ t(`flow.units.${part}`) }}</span>
      </label>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import SegmentedControl from "@/components/common/SegmentedControl.vue";
import type { DurationDirection, DurationParts } from "@/composables/flow/useDurationInput";
import type { SegmentedOption } from "@/types/segmented";

/**
 * A duration: one field per part, and before or after where it has one. The app's one way to type a
 * duration (docs/ui/layout.md → "Durations"): the chip editor of the flow, and a timer's settings.
 */
defineProps<{
  /** The fields to show, e.g. without days. */
  parts: (keyof DurationParts)[];
  /** The ways it can point; none for a plain duration. */
  directions: SegmentedOption<DurationDirection>[];
  label: string;
  /** "Kein Versatz": the fields stay where they are, but count for nothing. */
  isOff?: boolean;
  /** The form refuses the value (a timer's check): the fields say so (`aria-invalid`, red frame). */
  isInvalid?: boolean;
}>();

const emit = defineEmits<{ enter: [] }>();

const duration = defineModel<DurationParts>("duration", { required: true });
/** Only where `directions` offers some; a plain duration binds none. */
const direction = defineModel<DurationDirection>("direction", { default: "after" });

const { t } = useI18n();
</script>

<style scoped>
.duration-fields {
  display: grid;
  gap: 8px;
}

/* One column per field: three, or four with days. */
.chip-editor__duration {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: 8px;
}

.chip-editor__direction {
  justify-self: start;
  max-width: 100%;
}

.chip-editor__duration input:disabled {
  opacity: 0.45;
}

.chip-editor__duration label {
  display: grid;
  gap: 3px;
  color: var(--muted);
  font-size: var(--font-size-12);
  text-align: center;
}
</style>
