// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { BlueprintListRow, BlueprintView } from "@/services/blueprintsService";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useContextMenuStore } from "@/stores/contextMenuStore";

const fetchBlueprint = vi.fn<() => Promise<BlueprintView>>();
vi.mock("@/services/blueprintsService", () => ({
  fetchBlueprint: () => fetchBlueprint(),
  fetchBlueprints: vi.fn<() => Promise<never[]>>(async () => []),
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
