import { defineStore } from "pinia";
import { ref } from "vue";

/**
 * Which ingredient the dialog "Je nachdem" is open for (0.17 D1). It works on the open fill
 * session (`blueprintFill.session`), so the tile and the list column open the same dialog.
 */
export const useConditionalStore = defineStore("conditional", () => {
  const openKey = ref<string | null>(null);

  function open(key: string): void {
    openKey.value = key;
  }

  function close(): void {
    openKey.value = null;
  }

  return { openKey, open, close };
});
