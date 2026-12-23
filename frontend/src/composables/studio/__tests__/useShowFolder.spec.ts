// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computed, nextTick, ref } from "vue";

import { CATEGORY_FILTER, SCOPE_ALL, SCOPE_ENTITIES } from "@/constants/entries";
import { useStudioStore } from "@/stores/studioStore";
import type { EntityOption } from "@/types/editor";

import { useShowFolder } from "../useShowFolder";

/** The page: a folder pick, the open entity (or none for an entry) and the detail column. */
function setup({ isEntity }: { isEntity: boolean }) {
  const selectCategory = vi.fn<(path: string) => void>();
  const isDetailOpen = ref(true);
  const entity = { entityId: "light.kitchen" } as EntityOption;
  const showFolder = useShowFolder({
    selectCategory,
    isDetailOpen,
    selectedEntity: computed(() => (isEntity ? entity : null)),
  });
  return { showFolder, selectCategory, isDetailOpen };
}

describe("useShowFolder: the folder link in the header of an entry or entity (Fund 107)", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
    document.body.innerHTML = "";
  });
  afterEach(() => vi.restoreAllMocks());

  it("an open entity under the filter “Alle” adds “Entitäten” and keeps “Alle”", () => {
    const studio = useStudioStore();
    studio.selectScope(SCOPE_ALL);
    studio.selectEntry("light.kitchen");
    const { showFolder, selectCategory, isDetailOpen } = setup({ isEntity: true });
    showFolder("Haus/Küche");
    expect(selectCategory).toHaveBeenCalledWith("Haus/Küche");
    expect(studio.scopes).toEqual([SCOPE_ALL, SCOPE_ENTITIES]);
    expect(isDetailOpen.value).toBe(false);
  });

  it("no folder leads to “Ohne Kategorie”; an entity already shown keeps its filters", () => {
    const studio = useStudioStore();
    studio.setScopes([SCOPE_ENTITIES]);
    studio.selectEntry("light.kitchen");
    const { showFolder, selectCategory } = setup({ isEntity: true });
    showFolder(null);
    expect(selectCategory).toHaveBeenCalledWith(CATEGORY_FILTER.uncategorized);
    expect(studio.scopes).toEqual([SCOPE_ENTITIES]);
  });

  it("an entry leaves the filters alone", () => {
    const studio = useStudioStore();
    studio.selectScope(SCOPE_ALL);
    studio.selectEntry("automation.licht");
    const { showFolder } = setup({ isEntity: false });
    showFolder("Haus");
    expect(studio.scopes).toEqual([SCOPE_ALL]);
  });

  it("brings the entity's row into view by its context key", async () => {
    const studio = useStudioStore();
    studio.selectEntry("light.kitchen");
    document.body.innerHTML = '<div data-ctx="entity:light.kitchen"></div>';
    const row = document.querySelector<HTMLElement>("[data-ctx]")!;
    row.scrollIntoView = vi.fn<() => void>();
    setup({ isEntity: true }).showFolder("Haus");
    await nextTick();
    expect(row.scrollIntoView).toHaveBeenCalledWith({ block: "center" });
  });

  it("brings an entry's row into view by its entity id", async () => {
    const studio = useStudioStore();
    studio.selectEntry("automation.licht");
    document.body.innerHTML = '<div data-entity-id="automation.licht"></div>';
    const row = document.querySelector<HTMLElement>("[data-entity-id]")!;
    row.scrollIntoView = vi.fn<() => void>();
    setup({ isEntity: false }).showFolder("Haus");
    await nextTick();
    expect(row.scrollIntoView).toHaveBeenCalledWith({ block: "center" });
  });
});
