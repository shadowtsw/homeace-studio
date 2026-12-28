import { flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watch } from "vue";

import { DETAIL_KIND, type DetailKind } from "@/constants/detailCache";
import { ApiError } from "@/services/api";
import type { Entry } from "@/types/entry";

import { useDependenciesStore } from "../dependenciesStore";
import { useDetailCacheStore } from "../detailCacheStore";
import { useEditorStore } from "../editorStore";
import { useEntityDetailStore } from "../entityDetailStore";
import { useEntriesStore } from "../entriesStore";
import { useTracesStore } from "../tracesStore";
import { useVersionsStore } from "../versionsStore";

/** One way to HA for all five: the test answers for each request on its own. */
const ask = vi.hoisted(() => vi.fn<(entityId: string) => Promise<object>>());
const send = vi.hoisted(() => vi.fn<(options: { entityId: string }) => Promise<object>>());
vi.mock("@/services/editorService", () => ({ fetchFlow: ask, saveFlow: send }));
vi.mock("@/services/dependenciesService", () => ({ fetchDependencies: ask }));
vi.mock("@/services/tracesService", () => ({ fetchRunHistory: ask }));
vi.mock("@/services/versionsService", () => ({ fetchVersions: ask, restoreVersion: ask }));
vi.mock("@/services/entitiesService", () => ({ fetchEntityProperties: ask }));

const FLUR = "automation.flur";
const BAD = "automation.bad";
const REGISTRY_IDS: Record<string, string> = { [FLUR]: "r-flur", [BAD]: "r-bad" };

/** An answer of any of the five kinds: each reads only its own fields. */
const answerOf = (entityId: string, text = "v1") => ({
  entityId,
  registryId: REGISTRY_IDS[entityId],
  ref: { kind: "automation", key: entityId, entityId },
  config: { alias: entityId, description: text },
  text,
});

type Detail = {
  load: (entityId: string) => Promise<void>;
  shown: () => unknown;
  hasError: () => boolean;
};
const DETAILS: Record<DetailKind, () => Detail> = {
  flow: () => {
    const store = useEditorStore();
    return {
      load: (id) => store.loadFlow(id),
      shown: () => store.flow,
      hasError: () => store.hasFlowError || store.isFlowGone,
    };
  },
  dependencies: () => detailOf(useDependenciesStore()),
  runs: () => detailOf(useTracesStore()),
  versions: () => detailOf(useVersionsStore()),
  properties: () => detailOf(useEntityDetailStore()),
};
const detailOf = (store: {
  current: unknown;
  hasError: boolean;
  load: (id: string) => Promise<void>;
}): Detail => ({
  load: (id) => store.load(id),
  shown: () => store.current,
  hasError: () => store.hasError,
});

/** The next request waits until the test answers it. */
function waiting() {
  let arrive!: (value: object) => void;
  let refuse!: (error: unknown) => void;
  ask.mockReturnValueOnce(
    new Promise<object>((resolve, reject) => {
      arrive = resolve;
      refuse = reject;
    }),
  );
  return { arrive, refuse };
}

beforeEach(() => {
  setActivePinia(createPinia());
  useEntriesStore().entries = [FLUR, BAD].map(
    (entityId) => ({ entityId, registryId: REGISTRY_IDS[entityId] }) as Entry,
  );
  useDetailCacheStore().setHeard(true);
  ask.mockReset();
  ask.mockImplementation(async (entityId) => answerOf(entityId));
});
afterEach(() => void vi.restoreAllMocks());

