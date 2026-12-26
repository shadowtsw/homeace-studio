// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import { CATEGORY_FILTER } from "@/constants/entries";
import de from "@/locales/de";
import type { BlueprintListRow } from "@/services/blueprintsService";
import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useStudioStore } from "@/stores/studioStore";
import type { Entry } from "@/types/entry";
import type { VersionMark } from "@/types/versionMark";

import EntryBlueprintLink from "../EntryBlueprintLink.vue";

const ENTRY = { entityId: "automation.flur", name: "Flurlicht" } as unknown as Entry;
const MAIN_PATH = "homeace/bewegungslicht.yaml";

/** The file the entry runs on; with a version it is an own blueprint. */
function rowWith(version?: VersionMark, path = MAIN_PATH): BlueprintListRow {
  return {
    domain: "automation",
    path,
    name: "Bewegungslicht",
    users: [ENTRY.entityId],
    version,
  } as unknown as BlueprintListRow;
}

const versionOf = (number: number, latest: number): VersionMark => ({
  number,
  latest,
  mainPath: MAIN_PATH,
  name: "Bewegungslicht",
});

function mountLink(rows: BlueprintListRow[]) {
  useBlueprintsStore().allRows = rows;

  return mount(EntryBlueprintLink, {
    props: { entry: ENTRY },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { BlueprintFillingNote: { template: "<p data-blueprint-filling />" } },
    },
  });
}

describe("EntryBlueprintLink: the chip „Aus Blueprint“ in the head of an entry", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("shows nothing for an entry that is not made from a blueprint", () => {
    const wrapper = mountLink([]);

    expect(wrapper.find("[data-blueprint-row]").exists()).toBe(false);
    expect(wrapper.find("[data-blueprint-link]").exists()).toBe(false);
  });

  it("names the blueprint; an imported one has no version", () => {
    const chip = mountLink([rowWith()]).get("[data-blueprint-link]");

    expect(chip.text()).toBe("Aus Blueprint: Bewegungslicht");
    expect(chip.attributes("title")).toBe("Aus Blueprint: Bewegungslicht");
    expect(chip.find("[data-blueprint-link-version]").exists()).toBe(false);
  });

  it("an own blueprint on its newest version: the version, nothing to move on", () => {
    const wrapper = mountLink([rowWith(versionOf(12, 12))]);

    expect(wrapper.get("[data-blueprint-link-version]").text()).toBe("· Version 12");
    expect(wrapper.get("[data-blueprint-link]").attributes("title")).toBe(
      "Aus Blueprint: Bewegungslicht · Version 12",
    );
    expect(wrapper.find(".entry-blueprint-link__newer").exists()).toBe(false);
    expect(wrapper.find("[data-blueprint-link-foreign]").exists()).toBe(false);
    expect(wrapper.find("[data-blueprint-move-one]").exists()).toBe(false);
  });

  it("behind: „es gibt Version n“ in the chip and the button „Auf Version n umstellen …“", async () => {
    const versions = useBlueprintVersionsStore();
    const openMove = vi.spyOn(versions, "openMove").mockResolvedValue();
    const frozenCopy = rowWith(versionOf(11, 12), "homeace/bewegungslicht.v11.yaml");
    const wrapper = mountLink([frozenCopy]);

    expect(wrapper.get("[data-blueprint-link]").text()).toBe(
      "Aus Blueprint: Bewegungslicht · Version 11, es gibt Version 12",
    );
    // A narrow column cuts the chip's text with "…": the tooltip says the whole line
    expect(wrapper.get("[data-blueprint-link]").attributes("title")).toBe(
      "Aus Blueprint: Bewegungslicht · Version 11, es gibt Version 12",
    );
    const button = wrapper.get("[data-blueprint-move-one]");
    expect(button.text()).toBe("Auf Version 12 umstellen …");
    expect(button.classes()).toEqual(["btn", "btn--sm"]);

    await button.trigger("click");
    // The blueprint itself (its main file), for this entry only
    expect(openMove).toHaveBeenCalledWith(
      { domain: "automation", path: MAIN_PATH },
      [ENTRY.entityId],
      { isFromEntry: true },
    );
  });

  it("on another app's copy (Fund 118): its version of another installation, never behind, no button", () => {
    // Stable saved up to version 3, the Preview froze version 2 and 6: no history here knows them
    for (const number of [2, 6]) {
      const foreign = { ...versionOf(number, 3), isForeign: true };
      const wrapper = mountLink([rowWith(foreign, `homeace/bewegungslicht_v${number}.yaml`)]);

      expect(wrapper.get("[data-blueprint-link-version]").text()).toBe(`· Version ${number}`);
      expect(wrapper.get("[data-blueprint-link-foreign]").text()).toBe("· andere Installation");
      // A narrow column cuts "andere Installation" with "…" like "es gibt Version n": the tooltip
      expect(wrapper.get("[data-blueprint-link]").attributes("title")).toBe(
        `Aus Blueprint: Bewegungslicht · Version ${number} · andere Installation`,
      );
      expect(wrapper.get("[data-blueprint-link-foreign]").classes()).toEqual([
        "entry-blueprint-link__foreign",
      ]);
      expect(wrapper.find(".entry-blueprint-link__newer").exists()).toBe(false);
      expect(wrapper.find("[data-blueprint-move-one]").exists()).toBe(false);
      wrapper.unmount();
    }
  });

  it("while its values are filled in for the newer version: the note, no button", () => {
    const versions = useBlueprintVersionsStore();
    versions.filling = {
      entityId: ENTRY.entityId,
      target: { domain: "automation", path: MAIN_PATH },
      number: 12,
      hints: [],
    };
    const wrapper = mountLink([rowWith(versionOf(11, 12))]);

    expect(wrapper.find("[data-blueprint-move-one]").exists()).toBe(false);
    expect(wrapper.find("[data-blueprint-filling]").exists()).toBe(true);
    expect(wrapper.find(".entry-blueprint-link__newer").exists()).toBe(true);
  });

  it("a click opens the blueprint in its place, with the way back to this entry", async () => {
    const blueprints = useBlueprintsStore();
    const studio = useStudioStore();
    const jump = vi.spyOn(blueprints, "jump").mockImplementation(() => undefined);
    studio.selectCategory("Haus/Flur");
    studio.selectEntry(ENTRY.entityId);
    const frozenCopy = rowWith(versionOf(11, 12), "homeace/bewegungslicht.v11.yaml");

    await mountLink([frozenCopy]).get("[data-blueprint-link]").trigger("click");

    // A frozen copy leads to the blueprint's main file
    expect(jump).toHaveBeenCalledWith({
      target: { domain: "automation", path: MAIN_PATH },
      from: { entityId: ENTRY.entityId, name: "Flurlicht", category: "Haus/Flur" },
    });
    expect(studio.category).toBe(CATEGORY_FILTER.blueprints);
    expect(studio.selectedEntityId).toBeNull();
  });
});
