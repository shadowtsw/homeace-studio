<template>
  <!-- What opens over the fill page and over the values of a finished entry -->
  <ConditionalDialog :is-technical-details-visible="isTechnicalDetailsVisible" />
  <FillFormulaWindow :is-technical-details-visible="isTechnicalDetailsVisible" />
</template>

<script setup lang="ts">
import ConditionalDialog from "../conditional/ConditionalDialog.vue";
import FillFormulaWindow from "./FillFormulaWindow.vue";

defineProps<{ isTechnicalDetailsVisible: boolean }>();
</script>
