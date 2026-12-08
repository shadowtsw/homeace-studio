import { EMPTY_OVERLAY, type Overlay } from "../overlay/overlay.model";
import type { OverlayRepository } from "../overlay/repositories/overlay.repository";
import { DEMO_LIMITS } from "./demo.constants";
import { DemoLimitError } from "./demo-limit.error";

/** Items of a list or table; 0 for anything else. */
function sizeOf(value: unknown): number {
  if (Array.isArray(value)) return value.length;
  if (typeof value === "object" && value !== null) return Object.keys(value).length;

  return 0;
}

/**
 * The first list or table of the overlay (favorites, notes, folders without entries, …) that grew
 * past `DEMO_LIMITS.overlayItems`; null when none did. One that was already that long may stay.
 */
export function overgrownField({
  before,
  after,
}: {
  before: Overlay;
  after: Overlay;
}): string | null {
  const fields = Object.keys(after) as (keyof Overlay)[];

  return (
    fields.find((field) => {
      const size = sizeOf(after[field]);
      return size > DEMO_LIMITS.overlayItems && size > sizeOf(before[field]);
    }) ?? null
  );
}

/**
 * Overlay of demo mode: kept in memory, so a demo never touches the real overlay file. Its lists
 * and tables and its whole size have an upper limit, like the invented home itself.
 */
export class MemoryOverlayRepository implements OverlayRepository {
  private overlay: Overlay;

  constructor(initial: Partial<Overlay>) {
    this.overlay = { ...structuredClone(EMPTY_OVERLAY), ...structuredClone(initial) };
  }

  read(): Promise<Overlay> {
    return Promise.resolve(structuredClone(this.overlay));
  }

  update(change: (overlay: Overlay) => Overlay): Promise<Overlay> {
    // Synchronous in memory, so changes cannot overlap.
    const changed = change(structuredClone(this.overlay));
    const field = overgrownField({ before: this.overlay, after: changed });
    if (field) return Promise.reject(new DemoLimitError(field));

    // Counting alone lets every item be as large as a request; a change that only shrinks it passes
    const length = JSON.stringify(changed).length;
    if (length > DEMO_LIMITS.overlayJsonLength && length > JSON.stringify(this.overlay).length) {
      return Promise.reject(new DemoLimitError("overlay size"));
    }

    this.overlay = changed;

    return this.read();
  }
}
