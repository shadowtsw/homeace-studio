import { defineStore } from "pinia";
import { ref } from "vue";

/**
 * The required ingredients the form outlined after a click on "In HA anlegen" while they were
 * still empty. The form page sets it (`useFillRequired`); the ingredient list of the list column
 * reads it, so it warns the same way as the tiles, and only from then on.
 */
export const useFillOutlineStore = defineStore("fillOutline", () => {
  const keys = ref<string[]>([]);

  function set(next: string[]): void {
    keys.value = next;
  }

  return { keys, set };
});
