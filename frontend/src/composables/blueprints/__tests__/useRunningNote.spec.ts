// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";

import { fetchRunning } from "@/services/blueprintsService";

import { useRunningNote } from "../useRunningNote";

vi.mock("@/services/blueprintsService", () => ({
  fetchRunning: vi.fn<(ids: string[]) => Promise<string[]>>(),
}));

function setup(isWanted: boolean) {
  let note!: ReturnType<typeof useRunningNote>;
  const Host = defineComponent({
    setup() {
      note = useRunningNote({ entityId: () => "automation.licht", isWanted: () => isWanted });
      return () => null;
    },
  });
  const wrapper = mount(Host);
  return { note, wrapper };
}

afterEach(() => vi.mocked(fetchRunning).mockReset());

describe("useRunningNote", () => {
  it("asks HA right away while there is something to save", async () => {
    vi.mocked(fetchRunning).mockResolvedValue(["automation.licht"]);
    const { note, wrapper } = setup(true);
    await flushPromises();
    expect(fetchRunning).toHaveBeenCalledWith(["automation.licht"]);
    expect(note.isRunning.value).toBe(true);
    wrapper.unmount();
  });

  it("does not ask with nothing to save", async () => {
    const { note, wrapper } = setup(false);
    await flushPromises();
    expect(fetchRunning).not.toHaveBeenCalled();
    expect(note.isRunning.value).toBe(false);
    wrapper.unmount();
  });

  it("says nothing runs when the question fails", async () => {
    vi.mocked(fetchRunning).mockRejectedValue(new Error("offline"));
    const { note, wrapper } = setup(true);
    await flushPromises();
    expect(note.isRunning.value).toBe(false);
    wrapper.unmount();
  });
});
