// The film kit of the clip scripts: frames with their durations, a drawn pointer, mouse and drag
// events sent to the page, and ffmpeg turning the frames into a GIF, an MP4 and a still.
// How and why: see the head of scripts/recordings.mjs.

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { evaluate } from "../devtools.mjs";
import { focusField, paste } from "./steps.mjs";

export const VIEW = { width: 1280, height: 800, scale: 1, isMobile: false };
export const ONLY_ENTITIES = { "homeace.scopes": JSON.stringify(["entities"]) };
const MOVE_FRAME_MS = 40; // 25 frames per second while the pointer moves
const GIF_WIDTH = 960;
const GIF_FPS = 15;
/** The clips play this much faster than filmed; at the real pace people fell asleep (owner). */
const PLAYBACK_SPEED = 1.3;
const GIF_COLORS = 128;

// ---------------------------------------------------------------------------------------------
// Film: frames with their durations
// ---------------------------------------------------------------------------------------------

export function createFilm(page) {
  const frames = [];

  async function shoot() {
    await evaluate(page, "window.__recording.tick()");
    const { data } = await page.send("Page.captureScreenshot", {
      format: "jpeg",
      quality: 88,
      optimizeForSpeed: true,
    });
    return data;
  }

  return {
    frames,
    /** One frame of a fixed length (stop motion). */
    async frame(ms = MOVE_FRAME_MS) {
      frames.push({ data: await shoot(), seconds: ms / 1000 });
    },
    /** Films in real time for `ms`, so the app's own animations keep their pace. */
    async wait(ms) {
      const end = performance.now() + ms;
      while (performance.now() < end) {
        const started = performance.now();
        const data = await shoot();
        frames.push({ data, seconds: (performance.now() - started) / 1000 });
      }
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Drawn pointer and drag label
// ---------------------------------------------------------------------------------------------

export const POINTER_SCRIPT = `(() => {
  const pointer = document.createElement("div");
  pointer.innerHTML = '<svg width="22" height="26" viewBox="0 0 22 26"><path d="M2 2 L2 21 L7 16.5 L10.5 24 L14 22.5 L10.5 15 L17 15 Z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  pointer.style.cssText = "position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transform-origin:2px 2px;filter:drop-shadow(0 1px 2px rgba(0,0,0,.35))";
  const label = document.createElement("div");
  label.style.cssText = "position:fixed;left:0;top:0;z-index:2147483646;pointer-events:none;display:none;padding:6px 12px;border-radius:999px;background:#2f4fd8;color:#fff;font:600 13px system-ui,sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.25)";
  // One invisible pixel that changes before every frame: a screenshot of a page without any
  // change can wait many seconds for the next repaint.
  const tick = document.createElement("div");
  tick.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;z-index:2147483647;pointer-events:none;background:#000;opacity:0.01";
  document.body.append(pointer, label, tick);
  window.__recording = {
    move(x, y) {
      pointer.style.translate = (x - 2) + "px " + (y - 2) + "px";
      label.style.translate = (x + 14) + "px " + (y + 16) + "px";
    },
    press(isDown) { pointer.style.scale = isDown ? "0.85" : "1"; },
    carry(text) { label.textContent = text; label.style.display = text ? "block" : "none"; },
    tick() { tick.style.opacity = tick.style.opacity === "0.01" ? "0.02" : "0.01"; },
    drag: dragEvents(),
    /** A click on whatever is under the pointer, with the events a mouse sends. */
    click(x, y) {
      const element = document.elementFromPoint(x, y);
      if (!element) throw new Error("Nothing under the pointer at " + x + ", " + y);
      // A real click on a disabled button does nothing; sent to its text it would still arrive
      if (element.closest(":disabled")) return;
      const init = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0 };
      element.dispatchEvent(new PointerEvent("pointerdown", init));
      element.dispatchEvent(new MouseEvent("mousedown", init));
      element.dispatchEvent(new PointerEvent("pointerup", init));
      element.dispatchEvent(new MouseEvent("mouseup", init));
      element.dispatchEvent(new MouseEvent("click", init));
    },
    /** A right click on whatever is under the pointer: the events a mouse sends for it. */
    contextClick(x, y) {
      const element = document.elementFromPoint(x, y);
      if (!element) throw new Error("Nothing under the pointer at " + x + ", " + y);
      const init = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 2, buttons: 2 };
      element.dispatchEvent(new PointerEvent("pointerdown", init));
      element.dispatchEvent(new MouseEvent("mousedown", init));
      element.dispatchEvent(new PointerEvent("pointerup", init));
      element.dispatchEvent(new MouseEvent("mouseup", init));
      element.dispatchEvent(new MouseEvent("contextmenu", init));
    },
    /** A double click on whatever is under the pointer. */
    doubleClick(x, y) {
      const element = document.elementFromPoint(x, y);
      if (!element) throw new Error("Nothing under the pointer at " + x + ", " + y);
      const init = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0, detail: 2 };
      element.dispatchEvent(new MouseEvent("click", init));
      element.dispatchEvent(new MouseEvent("dblclick", init));
    },
    /** Sets a range input to the value under x, as dragging its thumb would. */
    slideTo(selector, x, isDone) {
      const input = document.querySelector(selector);
      const box = input.getBoundingClientRect();
      const share = Math.min(1, Math.max(0, (x - box.left) / box.width));
      const value = Number(input.min || 0) + share * (Number(input.max || 100) - Number(input.min || 0));
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setValue.call(input, String(Math.round(value)));
      input.dispatchEvent(new Event(isDone ? "change" : "input", { bubbles: true }));
    },
  };

  // The app's own pointer drag (frontend/src/composables/dragDrop/useDragSession.ts): a press on
  // the source, moves with the primary button held, which the app hears on the window, and the
  // release over the drop place. The browser's drag machinery is never involved.
  function dragEvents() {
    const fire = (type, x, y, buttons) => {
      const element = document.elementFromPoint(x, y) || document.body;
      const init = {
        bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0, buttons,
        pointerId: 1, pointerType: "mouse", isPrimary: true,
      };
      element.dispatchEvent(new PointerEvent(type, init));
      const mouse = { pointerdown: "mousedown", pointermove: "mousemove", pointerup: "mouseup" }[type];
      element.dispatchEvent(new MouseEvent(mouse, init));
    };
    return {
      start(x, y) { fire("pointerdown", x, y, 1); },
      over(x, y) { fire("pointermove", x, y, 1); },
      drop(x, y) { fire("pointerup", x, y, 0); },
    };
  }
  window.__recording.move(640, 400);
})()`;

/** Mouse actions with a visible pointer, filmed as they happen. */
export function createHand(page, film) {
  const at = { x: 640, y: 400 };

  /**
   * The middle of the first match. A match outside the window is scrolled into it first (a pointer
   * event there would reach nothing), and the scroll events get time to land: a menu that closes on
   * scrolling would otherwise close right after it opened.
   */
  async function centerOf(selector, text = "") {
    const point = await evaluate(
      page,
      `(() => {
        const el = [...document.querySelectorAll(${JSON.stringify(selector)})]
          .find((node) => node.textContent.includes(${JSON.stringify(text)}));
        if (!el) return null;
        let box = el.getBoundingClientRect();
        const outside = box.top < 0 || box.left < 0 || box.bottom > innerHeight || box.right > innerWidth;
        if (outside) {
          el.scrollIntoView({ block: "center", inline: "nearest" });
          box = el.getBoundingClientRect();
        }
        return {
          x: Math.round(box.left + box.width / 2),
          y: Math.round(box.top + box.height / 2),
          scrolled: outside,
        };
      })()`,
    );
    if (!point) throw new Error(`Not on screen: ${selector} "${text}"`);
    if (point.scrolled) await film.wait(300);
    return { x: point.x, y: point.y };
  }

  /** Moves the pointer frame by frame; `onStep` sends the matching mouse or drag event. */
  async function glide(to, { ms = 600, onStep } = {}) {
    const from = { ...at };
    const steps = Math.max(1, Math.round(ms / MOVE_FRAME_MS));
    for (let step = 1; step <= steps; step++) {
      const progress = step / steps;
      const eased = progress < 0.5 ? 2 * progress ** 2 : 1 - (-2 * progress + 2) ** 2 / 2;
      at.x = Math.round(from.x + (to.x - from.x) * eased);
      at.y = Math.round(from.y + (to.y - from.y) * eased);
      await evaluate(page, `window.__recording.move(${at.x}, ${at.y})`);
      await onStep?.({ ...at });
      await film.frame();
    }
  }

  const press = (isDown) => evaluate(page, `window.__recording.press(${isDown})`);

  async function clickOn(selector, text) {
    await glide(await centerOf(selector, text));
    await press(true);
    await evaluate(page, `window.__recording.click(${at.x}, ${at.y})`);
    await film.frame(120);
    await press(false);
  }

  async function rightClickOn(selector, text) {
    await glide(await centerOf(selector, text));
    await press(true);
    await evaluate(page, `window.__recording.contextClick(${at.x}, ${at.y})`);
    await film.frame(120);
    await press(false);
  }

  async function doubleClickOn(selector, text) {
    await glide(await centerOf(selector, text));
    await evaluate(page, `window.__recording.doubleClick(${at.x}, ${at.y})`);
    await film.frame(120);
  }

  /** Types into the focused field letter by letter, filmed as it is typed. */
  async function type(text, { msPerLetter = 60 } = {}) {
    for (const letter of text) {
      await page.send("Input.insertText", { text: letter });
      await film.frame(msPerLetter);
    }
  }

  /** Puts the cursor into a field; `selectAll` to replace its text. */
  const focus = (selector, options) => focusField(page, selector, options);

  /** Presses one key (e.g. "Enter", "Escape", "F2") on the focused element. */
  async function key(name) {
    for (const type of ["keyDown", "keyUp"]) {
      await page.send("Input.dispatchKeyEvent", { type, key: name, code: name });
    }
    await film.frame(120);
  }

  /** Drags a range input's thumb sideways by `pixels`, starting at `fromX`. */
  async function slide(selector, { fromX, pixels, ms = 1200 }) {
    const { y } = await centerOf(selector);
    const slideTo = (x, isDone) =>
      evaluate(page, `window.__recording.slideTo(${JSON.stringify(selector)}, ${x}, ${isDone})`);
    await glide({ x: fromX, y });
    await press(true);
    await glide({ x: fromX + pixels, y }, { ms, onStep: (point) => slideTo(point.x, false) });
    await slideTo(at.x, true);
    await press(false);
  }

  /**
   * A drag as the app sees it: a press, moves with the button held, the release over `to`. The app
   * draws its own chip at the pointer, so the clip shows no label of its own.
   */
  async function drag({ from, to, hoverMs = 700 }) {
    const dragEvent = (type, point) =>
      evaluate(page, `window.__recording.drag.${type}(${point.x}, ${point.y})`);
    await glide(await centerOf(...from));
    await press(true);
    await dragEvent("start", at);
    await glide(await centerOf(...to), { ms: 900, onStep: (point) => dragEvent("over", point) });
    await film.wait(hoverMs);
    await dragEvent("drop", at);
    await press(false);
  }

  return {
    clickOn,
    rightClickOn,
    doubleClickOn,
    type,
    key,
    focus,
    paste: (text) => paste(page, text),
    slide,
    drag,
    centerOf,
    wait: film.wait,
  };
}

// ---------------------------------------------------------------------------------------------
// Frames → GIF, MP4 and still
// ---------------------------------------------------------------------------------------------

/**
 * Writes the frames with their durations and lets ffmpeg build the files: a GIF into `gifDir`
 * (README), an MP4 into `mp4Dir` and its still, the first frame, as `<name>.jpg` into `stillDir`
 * (tutorial site). A folder left out gets nothing.
 */
export function encode(frames, { name, crop }, { gifDir = "", mp4Dir = "", stillDir = "" } = {}) {
  const work = mkdtempSync(join(tmpdir(), "homeace-clip-"));
  try {
    const lines = [];
    frames.forEach((frame, index) => {
      const file = `f${String(index).padStart(5, "0")}.jpg`;
      writeFileSync(join(work, file), Buffer.from(frame.data, "base64"));
      const seconds = frame.seconds / PLAYBACK_SPEED;
      lines.push(`file '${file}'`, `duration ${Math.max(seconds, 0.001).toFixed(3)}`);
    });
    lines.push(lines.at(-2)); // ffmpeg's concat format ignores the last duration otherwise
    writeFileSync(join(work, "frames.txt"), lines.join("\n"));
    const seconds = frames.reduce((sum, frame) => sum + frame.seconds, 0) / PLAYBACK_SPEED;
    console.log(`  ${name}: ${frames.length} frames, ${seconds.toFixed(1)} s`);

    const input = ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", "frames.txt"];
    // A cropped clip is narrow already; it keeps its size instead of being scaled to GIF_WIDTH.
    const cropFilter = crop ? `crop=${crop.width}:${crop.height}:${crop.x}:${crop.y},` : "";
    const gifWidth = crop ? Math.min(crop.width, GIF_WIDTH) : GIF_WIDTH;
    const gifFilter =
      `${cropFilter}fps=${GIF_FPS},scale=${gifWidth}:-1:flags=lanczos,split[a][b];` +
      `[a]palettegen=max_colors=${GIF_COLORS}:stats_mode=diff[p];` +
      "[b][p]paletteuse=dither=none:diff_mode=rectangle";
    if (gifDir) {
      const gif = resolve(gifDir, `${name}.gif`);
      execFileSync("ffmpeg", [...input, "-vf", gifFilter, "-loop", "0", gif], { cwd: work });
      console.log("    " + gif);
    }

    if (mp4Dir) {
      const mp4 = resolve(mp4Dir, `${name}.mp4`);
      const mp4Video = [
        "-vf",
        `${cropFilter}fps=30,format=yuv420p`,
        "-c:v",
        "libx264",
        "-crf",
        "20",
      ];
      execFileSync("ffmpeg", [...input, ...mp4Video, "-movflags", "+faststart", mp4], {
        cwd: work,
      });
      console.log("    " + mp4);
    }

    if (stillDir) {
      const still = resolve(stillDir, `${name}.jpg`);
      const stillVideo = crop ? ["-vf", cropFilter.slice(0, -1)] : [];
      execFileSync(
        "ffmpeg",
        ["-y", "-loglevel", "error", "-i", "f00000.jpg", ...stillVideo, "-q:v", "3", still],
        {
          cwd: work,
        },
      );
      console.log("    " + still);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
