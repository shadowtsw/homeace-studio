// @vitest-environment jsdom
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, ref } from "vue";

import { useLiveUpdates } from "@/composables/useLiveUpdates";
import { ENTRY_ACTION } from "@/constants/entries";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useCheckupStore } from "@/stores/checkupStore";
import { useDependenciesStore } from "@/stores/dependenciesStore";
import { useDetailCacheStore } from "@/stores/detailCacheStore";
import { useEditorStore } from "@/stores/editorStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import { useEntryAliasesStore } from "@/stores/entryAliasesStore";
import { useStudioStore } from "@/stores/studioStore";
import { useTracesStore } from "@/stores/tracesStore";
import { useVersionsStore } from "@/stores/versionsStore";

import { useStudioLoading } from "../useStudioLoading";

// What the page asks HomeAce for, message by message: the whole way from the stream to the requests
const stream = ref<string | null>(null);
const status = ref("OPEN");
const visibility = ref("visible");
vi.mock("@vueuse/core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@vueuse/core")>()),
  useEventSource: () => ({ data: stream, status }),
  useDocumentVisibility: () => visibility,
}));

const OPEN = "script.open";
const HELPER = "input_boolean.guest";
const LAMP = "light.lamp";
const MINUTE_MS = 60_000;

/** HomeAce's answers; `word` stands in everything that comes from HA. */
const home = {
  word: "first",
  failing: null as RegExp | null,
  failure: "HA_UNREACHABLE",
  held: null as RegExp | null,
};
let asked: string[] = [];
let held: (() => void)[] = [];

function answerFor(path: string): unknown {
  const { word } = home;
  if (path === "entries") return [entry(OPEN), entry(HELPER), entry("automation.other")];
  if (path.startsWith("editor/flows/"))
    return { entityId: OPEN, kind: "script", isEditable: true, config: { alias: word } };
  if (path === "categories/cleanup") return { proposals: [], ignoredCount: 0 };
  if (path === "checkup") return { findings: [{ key: word, entityId: OPEN }], ignoredCount: 0 };
  if (path.startsWith("dependencies/")) return { entityId: OPEN, unread: [], word };
  if (path === "battery") return { devices: [], counts: { needsCare: 0 } };
  if (path === "blueprints") return [{ domain: "script", path: word, users: [] }];
  if (path.startsWith("traces/"))
    return { entityId: OPEN, runs: [], todaysConfig: { alias: word } };
  if (/^versions\/[a-z]+\./.test(path))
    return { ref: { entityId: OPEN, kind: "script", key: "open" }, versions: [], word };
  if (path.startsWith("entities/") && path.endsWith("/properties"))
    return { entityId: LAMP, registryId: "r-lamp", name: word };
  if (path.endsWith("/details")) return { aliases: [word] };
  if (path === "folders") return { saved: [], colors: {} };
  if (path.startsWith("entities/extras")) return { favorites: [], notes: {} };
  return [];
}
const entry = (entityId: string) => ({
  entityId,
  name: entityId,
  kind: entityId.startsWith("input_") ? "helper" : entityId.split(".")[0],
  domain: entityId.split(".")[0],
  state: "off",
});

const answerNow = (path: string): Response =>
  home.failing?.test(path)
    ? new Response(JSON.stringify({ message: home.failure, error: true, data: null }), {
        status: 502,
      })
    : new Response(JSON.stringify({ message: "OK", error: false, data: answerFor(path) }));

