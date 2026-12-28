import { useKnownEntries } from "@/composables/detailTabs/useKnownEntries";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useToastStore } from "@/stores/toastStore";
import type { EntityIdMove } from "@/utils/drafts";
import { goneText } from "@/utils/entries/goneText";
import type { Listed } from "@/utils/entries/listChanges";
import { newIdText } from "@/utils/entries/newIdText";

type Displaced = Listed & { isShown: boolean };

/**
 * A group takes over the ID of its lamp ("light.living_room"): the entry list shows the group's new
 * ID, but only the entity list knows where the lamp went, and it is read later. A tab with the lamp
 * loses its ID to the group's tab until then; afterwards it comes back under its own new ID, behind
 * the others unless it was the shown one (part of `useGoneEntries`, Fund 132).
 */
export function useDisplacedTabs({
  howOpen,
}: {
  howOpen: (entityId: string) => "shown" | "behind" | null;
}) {
  const lookups = useLookupsStore();
  const detailTabs = useDetailTabsStore();
  const toasts = useToastStore();
  const { entityOf } = useKnownEntries();
  let displaced: Displaced[] = [];

  /** Before the tabs move: whose ID goes to another entry without being told where it is now. */
  function note(moves: readonly EntityIdMove[]): void {
    const moving = new Set(moves.filter(({ from }) => howOpen(from)).map(({ from }) => from));
    const taken = moves.filter(({ from, to }) => moving.has(from) && !moving.has(to));
    displaced = taken.flatMap(({ to }) => {
      const open = howOpen(to);
      if (!open) return [];
      const { name, registryId } = entityOf(to) ?? { name: to };
      return [{ entityId: to, name, registryId, isShown: open === "shown" }];
    });
  }

  async function bringBack(): Promise<void> {
    const lost = displaced;
    displaced = [];
    if (lost.length === 0) return;

    await lookups.loadEntities(true);
    const known = [...lookups.entities, ...lookups.disabledEntities];
    for (const { registryId, name, isShown } of lost) {
      const now = known.find((item) => registryId && item.registryId === registryId);
      const isBack = now && detailTabs.bringBack({ entityId: now.entityId, isShown });
      const text = isBack
        ? newIdText([{ name: now.name, to: now.entityId, hadEdits: false }])
        : goneText([{ name, hadEdits: false, open: "behind" }]);
      toasts.show({ text, tone: "info" });
    }
  }

  return { note, bringBack };
}
