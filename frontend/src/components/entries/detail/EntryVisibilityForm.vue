<template>
  <!-- Settings that apply at once: a row each, text left, control right (SettingsRow, the same
       as an entity's "Sichtbarkeit" and the settings window) -->
  <div class="entry-visibility">
    <SettingsRow
      :title="t('visibility.enabled')"
      :hint="
        entry.kind === 'automation'
          ? t('visibility.enabledHintAutomation')
          : t('visibility.enabledHint')
      "
    >
      <label class="entry-visibility__switch">
        <span>{{
          entry.isDisabled ? t("visibility.disabledNow") : t("visibility.enabledNow")
        }}</span>
        <SwitchToggle
          :model-value="!entry.isDisabled"
          :label="t('visibility.enabled')"
          :disabled="isBusy"
          @update:model-value="
            (on: boolean) => (on ? emit('save', { isDisabled: false }) : emit('askDisable'))
          "
        />
      </label>
    </SettingsRow>

    <SettingsRow :title="t('visibility.hidden')" :hint="t('visibility.hiddenHint')">
      <label class="entry-visibility__switch">
        <span>{{ entry.isHidden ? t("visibility.hiddenNow") : t("visibility.visibleNow") }}</span>
        <SwitchToggle
          :model-value="entry.isHidden"
          :label="t('visibility.hidden')"
          :disabled="isBusy"
          @update:model-value="(hidden: boolean) => emit('save', { isHidden: hidden })"
        />
      </label>
    </SettingsRow>

    <SettingsRow :title="t('visibility.aliases')" :hint="t('visibility.aliasesHint')">
      <template #below>
        <VisibilityAliases
          :aliases="aliases"
          :is-busy="isBusy"
          :owner-id="entry.entityId"
          @save="saveAliases"
        />
      </template>
    </SettingsRow>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import SwitchToggle from "@/components/common/SwitchToggle.vue";
import SettingsRow from "@/components/settings/SettingsRow.vue";
import { fetchEntryDetails } from "@/services/entriesService";
import type { Entry, EntryChanges } from "@/types/entry";

import VisibilityAliases from "./VisibilityAliases.vue";

/** Enabled, hidden and aliases: registry fields that are saved right away. */
const props = defineProps<{
  entry: Entry;
  isBusy: boolean;
}>();

const emit = defineEmits<{
  save: [changes: EntryChanges];
  /** Disabling asks first; it can break flows that use the entry. */
  askDisable: [];
}>();

const { t } = useI18n();

/** null while loading; HA sends aliases only for one entry at a time. */
const aliases = ref<string[] | null>(null);

async function loadAliases(): Promise<void> {
  const entityId = props.entry.entityId;

  try {
    const details = await fetchEntryDetails(entityId);
    if (props.entry.entityId === entityId) aliases.value = details.aliases;
  } catch (error) {
    // What is known stays: they are saved as a whole list, an empty one would delete the rest in HA
    console.error("Loading the aliases failed", error);
  }
}

// Another entry, or the same one after saving: read the aliases as HA has them now.
watch(
  () => props.entry,
  (next, previous) => {
    if (next.entityId !== previous?.entityId) aliases.value = null;
    void loadAliases();
  },
  { immediate: true },
);

function saveAliases(next: string[]): void {
  aliases.value = next;
  emit("save", { aliases: next });
}
</script>

<style scoped>
.entry-visibility {
  display: grid;
}

.entry-visibility__switch {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--muted);
  font-size: var(--font-size-13);
  cursor: pointer;
}
</style>
