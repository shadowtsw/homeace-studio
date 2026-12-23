import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/services/api";
import { fetchFlow } from "@/services/editorService";
import { useEditorStore } from "@/stores/editorStore";
import type { Flow } from "@/types/editor";

vi.mock("@/services/editorService", () => ({
  fetchFlow: vi.fn<() => Promise<Flow>>(),
}));

const FLOW = {
  entityId: "automation.licht",
  kind: "automation",
  config: { alias: "Licht" },
  isEditable: true,
} as unknown as Flow;
const GONE = new ApiError("FLOW_GONE", 404, { params: { entityId: "automation.licht" } });

/** A flow HA no longer has: deleted, or not found for a moment while HA reloads its automations. */
describe("editorStore and a flow HA does not find", () => {
  let logged: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchFlow).mockReset();
    logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("opening it says it is gone, not that loading failed", async () => {
    vi.mocked(fetchFlow).mockRejectedValueOnce(GONE);
    const editor = useEditorStore();

    await editor.loadFlow("automation.licht");

    expect(editor.isFlowGone).toBe(true);
    expect(editor.hasFlowError).toBe(false);
    expect(editor.flow).toBeNull();
    expect(logged).not.toHaveBeenCalled();
  });

  // Fund 116: an automation from a package that is disabled in HA is not gone
  it("opening one HomeAce cannot read says what is, not that it is gone", async () => {
    vi.mocked(fetchFlow).mockRejectedValueOnce(new ApiError("FLOW_DISABLED_ELSEWHERE", 404));
    const editor = useEditorStore();

    await editor.loadFlow("automation.licht");

    expect(editor.isFlowDisabledElsewhere).toBe(true);
    expect(editor.isFlowGone).toBe(false);
    expect(editor.hasFlowError).toBe(false);
    expect(logged).not.toHaveBeenCalled();

    vi.mocked(fetchFlow).mockResolvedValueOnce(FLOW);
    await editor.loadFlow("automation.licht");
    expect(editor.isFlowDisabledElsewhere).toBe(false);
  });

  it("reloading it in the background says nothing; the list shows that it went", async () => {
    vi.mocked(fetchFlow).mockResolvedValueOnce(FLOW).mockRejectedValueOnce(GONE);
    const editor = useEditorStore();
    await editor.loadFlow("automation.licht");

    await editor.refreshFlow();

    expect(editor.flow?.entityId).toBe("automation.licht");
    expect(logged).not.toHaveBeenCalled();
  });

  it("still reports every other failure", async () => {
    vi.mocked(fetchFlow)
      .mockRejectedValueOnce(new ApiError("INTERNAL_ERROR", 500))
      .mockResolvedValueOnce(FLOW)
      .mockRejectedValueOnce(new ApiError("INTERNAL_ERROR", 500));
    const editor = useEditorStore();

    await editor.loadFlow("automation.licht");
    expect(editor.hasFlowError).toBe(true);
    expect(editor.flowError).toMatchObject({ messageId: "INTERNAL_ERROR" });
    expect(editor.isFlowGone).toBe(false);

    await editor.loadFlow("automation.licht");
    expect(editor.flowError).toBeNull();
    await editor.refreshFlow();
    expect(logged).toHaveBeenCalledTimes(2);
  });

  it("forgets it when another flow opens or the flow is closed", async () => {
    vi.mocked(fetchFlow).mockRejectedValueOnce(GONE).mockResolvedValueOnce(FLOW);
    const editor = useEditorStore();

    await editor.loadFlow("automation.weg");
    await editor.loadFlow("automation.licht");
    expect(editor.isFlowGone).toBe(false);

    vi.mocked(fetchFlow).mockRejectedValueOnce(GONE);
    await editor.loadFlow("automation.weg");
    editor.clearFlow();
    expect(editor.isFlowGone).toBe(false);
  });
});
