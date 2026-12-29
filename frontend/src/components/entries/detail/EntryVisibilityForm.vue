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
          :aliases="aliasesStore.aliases"
          :is-busy="isBusy"
          :owner-id="entry.entityId"
          :blocked-by="aliasBlock"
          @save="saveAliases"
        />
      </template>
    </SettingsRow>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, watch } from "vue";
import { useI18n } from "vue-i18n";

import SwitchToggle from "@/components/common/SwitchToggle.vue";
import SettingsRow from "@/components/settings/SettingsRow.vue";
import { useEntryAliasesStore } from "@/stores/entryAliasesStore";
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

const aliasesStore = useEntryAliasesStore();
// Another entry, or the same one after any change in HA: read the aliases as HA has them now
watch(() => props.entry, aliasesStore.open, { immediate: true });
onBeforeUnmount(() => aliasesStore.close(props.entry.entityId));

/** They go to HA as a whole list: not while HA may have another one than the page shows. */
const aliasBlock = computed((): string | null => {
  if (aliasesStore.block === null) return null;
  return t(aliasesStore.block === "away" ? "save.earlier.blockedAway" : "save.earlier.blocked");
});

function saveAliases(next: string[]): void {
  aliasesStore.showSaved(next);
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
