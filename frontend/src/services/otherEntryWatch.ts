/**
 * Tells the app that an answer said "this entity ID is another entry's by now" (`isOtherEntry` in
 * services/api.ts): the page heard nothing of it, so what it shows is old. Services know no stores.
 */
let listener: (() => void) | null = null;

export function watchOtherEntry(onOtherEntry: (() => void) | null): void {
  listener = onOtherEntry;
}

export const reportOtherEntry = (): void => listener?.();
