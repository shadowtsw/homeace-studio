// Clip scripts of the tutorial site: Organize and Devices & helpers. See index.mjs for the shape
// of a clip.

import { click, evaluate, sleep } from "../devtools.mjs";
import { ONLY_ENTITIES, VIEW } from "./film.mjs";
import { openFolder } from "./steps.mjs";

/**
 * Invisible marks on the rows of the week editor, so a drag can start and end at a time of day
 * (the hand only knows centers of elements). `spots`: name → [row, hour of the day]. The marks
 * ignore the pointer, so the drag still hits the row under them.
 */
async function markWeekSpots(page, spots) {
  await evaluate(
    page,
    `(() => {
      const tracks = [...document.querySelectorAll(".timeline__track")];
      for (const [name, [row, hour]] of Object.entries(${JSON.stringify(spots)})) {
        const box = tracks[row].getBoundingClientRect();
        const mark = document.createElement("div");
        mark.dataset.clipSpot = name;
        mark.style.cssText = "position:fixed;width:2px;height:2px;pointer-events:none;" +
          "left:" + (box.left + (hour / 24) * box.width) + "px;" +
          "top:" + (box.top + box.height / 2) + "px";
        document.body.append(mark);
      }
    })()`,
  );
}

/** Types into the field that has the focus, in one go (not filmed). */
const typeQuietly = (page, text) => page.send("Input.insertText", { text });

