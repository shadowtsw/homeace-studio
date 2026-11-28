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
});
