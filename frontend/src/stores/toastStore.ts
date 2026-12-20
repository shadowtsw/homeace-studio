import { defineStore } from "pinia";
import { ref } from "vue";

/** "info" is for news without a result yet, e.g. "Home Assistant antwortet gerade langsam". */
export type ToastTone = "success" | "error" | "info";

export type ToastAction = {
  label: string;
  run: () => void;
};

export type Toast = {
  id: number;
  text: string;
  tone: ToastTone;
  /** Shows "Rückgängig"; the toast then stays a bit longer. */
  undo?: () => void;
  /** Another button in the toast, e.g. "Neu laden"; the toast then stays a bit longer. */
  action?: ToastAction;
};

/** Errors stay a bit longer, because they usually need reading. */
const TOAST_DURATION_MS: Record<ToastTone, number> = { success: 3200, error: 6000, info: 5000 };
const UNDO_DURATION_MS = 6500;
const ACTION_DURATION_MS = 12_000;

/** Short feedback at the bottom of the screen ("Verschoben", "Umbenennen fehlgeschlagen"). */
export const useToastStore = defineStore("toast", () => {
  const toasts = ref<Toast[]>([]);
  let nextId = 1;

  /** Answers the message's ID, for `dismiss`. */
  function show({
    text,
    tone = "success",
    undo,
    action,
  }: {
    text: string;
    tone?: ToastTone;
    undo?: () => void;
    action?: ToastAction;
  }): number {
    // The same words twice at once say nothing new (e.g. several requests that got no answer). With
    // "Rückgängig" they do: each takes back its own (two blocks deleted one after the other)
    const same = toasts.value.find((toast) => toast.text === text && toast.tone === tone);
    if (same && !undo) return same.id;

    const id = nextId++;
    toasts.value = [...toasts.value, { id, text, tone, undo, action }];
    setTimeout(() => dismiss(id), durationOf({ tone, undo, action }));
    return id;
  }

  function dismiss(id: number): void {
    toasts.value = toasts.value.filter((toast) => toast.id !== id);
  }

  return { toasts, show, dismiss };
});

function durationOf({
  tone,
  undo,
  action,
}: {
  tone: ToastTone;
  undo?: () => void;
  action?: ToastAction;
}): number {
  if (action) return ACTION_DURATION_MS;

  return undo ? UNDO_DURATION_MS : TOAST_DURATION_MS[tone];
}
