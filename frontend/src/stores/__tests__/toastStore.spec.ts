import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useToastStore } from "@/stores/toastStore";

describe("toastStore", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the same words only once at a time", () => {
    const toasts = useToastStore();

    toasts.show({ text: "Keine Antwort", tone: "error" });
    toasts.show({ text: "Keine Antwort", tone: "error" });
    toasts.show({ text: "Gespeichert" });

    expect(toasts.toasts.map((toast) => toast.text)).toEqual(["Keine Antwort", "Gespeichert"]);
  });

  it("keeps a second line with the text (0.17.3, C5: a new entity ID after bringing one back)", () => {
    const toasts = useToastStore();

    toasts.show({ text: "Wieder da", detail: "Neue ID: automation.b" });

    expect(toasts.toasts[0]).toMatchObject({ text: "Wieder da", detail: "Neue ID: automation.b" });
    // It needs reading: it stays as long as one with "Rückgängig"
    vi.advanceTimersByTime(5000);
    expect(toasts.toasts).toHaveLength(1);
  });

  it("shows the same words again when each takes back its own (0.17.1)", () => {
    const toasts = useToastStore();
    const undo = [vi.fn<() => void>(), vi.fn<() => void>()];

    const ids = undo.map((run) => toasts.show({ text: "Gelöscht", undo: run }));

    expect(toasts.toasts.map((toast) => toast.id)).toEqual(ids);
    toasts.toasts[0]?.undo?.();
    expect(undo.map((run) => run.mock.calls.length)).toEqual([1, 0]);
  });

  it("shows the words again once the first toast is gone", () => {
    const toasts = useToastStore();

    toasts.show({ text: "Gespeichert" });
    vi.advanceTimersByTime(10_000);
    toasts.show({ text: "Gespeichert" });

    expect(toasts.toasts).toHaveLength(1);
  });

  it("keeps a toast with a button longer", () => {
    const toasts = useToastStore();

    toasts.show({
      text: "Keine Antwort",
      tone: "error",
      action: { label: "Neu laden", run: vi.fn<() => void>() },
    });
    vi.advanceTimersByTime(10_000);

    expect(toasts.toasts).toHaveLength(1);
    vi.advanceTimersByTime(3_000);
    expect(toasts.toasts).toHaveLength(0);
  });

  // Fund 4 of the counter-review of Session 154: the names of the entries still on the old ID were
  // gone after 6 s, and they stand nowhere else
  it("keeps a toast that names what the user has to find as long as one with a button", () => {
    const toasts = useToastStore();

    toasts.show({ text: "„Flur“ nennt noch die alte ID", tone: "error", isLong: true });
    vi.advanceTimersByTime(10_000);

    expect(toasts.toasts).toHaveLength(1);
    vi.advanceTimersByTime(3_000);
    expect(toasts.toasts).toHaveLength(0);
  });
});
