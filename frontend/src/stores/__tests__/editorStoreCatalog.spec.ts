import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchCatalog } from "@/services/editorService";
import { useEditorStore } from "@/stores/editorStore";
import type { EditorCatalog } from "@/types/editor";

vi.mock("@/services/editorService", () => ({
  fetchCatalog: vi.fn<() => Promise<EditorCatalog>>(),
}));

const CATALOG = { actions: [] } as unknown as EditorCatalog;

describe("editorStore.loadCatalog", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchCatalog).mockReset();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("asks once per language, also while the answer is on its way (284 finding 4)", async () => {
    vi.mocked(fetchCatalog).mockResolvedValue(CATALOG);
    const editor = useEditorStore();

    // The flow opens and two fresh lists arrive before HomeAce answers
    await Promise.all([
      editor.loadCatalog("de"),
      editor.loadCatalog("de"),
      editor.loadCatalog("de"),
    ]);
    await editor.loadCatalog("de");
    await editor.loadCatalog("en");

    expect(vi.mocked(fetchCatalog).mock.calls).toEqual([["de"], ["en"]]);
    expect(Object.keys(editor.catalogs)).toEqual(["de", "en"]);
  });

  it("whoever asks while it is on its way waits for it, too", async () => {
    let answer: (catalog: EditorCatalog) => void = () => undefined;
    vi.mocked(fetchCatalog).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const editor = useEditorStore();
    void editor.loadCatalog("de");
    const second = editor.loadCatalog("de").then(() => editor.catalogs.de);
    answer(CATALOG);

    expect(await second).toEqual(CATALOG);
  });

  it("asks again after a failure", async () => {
    vi.mocked(fetchCatalog)
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(CATALOG);
    const editor = useEditorStore();

    await editor.loadCatalog("de");
    expect(editor.catalogs.de).toBeUndefined();
    await editor.loadCatalog("de");

    expect(editor.catalogs.de).toEqual(CATALOG);
  });
});
