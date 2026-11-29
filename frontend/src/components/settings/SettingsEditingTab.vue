<template>
  <div class="settings-card">
    <SettingsRow
      :title="t('settings.autoSaveScenes')"
      :hint="t('settings.autoSaveScenesHint')"
      :preference="PREFERENCES.sceneAutoSave"
      :more-topic="GOOD_TO_KNOW_TOPIC.scenes"
    >
      <SwitchToggle v-model="settings.isSceneAutoSave" :label="t('settings.autoSaveScenes')" />
    </SettingsRow>

    <SettingsRow
      :title="t('settings.storedTraces')"
      :hint="t('settings.storedTracesHint')"
      :preference="PREFERENCES.storedTraces"
    >
      <SelectField
        v-model="settings.storedTraces"
        class="settings-select"
        :options="
          STORED_TRACES_CHOICES.map((count) => ({
            value: count,
            label:
              count === DEFAULT_STORED_TRACES
                ? t('settings.storedTracesDefault', { count })
                : String(count),
          }))
        "
        :aria-label="t('settings.storedTraces')"
      />
    </SettingsRow>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import SelectField from "@/components/common/SelectField.vue";
import SwitchToggle from "@/components/common/SwitchToggle.vue";
import { PREFERENCES } from "@/constants/preferences";
import { GOOD_TO_KNOW_TOPIC } from "@/constants/settings";
import { DEFAULT_STORED_TRACES, STORED_TRACES_CHOICES } from "@/constants/traces";
import { useSettingsStore } from "@/stores/settingsStore";

import SettingsRow from "./SettingsRow.vue";

/** Settings for the editors. A setting only comes when users really want it differently. */
const { t } = useI18n();
const settings = useSettingsStore();
</script>
