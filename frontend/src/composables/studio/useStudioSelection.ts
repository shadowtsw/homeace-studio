import { ref } from "vue";

import { CATEGORY_FILTER } from "@/constants/entries";

import { useLayoutStore } from "@/stores/layoutStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useStudioStore } from "@/stores/studioStore";

/**
 * Picking on the studio page. A picked folder closes the navigation drawer; a picked entry shows the
 * detail column (unfolded, and on phones as a full-screen layer). The two flags only matter on
 * narrow screens, where CSS shows the navigation as a drawer and the detail as a layer. With
 * "Details beim Öffnen: eingeklappt lassen" folded details stay folded; the strip names the entry.
 */
export function useStudioSelection() {
  const studio = useStudioStore();
  const layout = useLayoutStore();
  const settings = useSettingsStore();

  const isNavOpen = ref(false);
  const isDetailOpen = ref(false);

  function selectCategory(path: string): void {
    studio.selectCategory(path);
    isNavOpen.value = false;
    // The check-up starts on its cards, the blueprints on their list: no entry open, on phones the
    // list column
    if (path === CATEGORY_FILTER.checkup || path === CATEGORY_FILTER.blueprints) {
      studio.selectEntry(null);
      isDetailOpen.value = false;
    }
  }

  function showDetail(): void {
    isDetailOpen.value = true;
    // Phones show the detail layer anyway: folding only exists next to the list (StudioView CSS)
    if (!settings.isKeepingDetailsFolded) layout.isDetailFolded = false;
  }

  function selectEntry(entityId: string): void {
    studio.selectEntry(entityId);
    showDetail();
  }

  /** A check-up card: its content shows in the detail column, no entry open. */
  function openCard(): void {
    studio.selectEntry(null);
    showDetail();
  }

  return { isNavOpen, isDetailOpen, selectCategory, selectEntry, showDetail, openCard };
}
