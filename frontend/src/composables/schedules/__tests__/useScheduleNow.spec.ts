// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, nextTick, ref } from "vue";

import { useScheduleNow } from "../useScheduleNow";

/** Tuesday 10:00:00 UTC; the week starts Monday 00:00. */
const TUESDAY_TEN_UTC = new Date("2026-12-08T10:00:00Z");
const DAY = 86_400;
const HOUR = 3_600;

function setUp(zone: string | null) {
  const timeZone = ref<string | null>(zone);
  let clock!: ReturnType<typeof useScheduleNow>;
  const wrapper = mount(
    defineComponent({
      setup() {
        clock = useScheduleNow(() => timeZone.value);
        return () => null;
      },
    }),
  );

  return { timeZone, clock, wrapper };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(TUESDAY_TEN_UTC);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("useScheduleNow", () => {
  it("stands on HA's clock: Tuesday is row 1", () => {
    const { clock } = setUp("UTC");

    expect(clock.now.value).toBe(DAY + 10 * HOUR);
    expect(clock.nowMark.value).toEqual({ row: 1, at: 10 * HOUR });
  });

  it("moves on every 30 seconds and stops when the component goes", () => {
    const { clock, wrapper } = setUp("UTC");

    vi.advanceTimersByTime(30_000);
    expect(clock.nowMark.value.at).toBe(10 * HOUR + 30);

    wrapper.unmount();
    vi.advanceTimersByTime(30_000);
    expect(clock.nowMark.value.at).toBe(10 * HOUR + 30);
  });

  it("follows another time zone at once", async () => {
    const { clock, timeZone } = setUp("UTC");

    timeZone.value = "Asia/Tokyo";
    await nextTick();

    expect(clock.nowMark.value).toEqual({ row: 1, at: 19 * HOUR });
  });
});
