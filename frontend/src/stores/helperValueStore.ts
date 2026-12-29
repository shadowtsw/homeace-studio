import { defineStore } from "pinia";
import { ref } from "vue";

import type { HelperValue } from "@/core/helpers/helperValue";
import {
  fetchHelperValue,
  setHelperValue,
  type SetHelperValueOptions,
} from "@/services/helperValuesService";
import { useEntriesStore } from "@/stores/entriesStore";

/** What the tab "Wert" knows of one helper. */
export type HelperValueState = { value: HelperValue | null; hasError: boolean };

/**
 * The values of helpers as the tab "Wert" reads and sets them (0.18). Here and not in the tab, so a
 * running command still locks the buttons after switching the tab or the entry and back. Nothing is
 * kept from one opening to the next.
 */
export const useHelperValueStore = defineStore("helperValue", () => {
  const entries = useEntriesStore();
  const states = ref<Record<string, HelperValueState>>({});
  /** By entity ID: the button that waits for HA. */
  const pending = ref<Record<string, string>>({});
  let asked = 0;
  /** By entity ID: the newest question whose answer stands; older ones are dropped. */
  const applied: Record<string, number> = {};

  async function load(entityId: string): Promise<void> {
    const question = ++asked;
    let state: HelperValueState;

    try {
      state = { value: await fetchHelperValue(entityId), hasError: false };
    } catch (error) {
      console.error("Reading the value of a helper failed", error);
      state = { value: null, hasError: true };
    }
    if (question < (applied[entityId] ?? 0)) return;
    applied[entityId] = question;
    states.value[entityId] = state;
  }

  /** The tab opens: what was there before is not shown again. */
  function open(entityId: string): Promise<void> {
    if (!pending.value[entityId]) delete states.value[entityId];
    return load(entityId);
  }

  /**
   * One command per helper at a time. After a failed one HA is read again before the buttons are
   * free, so a second "+" never counts on top of one whose answer got lost.
   *
   * @returns What HA has afterwards; null when another command still waits.
   */
  async function send(options: SetHelperValueOptions & { button: string }): Promise<{
    value: HelperValue;
  } | null> {
    const { button, ...request } = options;
    const { entityId } = request;
    if (pending.value[entityId]) return null;
    pending.value[entityId] = button;

    try {
      const value = await setHelperValue(request);
      applied[entityId] = ++asked;
      states.value[entityId] = { value, hasError: false };
      void load(entityId);
      // The list row follows at once, as after a switch
      void entries.refresh({ switched: [entityId] });
      return { value };
    } catch (error) {
      await load(entityId);
      throw error;
    } finally {
      delete pending.value[entityId];
    }
  }

  return { states, pending, open, load, send };
});
