// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, ref, type Ref } from "vue";

import { renderTemplate } from "@/services/templatesService";

import { useFormulaResult, type FormulaResult } from "../useFormulaResult";

vi.mock("@/services/templatesService", () => ({ renderTemplate: vi.fn<typeof renderTemplate>() }));

function setup(start: string) {
  const text = ref(start);
  let result!: Ref<FormulaResult>;
  const wrapper = mount(
    defineComponent({
      setup() {
        result = useFormulaResult(text).result;
        return () => h("div");
      },
    }),
  );
  return { text, result: () => result.value, wrapper };
}

describe("useFormulaResult (0.17 #7)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.mocked(renderTemplate).mockReset();
  });

  it("asks HA only after a pause in typing, once, with the newest text", async () => {
    vi.mocked(renderTemplate).mockResolvedValue({ result: 3, entities: [], watchesAll: false });
    const { text, result } = setup("{{ 1 }}");
    expect(result().state).toBe("computing");

    await vi.advanceTimersByTimeAsync(200);
    text.value = "{{ 1 + 2 }}";
    await vi.advanceTimersByTimeAsync(200);
    expect(renderTemplate).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();
    expect(renderTemplate).toHaveBeenCalledTimes(1);
    expect(renderTemplate).toHaveBeenCalledWith("{{ 1 + 2 }}");
    expect(result()).toEqual({ state: "done", result: 3, entities: [], watchesAll: false });
  });

  it("drops a late answer to an older text", async () => {
    let answerOld!: (value: unknown) => void;
    vi.mocked(renderTemplate)
      .mockImplementationOnce(() => new Promise((resolve) => (answerOld = resolve as never)))
      .mockResolvedValueOnce({ result: "neu", entities: [], watchesAll: false });
    const { text, result } = setup("{{ 'alt' }}");

    await vi.advanceTimersByTimeAsync(500);
    text.value = "{{ 'neu' }}";
    await vi.advanceTimersByTimeAsync(500);
    await flushPromises();
    answerOld({ result: "alt", entities: [], watchesAll: false });
    await flushPromises();

    expect(result()).toMatchObject({ state: "done", result: "neu" });
  });

  it("shows HA's error, ignores a superseded answer and says when HA is not there", async () => {
    vi.mocked(renderTemplate).mockResolvedValueOnce({ error: "unknown filter" });
    const { text, result } = setup("{{ 1 | nix }}");
    await vi.advanceTimersByTimeAsync(500);
    await flushPromises();
    expect(result()).toEqual({ state: "error", message: "unknown filter" });

    vi.mocked(renderTemplate).mockResolvedValueOnce({ superseded: true });
    text.value = "{{ 2 }}";
    await vi.advanceTimersByTimeAsync(500);
    await flushPromises();
    expect(result().state).toBe("computing");

    vi.mocked(renderTemplate).mockRejectedValueOnce(new Error("offline"));
    text.value = "{{ 3 }}";
    await vi.advanceTimersByTimeAsync(500);
    await flushPromises();
    expect(result().state).toBe("notNow");
  });

  it("never asks for an empty or too long formula, nor after the window closed", async () => {
    const { text, result, wrapper } = setup("   ");
    expect(result().state).toBe("empty");

    text.value = "x".repeat(10_001);
    await vi.advanceTimersByTimeAsync(500);
    expect(result().state).toBe("tooLong");

    text.value = "{{ 1 }}";
    wrapper.unmount();
    await vi.advanceTimersByTimeAsync(500);
    expect(renderTemplate).not.toHaveBeenCalled();
  });

  it("shows an answer without entities as nothing watched, never as a broken page", async () => {
    // The backend always sends both; an older or partial answer must still show
    vi.mocked(renderTemplate).mockResolvedValue({ result: 5 } as never);
    const { result } = setup("{{ 5 }}");

    await vi.advanceTimersByTimeAsync(500);
    await flushPromises();
    expect(result()).toEqual({ state: "done", result: 5, entities: [], watchesAll: false });
  });
});
