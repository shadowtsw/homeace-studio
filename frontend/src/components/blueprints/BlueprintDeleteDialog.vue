<template>
  <ConfirmDialog
    v-if="row"
    :title="t('delete.title.blueprint')"
    :text="t(row.isOwn ? 'delete.text.ownBlueprint' : 'delete.text.blueprint', { name: row.name })"
    :confirm-label="t('delete.confirm')"
    :is-busy="remover.isBusy"
    data-blueprint-delete-dialog
    @cancel="remover.cancel()"
    @confirm="remover.confirm()"
  />
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import { useBlueprintDeleteStore } from "@/stores/blueprintDeleteStore";

/** The question before a blueprint is deleted (R36-12), like the one before an entry. */
const { t } = useI18n();
const remover = useBlueprintDeleteStore();
const row = computed(() => remover.deleting);
</script>
