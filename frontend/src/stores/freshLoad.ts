import { ref, type Ref } from "vue";

export type FreshLoad = {
  /** Settles once an answer asked for after this call is there (or failed). Never throws. */
  load: () => Promise<void>;
  /** Asks again after a failed try; nothing to do otherwise. */
  loadIfOwed: () => void;
  /** Until the last answer asked for is there. */
  isLoading: Ref<boolean>;
};

/**
 * Loads something HA changes, one request at a time. Asked while one is on its way, it asks once
 * more after it, however many ask: the running one may have been answered before the change
 * (Fund 134). So an older answer never stays, never replaces a newer one, and a busy HA does not
 * pile up requests.
 */
export function createFreshLoad({
  read,
  onError,
}: {
  /** Asks and shows the answer; what it throws goes to `onError`. */
  read: () => Promise<void>;
  onError: (error: unknown) => void;
}): FreshLoad {
  const isLoading = ref(false);
  let running: Promise<void> | null = null;
  /** The one after the running one, for whoever asks meanwhile. */
  let next: Promise<void> | null = null;
  let isOwed = false;

  async function run(): Promise<void> {
    isLoading.value = true;
    isOwed = false;
    try {
      await read();
    } catch (error) {
      isOwed = true;
      onError(error);
    }
    if (next) return;
    running = null;
    isLoading.value = false;
  }

  function start(): Promise<void> {
    next = null;
    running = run();
    return running;
  }

  function load(): Promise<void> {
    if (!running) return start();
    next ??= running.then(start);
    return next;
  }

  function loadIfOwed(): void {
    if (isOwed) void load();
  }

  return { load, loadIfOwed, isLoading };
}