describe.each(Object.values(DETAIL_KIND))("coming back to an entry: %s", (kind) => {
  /** Opens the first entry, then the second one. */
  async function openBoth(): Promise<Detail> {
    const detail = DETAILS[kind]();
    await detail.load(FLUR);
    await detail.load(BAD);
    return detail;
  }

  it("shows what it had at once and still asks HA (F11)", async () => {
    const detail = await openBoth();
    const next = waiting();

    const loading = detail.load(FLUR);
    expect(detail.shown()).toMatchObject({ text: "v1" });
    expect(ask).toHaveBeenCalledTimes(3);
    expect(useDetailCacheStore().waitingFor(kind, FLUR)).toEqual({
      isStale: false,
      hasFailed: false,
    });

    next.arrive(answerOf(FLUR, "v2"));
    await loading;
    expect(detail.shown()).toMatchObject({ text: "v2" });
    expect(useDetailCacheStore().waitingFor(kind, FLUR)).toBeNull();
  });

  it("redraws nothing when HA has the same", async () => {
    const detail = await openBoth();
    const next = waiting();
    const loading = detail.load(FLUR);
    const shown = detail.shown();
    const onChange = vi.fn<() => void>();
    watch(detail.shown, onChange, { flush: "sync" });

    next.arrive(answerOf(FLUR));
    await loading;

    expect(detail.shown()).toBe(shown);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("says that it may be old after a change in HA", async () => {
    const detail = await openBoth();
    useDetailCacheStore().markStale({ entityIds: [FLUR] });
    waiting();
    void detail.load(FLUR);

    expect(detail.shown()).toMatchObject({ text: "v1" });
    expect(useDetailCacheStore().waitingFor(kind, FLUR)).toMatchObject({ isStale: true });
  });

  it("HA away: the state from before stays, without an error of its own (U58)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const detail = await openBoth();
    ask.mockRejectedValueOnce(new ApiError("HA_UNREACHABLE", 503));
    await detail.load(FLUR);

    expect(detail.shown()).toMatchObject({ text: "v1" });
    expect(detail.hasError()).toBe(false);
    expect(useDetailCacheStore().waitingFor(kind, FLUR)).toMatchObject({ hasFailed: true });
  });

  it("HA away, then back: it reconciles by itself with the next list", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const detail = await openBoth();
    ask.mockRejectedValueOnce(new ApiError("HA_UNREACHABLE", 503));
    await detail.load(FLUR);
    ask.mockImplementation(async (entityId) => answerOf(entityId, "v2"));
    useEntriesStore().entries = [...useEntriesStore().entries];
    await flushPromises();

    expect(detail.shown()).toMatchObject({ text: "v2" });
    expect(useDetailCacheStore().waitingFor(kind, FLUR)).toBeNull();
  });

  it("gone in HA: the old state goes, now and later (404)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const detail = await openBoth();
    ask.mockRejectedValueOnce(new ApiError("ENTITY_NOT_FOUND", 404));
    await detail.load(FLUR);

    expect(detail.shown()).toBeNull();
    expect(detail.hasError()).toBe(true);

    await detail.load(BAD);
    waiting();
    void detail.load(FLUR);
    expect(detail.shown()).toBeNull();
  });

  it("another entry that has the entity ID by now gets nothing of it (Fund 132)", async () => {
    const detail = await openBoth();
    useEntriesStore().entries = [{ entityId: FLUR, registryId: "r-new" } as Entry];
    waiting();
    void detail.load(FLUR);

    expect(detail.shown()).toBeNull();
  });

  it("never remembers an error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const detail = DETAILS[kind]();
    ask.mockRejectedValueOnce(new ApiError("HA_ANSWER_TOO_LARGE", 502));
    await detail.load(FLUR);
    await detail.load(BAD);
    waiting();
    void detail.load(FLUR);

    expect(detail.shown()).toBeNull();
  });

  it("looked at again after too long: it stays, is said to be old, and HA is asked (U77)", async () => {
    const detail = await openBoth();
    const next = waiting();
    useDetailCacheStore().reconcile(BAD);

    expect(ask).toHaveBeenCalledTimes(3);
    expect(detail.shown()).toMatchObject({ entityId: BAD, text: "v1" });
    expect(useDetailCacheStore().waitingFor(kind, BAD)).toEqual({
      isStale: true,
      hasFailed: false,
    });

    next.arrive(answerOf(BAD, "v2"));
    await flushPromises();
    expect(detail.shown()).toMatchObject({ text: "v2" });
    expect(useDetailCacheStore().waitingFor(kind, BAD)).toBeNull();
  });

  it("the same with HA away: it stays and says so, until HA answers", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const detail = await openBoth();
    ask.mockRejectedValueOnce(new ApiError("HA_UNREACHABLE", 503));
    useDetailCacheStore().reconcile(BAD);
    await flushPromises();

    expect(detail.shown()).toMatchObject({ text: "v1" });
    expect(detail.hasError()).toBe(false);
    expect(useDetailCacheStore().waitingFor(kind, BAD)).toMatchObject({ hasFailed: true });

    useEntriesStore().entries = [...useEntriesStore().entries];
    await flushPromises();
    expect(useDetailCacheStore().waitingFor(kind, BAD)).toBeNull();
  });

  it("an entry that is not open is not asked about", async () => {
    await openBoth();
    useDetailCacheStore().reconcile(FLUR);

    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("changes no remembered answer in place", async () => {
    const frozen = deepFreeze(answerOf(FLUR));
    ask.mockResolvedValueOnce(frozen);
    const detail = await openBoth();
    await detail.load(FLUR);

    expect(detail.shown()).toMatchObject({ text: "v1" });
  });
});

