<template>
  <div class="settings-card">
    <SettingsRow
      :title="t('settings.language')"
      :hint="t('settings.languageHint')"
      :preference="PREFERENCES.locale"
    >
      <SelectField
        v-model="settings.locale"
        class="settings-select"
        :options="APP_LOCALES.map((code) => ({ value: code, label: LOCALE_NAMES[code] }))"
        :aria-label="t('settings.language')"
      />
    </SettingsRow>

    <SettingsRow
      :title="t('settings.technicalDetails')"
      :hint="t('settings.technicalDetailsHint')"
      :preference="PREFERENCES.technicalDetails"
    >
      <SwitchToggle
        v-model="settings.isTechnicalDetailsVisible"
        :label="t('settings.technicalDetails')"
      />
    </SettingsRow>

    <SettingsRow
      :title="t('settings.listLabels')"
      :hint="t('settings.listLabelsHint')"
      :preference="PREFERENCES.listLabels"
      more-topic="labels"
    >
      <SwitchToggle v-model="settings.isListLabelsVisible" :label="t('settings.listLabels')" />
    </SettingsRow>

    <SettingsRow
      :title="t('settings.groupMisfits')"
      :hint="t('settings.groupMisfitsHint')"
      :preference="PREFERENCES.hideGroupMisfits"
    >
      <SwitchToggle v-model="settings.isHidingGroupMisfits" :label="t('settings.groupMisfits')" />
    </SettingsRow>

    <SettingsRow
      :title="t('settings.paneWidths')"
      :hint="t('settings.paneWidthsHint')"
      :preference="PREFERENCES.paneWidths"
    >
      <button class="btn" type="button" @click="layout.resetPaneWidths()">
        {{ t("settings.reset") }}
      </button>
    </SettingsRow>

    <SettingsRow
      :title="t('settings.detailsOnOpen')"
      :hint="t('settings.detailsOnOpenHint')"
      :preference="PREFERENCES.keepDetailsFolded"
    >
      <SegmentedControl
        v-model="settings.isKeepingDetailsFolded"
        :options="detailsOnOpenOptions"
        :label="t('settings.detailsOnOpen')"
      />
    </SettingsRow>

    <SettingsRow
      :title="t('settings.openTabs')"
      :hint="t('settings.openTabsHint', { max: MAX_OPEN_TABS })"
      :preference="PREFERENCES.tabsEnabled"
      more-topic="tabs"
    >
      <SwitchToggle v-model="settings.isTabsEnabled" :label="t('settings.openTabs')" />
    </SettingsRow>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import SegmentedControl from "@/components/common/SegmentedControl.vue";
import SelectField from "@/components/common/SelectField.vue";
import SwitchToggle from "@/components/common/SwitchToggle.vue";
import { MAX_OPEN_TABS } from "@/constants/detailTabs";
import { PREFERENCES } from "@/constants/preferences";
import { APP_LOCALES, LOCALE_NAMES } from "@/i18n";
import { useLayoutStore } from "@/stores/layoutStore";
import { useSettingsStore } from "@/stores/settingsStore";
import type { SegmentedOption } from "@/types/segmented";

import SettingsRow from "./SettingsRow.vue";

const { t } = useI18n();
const settings = useSettingsStore();
const layout = useLayoutStore();

const detailsOnOpenOptions = computed<SegmentedOption<boolean>[]>(() => [
  { value: false, label: t("settings.detailsUnfold") },
  { value: true, label: t("settings.detailsKeepFolded") },
]);
</script>
