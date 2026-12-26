import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AlignAnswer, AlignItem, AlignResult } from "@/services/entriesService";
import { useEditorStore } from "@/stores/editorStore";

import { useAlignNames } from "../useAlignNames";

const api = vi.hoisted(() => ({
  align: vi.fn<(items: AlignItem[]) => Promise<AlignAnswer[]>>(),
  checkup: vi.fn<() => Promise<unknown>>(),
}));

vi.mock("@/services/entriesService", async (original) => ({
  ...(await original<typeof import("@/services/entriesService")>()),
  alignNames: api.align,
}));
vi.mock("@/services/checkupService", async (original) => ({
  ...(await original<typeof import("@/services/checkupService")>()),
  fetchCheckup: api.checkup,
}));
vi.mock("@/services/versionsService", async (original) => ({
  ...(await original<typeof import("@/services/versionsService")>()),
  fetchTrash: () => Promise.resolve([]),
}));

const rows = (count: number): AlignItem[] =>
  Array.from({ length: count }, (_, index) => ({
    entityId: `automation.a${index}`,
    name: `Neu ${index}`,
    alias: `Alt ${index}`,
  }));
const answer = (items: AlignItem[], result: AlignResult["result"] = "written") =>
  items.map(({ entityId }) => ({ entityId, result }));

beforeEach(() => {
  setActivePinia(createPinia());
  api.align.mockReset();
  api.checkup.mockReset().mockResolvedValue({ findings: [], ignoredCount: 0, checkedAt: "" });
});

describe('useAlignNames (0.17.3, question 4b: "Alle angleichen")', () => {
  it("sends 30 rows in parts of 25 and 5, one after the other, then reads the check-up again", async () => {
    api.align.mockImplementation((items: AlignItem[]) => Promise.resolve(answer(items)));
    const { align } = useAlignNames();

    const run = await align(rows(30));

    expect(api.align.mock.calls.map(([items]) => (items as AlignItem[]).length)).toEqual([25, 5]);
    expect(run.results).toHaveLength(30);
    expect(run.error).toBeNull();
    expect(api.checkup).toHaveBeenCalled();
  });

  it("stops after a part in which HA was lost, and keeps what came back", async () => {
    api.align.mockImplementation((items: AlignItem[]) =>
      Promise.resolve([...answer(items.slice(0, 3)), ...answer(items.slice(3), "notTried")]),
    );
    const { align } = useAlignNames();

    const run = await align(rows(30));

    expect(api.align).toHaveBeenCalledTimes(1);
    expect(run.results.filter((row) => row.result === "written")).toHaveLength(3);
  });

  it("keeps the answers of earlier parts when a later request is lost", async () => {
    api.align
      .mockImplementationOnce((items: AlignItem[]) => Promise.resolve(answer(items)))
      .mockRejectedValueOnce(new Error("offline"));
    const { align, progress } = useAlignNames();

    const run = await align(rows(30));

    // The 5 rows of the lost part were sent: they have no result, nobody knows
    expect(run.results).toHaveLength(25);
    expect(run.error).toBeInstanceOf(Error);
    expect(progress.value).toBeNull();
    expect(api.checkup).toHaveBeenCalled();
  });

  // Session 152, question 1: a slow Home Assistant; the server answers after about 20 s
  it("sends the rows the server did not start again, in order, at the head of the next part", async () => {
    // Each request writes its first two rows and answers the rest as later
    api.align.mockImplementation((items: AlignItem[]) =>
      Promise.resolve([
        ...answer(items.slice(0, 2)),
        ...items.slice(2).map(({ entityId }) => ({ entityId, result: "later" as const })),
      ]),
    );
    const { align } = useAlignNames();

    const run = await align(rows(5));

    const sent = api.align.mock.calls.map(([items]) => items.map((row) => row.entityId));
    expect(sent).toEqual([
      ["automation.a0", "automation.a1", "automation.a2", "automation.a3", "automation.a4"],
      ["automation.a2", "automation.a3", "automation.a4"],
      ["automation.a4"],
    ]);
    expect(run.results.map((row) => row.result)).toEqual(Array(5).fill("written"));
    expect(run.error).toBeNull();
  });

  it("fills a part up to 25 with rows not sent yet behind the ones that come again", async () => {
    api.align.mockImplementation((items: AlignItem[]) =>
      Promise.resolve([
        ...answer(items.slice(0, 10)),
        ...items.slice(10).map(({ entityId }) => ({ entityId, result: "later" as const })),
      ]),
    );
    const { align } = useAlignNames();

    await align(rows(30));

    const [, second] = api.align.mock.calls.map(([items]) => items.map((row) => row.entityId));
    expect(second).toHaveLength(20);
    expect(second?.[0]).toBe("automation.a10");
    expect(second?.at(-1)).toBe("automation.a29");
  });

  it("stops instead of asking for ever when a part comes back without one row answered", async () => {
    api.align.mockImplementation((items: AlignItem[]) =>
      Promise.resolve(items.map(({ entityId }) => ({ entityId, result: "later" as const }))),
    );
    const { align } = useAlignNames();

    const run = await align(rows(3));

    expect(api.align).toHaveBeenCalledTimes(1);
    expect(run.results.map((row) => row.result)).toEqual(["notTried", "notTried", "notTried"]);
  });

  it("says of the rows it never sent that they were not tried", async () => {
    api.align
      .mockImplementationOnce((items: AlignItem[]) => Promise.resolve(answer(items)))
      .mockRejectedValueOnce(new Error("no answer"));
    const { align } = useAlignNames();

    // 25 written, 25 sent and lost, 5 never sent
    const run = await align(rows(55));

    expect(run.results.filter((row) => row.result === "written")).toHaveLength(25);
    expect(
      run.results.filter((row) => row.result === "notTried").map((row) => row.entityId),
    ).toEqual([
      "automation.a50",
      "automation.a51",
      "automation.a52",
      "automation.a53",
      "automation.a54",
    ]);
  });

  it("lets unsaved edits of a written flow go on from the name now in its file", async () => {
    api.align.mockImplementation((items: AlignItem[]) => Promise.resolve(answer(items)));
    const editor = useEditorStore();
    const renamed = vi.spyOn(editor, "renamed");

    await useAlignNames().align(rows(1));

    expect(renamed).toHaveBeenCalledWith({ entityId: "automation.a0", name: "Neu 0" });
  });
});
