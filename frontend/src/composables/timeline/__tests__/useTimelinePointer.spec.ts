// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";

import type { TimelinePoint } from "@/components/common/timeline/timelineTypes";

import { useTimelinePointer, type TimelinePress } from "../useTimelinePointer";

const SPAN = 86_400;

/** Two rows, 240 px wide, 40 px high, one under the other. */
function trackAt(top: number): HTMLElement {
  const track = document.createElement("div");
  track.getBoundingClientRect = () =>
    ({ left: 0, right: 240, top, bottom: top + 40, width: 240, height: 40 }) as DOMRect;
  return track;
}

function pointerEvent(
  type: string,
  init: { x: number; y: number; buttons?: number },
  pointerType = "mouse",
) {
  const event = new MouseEvent(type, {
    clientX: init.x,
    clientY: init.y,
    button: 0,
    buttons: init.buttons ?? 1,
    cancelable: true,
  });
  Object.defineProperty(event, "pointerType", { value: pointerType });
  return event as unknown as PointerEvent;
}

function setUp() {
  const calls = {
    press: vi.fn<(press: TimelinePress) => void>(),
    move: vi.fn<(point: TimelinePoint) => void>(),
    release: vi.fn<(release: { isMoved: boolean }) => void>(),
    cancel: vi.fn<() => void>(),
  };
  let gestures!: ReturnType<typeof useTimelinePointer>;
  const target = document.createElement("div");
  const wrapper = mount(
    defineComponent({
      setup() {
        gestures = useTimelinePointer({
          tracks: [trackAt(0), trackAt(50)],
          span: () => SPAN,
          onPress: calls.press,
          onMove: calls.move,
          onRelease: calls.release,
          onCancel: calls.cancel,
          focusItem: vi.fn<(id: string) => void>(),
        });
        return () => null;
      },
    }),
  );
  const press = (x: number, y: number, id: string | null = null) => {
    const event = pointerEvent("pointerdown", { x, y });
    Object.defineProperty(event, "target", { value: target });
    gestures.press(event, id);
  };

  return { calls, gestures, press, wrapper };
}

describe("useTimelinePointer", () => {
  it("reports the row and second under a press: the middle of the second row is noon", () => {
    const { calls, press } = setUp();

    press(120, 70);

    expect(calls.press).toHaveBeenCalledWith({
      id: null,
      point: { row: 1, at: SPAN / 2, isPastEnd: false },
      isTouch: false,
    });
  });

  it("keeps a shaky mouse click a click: 9 px neither move nor count as moved (Demo-Fund 4)", () => {
    const { calls, press } = setUp();

    press(120, 10);
    window.dispatchEvent(pointerEvent("pointermove", { x: 129, y: 10 }));
    window.dispatchEvent(pointerEvent("pointerup", { x: 129, y: 10 }));

    expect(calls.move).not.toHaveBeenCalled();
    expect(calls.release).toHaveBeenCalledWith({ isMoved: false });
  });

  it("drags a mouse from 11 px on, like every other drag of the app", () => {
    const { calls, press } = setUp();

    press(120, 10);
    window.dispatchEvent(pointerEvent("pointermove", { x: 131, y: 10 }));

    expect(calls.move).toHaveBeenCalledTimes(1);
  });

  it("keeps the finger's own small threshold: 5 px of touch already drag", () => {
    const { calls, gestures } = setUp();
    const down = pointerEvent("pointerdown", { x: 120, y: 10 }, "touch");
    Object.defineProperty(down, "target", { value: document.createElement("div") });

    gestures.press(down, "item");
    window.dispatchEvent(pointerEvent("pointermove", { x: 125, y: 10 }, "touch"));

    expect(calls.move).toHaveBeenCalledTimes(1);
  });

  it("drags past the threshold, shows the pointer, and lets go", () => {
    const { calls, gestures, press } = setUp();

    press(60, 10);
    window.dispatchEvent(pointerEvent("pointermove", { x: 180, y: 10 }));

    expect(calls.move).toHaveBeenCalledWith({ row: 0, at: (SPAN * 3) / 4, isPastEnd: false });
    expect(gestures.pointer.value).toEqual({ x: 180, y: 10 });

    window.dispatchEvent(pointerEvent("pointerup", { x: 180, y: 10 }));

    expect(calls.release).toHaveBeenCalledWith({ isMoved: true });
    expect(gestures.pointer.value).toBeNull();
  });

  it("cancels on Escape and listens no more afterwards", () => {
    const { calls, press } = setUp();

    press(60, 10);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    window.dispatchEvent(pointerEvent("pointerup", { x: 60, y: 10 }));

    expect(calls.cancel).toHaveBeenCalledTimes(1);
    expect(calls.release).not.toHaveBeenCalled();
  });

  it("stops listening when the time line goes", () => {
    const { calls, press, wrapper } = setUp();

    press(60, 10);
    wrapper.unmount();
    window.dispatchEvent(pointerEvent("pointerup", { x: 60, y: 10 }));

    expect(calls.release).not.toHaveBeenCalled();
  });
});