function deepFreeze<T extends object>(value: T): T {
  for (const item of Object.values(value)) if (item && typeof item === "object") deepFreeze(item);
  return Object.freeze(value);
}

it("saved, then looked elsewhere: coming back shows what was saved, never the state before it (U71)", async () => {
  const editor = useEditorStore();
  await editor.loadFlow(FLUR);
  editor.applyChange({ type: "set", path: ["description"], value: "v2" });
  send.mockResolvedValueOnce({ ...answerOf(FLUR, "v2"), isEditable: true });
  await editor.save();
  await editor.loadFlow(BAD);

  waiting();
  void editor.loadFlow(FLUR);
  expect(editor.flow).toMatchObject({ text: "v2", config: { description: "v2" } });
});

describe("the details of an entity shown from before", () => {
  it("a star or a note set meanwhile does not count as HA's answer: saving stays locked", async () => {
    const detail = useEntityDetailStore();
    const cache = useDetailCacheStore();
    await detail.load(FLUR);
    await detail.load(BAD);
    const next = waiting();
    void detail.load(FLUR);
    detail.applyOwn({ entityId: FLUR, isFavorite: true });

    expect(detail.current).toMatchObject({ text: "v1", isFavorite: true });
    expect(cache.waitingFor(DETAIL_KIND.properties, FLUR)).not.toBeNull();

    // Asked for before the star: asked once more, and only that answer counts
    ask.mockImplementation(async (id) => ({ ...answerOf(id, "v2"), isFavorite: true }));
    next.arrive(answerOf(FLUR, "v2"));
    await flushPromises();
    expect(detail.current).toMatchObject({ text: "v2", isFavorite: true });
    expect(cache.waitingFor(DETAIL_KIND.properties, FLUR)).toBeNull();
  });

  it("renamed while HA was away: it is asked again under the new entity ID", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const NEW = "automation.new";
    const detail = useEntityDetailStore();
    const cache = useDetailCacheStore();
    await detail.load(FLUR);
    await detail.load(BAD);
    ask.mockRejectedValueOnce(new ApiError("HA_UNREACHABLE", 503));
    await detail.load(FLUR);
    detail.follow([{ from: FLUR, to: NEW }]);
    cache.follow({ renamed: [{ from: FLUR, to: NEW, registryId: "r-flur" }], gone: [] });
    ask.mockImplementation(async () => ({ ...answerOf(NEW, "v2"), registryId: "r-flur" }));
    useEntriesStore().entries = [{ entityId: NEW, registryId: "r-flur" } as Entry];
    await flushPromises();

    expect(detail.current).toMatchObject({ entityId: NEW, text: "v2" });
    expect(cache.waitingFor(DETAIL_KIND.properties, NEW)).toBeNull();
  });
});

it("never shows the flow from before a version was brought back", async () => {
  const editor = useEditorStore();
  const versions = useVersionsStore();
  await editor.loadFlow(FLUR);
  await versions.load(FLUR);
  await versions.restore("1");
  await editor.loadFlow(BAD);
  waiting();

  void editor.loadFlow(FLUR);

  expect(editor.flow).toBeNull();
});

it("calls nothing a change in HA by what stands there from before", async () => {
  const editor = useEditorStore();
  ask.mockImplementation(async (id) => answerOf(id, "light.old"));
  await editor.loadFlow(FLUR);
  editor.applyChange({ type: "set", path: ["mode"], value: "single" });
  await editor.loadFlow(BAD);
  // HomeAce changed the entity ID, in HA and in the edits
  editor.renameIdInDrafts({ from: "light.old", to: "light.new" });
  const next = waiting();

  const loading = editor.loadFlow(FLUR);
  expect(editor.hasRemoteChange).toBe(false);

  next.arrive(answerOf(FLUR, "light.new"));
  await loading;
  expect(editor.hasRemoteChange).toBe(false);
  expect(editor.isDirty).toBe(true);
});
