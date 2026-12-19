// Clip scripts of the tutorial site: the Blueprints guides. See index.mjs for the shape of a clip.
//
// Every clip starts from a fresh demo.

import { click, evaluate, sleep } from "../devtools.mjs";
import { VIEW } from "./film.mjs";
import { closeToasts, focusField, openFolder, paste } from "./steps.mjs";

/** Opens the Blueprints node in the navigation and, with `name`, one blueprint of the list. */
async function openBlueprints(page, name) {
  await click(page, '[data-nav="blueprints"]', "");
  await sleep(900);
  if (name) {
    await click(page, ".blueprint-list__row", name);
    await sleep(1200);
  }
}

/** Opens an automation of the demo: its folder path, then its name in the list. */
async function openAutomation(page, path, name) {
  await openFolder(page, path);
  await click(page, ".entry-list-row__open", name);
  await sleep(1000);
}

/**
 * "Evening light" of the demo (backend/src/demo/demo-blueprints.ts) under a new name: a blueprint
 * as it would come from a forum, new to the demo.
 */
const FORUM_BLUEPRINT = [
  "blueprint:",
  "  name: Sunset lamp",
  "  description: Switches a light on at sunset and off at a fixed time.",
  "  domain: automation",
  "  input:",
  "    light:",
  "      name: Light",
  "      selector:",
  "        target:",
  "          entity:",
  "            domain: light",
  "    off_time:",
  "      name: Off at",
  '      default: "23:00:00"',
  "      selector:",
  "        time: {}",
  "triggers:",
  "  - trigger: sun",
  "    event: sunset",
  "    id: sunset",
  "  - trigger: time",
  "    at: !input off_time",
  "    id: off",
  "actions:",
  "  - choose:",
  "      - conditions:",
  "          - condition: trigger",
  "            id: sunset",
  "        sequence:",
  "          - action: light.turn_on",
  "            target: !input light",
  "    default:",
  "      - action: light.turn_off",
  "        target: !input light",
  "",
].join("\n");

