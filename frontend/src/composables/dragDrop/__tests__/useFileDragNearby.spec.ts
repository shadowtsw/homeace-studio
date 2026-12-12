// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { createApp, defineComponent, type Ref } from "vue";

import { useFileDragNearby } from "../useFileDragNearby";

/** jsdom has no DragEvent: an Event with the browser's `dataTransfer.types` does. */
function drag(type: string, types: string[], target: EventTarget = document.body): void {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, { dataTransfer: { types } });
  target.dispatchEvent(event);
}

function mount(): { isNear: Ref<boolean>; unmount: () => void } {
  let isNear!: Ref<boolean>;
  const host = document.createElement("div");
  document.body.append(host);
  const app = createApp(
    defineComponent({
      setup() {
        isNear = useFileDragNearby();
        return () => null;
      },
    }),
  );
  app.mount(host);
  return { isNear, unmount: () => app.unmount() };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("useFileDragNearby", () => {
  it("is on from a file entering the window until it leaves the window", () => {
    const { isNear, unmount } = mount();
    const inner = document.createElement("p");
    document.body.append(inner);

    drag("dragenter", ["Files"]);
    expect(isNear.value).toBe(true);
    // over an element inside and out of it again: still over the window
    drag("dragenter", ["Files"], inner);
    drag("dragleave", ["Files"], inner);
    expect(isNear.value).toBe(true);

    drag("dragleave", ["Files"]);
    expect(isNear.value).toBe(false);
    unmount();
  });

  it("goes off on a drop or the end of the drag", () => {
    const { isNear, unmount } = mount();

    drag("dragenter", ["Files"]);
    drag("drop", ["Files"]);
    expect(isNear.value).toBe(false);

    drag("dragenter", ["Files"]);
    drag("dragend", ["Files"]);
    expect(isNear.value).toBe(false);
    unmount();
  });

  it("never lights up for text or a link dragged in the page", () => {
    const { isNear, unmount } = mount();

    drag("dragenter", ["text/plain"]);
    drag("dragenter", ["text/uri-list", "text/html"]);
    expect(isNear.value).toBe(false);
    unmount();
  });

  it("stops listening when the page goes", () => {
    const { isNear, unmount } = mount();
    unmount();

    drag("dragenter", ["Files"]);
    expect(isNear.value).toBe(false);
  });
});
