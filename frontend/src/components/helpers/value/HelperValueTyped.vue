<template>
  <HelperValueField
    v-model:draft="draft"
    v-model:is-revealed="isRevealed"
    :current="current"
    :problem="fieldProblem"
  />
  <HelperValueReaction :text="reaction" />
  <div class="helper-value-set">
    <button
      type="submit"
      :data-checking="check.state === 'checking' || undefined"
      class="btn btn--primary"
      :class="{ 'btn--dimmed': blocked.isBlocked.value }"
      :aria-disabled="blocked.isBlocked.value || undefined"
      :aria-busy="pending === command || undefined"
      :disabled="pending !== null"
      :title="blocked.reason.value ?? undefined"
      :data-helper-command="command"
      @click.prevent="blocked.run(set)"
    >
      {{ t("helperValue.set") }}
    </button>
    <!-- A wrong value already says why at its field -->
    <MissingNote :labels="[]" :reason="fieldProblem ? null : blocked.shown.value" />
  </div>
</template>

<script setup lang="ts">
import { computed, shallowRef, watchEffect } from "vue";
import { useI18n } from "vue-i18n";

import MissingNote from "@/components/common/MissingNote.vue";
import { HELPER_VALUE_COMMAND } from "@/core/helpers/helperValue";
import { useBlockedReason } from "@/composables/forms/useBlockedReason";
import { useFormProblem } from "@/composables/helpers/useFormProblem";
import type { SendHelperValue } from "@/composables/helpers/useHelperValue";
import { usePatternCheck } from "@/composables/helpers/usePatternCheck";
import {
  checkDraft,
  type HelperValueDraft,
  type TypedHelperValue,
} from "@/utils/helpers/helperValueForm";

import HelperValueField from "./HelperValueField.vue";
import HelperValueReaction from "./HelperValueReaction.vue";

/** A value that is typed and set with "Setzen" or Enter. */
const props = defineProps<{
  current: TypedHelperValue;
  pending: string | null;
  reaction: string | null;
}>();

const emit = defineEmits<{ send: [request: SendHelperValue] }>();

const draft = defineModel<HelperValueDraft>("draft", { required: true });
const isRevealed = defineModel<boolean>("isRevealed", { required: true });

const { t } = useI18n();
const problemText = useFormProblem();

const command = HELPER_VALUE_COMMAND.set;

const check = usePatternCheck(() => checkDraft({ current: props.current, draft: draft.value }));
/**
 * The last check with a result: while the pattern is asked, button and field keep their look, so
 * nothing flickers. Only `check` decides what is sent.
 */
const known = shallowRef(check.value);
watchEffect(() => {
  if (check.value.state !== "checking") known.value = check.value;
});
const reason = computed(() =>
  problemText({
    check: known.value,
    isCounter: props.current.kind === "counter",
    pattern: props.current.kind === "input_text" ? props.current.pattern : null,
  }),
);
/** What is wrong with the typed value stands at the field while typing. */
const fieldProblem = computed(() =>
  known.value.state === "problem" ? (reason.value ?? undefined) : undefined,
);
const blocked = useBlockedReason(reason);

function set(): void {
  if (check.value.state === "ok") emit("send", { command, value: check.value.value });
}
</script>

<style scoped>
.helper-value-set {
  display: flex;
  grid-column: 1 / -1;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.helper-value-set > :deep(.missing-note) {
  margin: 0;
}
</style>
