// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { scrollDistanceTo, scrollToPlace } from "../scrollToPlace";

describe("scrollDistanceTo", () => {
  // A box from 100 to 700 (free area 600 high, its middle at 400)
  const area = { freeTop: 100, freeBottom: 700 };

  it("puts a place in the middle of the free area", () => {
    // Its middle is at 600, 200 below the middle of the area: scroll down by 200
    expect(scrollDistanceTo({ place: { top: 580, height: 40 }, ...area })).toBe(200);
    // Above: scroll up
    expect(scrollDistanceTo({ place: { top: 130, height: 40 }, ...area })).toBe(-250);
  });

  it("starts a place taller than the free area at its top", () => {
    expect(scrollDistanceTo({ place: { top: 900, height: 800 }, ...area })).toBe(800);
    expect(scrollDistanceTo({ place: { top: -300, height: 600 }, ...area })).toBe(-400);
  });

  it("leaves a place that already stands in the middle", () => {
    expect(scrollDistanceTo({ place: { top: 380, height: 40 }, ...area })).toBe(0);
  });
});

describe("scrollToPlace", () => {
  afterEach(() => document.body.replaceChildren());

  /** jsdom lays nothing out: the boxes get the numbers a browser would measure. */
  function page({ scrollPaddingTop = "0px" } = {}) {
    document.body.innerHTML = `<div id="clip"><div id="scroller"><div id="target"></div></div></div>`;
    const clip = document.getElementById("clip")!;
    const scroller = document.getElementById("scroller")!;
    const target = document.getElementById("target")!;
    clip.style.overflowY = "hidden";
    scroller.style.overflowY = "auto";
    scroller.style.scrollPaddingTop = scrollPaddingTop;
    Object.defineProperty(scroller, "scrollHeight", { value: 2000 });
    Object.defineProperty(scroller, "clientHeight", { value: 600 });
    scroller.scrollTop = 50;
    scroller.getBoundingClientRect = () => ({ top: 100, height: 600 }) as DOMRect;
    target.getBoundingClientRect = () => ({ top: 580, height: 40 }) as DOMRect;
    const clipScroll = vi.fn<() => void>();
    clip.scrollTo = clipScroll;
    const scrollerScroll = vi.fn<() => void>();
    scroller.scrollTo = scrollerScroll as unknown as typeof scroller.scrollTo;

    return { target, clipScroll, scrollerScroll };
  }

  it("scrolls the box that really scrolls, never one that only clips", () => {
    const { target, clipScroll, scrollerScroll } = page();
    scrollToPlace(target);
    expect(scrollerScroll).toHaveBeenCalledWith({ top: 250, behavior: "smooth" });
    expect(clipScroll).not.toHaveBeenCalled();
  });

  it("keeps clear of what a fixed head covers (scroll-padding)", () => {
    const { target, scrollerScroll } = page({ scrollPaddingTop: "100px" });
    // The free area is 200 to 700, its middle at 450: the place (middle 600) moves up by 150 less
    scrollToPlace(target, { behavior: "instant" });
    expect(scrollerScroll).toHaveBeenCalledWith({ top: 200, behavior: "instant" });
  });

  it("only when hidden: leaves a place that stands fully in view (Fund 35)", () => {
    const { target, scrollerScroll } = page();
    // 580 to 620 lies inside the free area 100 to 700
    scrollToPlace(target, { isOnlyWhenHidden: true });
    expect(scrollerScroll).not.toHaveBeenCalled();
  });

  it("only when hidden: brings a place in that is partly out of view", () => {
    const { target, scrollerScroll } = page();
    // 680 to 720 reaches below the free area: its middle (700) moves to the middle (400)
    target.getBoundingClientRect = () => ({ top: 680, height: 40 }) as DOMRect;
    scrollToPlace(target, { isOnlyWhenHidden: true });
    expect(scrollerScroll).toHaveBeenCalledWith({ top: 350, behavior: "smooth" });
  });
});
