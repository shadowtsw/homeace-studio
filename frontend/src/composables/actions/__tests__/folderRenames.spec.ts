// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, ref } from "vue";
import { createI18n } from "vue-i18n";

import { useFolderRenames } from "@/composables/actions/useCategoryActions/folderRenames";
import { useStudioData } from "@/composables/studio/useStudioData";
import de from "@/locales/de";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { FolderOverview } from "@/services/foldersService";
import { useToastStore } from "@/stores/toastStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";
import { flattenCategoryPaths } from "@/utils/categories/categoryTree";

/** The folder in the fake HA; a rename changes it, like HA does. */
let haPath = "Haus/Terrasse";

vi.mock("@/services/categoriesService", () => ({
  renameCategory: vi.fn<(options: { from: string; to: string }) => Promise<number>>(
    async ({ from, to }) => {
      if (haPath !== from) return 0;
      haPath = to;
      return 2;
    },
  ),
}));
vi.mock("@/services/entriesService", async (original) => {
  const actual = await original<object>();

  return {
    ...actual,
    fetchEntries: vi.fn<() => Promise<Entry[]>>(async () => [automation(haPath)]),
  };
});
vi.mock("@/services/editorService", async (original) => {
  const actual = await original<object>();

  return {
    ...actual,
    // HA's entity list has the automation too; the studio leaves out what is an entry.
    fetchEntities: vi.fn<() => Promise<EntityOption[]>>(async () => [
      lamp(haPath),
      lamp(null, "automation.licht"),
    ]),
  };
});
vi.mock("@/services/foldersService", async (original) => {
  const actual = await original<object>();

  return {
    ...actual,
    fetchFolders: vi.fn<() => Promise<FolderOverview>>(async () => ({
      saved: [],
      colors: {},
      order: {},
    })),
  };
});

const automation = (categoryPath: string): Entry =>
  ({ entityId: "automation.licht", kind: "automation", name: "Licht", categoryPath }) as Entry;
const lamp = (categoryPath: string | null, entityId = "light.terrasse"): EntityOption =>
  ({
    entityId,
    name: entityId,
    domain: entityId.split(".")[0],
    labels: [],
    labelIds: [],
    isDisabled: false,
    categoryPath,
  }) as unknown as EntityOption;

async function setUp() {
  let data: ReturnType<typeof useStudioData> | undefined;
  let renames: ReturnType<typeof useFolderRenames> | undefined;
  const Page = defineComponent({
    setup() {
      data = useStudioData();
      renames = useFolderRenames({
        isBusy: ref(false),
        showError: vi.fn<(error: unknown) => void>(),
      });
      return () => null;
    },
  });
  mount(Page, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  await useEntriesStore().load();
  await useLookupsStore().loadEntities(true);
  const folders = () => flattenCategoryPaths(data!.tree.value);

  return { renames: renames!, folders };
}

beforeEach(() => {
  localStorage.clear();
  haPath = "Haus/Terrasse";
  setActivePinia(createPinia());
});

// 0.16 finding 3: plain entities have folders too, and the tree kept the old folder next to the new
// one until the page was reloaded. The tab "Alle" builds the tree with the entities' folders.
describe("useFolderRenames: a folder with a plain entity in it", () => {
  it("shows only the new folder after renaming it in the tree", async () => {
    const { renames, folders } = await setUp();
    expect(folders()).toEqual(["Haus", "Haus/Terrasse"]);

    await renames.renameInline({ path: "Haus/Terrasse", name: "Patio" });

    expect(folders()).toEqual(["Haus", "Haus/Patio"]);
  });

  it("shows only the new folder after the dialog „Umbenennen“", async () => {
    const { renames, folders } = await setUp();

    renames.startRename("Haus/Terrasse");
    await renames.confirmRename("Garten/Terrasse");

    expect(folders()).toEqual(["Garten", "Garten/Terrasse"]);
  });

  it("shows only the old folder again after „Rückgängig“", async () => {
    const { renames, folders } = await setUp();
    await renames.renameInline({ path: "Haus/Terrasse", name: "Patio" });

    useToastStore().toasts.at(-1)?.undo?.();
    await flushPromises();

    expect(folders()).toEqual(["Haus", "Haus/Terrasse"]);
  });
});
