<template>
  <p class="flow-view__banner">
    <span class="mdi mdi-lock-outline" />
    {{ note }}
  </p>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

/** The line above a flow that cannot be edited here, with the reason when it is known. */
const props = defineProps<{
  /** The blueprint's path when the flow is built from one; the note says so. */
  blueprint?: string | null;
  /** Read-only because of a number that could only be saved rounded; the note says so. */
  hasUnsafeNumber?: boolean;
}>();

const { t } = useI18n();

const note = computed(() => {
  if (props.blueprint) return t("flow.notEditableBlueprint", { path: props.blueprint });
  if (props.hasUnsafeNumber) return t("flow.notEditableNumber");

  return t("flow.notEditable");
});
</script>

<style scoped>
.flow-view__banner {
  display: flex;
  gap: 8px;
  margin: 0 0 16px;
  padding: 10px 12px;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius-md);
  background: var(--surface);
  color: var(--muted);
  font-size: var(--font-size-13);
}
</style>
