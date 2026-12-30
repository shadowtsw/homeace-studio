// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { moveEntitiesToFolder, type EntityMoveStatus } from "@/services/editorService";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useMoveProgressStore } from "@/stores/moveProgressStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";

import { ENTITY_MOVE_PACKET, useEntityBulkMove } from "../useEntityBulkMove";

vi.mock("@/services/editorService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/editorService")>();

  return {
    ...actual,
    moveEntitiesToFolder: vi.fn<typeof moveEntitiesToFolder>(),
  };
});

const moveMock = vi.mocked(moveEntitiesToFolder);

function entity({
  id,
  categoryPath = null,
  isInRegistry = true,
}: {
  id: string;
  categoryPath?: string | null;
  isInRegistry?: boolean;
}): EntityOption {
  return { entityId: id, name: id, categoryPath, isInRegistry } as unknown as EntityOption;
}

function setUp(entities: EntityOption[]) {
  let bulk!: ReturnType<typeof useEntityBulkMove>;
  mount(
    defineComponent({
      setup() {
        bulk = useEntityBulkMove();
        return () => null;
      },
    }),
    { global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] } },
  );
  const lookups = useLookupsStore();
  lookups.entities = entities;
  vi.spyOn(lookups, "loadEntities").mockImplementation(() => Promise.resolve());
  const studio = useStudioStore();
  studio.setEntityChecked({ entityIds: entities.map((e) => e.entityId), isChecked: true });

  return { bulk, studio, toasts: useToastStore(), moves: useMoveProgressStore() };
}

const sensors = (count: number) =>
  Array.from({ length: count }, (_, index) => entity({ id: `sensor.s${index}` }));

type Sent = Parameters<typeof moveEntitiesToFolder>[0];
const answer = (status: EntityMoveStatus) => (options: Sent) =>
  Promise.resolve(options.entities.map(({ entityId }) => ({ entityId, status })));
const refs = (...entityIds: string[]) => entityIds.map((entityId) => ({ entityId }));

beforeEach(() => {
  setActivePinia(createPinia());
  moveMock.mockReset();
});

