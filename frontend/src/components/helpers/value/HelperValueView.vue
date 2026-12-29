<template>
  <section class="helper-value">
    <p v-if="entry.isDisabled" class="helper-value__state">{{ t("helperValue.disabled") }}</p>

    <p v-else-if="state?.hasError" class="helper-value__state">
      {{ t("helperValue.error") }}
      <button class="btn" type="button" @click="reload()">{{ t("errors.retry") }}</button>
    </p>

    <template v-else-if="!state?.value">
      <div class="busy-bar" aria-hidden="true" />
      <p class="helper-value__state">{{ t("helperValue.loading") }}</p>
    </template>

    <p v-else-if="!state.value.isAvailable" class="helper-value__state">
      {{ t("helperValue.unavailable") }}
    </p>

    <!-- A form per helper, so nothing of the one before is left in a field; Enter sets -->
    <form v-else :key="entry.entityId" novalidate @submit.prevent>
      <FormSection :title="t('helperValue.title')">
        <HelperValueNow
          :entity-id="entry.entityId"
          :current="state.value"
          :is-revealed="isRevealed"
        />
        <HelperValueSelect
          v-if="state.value.kind === 'input_select'"
          :current="state.value"
          :pending="pendingButton"
          :reaction="reaction"
          @send="send"
        />
        <HelperValueTimer
          v-else-if="state.value.kind === 'timer'"
          v-model:draft="draft"
          :current="state.value"
          :pending="pendingButton"
          :reaction="reaction"
          @send="send"
        />
        <template v-else>
          <HelperValueCounter
            v-if="state.value.kind === 'counter'"
            :current="state.value"
            :pending="pendingButton"
            @send="send"
          />
          <HelperValueTyped
            v-model:draft="draft"
            v-model:is-revealed="isRevealed"
            :current="state.value"
            :pending="pendingButton"
            :reaction="reaction"
            @send="send"
          />
        </template>
      </FormSection>
    </form>
  </section>
</template>

<script setup lang="ts">
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import FormSection from "@/components/common/FormSection.vue";
import { useHelperValue } from "@/composables/helpers/useHelperValue";
import { useHelperValueReaction } from "@/composables/helpers/useHelperValueReaction";
import type { Entry } from "@/types/entry";

import HelperValueCounter from "./HelperValueCounter.vue";
import HelperValueNow from "./HelperValueNow.vue";
import HelperValueSelect from "./HelperValueSelect.vue";
import HelperValueTimer from "./HelperValueTimer.vue";
import HelperValueTyped from "./HelperValueTyped.vue";

const props = defineProps<{ entry: Entry }>();

const { t } = useI18n();
const { draft, state, pendingButton, send, reload } = useHelperValue(() => props.entry);
const reaction = useHelperValueReaction(() => props.entry.entityId);

/** A password text: shown only after the eye, and hidden again for the next helper. */
const isRevealed = ref(false);
watch(
  () => props.entry.entityId,
  () => (isRevealed.value = false),
);
</script>

<style scoped>
.helper-value {
  position: relative;
}

.helper-value__state {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-13);
  line-height: 1.45;
}
</style>
