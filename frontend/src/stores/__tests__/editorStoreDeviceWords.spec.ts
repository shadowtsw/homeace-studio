import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchDeviceWords } from "@/services/editorService";
import { useEditorStore } from "@/stores/editorStore";
import type { DeviceWords } from "@/types/editor";

vi.mock("@/services/editorService", () => ({
  fetchDeviceWords: vi.fn<() => Promise<DeviceWords>>(),
}));

const LIGHT = { "action_type.turn_on": "{entity_name} einschalten" };
const PHONE = { "action_type.notify": "Eine Benachrichtigung senden" };

describe("editorStore.loadDeviceWords", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchDeviceWords).mockReset();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("asks once per language and integration, also while a load is on its way", async () => {
    vi.mocked(fetchDeviceWords)
      .mockResolvedValueOnce({ light: LIGHT })
      .mockResolvedValueOnce({ mobile_app: PHONE });
    const editor = useEditorStore();

    await Promise.all([
      editor.loadDeviceWords({ language: "de", domains: ["light"] }),
      editor.loadDeviceWords({ language: "de", domains: ["light"] }),
    ]);
    await editor.loadDeviceWords({ language: "de", domains: ["light", "mobile_app"] });
    await editor.loadDeviceWords({ language: "de", domains: [] });

    expect(vi.mocked(fetchDeviceWords).mock.calls).toEqual([
      [{ language: "de", domains: ["light"] }],
      [{ language: "de", domains: ["mobile_app"] }],
    ]);
    expect(editor.deviceWords.de).toEqual({ light: LIGHT, mobile_app: PHONE });
  });

  it("keeps each language apart", async () => {
    vi.mocked(fetchDeviceWords).mockResolvedValue({ light: LIGHT });
    const editor = useEditorStore();

    await editor.loadDeviceWords({ language: "de", domains: ["light"] });
    await editor.loadDeviceWords({ language: "en", domains: ["light"] });

    expect(fetchDeviceWords).toHaveBeenCalledTimes(2);
    expect(Object.keys(editor.deviceWords)).toEqual(["de", "en"]);
  });

  it("asks again after a failed load, and the flow stays usable meanwhile", async () => {
    vi.mocked(fetchDeviceWords)
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ light: LIGHT });
    const editor = useEditorStore();

    await expect(
      editor.loadDeviceWords({ language: "de", domains: ["light"] }),
    ).resolves.toBeUndefined();
    await editor.loadDeviceWords({ language: "de", domains: ["light"] });

    expect(fetchDeviceWords).toHaveBeenCalledTimes(2);
    expect(editor.deviceWords.de).toEqual({ light: LIGHT });
  });
});