/** Each clip: how the page looks, what happens before filming, and what is filmed. */
export const ORGANIZE_CLIPS = [
  {
    // site/organize/tidy-categories.md
    name: "tidy-categories-light",
    view: { ...VIEW, isDark: false },
    // The recorder folded the hint card with "Later"; its one line is the way back in.
    prepare: async () => {},
    record: async (hand) => {
      // CleanupHint.vue: the folded hint is a button
      await hand.clickOn(".cleanup-hint-line");
      await hand.wait(900);
      // CleanupSplitRow.vue: the row's tick box is named "Convert “{name}”"; rows start unticked
      await hand.clickOn('input[aria-label="Convert “Office - Lights”"]');
      await hand.wait(900);
      await hand.clickOn(".dialog-frame__buttons button", "Continue to preview");
      await hand.wait(2200);
      await hand.clickOn(".dialog-frame__buttons button", "Convert in Home Assistant");
      await hand.wait(1200);
    },
  },
  {
    // site/organize/areas.md
    name: "areas-light",
    view: { ...VIEW, isDark: false },
    prepare: async (page) => {},
    record: async (hand) => {
      // CategoryTree.vue: SegmentedControl "Folders | Areas"
      await hand.clickOn(".segmented__item", "Areas");
      await hand.wait(800);
      // AreaNavNode.vue: the area's own button; the rows then say "through …"
      await hand.clickOn(".area-node__main", "Kitchen");
      await hand.wait(1400);
      await hand.clickOn(".area-node__main", "Kids room");
      await hand.wait(900);
      // An automation of the Kids room (area through its devices) gets the Kitchen as its own
      await hand.drag({
        from: [".entry-list-row", "Kids room light on motion"],
        to: [".area-node", "Kitchen"],
        hoverMs: 600,
      });
      await hand.wait(900);
      await hand.clickOn(".area-node__main", "Kitchen");
    },
  },
  {
    // site/devices/entity-details.md
    name: "entity-details-light",
    view: { ...VIEW, isDark: false },
    stored: ONLY_ENTITIES,
    prepare: async (page) => {
      await openFolder(page, ["House", "Terrace"]);
      await click(page, ".entity-list-row", "Terrace light");
      await sleep(900);
      // The ID card (EntityIdField.vue) sits below the identity card: bring it into view
      await evaluate(
        page,
        `document.querySelector(".entity-id")?.scrollIntoView({ block: "center" })`,
      );
      await sleep(500);
    },
    record: async (hand) => {
      await hand.clickOn(".entity-id__row button", "Change");
      // RenameEntityDialog.vue: the field has the focus, the references load
      await hand.wait(1200);
      await hand.type("_main");
      // Stops here: the references list shows what is rewritten (the clip does not confirm)
      await hand.wait(3000);
    },
  },
  {
    // site/devices/groups.md
    name: "groups-light",
    view: { ...VIEW, isDark: false },
    stored: ONLY_ENTITIES,
    prepare: async (page) => {
      await click(page, ".category-tree__special", "Uncategorized");
      await evaluate(page, `document.querySelector(".entry-list-head__search input")?.focus()`);
      await typeQuietly(page, "Living room");
      await sleep(700);
    },
    record: async (hand) => {
      await hand.clickOn(".entry-list-head__title-row button", "New");
      await hand.clickOn(".entry-list-head__new-menu button", "Group");
      await hand.wait(900);
      // NewGroupView.vue: the name field has the focus
      await hand.type("Living room lights");
      await hand.wait(300);
      // GroupMembers.vue: the members are the drop place
      await hand.drag({
        from: ['[data-plain-entity-id="light.living_room_floor_lamp"]', ""],
        to: [".group-members"],
        hoverMs: 500,
      });
      await hand.wait(700);
      await hand.drag({
        from: ['[data-plain-entity-id="light.living_room"]', ""],
        to: [".group-members"],
        hoverMs: 500,
      });
    },
  },
  {
    // site/devices/schedule.md
    name: "schedule-light",
    view: { ...VIEW, isDark: false },
    prepare: async (page) => {
      await click(page, ".entry-list-head__title-row button", "New");
      await click(page, ".entry-list-head__new-menu button", "Helper");
      await sleep(700);
      await click(page, ".new-helper__type", "Schedule");
      await sleep(500);
      await evaluate(page, `document.querySelector("[data-new-helper-name]")?.focus()`);
      await typeQuietly(page, "Heating guest room");
      // The week editor lies below the type tiles and the name: scroll the dialog to it
      await evaluate(
        page,
        `document.querySelector(".schedule-editor")?.scrollIntoView({ block: "center" })`,
      );
      await sleep(600);
      // Monday 08:00 to Wednesday 16:00; then the block's middle (Monday 12:00) to Tuesday 14:00
      await markWeekSpots(page, { from: [0, 8], to: [2, 16], moved: [1, 14] });
    },
    record: async (hand) => {
      await hand.drag({
        from: ["[data-clip-spot=from]"],
        to: ["[data-clip-spot=to]"],
        hoverMs: 700,
      });
      await hand.wait(900);
      // The first piece is Monday's block; all three blocks (same time) move together
      await hand.drag({
        from: [".timeline__item"],
        to: ["[data-clip-spot=moved]"],
        hoverMs: 700,
      });
      await hand.wait(900);
    },
  },
  {
    // site/devices/schedule.md, second clip: one day of an existing schedule on its own. The demo's
    // "Heating plan bathroom" (backend/src/demo/demo-home.ts): Mo–Fr 05:45–07:00 as one group,
    // Sa/Su 07:30–09:30, every evening 20:00–21:00.
    name: "schedule-edit-light",
    view: { ...VIEW, isDark: false },
    // The narrowest columns a user can drag (constants/layout.ts): the detail gets room enough for
    // the block's details beside the week (ScheduleEditor.vue, from 600 px), so nothing scrolls away
    stored: { "homeace.paneWidths": JSON.stringify({ nav: 200, list: 300 }) },
    prepare: async (page) => {
      await openFolder(page, ["Climate", "Heating"]);
      await click(page, ".entry-list-row__open", "Heating plan bathroom");
      await sleep(800);
      await click(page, ".entry-detail-tabs__tab", "Settings");
      await sleep(800);
      await evaluate(
        page,
        `document.querySelector(".schedule-editor")?.scrollIntoView({ block: "center" })`,
      );
      await sleep(600);
      // Wednesday inside the morning block, its end (07:00), 08:30, and a free hour on Friday
      await markWeekSpots(page, { block: [2, 6.4], end: [2, 7], later: [2, 8.5], free: [4, 15.5] });
    },
    record: async (hand) => {
      // ScheduleDayFields.vue: "Change" → "Only We"; a click then chooses only Wednesday's block,
      // and the other days with the same time are framed dashed
      await hand.clickOn("[data-clip-spot=block]");
      await hand.wait(700);
      await hand.clickOn(".schedule-panel__scope .segmented__item", "Only We");
      await hand.wait(700);
      await hand.clickOn("[data-clip-spot=block]");
      await hand.wait(500);
      // AnchorTimeline.vue: the end anchor of the chosen block, longer until 08:30
      await hand.drag({
        from: ["[data-clip-spot=end]"],
        to: ["[data-clip-spot=later]"],
        hoverMs: 500,
      });
      await hand.wait(900);
      // A click on a free spot adds one hour on that day alone
      await hand.clickOn("[data-clip-spot=free]");
      await hand.wait(1200);
    },
  },
];
