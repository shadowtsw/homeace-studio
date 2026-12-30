import type { HomeSnapshot } from "./home-snapshot.service";

/**
 * A flow disabled in HA, or a template helper, that HomeAce could not read, for who lists the users
 * of something.
 */
export type UnreadFlow = {
  entityId: string;
  name: string;
  /**
   * HA did not hand it out this time (always so for a template helper); without it, no file HA hands
   * out has the flow.
   */
  isFailed?: true;
};

/**
 * The automations and scripts disabled in HA and the template helpers that HomeAce could not read,
 * with their names: whether they use something, nobody here knows, and every list of users says so
 * (the tab "Abhängigkeiten", the card "Unbenutzter Helfer", the dialogs that ask before disabling or
 * deleting).
 */
export function unreadFlowsOf({
  snapshot,
  failedHelpers,
}: {
  snapshot: Pick<HomeSnapshot, "entries" | "disabledUnread" | "disabledFailed">;
  /** Entity IDs of template helpers HA did not hand out (`TemplateFormulas.failed`). */
  failedHelpers: readonly string[];
}): UnreadFlow[] {
  const names = new Map(snapshot.entries.map((entry) => [entry.entityId, entry.name]));
  const flowOf = (entityId: string): UnreadFlow => ({
    entityId,
    name: names.get(entityId) ?? entityId,
  });

  return [
    ...snapshot.disabledUnread.map(flowOf),
    ...[...snapshot.disabledFailed, ...failedHelpers].map((id) => ({
      ...flowOf(id),
      isFailed: true as const,
    })),
  ];
}
