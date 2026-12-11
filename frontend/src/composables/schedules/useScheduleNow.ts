import { computed, onMounted, onScopeDispose, ref, watch } from "vue";

import { dayOf } from "@/core/schedules/scheduleBlocks";
import { SECONDS_PER_DAY } from "@/core/schedules/scheduleFormat";
import { secondOfWeek } from "@/utils/schedules/scheduleNow";

/** How often the now-line moves on. */
const NOW_EVERY_MS = 30_000;

/**
 * "Now" in a schedule's week on HA's clock (without a time zone, the browser's): the second of the
 * week, and where the now-line stands (row 0 = Monday, seconds of that day). Moves on every 30 s
 * and at once when the time zone changes.
 */
export function useScheduleNow(timeZone: () => string | null | undefined) {
  const now = ref(secondOfWeek(new Date(), timeZone()));
  let clock: ReturnType<typeof setInterval> | null = null;

  onMounted(() => {
    clock = setInterval(() => {
      now.value = secondOfWeek(new Date(), timeZone());
    }, NOW_EVERY_MS);
  });
  onScopeDispose(() => {
    if (clock !== null) clearInterval(clock);
  });
  watch(timeZone, (zone) => {
    now.value = secondOfWeek(new Date(), zone);
  });

  const nowMark = computed(() => ({
    row: dayOf(now.value),
    at: now.value % SECONDS_PER_DAY,
  }));

  return { now, nowMark };
}
