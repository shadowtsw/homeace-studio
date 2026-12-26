<template>
  <div
    class="form-field"
    :class="{ 'form-field--half': isHalf }"
    :role="isGroup ? 'group' : undefined"
    :aria-labelledby="isGroup ? labelId : undefined"
  >
    <span
      v-if="isGroup"
      :id="labelId"
      class="field-label"
      :class="{ 'field-label--required': isRequired }"
    >
      {{ label }}
    </span>
    <label
      v-else
      :id="labelId"
      class="field-label"
      :class="{ 'field-label--required': isRequired }"
      :for="fieldId"
    >
      {{ label }}
    </label>
    <slot :id="fieldId" :field="field" />
    <small v-if="hint" :id="hintId" class="form-field__hint">{{ hint }}</small>
    <p
      v-if="problem || isProblemReserved"
      :id="problemId"
      class="field-problem form-field__problem"
      :aria-hidden="problem ? undefined : 'true'"
    >
      {{ problem }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, useId } from "vue";

/**
 * One field of a form (docs/ui/layout.md → Consistency, "Edit fields"): the label above, the
 * input from the slot, a hint or problem below. The slot gets `id` for components with an id prop
 * and `field` (id, aria-required, aria-describedby) to bind onto a plain input with `v-bind`.
 * Refs and `useRequiredFields` stay with the form: the slot's input is the form's own element.
 *
 * @example
 * <FormField v-slot="{ field }" :label="t('blueprints.fill.name')" is-required>
 *   <input ref="nameInput" v-bind="field" v-model="name" class="field-input" />
 * </FormField>
 */
const props = defineProps<{
  label: string;
  /** Given when the input needs a known id; otherwise one is made. */
  id?: string;
  /** "*" at the label, `aria-required` on the input. */
  isRequired?: boolean;
  hint?: string;
  /** Why the value cannot be saved, in the error color. */
  problem?: string;
  /** Shares the row with the next half field (short values: area, icon, a switch). */
  isHalf?: boolean;
  /** Several controls (chips and a button): the label names the group instead of one input. */
  isGroup?: boolean;
  /**
   * Keeps one line for the problem while there is none, so a small dialog does not grow when one
   * appears (docs/ui/layout.md → "Dialog size").
   */
  isProblemReserved?: boolean;
}>();

const madeId = useId();
const fieldId = computed(() => props.id ?? madeId);
const labelId = computed(() => `${fieldId.value}-label`);
const hintId = computed(() => `${fieldId.value}-hint`);
const problemId = computed(() => `${fieldId.value}-problem`);

const field = computed(() => {
  const describedBy = [props.hint ? hintId.value : null, props.problem ? problemId.value : null]
    .filter(Boolean)
    .join(" ");
  return {
    id: fieldId.value,
    "aria-required": props.isRequired ? ("true" as const) : undefined,
    "aria-describedby": describedBy || undefined,
  };
});
</script>

<style scoped>
.form-field {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-column: 1 / -1;
  align-content: start;
  gap: 6px;
  min-width: 0;
}

.form-field--half {
  grid-column: auto;
}

/* A wide form card (docs/ui/layout.md → "Wide screens"): every field takes one of the two
   columns, in reading order, so the card gets flatter instead of stretching a field to 1800 px. */
@container form-section (min-width: 1100px) {
  .form-field {
    grid-column: auto;
  }
}

.form-field__problem {
  min-height: 1.4em;
}

.form-field__hint {
  color: var(--muted);
  font-size: var(--font-size-12-5);
}
</style>
