import { defineStore } from "pinia";

import { usePreference } from "@/composables/usePreference";
import { PREFERENCES } from "@/constants/preferences";
import { SCHEDULE_EDIT_SCOPE, type ScheduleEditScope } from "@/constants/schedules";
import { DEFAULT_STORED_TRACES } from "@/constants/traces";
import { preferredLocale, type AppLocale } from "@/i18n";

/**
 * Settings the user changes on purpose. They follow the user (scope "user"): kept per HA user in the
 * overlay, with a copy in the browser (see the preferences store). How the columns look lives in
 * the layout store.
 */
export const useSettingsStore = defineStore("settings", () => {
  /** Off by default: entity IDs, storage badges and API names would put beginners off. */
  const isTechnicalDetailsVisible = usePreference({
    preference: PREFERENCES.technicalDetails,
    defaultValue: false,
  });
  /** Off by default: the list showed no labels before, so nothing changes until the user wants them. */
  const isListLabelsVisible = usePreference({
    preference: PREFERENCES.listLabels,
    defaultValue: false,
  });
  /**
   * On by default (owner, 05.12.): while a group is open, the "Entitäten" tab shows only what can
   * join it; the entry tabs keep everything, pale. Off, entities are pale too, as in 0.16.0-test4.
   */
  const isHidingGroupMisfits = usePreference({
    preference: PREFERENCES.hideGroupMisfits,
    defaultValue: true,
  });
  /**
   * The user's choice wins; without one, the browser language. Not written to storage until the
   * user picks a language, so a later change of the browser language still counts.
   */
  const browserLanguages = typeof navigator === "undefined" ? [] : navigator.languages;
  const locale = usePreference<AppLocale>({
    preference: PREFERENCES.locale,
    defaultValue: preferredLocale(browserLanguages),
    isWritingDefaults: false,
  });
  /**
   * The week editor of a schedule changes the block on every day with the same time ("all") or only
   * the one clicked ("one"); the choice stays (owner 10.12., dummy v82).
   */
  const scheduleEditScope = usePreference<ScheduleEditScope>({
    preference: PREFERENCES.scheduleEditScope,
    defaultValue: SCHEDULE_EDIT_SCOPE.all,
  });
  /** Scenes save shortly after the last edit; off by default, saving stays a deliberate step. */
  const isSceneAutoSave = usePreference({
    preference: PREFERENCES.sceneAutoSave,
    defaultValue: false,
  });

  /** New automations and scripts keep this many runs; HA's own default keeps their config clean. */
  const storedTraces = usePreference<number>({
    preference: PREFERENCES.storedTraces,
    defaultValue: DEFAULT_STORED_TRACES,
  });

  /**
   * Off by default: opening an entry unfolds folded details, as it always did. On, they stay folded
   * and the strip at the right names the open entry (useStudioSelection).
   */
  const isKeepingDetailsFolded = usePreference({
    preference: PREFERENCES.keepDetailsFolded,
    defaultValue: false,
  });

  /**
   * On by default (owner, 21.12.): a click takes the place of the active tab, so nothing changes until
   * the user opens a second one. Off, the detail shows one entry at a time (detailTabsStore).
   */
  const isTabsEnabled = usePreference({
    preference: PREFERENCES.tabsEnabled,
    defaultValue: true,
  });

  return {
    isTechnicalDetailsVisible,
    isKeepingDetailsFolded,
    isListLabelsVisible,
    isHidingGroupMisfits,
    isTabsEnabled,
    locale,
    isSceneAutoSave,
    scheduleEditScope,
    storedTraces,
  };
});
