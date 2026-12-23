import { defineStore } from "pinia";
import { ref } from "vue";

/**
 * What is waiting for an answer right now, by key (e.g. "duplicate:automation.flur"). For buttons
 * that share one action helper but must spin alone: only the clicked one shows the spinner
 * (styles/busy.css, decision 28.11.2026 "Lade-Anzeigen").
 */
export const useBusyStore = defineStore("busy", () => {
  const keys = ref<string[]>([]);

  function isBusy(key: string): boolean {
    return keys.value.includes(key);
  }

  /** Runs the work with the key marked as busy; the key is free again afterwards, also on errors. */
  async function track<T>(key: string, work: () => Promise<T>): Promise<T> {
    keys.value = [...keys.value, key];

    try {
      return await work();
    } finally {
      const index = keys.value.indexOf(key);
      keys.value = keys.value.filter((_, position) => position !== index);
    }
  }

  return { keys, isBusy, track };
});

/** Keys for {@link useBusyStore}, one place so buttons and actions agree. */
export const BUSY_KEY = {
  duplicate: (entityId: string) => `duplicate:${entityId}`,
  save: (entityId: string) => `save:${entityId}`,
  favorite: (entityId: string) => `favorite:${entityId}`,
  versionName: (versionId: string) => `version-name:${versionId}`,
  ignoreFinding: (key: string) => `ignore-finding:${key}`,
  showHiddenFindings: "show-hidden-findings",
  showHiddenCleanup: "show-hidden-cleanup",
  scenePreview: (sceneId: string) => `scene-preview:${sceneId}`,
  sceneTry: (entityId: string) => `scene-try:${entityId}`,
  sortingUndo: "sorting-undo",
  /** "Verwenden" of a blueprint reads the devices and the group members before the form opens. */
  fillStart: "blueprint-fill-start",
} as const;
