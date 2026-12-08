import { computed, ref, type Ref } from "vue";

import { haWindow } from "@/services/iconPacksService";
import { useDraftsStore } from "@/stores/draftsStore";
import { useEditorStore } from "@/stores/editorStore";
import { goToHaPage, isHaApp, type HaPageWindow } from "@/utils/haPage";

/**
 * A link to one of HA's own pages, the same everywhere ("In HA öffnen", "Echte App ansehen"). In a
 * browser it opens a new tab, so unsaved work stays here. In HA's app a new tab would open outside
 * of it, so HA's page takes the place of HomeAce there, after asking when something is unsaved.
 *
 * @param path - HA's page, already checked by the caller (`isHaPage`, `realAddonPage`).
 */
export function useHaPageLink(path: Ref<string | null>) {
  const editor = useEditorStore();
  const drafts = useDraftsStore();

  /** Null outside HA (own port, demo): HA's pages are not there. */
  const page = haWindow() as HaPageWindow | null;
  /** "Ungespeicherte Änderungen" is open. */
  const isAsking = ref(false);
  const hasUnsaved = computed(() => editor.unsavedIds.size > 0 || drafts.unsavedIds.size > 0);

  /** Click handler of the link; a browser follows the link itself. */
  function open(event: MouseEvent): void {
    if (!page || !isHaApp(page)) return;

    event.preventDefault();
    if (hasUnsaved.value) isAsking.value = true;
    else leave();
  }

  function leave(): void {
    isAsking.value = false;
    if (page && path.value) goToHaPage({ page, path: path.value });
  }

  return { page, isAsking, open, leave };
}
