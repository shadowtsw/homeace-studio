import { useEventListener } from "@vueuse/core";
import { onScopeDispose, type ComputedRef } from "vue";

import { provideUnsavedCheck } from "@/services/authTabs";
import { useAuthStore } from "@/stores/authStore";
import { useStudioStore } from "@/stores/studioStore";
import type { Entry } from "@/types/entry";
import { isTypingPlace } from "@/utils/keyboard";

import { useUnsavedWork } from "./useUnsavedWork";

type UseStudioWindowEventsOptions = {
  /** The open entry; F2 renames it. */
  entry: ComputedRef<Entry | null>;
  /** Entries with unsaved edits: flows, helper settings and scenes. */
  unsavedIds: ComputedRef<Set<string>>;
};

/**
 * Window-wide behaviour of the studio page: F2 renames the open entry, and the browser asks before
 * unsaved edits are lost (entries and blueprint work alike).
 */
export function useStudioWindowEvents({ entry, unsavedIds }: UseStudioWindowEventsOptions): void {
  const studio = useStudioStore();
  const auth = useAuthStore();
  // Blueprint work counts too (Session 36, R36-8)
  const { hasUnsavedWork } = useUnsavedWork();

  const hasUnsaved = (): boolean => unsavedIds.value.size > 0 || hasUnsavedWork.value;

  // Unsaved edits live only in this tab; the browser asks before they are lost. Logging out in the
  // container asked already (SettingsLoginAccount), for every tab: each answers for itself.
  useEventListener(window, "beforeunload", (event: BeforeUnloadEvent) => {
    if (!auth.isLeaving && hasUnsaved()) event.preventDefault();
  });
  onScopeDispose(provideUnsavedCheck(hasUnsaved));

  // F2 renames the open entry: in its list row when it is visible, else in the title. Not while
  // typing, in a field or the code editor (Fund 108), and not when a handler already used it.
  useEventListener(window, "keydown", (event: KeyboardEvent) => {
    if (event.key !== "F2" || event.defaultPrevented || isTypingPlace(event.target)) return;

    const current = entry.value;
    if (!current?.isInRegistry) return;

    event.preventDefault();
    const row = document.querySelector(`[data-entity-id="${CSS.escape(current.entityId)}"]`);
    studio.startRename({ entityId: current.entityId, place: row ? "list" : "title" });
  });
}
