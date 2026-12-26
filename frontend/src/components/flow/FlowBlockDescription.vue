<template>
  <!-- The user's own words for the block (0.17.0, Fund 17): HA's alias, typed in place -->
  <template v-if="isDescribing">
    <span class="flow-block__sep" aria-hidden="true">·</span>
    <InlineNameInput
      class="flow-block__describe"
      :value="block.description ?? ''"
      :label="t('flow.block.describe')"
      :placeholder="t('flow.block.describePlaceholder')"
      :limit="DESCRIPTION_MAX_LENGTH"
      is-clearable
      data-describe-input
      @length="(count) => emit('length', count)"
      @save="(text) => editing?.describe({ block, text })"
      @cancel="editing?.stopDescribing()"
    />
  </template>
  <template v-else-if="block.description">
    <span class="flow-block__sep" aria-hidden="true">·</span>
    <span class="flow-block__description" data-block-description>{{ block.description }}</span>
  </template>
</template>

<script setup lang="ts">
import { inject } from "vue";
import { useI18n } from "vue-i18n";

import InlineNameInput from "@/components/common/InlineNameInput.vue";
import { FLOW_EDITING } from "@/composables/flow/flowEditing";
import { DESCRIPTION_MAX_LENGTH } from "@/core/flow/descriptions";
import type { DisplayBlock } from "@/types/editor";

defineProps<{
  block: DisplayBlock;
  /** The block's description is being typed in its head. */
  isDescribing: boolean;
}>();

const emit = defineEmits<{
  /** The length of the typed description, for the line that says it is too long. */
  length: [count: number];
}>();

const { t } = useI18n();
const editing = inject(FLOW_EDITING, null);
</script>

<style scoped>
/* The user's own words (Fund 17) */
.flow-block__description {
  font-weight: 600;
}

.flow-block--folded .flow-block__description {
  flex: none;
  max-width: 50%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.flow-block__describe {
  flex: 1 1 220px;
  min-width: min(160px, 100%);
  height: 28px;
  font-weight: 600;
}

@media (max-width: 820px) {
  /* Phones zoom into smaller fields */
  .flow-block__describe {
    font-size: var(--font-size-16);
  }
}
</style>
