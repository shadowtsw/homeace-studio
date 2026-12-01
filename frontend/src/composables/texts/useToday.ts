import { createSharedComposable, useIntervalFn } from "@vueuse/core";
import { ref, type Ref } from "vue";

const MINUTE_MS = 60_000;

const today = (): Date => {
  const now = new Date();

  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
};

/**
 * The day it is, so that "Heute" does not still stand there tomorrow. One clock for all who show it; it only
 * changes at midnight.
 */
export const useToday = createSharedComposable((): Ref<Date> => {
  const day = ref(today());

  useIntervalFn(() => {
    const now = today();
    if (now.getTime() !== day.value.getTime()) day.value = now;
  }, MINUTE_MS);

  return day;
});
