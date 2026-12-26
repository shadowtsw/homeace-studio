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
  /** A second line under the text, plain text (a new entity ID after bringing one back, C5). */
  detail?: string;
  tone: ToastTone;
  /** Shows "Rückgängig"; the toast then stays a bit longer. */
  undo?: () => void;
  /** Another button in the toast, e.g. "Neu laden"; the toast then stays a bit longer. */
  action?: ToastAction;
};

export type ToastOptions = Omit<Toast, "id" | "tone"> & {
  tone?: ToastTone;
  /**
   * Stays as long as one with a button: it names things the user has to find afterwards and that
   * stand nowhere else (the entries still on the old ID after "Entity-ID ändern").
   */
  isLong?: boolean;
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
  function show({ text, detail, tone = "success", undo, action, isLong }: ToastOptions): number {
    // The same words twice at once say nothing new (e.g. several requests that got no answer). With
    // "Rückgängig" they do: each takes back its own (two blocks deleted one after the other)
    const same = toasts.value.find((toast) => toast.text === text && toast.tone === tone);
    if (same && !undo) return same.id;

    const id = nextId++;
    toasts.value = [
      ...toasts.value,
      { id, text, ...(detail ? { detail } : {}), tone, undo, action },
    ];
    setTimeout(() => dismiss(id), durationOf({ tone, detail, undo, action, isLong }));
    return id;
  }

  function dismiss(id: number): void {
    toasts.value = toasts.value.filter((toast) => toast.id !== id);
  }

  return { toasts, show, dismiss };
});

function durationOf({
  tone,
  detail,
  undo,
  action,
  isLong,
}: Omit<ToastOptions, "text"> & { tone: ToastTone }): number {
  if (action || isLong) return ACTION_DURATION_MS;

  // A second line needs reading, like a toast with "Rückgängig"
  return undo || detail ? UNDO_DURATION_MS : TOAST_DURATION_MS[tone];
}
