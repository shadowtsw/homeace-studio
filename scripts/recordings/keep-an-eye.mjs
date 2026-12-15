// Clip scripts of the tutorial site: Keep an eye, Undo and Make it yours. See index.mjs for the shape of a clip.

import { click, evaluate, sleep } from "../devtools.mjs";
import { ONLY_ENTITIES, VIEW } from "./film.mjs";
import { closeToasts, openFolder } from "./steps.mjs";

/** Terrace automation of the demo (demo-home.ts): its brightness is changed once to make a version. */
const TERRACE_AUTOMATION = "automation.terrace_light_on_motion";

/**
 * Saves the Terrace automation with another brightness through the app's own endpoint, so its
 * history holds two versions: the starting point and the saved one. The history is read first,
 * because that is what creates the starting point.
 */
async function saveOtherBrightness(page) {
  await evaluate(
    page,
    `(async () => {
      const entityId = ${JSON.stringify(TERRACE_AUTOMATION)};
      const read = async (path, options) => {
        const answer = await fetch(path, options);
        if (!answer.ok) throw new Error(path + " " + answer.status);
        return (await answer.json()).data;
      };
      await read("api/versions/" + entityId);
      const flow = await read("api/editor/flows/" + entityId);
      const config = structuredClone(flow.config);
      config.actions[0].data.brightness_pct = 30;
      await read("api/editor/flows/" + entityId, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config, base: flow.config }),
      });
    })()`,
  );
  await sleep(800);
}

export const KEEP_AN_EYE_CLIPS = [
  {
    name: "check-up-light",
    view: { ...VIEW, isDark: false },
    // Nothing to prepare: the demo's "Hallway light at night" uses a motion sensor and a lamp that
    // Home Assistant no longer has (BROKEN in demo-home.ts)
    prepare: async () => {},
    record: async (hand) => {
      await hand.clickOn(".category-tree__special", "Check-up");
      await hand.wait(900);
      await hand.clickOn(".checkup-list__card", "Uses what no longer exists");
      await hand.wait(1500);
      await hand.clickOn(".checkup-card__row .btn", "Open");
      await hand.wait(2000);
    },
  },
  {
    name: "what-uses-what-light",
    view: { ...VIEW, isDark: false },
    stored: ONLY_ENTITIES,
    prepare: async (page) => {
      await openFolder(page, ["House", "Terrace"]);
      await click(page, ".entity-list-row", "Terrace light");
      await closeToasts(page);
    },
    record: async (hand) => {
      await hand.wait(800);
      await hand.clickOn(".entry-detail-tabs__tab", "Dependencies");
      await hand.wait(3500);
    },
  },
  {
    name: "run-history-light",
    view: { ...VIEW, isDark: false },
    prepare: async (page) => {
      await openFolder(page, ["House", "Garden"]);
      await click(page, ".entry-list-row__open", "Morning garden watering");
      await closeToasts(page);
    },
    record: async (hand) => {
      await hand.wait(600);
      await hand.clickOn(".entry-detail-tabs__tab", "History");
      await hand.wait(1500);
      // The run of 30 min: the soil was dry, so the "Then" branch ran (demo-traces.ts)
      await hand.clickOn(".run-history-item", "30 min");
      await hand.wait(2500);
      await hand.clickOn(".history__head-buttons .btn", "Show on the flow");
      await hand.wait(2000);
    },
  },
  {
    name: "versions-light",
    view: { ...VIEW, isDark: false },
    prepare: async (page) => {
      await saveOtherBrightness(page);
      await openFolder(page, ["House", "Terrace"]);
      await click(page, ".entry-list-row__open", "Terrace light on motion");
      await closeToasts(page);
    },
    record: async (hand) => {
      await hand.wait(500);
      await hand.clickOn(".entry-detail-tabs__tab", "Versions");
      await hand.wait(1200);
      await hand.clickOn(".version-row", "Starting point");
      await hand.wait(2500);
      await hand.clickOn(".version-dialog__foot .btn", "Bring back");
      await hand.wait(1500);
      await hand.clickOn(".version-dialog__foot .btn", "Confirm bringing back");
      await hand.wait(1500);
    },
  },
  {
    name: "themes-light",
    view: { ...VIEW, isDark: false },
    prepare: async () => {},
    record: async (hand) => {
      await hand.clickOn('.app-top-bar__menus button[aria-label="Settings"]');
      await hand.wait(900);
      await hand.clickOn(".settings-window__tab", "Appearance");
      await hand.wait(1000);
      await hand.clickOn(".theme-card", "Fjord");
      await hand.wait(1800);
      // Disabled outside Home Assistant's own page: then nothing changes (see the report)
      await hand.clickOn(".theme-card", "Like my HA");
      await hand.wait(1800);
    },
  },
];
