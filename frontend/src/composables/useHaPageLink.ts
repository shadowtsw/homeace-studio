import { ref, type Ref } from "vue";

import { useUnsavedWork } from "@/composables/studio/useUnsavedWork";
import { haWindow } from "@/services/iconPacksService";
import { goToHaPage, isHaApp, type HaPageWindow } from "@/utils/haPage";

/**
 * A link to one of HA's own pages, the same everywhere ("In HA öffnen", "Echte App ansehen"). In a
 * browser it opens a new tab, so unsaved work stays here. In HA's app a new tab would open outside
 * of it, so HA's page takes the place of HomeAce there, after asking when something is unsaved (the same
 * work the browser asks about on closing the page).
 *
 * @param path - HA's page, already checked by the caller (`isHaPage`, `realAddonPage`).
 */
export function useHaPageLink(path: Ref<string | null>) {
  const { hasUnsavedWork } = useUnsavedWork();

  /** Null outside HA (own port, demo): HA's pages are not there. */
  const page = haWindow() as HaPageWindow | null;
  /** "Ungespeicherte Änderungen" is open. */
  const isAsking = ref(false);

  /** Click handler of the link; a browser follows the link itself. */
  function open(event: MouseEvent): void {
    if (!page || !isHaApp(page)) return;

    event.preventDefault();
    if (hasUnsavedWork.value) isAsking.value = true;
    else leave();
  }

  function leave(): void {
    isAsking.value = false;
    if (page && path.value) goToHaPage({ page, path: path.value });
  }

  return { page, isAsking, open, leave };
}