describe("useEntityBulkMove: many entities in packets (0.17.0, F4/F5)", () => {
  it("sends packets of 20, one after another, and the folder counts along", async () => {
    const list = sensors(45);
    const { bulk, moves } = setUp(list);
    const seen: { size: number; done: number | undefined }[] = [];
    moveMock.mockImplementation((options) => {
      seen.push({ size: options.entities.length, done: moves.progressFor("Klima")?.done });
      return answer("moved")(options);
    });

    await bulk.move({ entityIds: list.map((e) => e.entityId), categoryPath: "Klima" });

    expect(ENTITY_MOVE_PACKET).toBe(20);
    expect(seen).toEqual([
      { size: 20, done: 0 },
      { size: 20, done: 20 },
      { size: 5, done: 40 },
    ]);
    expect(moves.isBusy).toBe(false);
  });

  it("the rows stay waiting until the whole move is done", async () => {
    const list = sensors(3);
    const { bulk, moves } = setUp(list);
    let release!: () => void;
    moveMock.mockImplementation(
      (options) =>
        new Promise((resolve) => {
          release = () => void answer("moved")(options).then(resolve);
        }),
    );

    const running = bulk.move({ entityIds: list.map((e) => e.entityId), categoryPath: "Klima" });
    await flushPromises();

    expect(bulk.movingIds.value).toBeNull();
    expect(moves.isMoving("sensor.s0")).toBe(true);
    expect(moves.targetOf("sensor.s0")).toBe("Klima");

    release();
    await running;
    expect(moves.isMoving("sensor.s0")).toBe(false);
  });

  it("counts only what moved and names what lay there already", async () => {
    const list = [
      entity({ id: "sensor.a" }),
      entity({ id: "sensor.b" }),
      entity({ id: "sensor.c", categoryPath: "Klima" }),
    ];
    const { bulk, toasts } = setUp(list);
    moveMock.mockImplementation(answer("moved"));

    await bulk.move({ entityIds: list.map((e) => e.entityId), categoryPath: "Klima" });

    expect(moveMock).toHaveBeenCalledWith({
      entities: refs("sensor.a", "sensor.b"),
      categoryPath: "Klima",
    });
    expect(toasts.toasts.map((toast) => toast.text)).toEqual([
      "2 Entitäten liegen jetzt in Klima · 1 lag schon dort",
    ]);
  });

  it("all of them there already: said, nothing sent, unticked", async () => {
    const list = [entity({ id: "sensor.a", categoryPath: "Klima" })];
    const { bulk, studio, toasts } = setUp(list);

    await bulk.move({ entityIds: ["sensor.a"], categoryPath: "Klima" });

    expect(moveMock).not.toHaveBeenCalled();
    expect(toasts.toasts).toHaveLength(1);
    expect(studio.checkedEntityIds.size).toBe(0);
  });

  it("the refused ones are named with the reason and stay ticked", async () => {
    const list = sensors(2);
    const { bulk, studio, toasts } = setUp(list);
    moveMock.mockImplementation(({ entities }) =>
      Promise.resolve([
        { entityId: entities[0]!.entityId, status: "moved" as const },
        { entityId: entities[1]!.entityId, status: "notInRegistry" as const },
      ]),
    );

    await bulk.move({ entityIds: list.map((e) => e.entityId), categoryPath: "Klima" });

    expect([...studio.checkedEntityIds]).toEqual(["sensor.s1"]);
    const error = toasts.toasts.find((toast) => toast.tone === "error");
    expect(error?.text).toMatch(/^Eine Entität ließ sich nicht verschieben: .*Ordner\. Sie bleibt/);
  });

  it("one whose entity ID is another entity's by now: named with that reason (0.18, Fund 132)", async () => {
    const { bulk, toasts } = setUp([entity({ id: "sensor.a" })]);
    useMessagesStore().catalog = { ENTRY_HANDED_ON_MOVE: "Gehört einem anderen. Nichts." };
    moveMock.mockImplementation(answer("handedOn"));

    await bulk.move({ entityIds: ["sensor.a"], categoryPath: "Klima" });

    expect(toasts.toasts.map((toast) => toast.text)).toEqual([
      "Eine Entität ließ sich nicht verschieben: Gehört einem anderen. Nichts. Sie bleibt ausgewählt.",
    ]);
  });

  it("a packet that fails stops the move: it and the rest stay ticked", async () => {
    const list = sensors(30);
    const { bulk, studio, moves } = setUp(list);
    moveMock
      .mockImplementationOnce(answer("moved"))
      .mockImplementationOnce(() => Promise.reject(new Error("HA weg")));

    await bulk.move({ entityIds: list.map((e) => e.entityId), categoryPath: "Klima" });

    expect(moveMock).toHaveBeenCalledTimes(2);
    expect(studio.checkedEntityIds.size).toBe(10);
    expect(studio.checkedEntityIds.has("sensor.s20")).toBe(true);
    expect(moves.isBusy).toBe(false);
  });

  it("entities without a registry entry are left out", async () => {
    const list = [
      entity({ id: "sensor.a", categoryPath: "Klima" }),
      entity({ id: "sensor.yaml", isInRegistry: false }),
    ];
    const { bulk } = setUp(list);
    moveMock.mockImplementation(answer("moved"));

    await bulk.move({ entityIds: ["sensor.a", "sensor.yaml"], categoryPath: null });

    expect(moveMock).toHaveBeenCalledWith({ entities: refs("sensor.a"), categoryPath: null });
  });

  it("ticked disabled entities go into the folder too (Fund 8)", async () => {
    const { bulk } = setUp([entity({ id: "sensor.a" })]);
    useLookupsStore().disabledEntities = [entity({ id: "sensor.off" })];
    moveMock.mockImplementation(answer("moved"));

    await bulk.move({ entityIds: ["sensor.a", "sensor.off"], categoryPath: "Keller" });

    expect(moveMock).toHaveBeenCalledWith({
      entities: refs("sensor.a", "sensor.off"),
      categoryPath: "Keller",
    });
  });

  it("the rows wait until the entities are read again, then the message comes", async () => {
    const list = sensors(2);
    const { bulk, moves, toasts } = setUp(list);
    moveMock.mockImplementation(answer("moved"));
    let loaded!: () => void;
    vi.spyOn(useLookupsStore(), "loadEntities").mockImplementation(
      () => new Promise<void>((resolve) => (loaded = resolve)),
    );

    const running = bulk.move({ entityIds: list.map((e) => e.entityId), categoryPath: "Klima" });
    await flushPromises();
    expect(moves.isMoving("sensor.s0")).toBe(true);
    expect(toasts.toasts).toHaveLength(0);

    loaded();
    await running;
    expect(moves.isMoving("sensor.s0")).toBe(false);
    expect(toasts.toasts).toHaveLength(1);
  });
});

