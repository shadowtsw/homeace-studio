// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import { CATEGORY_FILTER } from "@/constants/entries";
import de from "@/locales/de";
import type { BlueprintListRow, BlueprintView } from "@/services/blueprintsService";
import { useBlueprintFillStore, type BlueprintFill } from "@/stores/blueprintFillStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useContextMenuStore } from "@/stores/contextMenuStore";
import { useStudioStore } from "@/stores/studioStore";
import { areaFilter } from "@/utils/entries/entryFilter";

const fetchBlueprint = vi.fn<() => Promise<BlueprintView>>();
vi.mock("@/services/blueprintsService", () => ({
  fetchBlueprint: () => fetchBlueprint(),
  fetchBlueprints: vi.fn<() => Promise<never[]>>(async () => []),
  createBlueprintFlow: vi.fn<() => Promise<{ entityId: string; isPlaced: boolean }>>(async () => ({
    entityId: "automation.made",
    isPlaced: true,
  })),
}));

const { FROM_BLUEPRINT_MENU_KEY, useFromBlueprint } = await import("../useFromBlueprint");

const row = (path: string, extra: Partial<BlueprintListRow> = {}): BlueprintListRow => ({
  domain: "automation",
  path,
  name: path.split("/").pop()?.replace(".yaml", "") ?? path,
  description: "",
  author: "",
  sourceUrl: "",
  inputCount: 1,
  isOwn: false,
  error: null,
  users: [],
  ...extra,
});
const LIGHT = row("demo/light_on_motion.yaml", { name: "Light on motion" });
const OWN = row("homeace/door.yaml", { name: "Door", isOwn: true, domain: "script" });
const GONE = row("community/gone.yaml", { name: "Gone", isMissing: true });
const okView = { summary: LIGHT, checked: { isOk: true, recipe: { ingredients: [] } } };

/** Runs the composable inside a component, as on the page. */
function setUp() {
  const showDetail = vi.fn<() => void>();
  const showBlueprint = vi.fn<() => void>();
  let result!: ReturnType<typeof useFromBlueprint>;
  mount(
    defineComponent({
      setup() {
        result = useFromBlueprint({ showDetail, showBlueprint });
        return () => null;
      },
    }),
    {
      global: {
        plugins: [createPinia(), createI18n({ legacy: false, locale: "de", messages: { de } })],
      },
    },
  );
  const blueprints = useBlueprintsStore();
  blueprints.allRows = [LIGHT, OWN, GONE];
  blueprints.hasLoaded = true;
  const fillStore = useBlueprintFillStore();
  const start = vi.spyOn(fillStore, "start").mockResolvedValue();
  return { fromBlueprint: result, showDetail, showBlueprint, fillStore, start };
}

/** Opens the menu at a button like "+ Neu → Aus Blueprint …" does. */
async function openMenu(
  fromBlueprint: ReturnType<typeof useFromBlueprint>,
  categoryPath: string | null,
) {
  const anchor = document.createElement("button");
  document.body.append(anchor);
  const name = categoryPath?.split("/").pop();
  await fromBlueprint.openAt({
    anchor,
    isKeyboard: false,
    isTouch: false,
    place: { categoryPath, name },
  });
  return useContextMenuStore();
}

