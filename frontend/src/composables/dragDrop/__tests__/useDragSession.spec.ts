// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, withDirectives } from "vue";

import {
  DRAG_KIND,
  DRAG_START_PX,
  pressToDrag,
  useDragSession,
  vDropZone,
  type Drag,
  type DropZone,
} from "../useDragSession";

const session = useDragSession();

/** What lies under the pointer: jsdom lays nothing out, so the test says it. */
let under: Element | null = null;
document.elementFromPoint = () => under;
window.requestAnimationFrame = (run: FrameRequestCallback) => {
  run(0);
  return 1;
};
window.cancelAnimationFrame = () => undefined;

function look(name: string): Drag["look"] {
  return { icon: null, fallback: "mdi-lightbulb", tone: "", name };
}

/** Two nested zones: an outer list that takes everything, an inner one that takes nothing. */
function mountZones(outer: DropZone, inner: DropZone) {
  const host = document.createElement("div");
  document.body.append(host);
  const app = createApp(
    defineComponent({
      setup: () => () =>
        withDirectives(
          h("div", { id: "outer" }, [
            withDirectives(h("div", { id: "inner" }, [h("span", { id: "leaf" })]), [
              [vDropZone, inner],
            ]),
          ]),
          [[vDropZone, outer]],
        ),
    }),
  );
  app.mount(host);
  return { app, byId: (id: string) => document.getElementById(id)! };
}

function pointer(type: string, x: number, y: number, extra: PointerEventInit = {}): PointerEvent {
  // jsdom has no PointerEvent; a MouseEvent with the pointer's fields does. Like a browser, the
  // left button counts as held from the press until it comes up.
  const { buttons = type === "pointerup" ? 0 : 1, ...rest } = extra;
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    button: 0,
    buttons,
  });
  Object.assign(event, { pointerType: "mouse", pointerId: 1, ...rest });
  return event as PointerEvent;
}

/** A row: pressing it starts `drag` once the pointer has moved far enough. */
function row(drag: Drag): HTMLElement {
  const element = document.createElement("div");
  element.addEventListener("pointerdown", (event) =>
    pressToDrag(event as PointerEvent, () => drag),
  );
  document.body.append(element);
  return element;
}

/** A zone that always gives `answer`, and records what happens to it. */
function zone(answer: ReturnType<DropZone["over"]>) {
  return {
    ready: vi.fn<DropZone["ready"]>(() => (answer ? (answer.isOk ? "ok" : "no") : "none")),
    over: vi.fn<DropZone["over"]>(() => answer),
    leave: vi.fn<() => void>(),
    drop: vi.fn<DropZone["drop"]>(),
  };
}

beforeEach(() => {
  under = null;
});
afterEach(() => {
  session.cancel();
  document.body.innerHTML = "";
  document.body.className = "";
});

