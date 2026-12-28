// @vitest-environment jsdom
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import { EARLIER_NOTE_DELAY_MS } from "@/composables/detailCache/useReconciling";
import de from "@/locales/de";
import { ApiError } from "@/services/api";
import { useDetailCacheStore } from "@/stores/detailCacheStore";
import { useEditorStore } from "@/stores/editorStore";
import type { Flow } from "@/types/editor";

import EntryDetailFooter from "../EntryDetailFooter.vue";

// Nothing of a flow goes to HA from a state of before (docs/features/detail-cache.md)
const ask = vi.hoisted(() => vi.fn<(entityId: string) => Promise<Flow>>());
vi.mock("@/services/editorService", () => ({ fetchFlow: ask }));
vi.mock("@/composables/blueprints/useRunningNote", () => ({
  useRunningNote: () => ({ isRunning: { value: false } }),
}));

const A = "automation.a";
const flowOf = (entityId: string, description = "alt") =>
  ({
    entityId,
    kind: "automation",
    config: { alias: entityId, description },
    entityNames: {},
    isEditable: true,
  }) satisfies Flow;
let wrapper: VueWrapper;
let answer: (flow: Flow) => void;
let refuse: (error: unknown) => void;

/** A with unsaved edits (or none), then another one, then A again: HA's answer is still out. */
async function comeBack({ hasEdits }: { hasEdits: boolean }): Promise<void> {
  const editor = useEditorStore();
  await editor.loadFlow(A);
  if (hasEdits) editor.applyChange({ type: "set", path: ["description"], value: "mein Text" });
  await editor.loadFlow("automation.b");
  ask.mockImplementationOnce(
    () => new Promise((resolve, reject) => ((answer = resolve), (refuse = reject))),
  );
  void editor.loadFlow(A);
  wrapper = mount(EntryDetailFooter, {
    props: { entityId: A, hasFlow: true },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { VersionSaveNote: true },
    },
  });
  await flushPromises();
}

beforeEach(() => {
  vi.useFakeTimers();
  setActivePinia(createPinia());
  ask.mockReset();
  ask.mockImplementation(async (entityId) => flowOf(entityId));
});
afterEach(() => {
  wrapper.unmount();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const save = () => wrapper.get(".btn--primary");

describe("the footer of an entry opened again, HA's answer still out", () => {
  it("unsaved edits: saving is locked with its reason, HA has the same → it works (U56)", async () => {
    await comeBack({ hasEdits: true });
    expect(save().attributes("title")).toBe(de.save.earlier.blocked);
    await save().trigger("click");
    expect(wrapper.emitted("saveFlow")).toBeUndefined();
    expect(wrapper.text()).toContain(de.save.earlier.blocked);

    answer(flowOf(A));
    await flushPromises();
    expect(save().attributes("title")).toBeUndefined();
    await save().trigger("click");
    expect(wrapper.emitted("saveFlow")).toHaveLength(1);
  });

  it("locked too while nothing says that it is old: a change may not have been heard (U64)", async () => {
    useDetailCacheStore().setHeard(true);
    await comeBack({ hasEdits: true });

    expect(useDetailCacheStore().waitingFor("flow", A)?.isStale).toBe(false);
    expect(save().attributes("title")).toBe(de.save.earlier.blocked);
    vi.advanceTimersByTime(EARLIER_NOTE_DELAY_MS);
    await flushPromises();
    expect(wrapper.text()).not.toContain(de.save.earlier.checking);
  });

  it("changed in HA meanwhile: the footer says it in the moment saving works again", async () => {
    await comeBack({ hasEdits: true });
    vi.advanceTimersByTime(EARLIER_NOTE_DELAY_MS);
    await flushPromises();
    expect(wrapper.text()).toContain(de.save.earlier.checking);

    answer(flowOf(A, "in HA geändert"));
    await flushPromises();
    expect(save().attributes("title")).toBeUndefined();
    expect(wrapper.text()).toContain(de.save.remoteChanged);
  });

  it("HA away: locked until it answers, and it says so (U58)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await comeBack({ hasEdits: true });
    refuse(new ApiError("HA_UNREACHABLE", 503));
    await flushPromises();

    expect(save().attributes("title")).toBe(de.save.earlier.blockedAway);
    expect(wrapper.text()).toContain(de.save.earlier.away);
  });

  it("no edits: only the quiet line", async () => {
    await comeBack({ hasEdits: false });
    vi.advanceTimersByTime(EARLIER_NOTE_DELAY_MS);
    await flushPromises();

    expect(wrapper.find(".save-footer").exists()).toBe(false);
    expect(wrapper.get("[data-earlier]").text()).toBe(de.save.earlier.checking);
  });
});
