import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { checkBlueprintText, type ImportPreview } from "@/services/blueprintsService";
import { useBlueprintImportStore } from "@/stores/blueprintImportStore";
import { fetchBlueprintText, type FetchResult } from "@/utils/blueprints/fetchBlueprint";

vi.mock("@/services/blueprintsService", () => ({
  checkBlueprintText: vi.fn<() => Promise<ImportPreview>>(),
  importBlueprint: vi.fn<() => Promise<null>>(),
}));
vi.mock("@/utils/blueprints/fetchBlueprint", async (original) => {
  const actual = await original<typeof import("@/utils/blueprints/fetchBlueprint")>();

  return {
    ...actual,
    fetchBlueprintText: vi.fn<() => Promise<FetchResult>>(),
  };
});

const LINK = "https://example.com/old.yaml";

function refusedPreview(code: string): ImportPreview {
  return { isOk: false, problems: [{ code, path: "" }] } as ImportPreview;
}

describe("blueprintImportStore", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(checkBlueprintText).mockImplementation(async (text) =>
      refusedPreview(text.startsWith("old") ? "fromOld" : "fromNew"),
    );
  });

  it("lets a link still loading not fill the page with the old input", async () => {
    const importer = useBlueprintImportStore();
    let finishLink!: (result: FetchResult) => void;
    vi.mocked(fetchBlueprintText).mockReturnValueOnce(
      new Promise((resolve) => (finishLink = resolve)),
    );

    importer.open();
    importer.input = LINK;
    const loading = importer.checkInput();
    // Back, and a pasted text instead
    importer.restart();
    importer.input = "new text";
    await importer.checkInput();
    finishLink({ isOk: true, text: "old text", sourceUrl: LINK });
    await loading;

    expect(importer.preview).toEqual(refusedPreview("fromNew"));
    expect(importer.sourceUrl).toBeNull();
    expect(checkBlueprintText).not.toHaveBeenCalledWith("old text");
  });

  it("leaves a closed page closed when a late result comes", async () => {
    const importer = useBlueprintImportStore();
    let finishLink!: (result: FetchResult) => void;
    vi.mocked(fetchBlueprintText).mockReturnValueOnce(
      new Promise((resolve) => (finishLink = resolve)),
    );

    importer.open();
    importer.input = LINK;
    const loading = importer.checkInput();
    importer.close();
    finishLink({ isOk: true, text: "old text", sourceUrl: LINK });
    await loading;

    expect(importer.stage).toBe("start");
    expect(importer.preview).toBeNull();
  });

  it("shows the result of the newest check", async () => {
    const importer = useBlueprintImportStore();
    vi.mocked(fetchBlueprintText).mockResolvedValueOnce({
      isOk: true,
      text: "new text",
      sourceUrl: LINK,
    });

    importer.open();
    importer.input = LINK;
    await importer.checkInput();

    expect(importer.stage).toBe("refused");
    expect(importer.preview).toEqual(refusedPreview("fromNew"));
  });
});

describe("blueprintImportStore: the input box", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("takes what is typed through setInput and keeps it for a retry", () => {
    const importer = useBlueprintImportStore();

    importer.setInput(LINK);
    expect(importer.input).toBe(LINK);

    importer.restart();
    expect(importer.input).toBe(LINK);
  });
});
