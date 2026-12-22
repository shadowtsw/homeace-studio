import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AlignItem, AlignResult } from "@/services/entriesService";
import { useEditorStore } from "@/stores/editorStore";

import { useAlignNames } from "../useAlignNames";

const api = vi.hoisted(() => ({
  align: vi.fn<(items: AlignItem[]) => Promise<AlignResult[]>>(),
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

    expect(run.results).toHaveLength(25);
    expect(run.error).toBeInstanceOf(Error);
    expect(progress.value).toBeNull();
    expect(api.checkup).toHaveBeenCalled();
  });

  it("lets unsaved edits of a written flow go on from the name now in its file", async () => {
    api.align.mockImplementation((items: AlignItem[]) => Promise.resolve(answer(items)));
    const editor = useEditorStore();
    const renamed = vi.spyOn(editor, "renamed");

    await useAlignNames().align(rows(1));

    expect(renamed).toHaveBeenCalledWith({ entityId: "automation.a0", name: "Neu 0" });
  });
});
