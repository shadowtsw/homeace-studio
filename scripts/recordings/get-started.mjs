// Clip scripts of the tutorial site: Get started. See index.mjs for the shape of a clip.

import { click } from "../devtools.mjs";
import { VIEW } from "./film.mjs";
import { closeToasts, openFolder } from "./steps.mjs";

export const GET_STARTED_CLIPS = [
  {
    // site/get-started/drag-and-drop.md
    name: "drag-and-drop-light",
    view: { ...VIEW, isDark: false },
    prepare: async (page) => {
      await openFolder(page, ["House", "Terrace"]);
      await closeToasts(page);
    },
    record: async (hand) => {
      // Rests over the tree long enough for the lit folders and the note, then drops on "Garden"
      await hand.drag({
        from: [".entry-list-row", "Retract awning in strong wind"],
        to: [".category-tree-node", "Garden"],
        hoverMs: 2200,
      });
      await hand.wait(800);
      await hand.clickOn(".category-tree-node", "Garden");
      await hand.wait(1200);
    },
  },
  {
    // site/get-started/find-your-way.md
    name: "find-your-way-light",
    view: { ...VIEW, isDark: false },
    prepare: async (page) => {
      await closeToasts(page);
    },
    record: async (hand) => {
      await hand.clickOn(".category-tree-node", "House");
      await hand.wait(300);
      await hand.clickOn(".category-tree-node", "Terrace");
      await hand.wait(500);
      // The scope buttons above the list (ListScopeTabs.vue)
      await hand.clickOn(".list-scope-tabs .segmented__item", "Automations");
      await hand.wait(700);
      await hand.clickOn(".entry-list-row__open", "Terrace light on motion");
      await hand.wait(1800);
    },
  },
  {
    // site/get-started/save-to-ha.md
    name: "save-to-ha-light",
    view: { ...VIEW, isDark: false },
    prepare: async (page) => {
      await openFolder(page, ["House", "Terrace"]);
      await click(page, ".entry-list-row__open", "Terrace light on motion");
      await closeToasts(page);
    },
    record: async (hand) => {
      // Block menu "⋮" of the first action, then "Move down": a change that is only a draft
      await hand.clickOn(".flow-view__section--then .flow-block__menu");
      await hand.wait(300);
      await hand.clickOn(".choice-list__item", "Move down");
      // The dot appears in the list and the footer shows up
      await hand.wait(1500);
      await hand.clickOn(".save-footer .btn--primary", "Save to HA");
      await hand.wait(1500);
    },
  },
];
