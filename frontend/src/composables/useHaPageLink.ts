import { computed, ref, type Ref } from "vue";

import { useUnsavedWork } from "@/composables/studio/useUnsavedWork";
import { haWindow } from "@/services/iconPacksService";
import { useSurroundingsStore } from "@/stores/surroundingsStore";
import { goToHaPage, isHaApp, type HaPageWindow } from "@/utils/haPage";

/**
 * A link to one of HA's own pages, the same everywhere ("In HA öffnen", "Echte App ansehen"). In a
 * browser it opens a new tab, so unsaved work stays here. In HA's app a new tab would open outside
 * of it, so HA's page takes the place of HomeAce there, after asking when something is unsaved (the same
 * work the browser asks about on closing the page).
 *
 * In its own container HomeAce has no HA around it: the page opens under HA's own address in a new
 * tab, always, so HomeAce and its unsaved work stay and nothing is asked.
 *
 * @param path - HA's page, already checked by the caller (`isHaPage`, `realAddonPage`).
 */
export function useHaPageLink(path: Ref<string | null>) {
  const { hasUnsavedWork } = useUnsavedWork();
  const surroundings = useSurroundingsStore();

  /** Null outside HA (own container, demo). */
  const page = haWindow() as HaPageWindow | null;
  /** Where the link leads; null where HA's pages are not to be had (demo, development). */
  const href = computed(() => {
    if (!path.value || page) return path.value;

    return surroundings.container && `${surroundings.container.haUrl}${path.value}`;
  });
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

  return { page, href, isAsking, open, leave };
}
