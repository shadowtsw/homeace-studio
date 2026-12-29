// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import type { HelperValue } from "@/core/helpers/helperValue";
import de from "@/locales/de";
import { useDependenciesStore } from "@/stores/dependenciesStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";

import { PATTERN_TIME_LIMIT_MS } from "@/utils/helpers/textPatternGate";

import HelperValueView from "../HelperValueView.vue";

const api = vi.hoisted(() => ({
  fetch: vi.fn<(entityId: string) => Promise<unknown>>(),
  set: vi.fn<(options: unknown) => Promise<unknown>>(),
}));
vi.mock("@/services/helperValuesService", () => ({
  fetchHelperValue: api.fetch,
  setHelperValue: api.set,
}));

const number = (now: number): HelperValue => ({
  kind: "input_number",
  isAvailable: true,
  now,
  min: 0,
  max: 100,
  step: 1,
  unit: null,
  initial: null,
});
const secret: HelperValue = {
  kind: "input_text",
  isAvailable: true,
  now: "geheim-alt",
  min: 0,
  max: 40,
  pattern: null,
  isSecret: true,
};
const counter: HelperValue = {
  kind: "counter",
  isAvailable: true,
  now: 3,
  initial: 0,
  step: 1,
  min: 0,
  max: 3,
};

/** A pattern worker that is silent until it is given an answer. */
function fakeWorker() {
  let reply: boolean | undefined;
  /** Started and not ended. */
  const alive = new Set<object>();
  class Fake {
    onmessage: ((event: { data: unknown }) => void) | null = null;
    onerror = null;
    constructor() {
      alive.add(this);
      queueMicrotask(() => this.onmessage?.({ data: "ready" }));
    }
    postMessage(): void {
      if (reply !== undefined) queueMicrotask(() => this.onmessage?.({ data: reply }));
    }
    terminate(): void {
      alive.delete(this);
    }
  }
  return {
    Worker: Fake,
    answer: (next: boolean) => (reply = next),
    alive: () => alive.size,
  };
}

const entry = (entityId: string, extra: Partial<Entry> = {}): Entry =>
  ({ entityId, name: `Name ${entityId}`, kind: "helper", state: "1", ...extra }) as Entry;

/** HA's answers by entity ID. */
let values: Record<string, HelperValue>;

