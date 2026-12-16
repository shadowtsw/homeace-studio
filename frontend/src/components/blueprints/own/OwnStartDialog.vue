<template>
  <!-- The page's own question before a new blueprint is dropped (OwnBlueprintNew, "←") -->
  <ConfirmDialog
    v-if="start.asking.value"
    :title="t('blueprints.own.leaveTitle')"
    :text="t(`blueprints.own.leaveText.${start.asking.value}`)"
    :confirm-label="t('blueprints.fill.discard')"
    :cancel-label="t('blueprints.own.keep')"
    :is-busy="false"
    data-own-start-dialog
    @cancel="start.cancel"
    @confirm="start.confirm"
  />
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import { useOwnStart } from "@/composables/blueprints/useOwnStart";

/** "Blueprint daraus machen" while a new one is not saved yet: asked first (review 16.12., 3). */
const { t } = useI18n();
const start = useOwnStart();
</script>
