import { defineStore } from "pinia";
import { ref, shallowRef } from "vue";

/**
 * Which ingredient the formula window is open for while filling in a blueprint (0.18, Fund 161), and
 * what it hangs at: the button in the tile or the row "Formel …" of the list column. It works on the
 * open fill session, like "Je nachdem" (`conditionalStore`).
 */
export const useFillFormulaStore = defineStore("fillFormula", () => {
  const openKey = ref<string | null>(null);
  const anchor = shallowRef<HTMLElement | null>(null);

  /** Opens the window at what was clicked; the same one again closes it, like a chip in the flow. */
  function toggle(key: string, at: HTMLElement): void {
    if (openKey.value === key && anchor.value === at) {
      close();
      return;
    }
    openKey.value = key;
    anchor.value = at;
  }

  function close(): void {
    openKey.value = null;
    anchor.value = null;
  }

  return { openKey, anchor, toggle, close };
});
