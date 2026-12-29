// @vitest-environment jsdom
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import { EARLIER_NOTE_DELAY_MS } from "@/composables/detailCache/useReconciling";
import de from "@/locales/de";
import { BUSY_KEY, useBusyStore } from "@/stores/busyStore";
import type { Entry, EntryChanges, EntryDetails } from "@/types/entry";

import EntryVisibilityForm from "../EntryVisibilityForm.vue";

const ask = vi.hoisted(() => vi.fn<(entityId: string) => Promise<EntryDetails>>());
vi.mock("@/services/entriesService", () => ({ fetchEntryDetails: ask }));

const HALL = "script.hall";
const entryOf = (entityId: string, registryId?: string): Entry =>
  ({ entityId, registryId, kind: "script", isDisabled: false, isHidden: false }) as Entry;

let wrapper: VueWrapper;
/** What the page does with "save": HA's answer to it comes when the test says so. */
let endSave: () => void;
const sent = vi.fn<(changes: EntryChanges) => void>();
function onSave(changes: EntryChanges): void {
  sent(changes);
  void useBusyStore().track(
    BUSY_KEY.save(HALL),
    () => new Promise<void>((resolve) => (endSave = resolve)),
  );
}

/** A question to HA that is answered when the test says so. */
function later() {
  let answer!: (...aliases: string[]) => Promise<void>;
  ask.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        answer = async (...aliases) => {
          resolve({ aliases });
          await flushPromises();
        };
      }),
  );
  return (...aliases: string[]) => answer(...aliases);
}