describe("useFromBlueprint (Aus Blueprint …)", () => {
  beforeEach(() => fetchBlueprint.mockReset());

  it("lists the blueprints like the Blueprints page, unusable ones grey with why", async () => {
    const { fromBlueprint } = setUp();
    const menu = await openMenu(fromBlueprint, "House/Kitchen");
    expect(menu.current?.key).toBe(FROM_BLUEPRINT_MENU_KEY);
    expect(menu.current?.title).toBe("Aus Blueprint in „Kitchen“");
    const items = menu.current?.items ?? [];
    expect(items.map((item) => [item.label, item.sub, Boolean(item.isDisabled)])).toEqual([
      ["Gone", "Datei fehlt", true],
      ["Door", "Skript", false],
      ["Light on motion", "Automation", false],
    ]);
    expect(items.filter((item) => item.heading).length).toBe(3);
  });

  it("offers no frozen copy, also one found without a history (Fund 118)", async () => {
    const { fromBlueprint } = setUp();
    const blueprints = useBlueprintsStore();
    const main = "homeace/xiaomi.yaml";
    const mark = (number: number) => ({ number, latest: 9, mainPath: main, name: "Xiaomi" });
    const copy = (number: number) =>
      row(`homeace/xiaomi_v${number}.yaml`, {
        name: `Xiaomi (Version ${number})`,
        isOwn: true,
        version: mark(number),
      });
    blueprints.allRows = [row(main, { name: "Xiaomi", isOwn: true, version: mark(9) }), copy(6)];
    const menu = await openMenu(fromBlueprint, null);
    expect((menu.current?.items ?? []).map((item) => item.label)).toEqual(["Xiaomi"]);
  });

  it("fills the picked one in with the folder in the card Ort, then shows the detail", async () => {
    const { fromBlueprint, start, showDetail, showBlueprint } = setUp();
    fetchBlueprint.mockResolvedValue(okView as unknown as BlueprintView);
    const menu = await openMenu(fromBlueprint, "House/Kitchen");
    menu.pick("automation:demo/light_on_motion.yaml");
    await vi.waitFor(() => expect(start).toHaveBeenCalledOnce());
    expect(start.mock.calls[0]?.[0]).toMatchObject({
      categoryPath: "House/Kitchen",
      blueprintName: "Light on motion",
    });
    expect(menu.current).toBeNull();
    await vi.waitFor(() => expect(showDetail).toHaveBeenCalledOnce());
    expect(showBlueprint).not.toHaveBeenCalled();
  });

  it("starts without a folder outside one, like Verwenden", async () => {
    const { fromBlueprint, start } = setUp();
    fetchBlueprint.mockResolvedValue(okView as unknown as BlueprintView);
    const menu = await openMenu(fromBlueprint, null);
    expect(menu.current?.title).toBe("Aus Blueprint");
    menu.pick("automation:demo/light_on_motion.yaml");
    await vi.waitFor(() => expect(start).toHaveBeenCalledOnce());
    expect(start.mock.calls[0]?.[0]).toMatchObject({ categoryPath: null });
  });

  // Owner 09.12.: „start ist überall“; the folder is where the new entry goes
  it.each([
    ["the folder the list shows", "House/Kitchen", CATEGORY_FILTER.all],
    ["an area", areaFilter("attic"), CATEGORY_FILTER.all],
    ["a page that shows everything", CATEGORY_FILTER.blueprints, CATEGORY_FILTER.blueprints],
  ])("with a folder it starts with Überall from %s", async (_, before, after) => {
    const { fromBlueprint, start } = setUp();
    const studio = useStudioStore();
    studio.category = before;
    fetchBlueprint.mockResolvedValue(okView as unknown as BlueprintView);
    const menu = await openMenu(fromBlueprint, "House/Kitchen");
    menu.pick("automation:demo/light_on_motion.yaml");
    await vi.waitFor(() => expect(start).toHaveBeenCalledOnce());
    await vi.waitFor(() => expect(studio.category).toBe(after));
    expect(start.mock.calls[0]?.[0]).toMatchObject({ categoryPath: "House/Kitchen" });
  });

  it("keeps the navigation without a folder", async () => {
    const { fromBlueprint, start } = setUp();
    const studio = useStudioStore();
    studio.category = areaFilter("attic");
    fetchBlueprint.mockResolvedValue(okView as unknown as BlueprintView);
    const menu = await openMenu(fromBlueprint, null);
    menu.pick("automation:demo/light_on_motion.yaml");
    await vi.waitFor(() => expect(start).toHaveBeenCalledOnce());
    expect(studio.category).toBe(areaFilter("attic"));
  });

  /** Starts from the folder "House" while the navigation points at it. */
  async function startInFolder() {
    const set = setUp();
    const studio = useStudioStore();
    studio.category = "House";
    fetchBlueprint.mockResolvedValue(okView as unknown as BlueprintView);
    const menu = await openMenu(set.fromBlueprint, "House");
    menu.pick("automation:demo/light_on_motion.yaml");
    await vi.waitFor(() => expect(studio.category).toBe(CATEGORY_FILTER.all));
    return { ...set, studio };
  }

  it("goes back to the folder when the filling is left without creating", async () => {
    const { fillStore, studio } = await startInFolder();
    fillStore.drop();
    expect(studio.category).toBe("House");
  });

  it("stays where one looked meanwhile", async () => {
    const { fillStore, studio } = await startInFolder();
    studio.category = areaFilter("attic");
    fillStore.drop();
    expect(studio.category).toBe(areaFilter("attic"));
  });

  it("does not go back after creating (the page opens the new entry)", async () => {
    const { fillStore, studio } = await startInFolder();
    fillStore.fill = {
      target: { domain: "script", path: "homeace/door.yaml" },
      recipe: okView.checked.recipe,
      name: "Door",
      icon: "",
      categoryPath: "House",
      areaId: null,
      labelIds: [],
      isOn: true,
      values: {},
    } as unknown as BlueprintFill;
    await fillStore.create();
    fillStore.drop();
    expect(studio.category).toBe(CATEGORY_FILTER.all);
  });

  it("keeps the navigation when the check fails", async () => {
    const { fromBlueprint, showBlueprint } = setUp();
    const studio = useStudioStore();
    studio.category = "House";
    fetchBlueprint.mockResolvedValue({
      summary: LIGHT,
      checked: { isOk: false, problems: [] },
    } as unknown as BlueprintView);
    const menu = await openMenu(fromBlueprint, "House");
    menu.pick("automation:demo/light_on_motion.yaml");
    await vi.waitFor(() => expect(showBlueprint).toHaveBeenCalledOnce());
    expect(studio.category).toBe("House");
  });

  it("shows the blueprint and why when it fails the check", async () => {
    const { fromBlueprint, start, showBlueprint } = setUp();
    fetchBlueprint.mockResolvedValue({
      summary: LIGHT,
      checked: { isOk: false, problems: [] },
    } as unknown as BlueprintView);
    const menu = await openMenu(fromBlueprint, "House");
    menu.pick("automation:demo/light_on_motion.yaml");
    await vi.waitFor(() => expect(showBlueprint).toHaveBeenCalledOnce());
    expect(start).not.toHaveBeenCalled();
  });

  it("is busy while a filling is open", () => {
    const { fromBlueprint, fillStore } = setUp();
    expect(fromBlueprint.isBusy.value).toBe(false);
    fillStore.fill = { name: "x" } as unknown as typeof fillStore.fill;
    expect(fromBlueprint.isBusy.value).toBe(true);
  });
});
