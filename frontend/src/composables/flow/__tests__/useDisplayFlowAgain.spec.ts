import { flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computed, effectScope } from "vue";

import { ApiError } from "@/services/api";
import { fetchCatalog, fetchDeviceWords, fetchFlow } from "@/services/editorService";
import { useEditorStore } from "@/stores/editorStore";
import { useEntriesStore } from "@/stores/entriesStore";
import type { EditorCatalog, Flow } from "@/types/editor";
import type { Entry } from "@/types/entry";

import { useDisplayFlow } from "../useDisplayFlow";

vi.mock("@/services/editorService", () => ({
  fetchFlow: vi.fn<() => Promise<Flow>>(),
  fetchCatalog: vi.fn<() => Promise<EditorCatalog>>(),
  fetchDeviceWords: vi.fn<() => Promise<object>>(),
  fetchEntities: vi.fn<() => Promise<unknown[]>>(async () => []),
}));
vi.mock("vue-i18n", async (original) => ({
  ...(await original<typeof import("vue-i18n")>()),
  useI18n: () => ({ t: (key: string) => key, te: () => false, locale: { value: "de" } }),
}));

const ID = "automation.lamp";
const ENTRY = { entityId: ID, kind: "automation", name: "Lamp" } as Entry;
const FLOW = { entityId: ID, kind: "automation", config: { alias: "Lamp" }, isEditable: true };
const AWAY = new ApiError("HA_UNREACHABLE", 503);

/** The page after F5 while HA starts: the list is there, the flow is not yet. */
async function openWith(error: ApiError) {
  vi.mocked(fetchFlow).mockRejectedValue(error);
  effectScope().run(() => useDisplayFlow({ entry: computed(() => ENTRY) }));
  await flushPromises();
  return useEditorStore();
}
async function freshList(): Promise<void> {
  useEntriesStore().entries = [ENTRY];
  await flushPromises();
}

describe("useDisplayFlow after a reload while HA was starting (finding 130)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(fetchFlow).mockReset();
    vi.mocked(fetchCatalog)
      .mockReset()
      .mockResolvedValue({} as EditorCatalog);
    vi.mocked(fetchDeviceWords).mockReset().mockResolvedValue({});
  });

  it.each([AWAY, new ApiError("FLOW_GONE", 404)])(
    "the flow comes by itself with the next list ($messageId)",
    async (error) => {
      const editor = await openWith(error);
      expect([editor.hasFlowError, editor.isFlowGone]).toContain(true);

      vi.mocked(fetchFlow).mockResolvedValue(FLOW as unknown as Flow);
      await freshList();

      expect(editor.flow?.entityId).toBe(ID);
      expect([editor.hasFlowError, editor.isFlowGone, editor.isFlowLoading]).toEqual([
        false,
        false,
        false,
      ]);
    },
  );

  // The status the backend sends for both (api-exception.filter.ts), the same as for "HA is away"
  it.each(["HA_ANSWER_TOO_LARGE", "HA_ANSWER_TOO_LARGE_GENERAL"])(
    "a flow HA cannot give is not asked for again and again (%s)",
    async (messageId) => {
      const editor = await openWith(new ApiError(messageId, 502));
      const asked = vi.mocked(fetchFlow).mock.calls.length;
      await freshList();
      await freshList();

      expect(fetchFlow).toHaveBeenCalledTimes(asked);
      expect(editor.hasFlowError).toBe(true);
    },
  );

  it("the names of the blocks come later, too", async () => {
    vi.mocked(fetchCatalog).mockReset().mockRejectedValueOnce(AWAY);
    vi.mocked(fetchCatalog).mockResolvedValue({ blocks: [] } as unknown as EditorCatalog);
    const editor = await openWith(AWAY);
    expect(editor.catalogs).toEqual({});

    await freshList();
    expect(Object.keys(editor.catalogs)).toHaveLength(1);
  });
});