async function show(...aliases: string[]): Promise<void> {
  if (aliases.length > 0) ask.mockResolvedValueOnce({ aliases });
  wrapper = mount(EntryVisibilityForm, {
    props: { entry: entryOf(HALL), isBusy: false, onSave } as never,
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  await flushPromises();
}
/** Any change in HA brings a new list of entries, and the aliases are read again. */
async function hearNews(entry = entryOf(HALL)): Promise<void> {
  await wrapper.setProps({ entry } as never);
  await flushPromises();
}
async function add(alias: string): Promise<void> {
  await wrapper.get("input[maxlength='100']").setValue(alias);
  await wrapper.get("form").trigger("submit");
}
const listed = (): string[] =>
  wrapper.findAll(".visibility-aliases__alias").map((alias) => alias.text());
const reason = (): string => wrapper.get("[data-blocked-reason]").text();

/** The aliases go to HA as a whole list: one that is not HA's of now deletes there what it lacks. */
describe("EntryVisibilityForm: the aliases", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setActivePinia(createPinia());
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    ask.mockReset();
    sent.mockReset();
  });
  afterEach(() => {
    wrapper.unmount();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("read again without an answer: the known ones stay, and changing them waits with a reason", async () => {
    await show("Flurlicht", "Dielenlicht");
    // Maybe one was added in HA: nobody here knows
    ask.mockRejectedValueOnce(new Error("timeout"));
    await hearNews();
    expect(listed()).toEqual(["Flurlicht", "Dielenlicht"]);

    await add("Neu");
    expect(reason()).toBe(de.save.earlier.blockedAway);
    await wrapper.get(".visibility-aliases__alias button").trigger("click");
    expect(sent).not.toHaveBeenCalled();
    // What was typed is not lost
    expect(wrapper.get<HTMLInputElement>("input[maxlength='100']").element.value).toBe("Neu");

    ask.mockResolvedValueOnce({ aliases: ["Flurlicht", "Dielenlicht", "Aus HA"] });
    await hearNews();
    await add("Neu");
    expect(sent.mock.calls).toEqual([[{ aliases: ["Flurlicht", "Dielenlicht", "Aus HA", "Neu"] }]]);
  });

  it("while HA takes long to answer, changing them waits, too", async () => {
    await show("Eins");
    const answer = later();
    await hearNews();
    vi.advanceTimersByTime(EARLIER_NOTE_DELAY_MS);
    await add("Neu");
    expect(sent).not.toHaveBeenCalled();
    expect(reason()).toBe(de.save.earlier.blocked);

    await answer("Eins", "Aus HA");
    await add("Neu");
    expect(sent.mock.calls).toEqual([[{ aliases: ["Eins", "Aus HA", "Neu"] }]]);
  });

  it("an answer from before the own save never brings the old list back", async () => {
    await show("Eins");
    const oldAnswer = later();
    await hearNews();
    await add("Zwei");
    await oldAnswer("Eins");
    expect(listed()).toEqual(["Eins", "Zwei"]);

    // Read again after the save, without an answer: nothing is built on a list nobody confirmed
    ask.mockRejectedValueOnce(new Error("timeout"));
    endSave();
    await flushPromises();
    await add("Drei");
    expect(sent.mock.calls).toEqual([[{ aliases: ["Eins", "Zwei"] }]]);

    ask.mockResolvedValueOnce({ aliases: ["Eins", "Zwei"] });
    await hearNews();
    await add("Drei");
    expect(sent).toHaveBeenLastCalledWith({ aliases: ["Eins", "Zwei", "Drei"] });
  });

  it("nor does one that arrives only after the save", async () => {
    await show("Eins");
    const oldAnswer = later();
    await hearNews();
    await add("Zwei");
    const newAnswer = later();
    endSave();
    await flushPromises();
    await oldAnswer("Eins");
    expect(listed()).toEqual(["Eins", "Zwei"]);
    await add("Drei");
    expect(sent).toHaveBeenCalledTimes(1);

    await newAnswer("Eins", "Zwei");
    await add("Drei");
    expect(sent).toHaveBeenLastCalledWith({ aliases: ["Eins", "Zwei", "Drei"] });
  });

  it("HA refuses one: it does not stay, though nothing changed in HA, and a removed one is back", async () => {
    await show("Eins", "Zwei");
    await add("Abgelehnt");
    expect(listed()).toEqual(["Eins", "Zwei", "Abgelehnt"]);
    ask.mockResolvedValueOnce({ aliases: ["Eins", "Zwei"] });
    endSave();
    await flushPromises();
    expect(listed()).toEqual(["Eins", "Zwei"]);

    await wrapper.get(".visibility-aliases__alias button").trigger("click");
    expect(listed()).toEqual(["Zwei"]);
    ask.mockResolvedValueOnce({ aliases: ["Eins", "Zwei"] });
    endSave();
    await flushPromises();
    expect(listed()).toEqual(["Eins", "Zwei"]);
  });

  it("offers nothing to add while none are known", async () => {
    ask.mockRejectedValue(new Error("timeout"));
    await show();

    expect(wrapper.text()).toContain(de.visibility.loading);
    expect(wrapper.find("form").exists()).toBe(false);
  });

  it("does not show the aliases of the entry before", async () => {
    await show("Flurlicht");
    ask.mockRejectedValueOnce(new Error("timeout"));
    await hearNews(entryOf("script.bath"));

    expect(wrapper.text()).not.toContain("Flurlicht");
    expect(wrapper.find("form").exists()).toBe(false);
  });

  it("nor an answer about it that comes late, also when it was open twice", async () => {
    await show("Eins");
    const oldAnswer = later();
    await hearNews();
    ask.mockResolvedValueOnce({ aliases: ["Bad"] });
    await hearNews(entryOf("script.bath"));
    ask.mockResolvedValueOnce({ aliases: ["Eins", "Zwei"] });
    await hearNews();
    await oldAnswer("Eins");

    expect(listed()).toEqual(["Eins", "Zwei"]);
  });

  it("nor of another one that had the same entity ID", async () => {
    ask.mockResolvedValueOnce({ aliases: ["Eins"] });
    await show();
    await hearNews(entryOf(HALL, "one"));
    const oldAnswer = later();
    await hearNews(entryOf(HALL, "one"));
    const newAnswer = later();
    await hearNews(entryOf(HALL, "two"));
    await oldAnswer("Eins");
    expect(listed()).toEqual([]);

    await newAnswer("Zwei");
    expect(listed()).toEqual(["Zwei"]);
  });
});