describe("useDragSession", () => {
  it("drags only after a few pixels, and a press that stays is still a click", () => {
    const onEnd = vi.fn<() => void>();
    const source = row({
      kind: DRAG_KIND.entity,
      id: "light.a",
      ids: ["light.a"],
      look: look("A"),
      onEnd,
    });

    source.dispatchEvent(pointer("pointerdown", 10, 10));
    window.dispatchEvent(pointer("pointermove", 12, 11));
    expect(session.active.value).toBeNull();

    window.dispatchEvent(pointer("pointermove", 20, 10));
    expect(session.active.value?.id).toBe("light.a");
    expect(document.body.classList.contains("is-dragging")).toBe(true);
    expect(session.lifted.value.has("light.a")).toBe(true);

    window.dispatchEvent(pointer("pointerup", 20, 10));
    expect(session.active.value).toBeNull();
    expect(onEnd).toHaveBeenCalledOnce();
    expect(document.body.classList.contains("is-dragging")).toBe(false);
  });

  it("keeps a shaky click a click: 9 px stay a click that reaches the row (Demo-Fund 4)", async () => {
    // The click swallowed after the drag of the test before goes away a moment later
    await new Promise((resolve) => setTimeout(resolve, 0));
    const source = row({ kind: DRAG_KIND.entry, id: "a", ids: ["a"], look: look("A") });
    const clicked = vi.fn<() => void>();
    source.addEventListener("click", clicked);

    source.dispatchEvent(pointer("pointerdown", 100, 100));
    window.dispatchEvent(pointer("pointermove", 106, 107));
    window.dispatchEvent(pointer("pointerup", 106, 107));
    source.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

    expect(DRAG_START_PX).toBe(10);
    expect(session.active.value).toBeNull();
    expect(clicked).toHaveBeenCalledOnce();
  });

  it("starts at 11 px, for the pen the same as for the mouse", () => {
    for (const pointerType of ["mouse", "pen"]) {
      const source = row({ kind: DRAG_KIND.entry, id: "a", ids: ["a"], look: look("A") });

      source.dispatchEvent(pointer("pointerdown", 100, 100, { pointerType }));
      window.dispatchEvent(pointer("pointermove", 109, 100, { pointerType }));
      expect(session.active.value).toBeNull();
      window.dispatchEvent(pointer("pointermove", 111, 100, { pointerType }));
      expect(session.active.value?.id).toBe("a");

      session.cancel();
      window.dispatchEvent(pointer("pointerup", 111, 100, { pointerType }));
    }
  });

  it("never starts on touch: a long press opens the context menu there", () => {
    const source = row({
      kind: DRAG_KIND.entity,
      id: "light.a",
      ids: ["light.a"],
      look: look("A"),
    });
    source.dispatchEvent(pointer("pointerdown", 10, 10, { pointerType: "touch" }));
    window.dispatchEvent(pointer("pointermove", 60, 10, { pointerType: "touch" }));
    expect(session.active.value).toBeNull();
  });

  it("asks the innermost zone first and falls back to the one around it", () => {
    const outer = zone({ text: "Loslassen: kommt nach „Haus“", isOk: true });
    const inner = zone(null);
    const { app, byId } = mountZones(outer, inner);

    session.begin({
      kind: DRAG_KIND.entry,
      id: "automation.a",
      ids: ["automation.a"],
      look: look("A"),
    });
    expect(session.overElement(byId("leaf"))?.text).toBe("Loslassen: kommt nach „Haus“");
    expect(inner.over).toHaveBeenCalled();

    // Dropped where it fits: the outer zone takes it
    expect(session.release()).toBe(true);
    expect(outer.drop).toHaveBeenCalledOnce();
    expect(inner.drop).not.toHaveBeenCalled();
    app.unmount();
  });

  it("drops nothing where it does not fit, and the zone is told the pointer left", () => {
    const outer = zone({ text: "Schon in der Gruppe", isOk: false });
    const { app, byId } = mountZones(outer, zone(null));

    session.begin({ kind: DRAG_KIND.entity, id: "light.a", ids: ["light.a"], look: look("A") });
    expect(session.overElement(byId("leaf"))).toMatchObject({ isOk: false });
    expect(session.release()).toBe(false);
    expect(outer.drop).not.toHaveBeenCalled();
    expect(outer.leave).toHaveBeenCalled();
    expect(session.active.value).toBeNull();
    app.unmount();
  });

  it("cancels on Escape, and the button coming up afterwards is no click", () => {
    const outer = zone({ text: "Loslassen", isOk: true });
    const { app, byId } = mountZones(outer, zone(null));
    const source = row({
      kind: DRAG_KIND.entity,
      id: "light.a",
      ids: ["light.a"],
      look: look("A"),
    });
    const clicked = vi.fn<() => void>();
    byId("leaf").addEventListener("click", clicked);

    source.dispatchEvent(pointer("pointerdown", 0, 0));
    under = byId("leaf");
    window.dispatchEvent(pointer("pointermove", 30, 0));
    expect(session.status.value?.isOk).toBe(true);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(session.active.value).toBeNull();
    expect(outer.drop).not.toHaveBeenCalled();
    // Fund 155: the button is still held and comes up over the same row
    window.dispatchEvent(pointer("pointerup", 30, 0));
    byId("leaf").dispatchEvent(new MouseEvent("click", { bubbles: true, ctrlKey: true }));
    expect(clicked).not.toHaveBeenCalled();
    app.unmount();

    // A real drop swallows the click that follows on the element under the pointer
    const target = zone({ text: "Loslassen", isOk: true });
    // Like the flow's choice menu: opened by the drop, closed by a click outside on the window
    const closesMenu = vi.fn<() => void>();
    target.drop.mockImplementation(() =>
      window.addEventListener("click", closesMenu, { capture: true, once: true }),
    );
    const second = mountZones(target, zone(null));
    second.byId("leaf").addEventListener("click", clicked);
    source.dispatchEvent(pointer("pointerdown", 0, 0));
    under = second.byId("leaf");
    window.dispatchEvent(pointer("pointermove", 30, 0));
    window.dispatchEvent(pointer("pointerup", 30, 0));
    second.byId("leaf").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(target.drop).toHaveBeenCalledOnce();
    expect(clicked).not.toHaveBeenCalled();
    expect(closesMenu).not.toHaveBeenCalled();
    window.removeEventListener("click", closesMenu, { capture: true });
    second.app.unmount();
  });

  it("does not start from a checkbox or a field in the row", () => {
    const source = row({
      kind: DRAG_KIND.entity,
      id: "light.a",
      ids: ["light.a"],
      look: look("A"),
    });
    const box = document.createElement("input");
    source.append(box);
    box.dispatchEvent(pointer("pointerdown", 0, 0));
    window.dispatchEvent(pointer("pointermove", 40, 0));
    expect(session.active.value).toBeNull();
  });
});

