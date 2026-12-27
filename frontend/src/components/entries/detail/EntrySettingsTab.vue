<template>
  <GroupSettingsView
    v-if="entry.isGroupHelper"
    :entry="entry"
    :is-technical-details-visible="isTechnicalDetailsVisible"
  />
  <SwitchAsSettingsView v-else-if="entry.switchAs" :entry="entry" />
  <TemplateSettingsView
    v-else-if="entry.isTemplateHelper"
    :entry="entry"
    :is-technical-details-visible="isTechnicalDetailsVisible"
  />
  <HelperSettingsView
    v-else
    :entry="entry"
    :is-technical-details-visible="isTechnicalDetailsVisible"
  />
</template>

<script setup lang="ts">
import HelperSettingsView from "@/components/helpers/HelperSettingsView.vue";
import GroupSettingsView from "@/components/helpers/groups/GroupSettingsView.vue";
import SwitchAsSettingsView from "@/components/helpers/switchAs/SwitchAsSettingsView.vue";
import TemplateSettingsView from "@/components/helpers/templates/TemplateSettingsView.vue";
import type { Entry } from "@/types/entry";

/** The settings tab of a helper: each sort of helper has its own form. */
defineProps<{
  entry: Entry;
  isTechnicalDetailsVisible: boolean;
}>();
</script>