async function open(shown: Entry) {
  const wrapper = mount(HelperValueView, {
    props: { entry: shown },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  await flushPromises();
  return wrapper;
}

type View = Awaited<ReturnType<typeof open>>;

const field = (view: View) => view.get<HTMLInputElement>('[data-helper-input="value"]');
const button = (view: View, command: string) => view.get(`[data-helper-command="${command}"]`);
const now = (view: View) => view.get("[data-helper-now]").text();
const toastTexts = () => useToastStore().toasts.map((toast) => toast.text);

beforeEach(() => {
  setActivePinia(createPinia());
  values = {
    "input_number.a": number(10),
    "input_number.b": number(50),
    "input_text.secret": secret,
    "counter.c": counter,
  };
  api.fetch.mockReset().mockImplementation(async (entityId) => values[entityId]);
  api.set.mockReset();
  vi.spyOn(useEntriesStore(), "refresh").mockResolvedValue();
});

describe("HelperValueView", () => {
  it("follows HA until something is typed, and keeps what was typed", async () => {
    const view = await open(entry("input_number.a"));
    values["input_number.a"] = number(12);
    await view.setProps({ entry: entry("input_number.a", { state: "12" }) });
    await flushPromises();
    expect(field(view).element.value).toBe("12");

    await field(view).setValue("33");
    values["input_number.a"] = number(14);
    await view.setProps({ entry: entry("input_number.a", { state: "14" }) });
    await flushPromises();
    expect(now(view)).toBe("14");
    expect(field(view).element.value).toBe("33");
  });

  it("sets with Enter and follows HA again afterwards", async () => {
    api.set.mockImplementation(async () => (values["input_number.a"] = number(33)));
    const view = await open(entry("input_number.a"));
    await field(view).setValue("33");
    await button(view, "set").trigger("click");
    await flushPromises();

    expect(api.set).toHaveBeenCalledWith(
      expect.objectContaining({ entityId: "input_number.a", command: "set", value: 33 }),
    );
    expect(toastTexts()).toEqual(["„Name input_number.a“ ist jetzt 33."]);
    expect(useEntriesStore().refresh).toHaveBeenCalledWith({ switched: ["input_number.a"] });
  });

  it("sends nothing while the value is the same or wrong, and says why", async () => {
    const view = await open(entry("input_number.a"));
    await button(view, "set").trigger("click");
    expect(view.text()).toContain(de.helperValue.same);
    await field(view).setValue("200");
    await button(view, "set").trigger("click");
    expect(view.text()).toContain("Höchstens 100.");
    expect(api.set).not.toHaveBeenCalled();
  });

  it("does not put an answer onto the helper opened meanwhile", async () => {
    let answer: (value: HelperValue) => void = () => undefined;
    api.set.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const view = await open(entry("input_number.a"));
    await field(view).setValue("33");
    await button(view, "set").trigger("click");

    await view.setProps({ entry: entry("input_number.b") });
    await flushPromises();
    await field(view).setValue("33");
    values["input_number.a"] = number(33);
    answer(number(33));
    await flushPromises();

    expect(now(view)).toBe("50");
    expect(field(view).element.value).toBe("33");
    expect(toastTexts()).toEqual(["„Name input_number.a“ ist jetzt 33."]);
  });

  it("reads again before the buttons are free after a failed command", async () => {
    let read: (value: HelperValue) => void = () => undefined;
    api.set.mockRejectedValue(new Error("network"));
    const view = await open(entry("counter.c"));
    api.fetch.mockImplementation(() => new Promise((resolve) => (read = resolve)));
    await button(view, "decrement").trigger("click");
    await flushPromises();
    expect(button(view, "decrement").attributes("disabled")).toBeDefined();

    read({ ...counter, now: 2 });
    await flushPromises();
    expect(button(view, "decrement").attributes("disabled")).toBeUndefined();
    expect(now(view)).toBe("2");
    expect(useToastStore().toasts[0]?.tone).toBe("error");
  });

  it("greys out + at the maximum and says so before the click", async () => {
    const view = await open(entry("counter.c"));
    expect(button(view, "increment").attributes("aria-disabled")).toBe("true");
    expect(view.text()).toContain("Höchstwert 3 erreicht");
    await button(view, "increment").trigger("click");
    expect(api.set).not.toHaveBeenCalled();
  });

  it("never shows a hidden text in the page, the toast or a log", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    api.set.mockImplementation(async () => ({ ...secret, now: "geheim-neu" }));
    const view = await open(entry("input_text.secret"));
    expect(view.text()).not.toContain("geheim-alt");
    expect(field(view).element.type).toBe("password");

    await field(view).setValue("geheim-neu");
    await button(view, "set").trigger("click");
    await flushPromises();

    expect(toastTexts()).toEqual(["Neuer Wert für „Name input_text.secret“ gesetzt."]);
    expect(view.text()).not.toContain("geheim");
    expect(logged).not.toHaveBeenCalled();
    logged.mockRestore();
  });

  it("sends a text only after the worker took it, and nothing when it hangs", async () => {
    const worker = fakeWorker();
    vi.stubGlobal("Worker", worker.Worker);
    values["input_text.p"] = { ...secret, now: "alt", pattern: "[a-z]+", isSecret: false };
    const view = await open(entry("input_text.p"));
    vi.useFakeTimers();

    await field(view).setValue("neu");
    // Not answered yet: a click or Enter sends nothing
    await button(view, "set").trigger("click");
    expect(api.set).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(PATTERN_TIME_LIMIT_MS);
    expect(view.text()).toContain(de.helperValue.problems.patternSlow);
    expect(button(view, "set").attributes("aria-disabled")).toBe("true");
    // The hung worker is gone
    expect(worker.alive()).toBe(0);

    worker.answer(true);
    api.set.mockResolvedValue({ ...values["input_text.p"], now: "neuer" });
    await field(view).setValue("neuer");
    await vi.advanceTimersByTimeAsync(0);
    await button(view, "set").trigger("click");
    expect(api.set).toHaveBeenCalledWith(expect.objectContaining({ value: "neuer" }));
    view.unmount();
    expect(worker.alive()).toBe(0);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("sends nothing with a pattern when no worker can start, and says why", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    values["input_text.p"] = { ...secret, now: "alt", pattern: "[a-z]+", isSecret: false };
    const view = await open(entry("input_text.p"));
    await field(view).setValue("neu");
    await flushPromises();
    await button(view, "set").trigger("click");
    expect(view.text()).toContain(de.helperValue.problems.patternSlow);
    expect(api.set).not.toHaveBeenCalled();
    vi.mocked(console.error).mockRestore();
  });

  it("gives a number field HA's limits", async () => {
    const view = await open(entry("input_number.a"));
    expect([field(view).element.min, field(view).element.max]).toEqual(["0", "100"]);
  });

  it("names the switched-on automations that react", async () => {
    useEntriesStore().entries = [
      entry("automation.on", { kind: "automation", state: "on" }),
      entry("automation.off", { kind: "automation", state: "off" }),
    ];
    useDependenciesStore().current = {
      entityId: "input_number.a",
      uses: [],
      usedBy: [
        { entityId: "automation.off", name: "Aus", roles: ["trigger"] },
        { entityId: "automation.on", name: "An", roles: ["trigger"] },
      ],
    };
    const view = await open(entry("input_number.a"));
    expect(view.text()).toContain("Darauf reagiert „An“.");
  });

  it("asks nothing of HA's value for a disabled helper", async () => {
    const view = await open(entry("input_number.a", { isDisabled: true }));
    expect(view.text()).toContain(de.helperValue.disabled);
    expect(view.find("form").exists()).toBe(false);
  });
});