describe("useEntityBulkMove: „Rückgängig“ (0.17.0, Demo-Fund 4)", () => {
  it("puts every moved entity back into its own folder, not all into one", async () => {
    const list = [
      entity({ id: "sensor.a", categoryPath: "Küche" }),
      entity({ id: "sensor.b" }),
      entity({ id: "sensor.c", categoryPath: "Küche" }),
      entity({ id: "sensor.d", categoryPath: "Klima" }),
    ];
    const { bulk, toasts } = setUp(list);
    moveMock.mockImplementation(answer("moved"));

    await bulk.move({ entityIds: list.map((e) => e.entityId), categoryPath: "Klima" });
    const message = toasts.toasts[0];
    expect(message?.text).toBe("3 Entitäten liegen jetzt in Klima · 1 lag schon dort");
    moveMock.mockClear();

    message?.undo?.();
    await flushPromises();

    expect(moveMock.mock.calls.map(([call]) => call)).toEqual([
      { entities: refs("sensor.a", "sensor.c"), categoryPath: "Küche" },
      { entities: refs("sensor.b"), categoryPath: null },
    ]);
    expect(toasts.toasts.map((toast) => toast.text)).toContain("Rückgängig gemacht");
  });

  it("offers it only for what moved: a refused one stays where it is", async () => {
    const list = [entity({ id: "sensor.a", categoryPath: "Küche" }), entity({ id: "sensor.b" })];
    const { bulk, toasts } = setUp(list);
    moveMock.mockImplementation(({ entities }) =>
      Promise.resolve([
        { entityId: entities[0]!.entityId, status: "moved" as const },
        { entityId: entities[1]!.entityId, status: "notInRegistry" as const },
      ]),
    );

    await bulk.move({ entityIds: ["sensor.a", "sensor.b"], categoryPath: "Klima" });
    moveMock.mockReset();
    moveMock.mockImplementation(answer("moved"));
    toasts.toasts.find((toast) => toast.undo)?.undo?.();
    await flushPromises();

    expect(moveMock).toHaveBeenCalledExactlyOnceWith({
      entities: refs("sensor.a"),
      categoryPath: "Küche",
    });
  });

  it("no „Rückgängig“ when nothing moved", async () => {
    const list = [entity({ id: "sensor.a", categoryPath: "Klima" })];
    const { bulk, toasts } = setUp(list);

    await bulk.move({ entityIds: ["sensor.a"], categoryPath: "Klima" });

    expect(toasts.toasts.every((toast) => !toast.undo)).toBe(true);
  });
});

describe("moveProgressStore", () => {
  it("adds the runs into one folder up and forgets a finished one", () => {
    const moves = useMoveProgressStore();
    const first = moves.start({ target: "Klima", ids: ["a", "b"] });
    moves.start({ target: "Klima", ids: ["c"] });
    moves.start({ target: null, ids: ["d"] });

    moves.step(first, 5);

    expect(moves.progressFor("Klima")).toEqual({ done: 2, total: 3 });
    expect(moves.progressFor(null)).toEqual({ done: 0, total: 1 });
    expect(moves.progressFor("Licht")).toBeNull();

    moves.finish(first);
    expect(moves.isMoving("a")).toBe(false);
    expect(moves.isMoving("c")).toBe(true);
    expect(moves.isBusy).toBe(true);
  });
});

describe("useEntityBulkMove: who the dialog means", () => {
  it("takes HA's own ID from the entity list, not from an older entry list", async () => {
    const { bulk } = setUp([{ ...entity({ id: "sensor.s0" }), registryId: "new" }]);
    // Read earlier, when another one still had this entity ID
    useEntriesStore().entries = [{ entityId: "sensor.s0", registryId: "old" } as unknown as Entry];
    moveMock.mockImplementation(answer("moved"));

    bulk.start(["sensor.s0"]);
    await bulk.move({ entityIds: ["sensor.s0"], categoryPath: "Klima" });

    expect(moveMock.mock.calls[0]?.[0].entities).toEqual([
      { entityId: "sensor.s0", registryId: "new" },
    ]);
  });
});
