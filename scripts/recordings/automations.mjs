// Clip scripts of the tutorial site: the Automations guides. See index.mjs for the shape of a clip.

import { click, evaluate, sleep } from "../devtools.mjs";
import { ONLY_ENTITIES, VIEW } from "./film.mjs";
import { closeToasts, openFolder } from "./steps.mjs";

/** Opens "Morning garden watering": an If / then with a Wait in Then and one in Else. */
async function openWatering(page) {
  await openFolder(page, ["House", "Garden"]);
  await click(page, ".entry-list-row__open", "Morning garden watering");
  await sleep(800);
  await closeToasts(page);
}

export const AUTOMATION_CLIPS = [
  {
    // site/automations/move-step.md
    name: "move-step-light",
    view: { ...VIEW, isDark: false },
    prepare: openWatering,
    record: async (hand) => {
      // The Wait of "Then" goes into "Else"; resting over the branch shows light, note and line
      await hand.drag({
        from: [".flow-block__head", "Wait"],
        to: [".flow-block__branch", "Else"],
        hoverMs: 1500,
      });
      await hand.wait(1800);
    },
  },
  {
    // site/automations/remote-buttons.md
    // The demo cannot fire an event live, so "Just came in" is not shown: the menu lists the
    // values of the made-up history (demo-event-devices.ts).
    name: "remote-buttons-light",
    view: { ...VIEW, isDark: false },
    stored: ONLY_ENTITIES,
    prepare: async (page) => {
      await click(page, ".category-tree__special", "All entries");
      await click(page, ".entry-list-head__title-row button", "New");
      await click(page, ".entry-list-head__new-menu button", "Automation");
      await evaluate(page, `document.querySelector(".dialog-frame input")?.focus()`);
      await page.send("Input.insertText", {
        text: "Dimmer in the living room",
      });
      await click(page, ".dialog-frame__buttons button", "Create");
      await sleep(1200);
      await closeToasts(page);
      await evaluate(page, `document.querySelector(".entry-list-head__search input")?.focus()`);
      await page.send("Input.insertText", { text: "Living room dimmer" });
      await sleep(800);
    },
    record: async (hand) => {
      await hand.drag({
        // The row shows the entity "Action" with its device "Living room dimmer" below
        from: [".entity-list-row", "Living room dimmer"],
        to: [".flow-view__section--when"],
      });
      // First menu: the kinds of press; "press" sends which button it was
      await hand.wait(1000);
      await hand.clickOn(".choice-list__item", "Event: press");
      // Second menu: the values seen so far
      await hand.wait(2200);
      await hand.clickOn(".choice-list__item", "button is up");
      await hand.wait(1800);
    },
  },
  {
    // site/automations/fold-blocks.md
    name: "fold-blocks-light",
    view: { ...VIEW, isDark: false },
    prepare: openWatering,
    record: async (hand) => {
      // The arrow of the If / then block (the only block with branches)
      await hand.clickOn("[data-fold-toggle]");
      await hand.wait(1200);
      // Its "⋮" menu: the head that holds the fold arrow
      await hand.clickOn(".flow-block__head:has([data-fold-toggle]) .flow-block__menu");
      await hand.wait(300);
      await hand.clickOn(".choice-list__item", "Description");
      await hand.wait(300);
      await hand.clickOn("[data-describe-input]");
      await hand.type("Longer when the soil is dry");
      await hand.key("Enter");
      await hand.wait(1500);
    },
  },
];
