<template>
  <EntryPage
    :title="t(`adminOnly.${page}.title`)"
    :text="t(`adminOnly.${page}.text`)"
    :data-admin-page="page"
  />
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import type { AdminPageKind } from "@/stores/adminStore";

import EntryPage from "./EntryPage.vue";

/**
 * Inside HA HomeAce Studio opens for administrators only: this page says so to everybody else
 * (`refused`), or that HA does not answer right now (`waiting`). The second one goes on by itself
 * (stores/adminStore.ts).
 */
defineProps<{ page: AdminPageKind }>();

const { t } = useI18n();
</script>
