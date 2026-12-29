<template>
  <MissingNote :labels="[]" :reason="blocked.shown.value" data-blocked-reason />
  <button
    class="btn btn--primary"
    :class="{ 'btn--dimmed': blocked.isBlocked.value }"
    type="button"
    :disabled="isBusy"
    :aria-busy="isBusy"
    :aria-disabled="blocked.isBlocked.value || undefined"
    :title="blocked.reason.value ?? undefined"
    @click="blocked.run(() => emit('restore'))"
  >
    <span class="mdi mdi-history" />{{ t("versions.compare.restoreConfirm") }}
  </button>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import MissingNote from "@/components/common/MissingNote.vue";
import { useReconciling } from "@/composables/detailCache/useReconciling";
import { useBlockedReason } from "@/composables/forms/useBlockedReason";
import { DETAIL_KIND } from "@/constants/detailCache";

/**
 * "Zurückholen bestätigen": it replaces what the dialog shows as "Jetzt", so that must be what Home
 * Assistant has, not a state from before (docs/features/detail-cache.md).
 */
const props = defineProps<{ entityId: string; isBusy: boolean }>();

const emit = defineEmits<{ restore: [] }>();

const { t } = useI18n();
const blocked = useBlockedReason(
  useReconciling({ entityId: () => props.entityId, kinds: [DETAIL_KIND.versions] }).saveBlock,
  { briefBlockOf: () => props.entityId },
);
</script>
