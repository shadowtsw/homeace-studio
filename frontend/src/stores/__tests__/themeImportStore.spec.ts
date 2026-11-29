import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { STANDARD_COLORS } from "@/core/themes/themeFormat";
import { IMPORT_STAGE, useThemeImportStore } from "@/stores/themeImportStore";
import { runThemeGateOnFile, type GateResult } from "@/utils/themes/themeGate";

// The window moves through the browser history; here only the import itself is under test
vi.mock("@/stores/settingsWindowStore", () => ({
  useSettingsWindowStore: () => ({ openSubPage: () => Promise.resolve(), back: () => undefined }),
}));
vi.mock("@/utils/themes/themeGate", () => ({
  runThemeGate: vi.fn<() => Promise<GateResult>>(),
  runThemeGateOnFile: vi.fn<() => Promise<GateResult>>(),
}));

const PASSED: GateResult = {
  isValid: true,
  theme: {
    name: "Abendrot",
    author: "",
    light: STANDARD_COLORS.light,
    dark: STANDARD_COLORS.dark,
    isStrong: false,
    fineTokens: { light: {}, dark: {} },
  },
  report: [],
};

describe("themeImportStore", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("lets a file still in the check not fill the page the user went on to (review B1-04)", async () => {
    const importer = useThemeImportStore();
    let finishFile!: (result: GateResult) => void;
    vi.mocked(runThemeGateOnFile).mockReturnValueOnce(
      new Promise((resolve) => (finishFile = resolve)),
    );

    const checking = importer.checkFile(new Blob(["{}"]));
    await importer.startPaste();
    finishFile(PASSED);
    await checking;

    expect(importer.stage).toBe(IMPORT_STAGE.paste);
    expect(importer.result).toBeNull();
  });

  it("shows the result of the newest check", async () => {
    const importer = useThemeImportStore();
    vi.mocked(runThemeGateOnFile).mockResolvedValueOnce(PASSED);

    await importer.checkFile(new Blob(["{}"]));

    expect(importer.stage).toBe(IMPORT_STAGE.result);
    expect(importer.result).toEqual(PASSED);
  });
});