describe("useDragSession: the flight back after Escape (review T2)", () => {
  it("runs no frame of the drag any more: nothing scrolls along or lights up again", () => {
    // Frames wait until the test runs them, like the browser's next paint
    const frames = new Map<number, FrameRequestCallback>();
    let nextFrame = 1;
    const runFrame = window.requestAnimationFrame;
    const stopFrame = window.cancelAnimationFrame;
    window.requestAnimationFrame = (run) => {
      frames.set(nextFrame, run);
      return nextFrame++;
    };
    window.cancelAnimationFrame = (id) => void frames.delete(id);
    const runFrames = () => {
      const waiting = [...frames.values()];
      frames.clear();
      waiting.forEach((run) => run(0));
    };
    let landed: (() => void) | null = null;
    session.bindGhost({ move: () => undefined, flyBack: (_box, done) => (landed = done) });

    try {
      const target = zone({ text: "Loslassen", isOk: true });
      const { app, byId } = mountZones(target, zone(null));
      const source = row({
        kind: DRAG_KIND.entity,
        id: "light.a",
        ids: ["light.a"],
        look: look("A"),
      });
      source.dispatchEvent(pointer("pointerdown", 0, 0));
      under = byId("leaf");
      window.dispatchEvent(pointer("pointermove", 30, 0));
      runFrames();
      expect(session.status.value?.isOk).toBe(true);

      // A frame is waiting when Escape comes
      window.dispatchEvent(pointer("pointermove", 31, 0));
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      target.over.mockClear();
      runFrames();

      expect(target.over).not.toHaveBeenCalled();
      expect(session.status.value).toBeNull();
      // Landed: the drag is over
      (landed as (() => void) | null)?.();
      expect(session.active.value).toBeNull();
      expect(target.drop).not.toHaveBeenCalled();
      app.unmount();
    } finally {
      session.bindGhost(null);
      window.requestAnimationFrame = runFrame;
      window.cancelAnimationFrame = stopFrame;
    }
  });
});

describe("useDragSession: a button-up that never reached the page (review T4)", () => {
  /** A drag over a fitting place, with the left button held. */
  function dragOverTarget() {
    const target = zone({ text: "Loslassen: kommt nach „Haus“", isOk: true });
    const mounted = mountZones(target, zone(null));
    const source = row({
      kind: DRAG_KIND.entry,
      id: "automation.a",
      ids: ["automation.a"],
      look: look("A"),
    });
    source.dispatchEvent(pointer("pointerdown", 0, 0));
    under = mounted.byId("leaf");
    window.dispatchEvent(pointer("pointermove", 30, 0));
    expect(session.status.value?.isOk).toBe(true);
    return { target, source, ...mounted };
  }

  it("a move without the button ends the drag without a drop; the next click drops nothing", () => {
    const { target, app } = dragOverTarget();

    // The browser's menu took the button-up; the pointer moves on with no button held
    window.dispatchEvent(pointer("pointermove", 40, 0, { buttons: 0 }));
    expect(session.active.value).toBeNull();
    expect(document.body.classList.contains("is-dragging")).toBe(false);

    window.dispatchEvent(pointer("pointerdown", 40, 0));
    window.dispatchEvent(pointer("pointerup", 40, 0));
    expect(target.drop).not.toHaveBeenCalled();
    app.unmount();
  });

  it("a click right away, without moving, drops nothing either", () => {
    const { target, app } = dragOverTarget();

    window.dispatchEvent(pointer("pointerdown", 30, 0));
    window.dispatchEvent(pointer("pointerup", 30, 0));

    expect(target.drop).not.toHaveBeenCalled();
    expect(session.active.value).toBeNull();
    app.unmount();
  });

  it("a right click while dragging opens no browser menu and ends the drag", () => {
    const { target, app } = dragOverTarget();

    const menu = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    window.dispatchEvent(menu);

    expect(menu.defaultPrevented).toBe(true);
    expect(session.active.value).toBeNull();
    window.dispatchEvent(pointer("pointerup", 30, 0));
    expect(target.drop).not.toHaveBeenCalled();
    app.unmount();
  });

  it("marks every drop place from the start of a drag, not only the one under the pointer", () => {
    const { app, byId } = mountZones(zone({ text: "Loslassen", isOk: true }), zone(null));
    expect(byId("outer").hasAttribute("data-drop-zone")).toBe(true);
    expect(byId("outer").hasAttribute("data-drop")).toBe(false);

    session.begin({ kind: DRAG_KIND.entity, id: "light.a", ids: ["light.a"], look: look("A") });
    expect(byId("outer").getAttribute("data-drop")).toBe("ok");
    expect(byId("inner").getAttribute("data-drop")).toBe("none");

    session.cancel();
    expect(byId("outer").hasAttribute("data-drop")).toBe(false);
    expect(byId("inner").hasAttribute("data-drop")).toBe(false);
    app.unmount();
  });

  it("a place that appears during the drag is marked at once, and loses the mark when it goes", () => {
    session.begin({ kind: DRAG_KIND.entity, id: "light.a", ids: ["light.a"], look: look("A") });
    const { app, byId } = mountZones(zone({ text: "Passt nicht", isOk: false }), zone(null));
    const outer = byId("outer");
    expect(outer.getAttribute("data-drop")).toBe("no");

    app.unmount();
    expect(outer.hasAttribute("data-drop-zone")).toBe(false);
    expect(outer.hasAttribute("data-drop")).toBe(false);
  });
});