export const BLUEPRINT_CLIPS = [
  {
    // site/blueprints/make-blueprint.md
    name: "make-blueprint-light",
    view: { ...VIEW, isDark: false },
    prepare: async (page) => {
      await openAutomation(page, ["House", "Terrace"], "Terrace light on motion");
      await closeToasts(page);
    },
    record: async (hand) => {
      // EntryDetailHeader.vue: the button in the head
      await hand.clickOn("[data-make-blueprint]");
      await hand.wait(1200);
      // OwnIdentityCard.vue: the name of the new blueprint
      await hand.clickOn("[data-own-name]");
      await hand.focus("[data-own-name]", { selectAll: true });
      await hand.type("Terrace light on motion, for everyone");
      await hand.wait(400);
      // RecipeCard.vue: a fixed value (the lamp's brightness) goes under "You need"; the path of
      // its tile (FixedTile.vue, data-fixed-tile) is the value's place in the flow
      await hand.drag({
        from: ['[data-fixed-tile*="brightness"]', ""],
        to: ['[data-recipe-zone="required"]', ""],
        hoverMs: 600,
      });
      await hand.wait(900);
      // OwnBlueprintNew.vue: the save line
      await hand.clickOn(".own-new__footer .btn--primary", "Save to HA");
      await hand.wait(1500);
    },
  },
  {
    // site/blueprints/own-steps.md
    name: "own-steps-light",
    view: { ...VIEW, isDark: false },
    prepare: async (page) => {
      await openBlueprints(page, "Evening light");
      // The menu "⋮" of the step "Turn on" in the action part is a button without text, so it is
      // marked here (FlowBlock.vue: .flow-block__menu of a block without blocks in it)
      const isMarked = await evaluate(
        page,
        `(() => {
          const blocks = [...document.querySelectorAll(".flow-view__section--then .flow-block")]
            .filter((block) => !block.querySelector(".flow-block"));
          const block = blocks.find((item) =>
            /turn on/i.test(item.querySelector(".flow-block__title")?.textContent ?? ""));
          const menu = block?.querySelector(".flow-block__menu");
          if (!menu) return false;
          menu.setAttribute("data-clip-menu", "");
          return true;
        })()`,
      );
      if (!isMarked) throw new Error('No step "Turn on" with a menu in Evening light.');
    },
    record: async (hand) => {
      await hand.clickOn("[data-clip-menu]");
      await hand.wait(500);
      // useOwnSlots.ts: blueprints.own.slot.make
      await hand.clickOn(".choice-list__item", "Make it a place for own steps");
      await hand.wait(700);
      // The second question: what an automation gets that puts nothing in
      await hand.clickOn(".choice-list__item", "Leave empty");
      await hand.wait(1800);
    },
  },
  {
    // site/blueprints/use-blueprint.md
    name: "use-blueprint-light",
    view: { ...VIEW, isDark: false },
    // Also the README's clip for blueprints (docs/images/use-blueprint-light.gif)
    readme: true,
    prepare: async (page) => {
      await openBlueprints(page, "Light on motion");
      await click(page, "[data-blueprint-use]", "Use");
      await sleep(1500);
      await closeToasts(page);
    },
    record: async (hand) => {
      // RecipeTile.vue; the list in the middle is BlueprintFillList.vue, its rows FillListRow.vue
      await hand.clickOn(".recipe-tile", "Motion sensor");
      await hand.wait(800);
      await hand.drag({
        from: ['[data-fill-candidate="binary_sensor.terrace_motion"]', ""],
        to: [".recipe-tile", "Motion sensor"],
        hoverMs: 600,
      });
      await hand.wait(900);
      // In the card the tile "Light" comes before "Light settings"
      await hand.clickOn(".recipe-tile", "Light");
      await hand.wait(800);
      await hand.drag({
        from: ['[data-fill-candidate="light.terrace"]', ""],
        to: [".recipe-tile", "Light"],
        hoverMs: 600,
      });
      await hand.wait(1200);
    },
  },
  {
    // site/blueprints/get-blueprint.md; pasted text, because the workflow has no internet
    name: "get-blueprint-light",
    view: { ...VIEW, isDark: false },
    prepare: async (page) => {
      await openBlueprints(page, "");
    },
    record: async (hand) => {
      // BlueprintList.vue: the button "Get blueprint" in the head of the list
      await hand.clickOn("[data-blueprint-fetch]");
      await hand.wait(1000);
      // BlueprintImport.vue: the field for a link or text
      await hand.clickOn("[data-import-input]");
      await hand.focus("[data-import-input]");
      await hand.paste(FORUM_BLUEPRINT);
      await hand.wait(1200);
      await hand.clickOn("[data-import-check]");
      await hand.wait(2500);
    },
  },
  {
    // site/blueprints/share-blueprint.md
    name: "share-blueprint-light",
    view: { ...VIEW, isDark: false },
    prepare: async (page) => {
      // "Movie night" (homeace/, an own one, backend/src/demo/demo-blueprints.ts) holds one fixed
      // lamp and the time as an ingredient: one finding, no key warning
      await openBlueprints(page, "Movie night");
      // "Copy" uses the browser's clipboard: a headless page has neither focus nor the write right,
      // and the clip would end on the app's fallback note instead (both needed, probe 2026-12-17)
      await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
      await page.send("Browser.grantPermissions", {
        origin: await evaluate(page, "location.origin"),
        permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"],
      });
    },
    record: async (hand) => {
      // BlueprintDetail.vue: "Share"
      await hand.clickOn("[data-blueprint-share-open]");
      await hand.wait(1500);
      // BlueprintShare.vue: each finding decided with "Share as it is"; the button turns into
      // "Take back" once decided, so the next call finds the next finding
      for (let finding = 0; finding < 6; finding++) {
        try {
          await hand.clickOn("[data-share-keep]");
        } catch {
          break;
        }
        await hand.wait(400);
      }
      await hand.wait(1500);
      await hand.clickOn("[data-share-copy]");
      await hand.wait(1500);
    },
  },
  {
    // site/blueprints/versions.md
    name: "blueprint-versions-light",
    view: { ...VIEW, isDark: false },
    prepare: async (page) => {
      // An automation that runs on version 1 of "Evening light": made from the blueprint first
      await openBlueprints(page, "Evening light");
      await click(page, "[data-blueprint-use]", "Use");
      await sleep(1500);
      await click(page, ".recipe-tile", "Light");
      await sleep(800);
      await click(page, '[data-fill-candidate="light.living_room"]', "");
      await sleep(600);
      await focusField(page, "[data-fill-name]", { selectAll: true });
      await paste(page, "Evening lamp");
      await sleep(400);
      await click(page, ".blueprint-fill .btn--primary", "Create in HA");
      await sleep(1500);
      await closeToasts(page);
      // Back to the blueprint, to edit it
      await openBlueprints(page, "Evening light");
    },
    record: async (hand) => {
      // OwnIdentityCard.vue: the description; any change becomes version 2 when saved
      await hand.clickOn("[data-own-description]");
      await hand.focus("[data-own-description]");
      await hand.type(" Fades out slowly.");
      await hand.wait(600);
      // BlueprintDetail.vue: the save line; then VersionTargetDialog.vue asks
      await hand.clickOn(".blueprint-detail__footer .btn--primary", "Save to HA");
      await hand.wait(1800);
      await hand.clickOn("[data-version-confirm]");
      await hand.wait(1500);
    },
  },
];
