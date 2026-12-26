// The first clips: the README shows them as GIFs, the tutorial site as MP4s.

import { click, evaluate, sleep } from "../devtools.mjs";
import { ONLY_ENTITIES, VIEW } from "./film.mjs";
import { closeToasts, openFolder } from "./steps.mjs";

/** Demo entities ticked in the folder clip, in this order; the first one is dragged. */
const TICKED_FOR_FOLDER = [
  "light.living_room_floor_lamp",
  "light.living_room",
  "switch.power_strip_outlet_1",
];

/** Each clip: how the page looks, what happens before filming, and what is filmed. */
export const README_CLIPS = [
  {
    name: "drag-into-flow-light",
    view: { ...VIEW, isDark: false },
    readme: true,
    stored: ONLY_ENTITIES,
    prepare: async (page) => {
      await openFolder(page, ["House", "Terrace"]);
      await click(page, ".entry-list-head__title-row button", "New");
      await click(page, ".entry-list-head__new-menu button", "Automation");
      await evaluate(page, `document.querySelector(".dialog-frame input")?.focus()`);
      await page.send("Input.insertText", { text: "Terrace light when someone comes" });
      await click(page, ".dialog-frame__buttons button", "Create");
      await sleep(1200);
      await closeToasts(page);
    },
    record: async (hand) => {
      await hand.drag({
        from: [".entity-list-row", "Terrace motion"],
        to: [".flow-view__section--when"],
      });
      await hand.wait(600);
      await hand.clickOn(".choice-list__item", "Motion detected");
      await hand.wait(800);
      await hand.drag({
        from: [".entity-list-row", "Terrace light"],
        to: [".flow-view__section--then"],
      });
      await hand.wait(600);
      await hand.clickOn(".choice-list__item", "Turn on");
    },
  },
  {
    name: "scenes-dark",
    view: { ...VIEW, isDark: true },
    readme: true,
    prepare: async (page) => {
      await openFolder(page, ["House"]);
      await click(page, ".entry-list-row__open", "Cozy evening");
    },
    record: async (hand) => {
      const slider = ".scene-row__brightness";
      const { x } = await hand.centerOf(slider);
      await hand.slide(slider, { fromX: x - 80, pixels: 150 });
      await hand.wait(400);
      await hand.clickOn('.scene-row__swatch[aria-label="Purple"]');
      await hand.wait(900);
      // The scene's own button: a Preview build has a "Preview" badge in the top bar too
      await hand.clickOn(".scene-editor__bar button", "Preview");
      await hand.wait(2000);
      await hand.clickOn(".scene-editor__bar button", "Stop preview");
    },
  },
  {
    name: "sort-into-folder-light",
    view: { ...VIEW, isDark: false },
    readme: true,
    // Navigation and list only: the empty details would take half the picture.
    crop: { x: 0, y: 0, width: 660, height: VIEW.height },
    stored: ONLY_ENTITIES,
    prepare: async (page) => {
      await click(page, ".category-tree__special", "Uncategorized");
      // The demo has many loose entities (the sorting tool's work); the search finds the three
      await evaluate(page, `document.querySelector(".entry-list-head__search input")?.focus()`);
      await page.send("Input.insertText", { text: "Living room" });
      await sleep(600);
      // The toast sits in the middle of the page and the crop would cut it in half; opening the
      // folder at the end shows the result anyway.
      await evaluate(
        page,
        // !important: the toast host's own scoped style would win otherwise
        `document.head.insertAdjacentHTML("beforeend", "<style>.toast-host{display:none !important}</style>")`,
      );
    },
    record: async (hand) => {
      // Tick three, then drag one of them: all three go along
      for (const entityId of TICKED_FOR_FOLDER) {
        await hand.clickOn(`[data-plain-entity-id="${entityId}"] .entity-list-row__check`);
        await hand.wait(250);
      }
      await hand.wait(600);
      await hand.drag({
        from: [".entity-list-row", "Floor lamp"],
        to: [".category-tree-node", "House"],
        hoverMs: 500,
      });
      await hand.wait(800);
      await hand.clickOn(".category-tree-node", "House");
    },
  },
];