function fakeFetch(url: string, init?: RequestInit): Promise<Response> {
  const path = decodeURIComponent(url.replace(/^.*?api\//, ""));
  const method = init?.method ?? "GET";
  asked.push(method === "GET" ? path : `${method} ${path}`);
  // An answer is what HA has when it is asked, whenever it arrives
  const answer = answerNow(path);
  if (!home.held?.test(path)) return Promise.resolve(answer);
  return new Promise((resolve) => held.push(() => resolve(answer)));
}

const ALL_DERIVED = [
  "battery",
  "blueprints",
  "categories/cleanup",
  "checkup",
  `dependencies/${OPEN}`,
  "entry-areas",
  `traces/${OPEN}`,
  "versions/trash",
];
const EVERYTHING = ["ai-plans", ...ALL_DERIVED, `editor/flows/${OPEN}`, "entries"].sort();

describe("what the page loads again", () => {
  let page: VueWrapper;
  let seq = 0;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    vi.stubGlobal("fetch", vi.fn<typeof fakeFetch>(fakeFetch));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    Object.assign(home, { word: "first", failing: null, failure: "HA_UNREACHABLE", held: null });
    held = [];
    stream.value = null;
    status.value = "OPEN";
    visibility.value = "visible";
    setActivePinia(createPinia());
    page = mount(
      defineComponent({
        setup() {
          useLiveUpdates();
          useStudioLoading();
          return () => null;
        },
      }),
    );
    await flushPromises();
    await Promise.all([
      useEditorStore().loadFlow(OPEN),
      useDependenciesStore().load(OPEN),
      useTracesStore().load(OPEN),
    ]);
    await flushPromises();
    asked = [];
  });

  afterEach(() => {
    page.unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** A live message, and everything it sets off; what was asked, sorted. */
  async function say(message: object): Promise<string[]> {
    asked = [];
    stream.value = JSON.stringify({ type: "changed", seq: ++seq, ...message });
    await flushPromises();
    return [...asked].sort();
  }
  const switched = (...ids: string[]) => say({ ids, isSwitchOnly: true });
  async function letGo(): Promise<void> {
    home.held = null;
    for (const arrive of held.splice(0)) arrive();
    await flushPromises();
  }
  async function pass(ms: number): Promise<string[]> {
    asked = [];
    vi.advanceTimersByTime(ms);
    await flushPromises();
    return [...asked].sort();
  }

  describe("after something was only switched", () => {
    it("a helper or a scene: only the entries", async () => {
      expect(await switched(HELPER)).toEqual(["entries"]);
      expect(await switched("scene.evening")).toEqual(["entries"]);
    });

    it("an automation or script: also the check-up, a failed run shows at once", async () => {
      expect(await switched(HELPER, "automation.other")).toEqual([
        "checkup",
        "entries",
        "versions/trash",
      ]);
    });

    it("the open script itself: also its runs, they send no message of their own", async () => {
      expect(await switched(OPEN)).toEqual([
        "checkup",
        "entries",
        `traces/${OPEN}`,
        "versions/trash",
      ]);
    });

    it("the open script while its runs are loading for the first time: reads them again", async () => {
      home.held = /^traces/;
      void useTracesStore().load(null);
      void useTracesStore().load(OPEN);
      await switched(OPEN);
      asked = [];
      // Asked for before it ran: once that answer is here, it asks again
      await letGo();
      expect(asked).toContain(`traces/${OPEN}`);
    });

    it("switches that come faster than the answers are all counted", async () => {
      home.held = /^entries$/;
      await switched("automation.other");
      await switched(HELPER);
      asked = [];
      await letGo();
      expect(asked.sort()).toEqual(["checkup", "versions/trash"]);
    });
  });

  it.each([
    ["the field is missing (an older HomeAce)", { ids: [HELPER] }],
    ["it is no plain true", { ids: [HELPER], isSwitchOnly: "true" }],
    ["a real change", { ids: [HELPER], isSwitchOnly: false }],
    ["nobody says what was switched", { ids: null, isSwitchOnly: true }],
    ["what was switched cannot be read", { ids: ["<b>"], isSwitchOnly: true }],
    ["nothing was switched", { ids: [], isSwitchOnly: true }],
  ])("everything when %s", async (_name, message) => {
    expect(await say(message)).toEqual(EVERYTHING);
  });

  describe("a real change is never lost", () => {
    it("when a switch overtakes it", async () => {
      home.held = /^entries$/;
      await say({ ids: [HELPER], isSwitchOnly: false });
      home.word = "second";
      await switched(HELPER);
      asked = [];
      await letGo();

      expect(asked.sort()).toEqual(ALL_DERIVED);
      expect(useBlueprintsStore().allRows[0]?.path).toBe("second");
    });

    it("when it fails: the next message brings it, also one about a switch", async () => {
      home.failing = /./;
      await say({ ids: [HELPER], isSwitchOnly: false });
      Object.assign(home, { failing: null, word: "second" });

      expect(await switched(HELPER)).toEqual([...EVERYTHING].sort());
      // Made up for: from now on a switch is a switch again
      expect(await switched(HELPER)).toEqual(["entries"]);
    });

    it("when only what is made from the entries fails", async () => {
      home.failing = /^(?!entries$)/;
      await say({ ids: [HELPER], isSwitchOnly: false });
      home.failing = null;

      expect(await switched(HELPER)).toEqual([...EVERYTHING].sort());
    });

    it("when nothing else is ever said: the minute brings it", async () => {
      home.failing = /./;
      await say({ ids: [HELPER], isSwitchOnly: false });
      home.failing = null;

      expect(await pass(MINUTE_MS)).toEqual(expect.arrayContaining(EVERYTHING));
    });

    it("when the connection was cut off meanwhile", async () => {
      home.held = /^entries$/;
      status.value = "CONNECTING";
      await flushPromises();
      status.value = "OPEN";
      await flushPromises();
      await switched(HELPER);
      home.held = null;
      asked = [];
      await letGo();

      expect(asked.sort()).toEqual(ALL_DERIVED);
    });

    it("when it comes while what the last one asked for is still loading", async () => {
      home.held = /^checkup$/;
      await say({ ids: [HELPER], isSwitchOnly: false });
      home.word = "second";
      await say({ ids: [HELPER], isSwitchOnly: false });
      await letGo();

      expect(useCheckupStore().findings[0]?.key).toBe("second");
    });
  });

  // Counter-review 292, findings 1 and 3
  describe("a list still on its way", () => {
    /** HA hangs: "Erneut versuchen" was clicked, and no answer comes. */
    async function loadHeld(): Promise<void> {
      home.held = /^entries$/;
      void useEntriesStore().load();
      await flushPromises();
    }

    it("the minute does not overtake it: when it fails, the page says so", async () => {
      home.failing = /^entries$/;
      await loadHeld();
      expect(await pass(MINUTE_MS)).not.toContain("entries");

      await letGo();
      expect(useEntriesStore().hasLoadError).toBe(true);
    });

    it("the minute does not overtake it: a slow answer is shown when it comes", async () => {
      useEntriesStore().entries = [];
      await loadHeld();
      await pass(MINUTE_MS);
      held.splice(1);
      await letGo();
      expect(useEntriesStore().entries).toHaveLength(3);
    });

    it("the minute asks again once it failed", async () => {
      home.failing = /^entries$/;
      await loadHeld();
      await letGo();
      home.failing = null;
      expect(await pass(MINUTE_MS)).toContain("entries");
      expect(useEntriesStore().hasLoadError).toBe(false);
    });

    it("a live message that overtakes it does not hide that it failed", async () => {
      home.failing = /^entries$/;
      await loadHeld();
      await switched(HELPER);
      await letGo();
      expect(useEntriesStore().hasLoadError).toBe(true);
    });

    it("too large to read: only the next change asks again, not the clock", async () => {
      Object.assign(home, { failing: /^entries$/, failure: "HA_ANSWER_TOO_LARGE" });
      await useEntriesStore().load();
      for (let minute = 0; minute < 3; minute++)
        expect(await pass(MINUTE_MS)).not.toContain("entries");
      expect(useEntriesStore().hasLoadError).toBe(true);

      home.failing = null;
      expect(await switched(HELPER)).toContain("entries");
      expect(useEntriesStore().hasLoadError).toBe(false);
    });
  });

  describe("the dependencies of the open entry, while HomeAce does not answer for long", () => {
    it("the minute does not turn the error into a spinner that never ends", async () => {
      const store = useDependenciesStore();
      Object.assign(home, { failing: /^dependencies/, held: /^dependencies/ });
      void store.load("script.other");
      await flushPromises();

      for (let minute = 0; minute < 3; minute++) {
        await pass(MINUTE_MS);
        // Given up after a while, always just after the next one was asked for
        held.shift()?.();
        await flushPromises();
        expect(store.hasError).toBe(true);
      }

      home.failing = null;
      await letGo();
      await pass(MINUTE_MS);
      expect(store.hasError).toBe(false);
      expect(store.current).not.toBeNull();
    });
  });

  describe("the runs of an entry no longer shown (another tab is)", () => {
    const asksRuns = (paths: string[]): boolean => paths.some((path) => path.startsWith("traces/"));

    /** The history of the open script was looked at, then a helper is shown. */
    async function lookThenLeave(): Promise<void> {
      useStudioStore().selectEntry(OPEN);
      await flushPromises();
      useStudioStore().selectEntry(HELPER);
      await flushPromises();
    }

    it("neither the minute, a run of it nor a switch of it asks for them", async () => {
      await lookThenLeave();

      expect(asksRuns(await pass(MINUTE_MS))).toBe(false);
      expect(asksRuns(await say({ type: "run", entityId: OPEN }))).toBe(false);
      expect(asksRuns(await switched(OPEN))).toBe(false);
      expect(asksRuns(await say({ ids: [OPEN], isSwitchOnly: false }))).toBe(false);
    });

    it("nor a try that failed before", async () => {
      useStudioStore().selectEntry(OPEN);
      home.failing = /^traces/;
      await useTracesStore().refresh();
      useStudioStore().selectEntry(HELPER);
      await flushPromises();
      home.failing = null;

      expect(asksRuns(await switched(HELPER))).toBe(false);
      expect(asksRuns(await pass(MINUTE_MS))).toBe(false);
    });

    it("coming back they stand there at once, said to be from before until HA answers", async () => {
      await lookThenLeave();
      await switched(OPEN);
      home.held = /^traces/;
      useStudioStore().selectEntry(OPEN);
      void useTracesStore().load(OPEN);
      await flushPromises();

      const waiting = (): unknown => useDetailCacheStore().waitingOf(OPEN, ["runs"]);
      expect(useTracesStore().current?.entityId).toBe(OPEN);
      expect(waiting()).toEqual({ isStale: true, hasFailed: false });

      await letGo();
      expect(waiting()).toBeNull();
    });
  });

  describe("own clicks", () => {
    it("a switch: the click and the entries", async () => {
      asked = [];
      await useEntriesStore().runAction({ entityId: HELPER, action: ENTRY_ACTION.turnOn });
      await flushPromises();
      expect(asked).toEqual([`POST entries/${HELPER}/turn-on`, "entries"]);
    });

    it("an automation, also without a live connection: the check-up follows", async () => {
      asked = [];
      await useEntriesStore().runAction({
        entityId: "automation.other",
        action: ENTRY_ACTION.turnOff,
      });
      await flushPromises();
      expect(asked.sort()).toEqual([
        "POST entries/automation.other/turn-off",
        "checkup",
        "entries",
        "versions/trash",
      ]);
    });

    it("the star or a note: nothing is loaded again", async () => {
      asked = [];
      await useEntriesStore().updateExtras({ entityId: HELPER, extras: { isFavorite: true } });
      await flushPromises();
      expect(asked).toEqual([`PATCH entries/${HELPER}/extras`]);
    });

    it("a new name or area: everything made from the entries, also without a live connection", async () => {
      asked = [];
      await useEntriesStore().updateEntry({ entityId: HELPER, changes: { name: "New" } });
      await flushPromises();
      expect(asked.sort()).toEqual([`PATCH entries/${HELPER}`, ...ALL_DERIVED].sort());
    });
  });

  describe("what HomeAce changes in the list itself", () => {
    it("a move HA refused: the entry goes back, and everything made from the entries is read", async () => {
      home.failing = /\/move$/;
      asked = [];
      const move = useEntriesStore().moveEntry({ entityId: HELPER, categoryPath: "Bath" });
      await expect(move).rejects.toThrow("HA_UNREACHABLE");
      await flushPromises();
      expect(asked.sort()).toEqual([`POST entries/${HELPER}/move`, ...ALL_DERIVED].sort());
    });

    it("a new entity ID, when the list read after it did not come", async () => {
      asked = [];
      useEntriesStore().showNewId({ from: HELPER, to: "input_boolean.new", registryId: undefined });
      await flushPromises();
      expect(asked.sort()).toEqual(ALL_DERIVED);
    });
  });

  describe("what HA does not tell (a lamp out of reach, a device renamed or moved)", () => {
    const UNHEARD = [
      "POST snapshot/renew",
      "battery",
      "categories/cleanup",
      "checkup",
      `dependencies/${OPEN}`,
      `editor/flows/${OPEN}`,
      "entry-areas",
      `traces/${OPEN}`,
      "versions/trash",
    ];

    it("comes once a minute, blueprint files not", async () => {
      expect(await pass(MINUTE_MS)).toEqual(UNHEARD);
      expect(await pass(MINUTE_MS)).toEqual(UNHEARD);
    });

    it("made from a reading of now: HomeAce is told first, and without its answer it goes on", async () => {
      await pass(MINUTE_MS);
      expect(asked[0]).toBe("POST snapshot/renew");

      home.failing = /^snapshot/;
      expect(await pass(MINUTE_MS)).toEqual(UNHEARD);
    });

    it("aliases that could not be read are asked for again, else never", async () => {
      const aliases = useEntryAliasesStore();
      const details = `entries/${OPEN}/details`;
      home.failing = /details$/;
      aliases.open({ entityId: OPEN });
      await flushPromises();
      expect([aliases.aliases, aliases.block]).toEqual([null, "away"]);
      home.failing = null;
      expect(await pass(MINUTE_MS)).toContain(details);
      expect([aliases.aliases, aliases.block]).toEqual([["first"], null]);
      expect(await pass(MINUTE_MS)).not.toContain(details);

      home.failing = /details$/;
      aliases.open({ entityId: OPEN });
      await flushPromises();
      aliases.close(OPEN);
      expect(await pass(MINUTE_MS)).not.toContain(details);
    });

    // One request that ran out of time brings no news from HA, so nothing else would ask (Fund 146)
    it.each([
      ["an entity", () => useEntityDetailStore(), LAMP, "light.other", /\/properties$/],
      ["versions", () => useVersionsStore(), OPEN, "script.other", /^versions\/script/],
    ])(
      "%s that failed once: the minute asks again, else never",
      async (_, store, id, other, path) => {
        const isAsked = (): boolean => asked.some((one) => path.test(one));
        const isLocked = (): boolean =>
          useDetailCacheStore().waitingOf(id)?.hasFailed ?? store().hasError;
        await store().load(id);
        await pass(MINUTE_MS);
        expect(isAsked()).toBe(false);

        // Opened again, shown from before, and just this answer does not come
        await store().load(other);
        home.failing = path;
        await store().load(id);
        await flushPromises();
        expect(isLocked()).toBe(true);
        await pass(MINUTE_MS);
        expect(isAsked()).toBe(true);
        expect(isLocked()).toBe(true);

        home.failing = null;
        await pass(MINUTE_MS);
        expect(isLocked()).toBe(false);
        await pass(MINUTE_MS);
        expect(isAsked()).toBe(false);
      },
    );

    it("not while the page is hidden, and all of it on the way back", async () => {
      visibility.value = "hidden";
      await flushPromises();
      expect(await pass(3 * MINUTE_MS)).toEqual([]);

      visibility.value = "visible";
      await flushPromises();
      expect([...new Set(asked)].sort()).toEqual([...EVERYTHING, "folders"].sort());
    });
  });
});
