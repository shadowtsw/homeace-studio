import { DEMO_LIMITS } from "./demo.constants";
import { DemoLimitError } from "./demo-limit.error";
import { MemoryOverlayRepository } from "./memory-overlay.repository";

const FULL = Array.from({ length: DEMO_LIMITS.overlayItems }, (_, n) => `light.lamp_${n}`);

describe("MemoryOverlayRepository (demo)", () => {
  it("refuses a list that grows past the limit and keeps the old state", async () => {
    const repository = new MemoryOverlayRepository({ favorites: FULL });

    await expect(
      repository.update((current) => ({
        ...current,
        favorites: [...current.favorites, "light.one_more"],
      })),
    ).rejects.toThrow(DemoLimitError);
    expect((await repository.read()).favorites).toHaveLength(DEMO_LIMITS.overlayItems);
  });

  it("refuses a table that grows past the limit", async () => {
    const notes = Object.fromEntries(FULL.map((id) => [id, "note"]));
    const repository = new MemoryOverlayRepository({ notes });

    await expect(
      repository.update((current) => ({
        ...current,
        notes: { ...current.notes, "light.one_more": "note" },
      })),
    ).rejects.toThrow(DemoLimitError);
  });

  it("refuses an overlay that grows past its size, and lets it shrink again", async () => {
    const long = "x".repeat(DEMO_LIMITS.overlayJsonLength / 4);
    const repository = new MemoryOverlayRepository({ notes: { a: long, b: long, c: long } });

    await expect(
      repository.update((current) => ({ ...current, notes: { ...current.notes, d: long } })),
    ).rejects.toThrow(DemoLimitError);
    expect(Object.keys((await repository.read()).notes)).toEqual(["a", "b", "c"]);
    await expect(
      repository.update((current) => ({ ...current, notes: { a: long } })),
    ).resolves.toBeDefined();
  });

  it("lets a full list shrink and change in place", async () => {
    const repository = new MemoryOverlayRepository({ favorites: FULL });

    await repository.update((current) => ({ ...current, favorites: current.favorites.slice(1) }));
    await repository.update((current) => ({
      ...current,
      favorites: [...current.favorites, "light.again"],
    }));

    expect((await repository.read()).favorites).toHaveLength(DEMO_LIMITS.overlayItems);
  });
});
