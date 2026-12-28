import { Injectable, type OnModuleInit } from "@nestjs/common";

import { isPossibleEntityId } from "../core/entityId";
import { HaConnectionService } from "./ha-connection.service";
import type { HaEntityRegistryEntry, HaEvent, HaState } from "./ha.types";

export const ENTITY_REGISTRY_EVENT = "entity_registry_updated";

/** A new entity ID, given in HA's own UI or by HomeAce. */
export type EntityRename = { from: string; to: string };

/** Older ones are forgotten: a page that slept that long shows the entry as gone, as before 0.18. */
export const RENAMES_MAX = 200;

/**
 * The new entity ID a registry event tells of; null for every other event. HA sends the new one as
 * `entity_id` and the old one as `old_entity_id` (tested on HA 2026.12.3).
 */
export function renameIn({ event_type, data }: HaEvent): EntityRename | null {
  const { entity_id: to, old_entity_id: from } = data;
  if (event_type !== ENTITY_REGISTRY_EVENT) return null;
  if (!isPossibleEntityId(from) || !isPossibleEntityId(to) || from === to) return null;
  return { from, to };
}

/**
 * Which entity has which new ID since this server started (0.18). The lists carry it, so the browser
 * can tell "renamed" from "gone" and take open tabs and unsaved edits along, also when the page was
 * closed meanwhile: whoever renames in HA often leaves HomeAce for it.
 */
@Injectable()
export class RecentRenames implements OnModuleInit {
  /** The ID of today by the old one, the latest rename last. */
  private readonly newIds = new Map<string, string>();

  constructor(private readonly ha: HaConnectionService) {}

  onModuleInit(): void {
    this.ha.subscribe({ eventType: ENTITY_REGISTRY_EVENT, handler: (event) => this.note(event) });
  }

  /** Those whose old ID is free and whose new one exists, by the same answer of HA as the list. */
  among({
    registry,
    states,
  }: {
    registry: HaEntityRegistryEntry[];
    states: HaState[];
  }): EntityRename[] {
    if (this.newIds.size === 0) return [];

    const known = new Set([...registry, ...states].map((item) => item.entity_id));
    return [...this.newIds]
      .filter(([from, to]) => !known.has(from) && known.has(to))
      .map(([from, to]) => ({ from, to }));
  }

  private note(event: HaEvent): void {
    const { action, entity_id: entityId } = event.data;
    const rename = renameIn(event);
    // The ID belongs to another entity from now on, or to none: what was renamed to or from it before
    // must never lead there
    if (!rename) {
      if (action !== "create" && action !== "remove") return;
      this.forget((from, to) => from === entityId || to === entityId);
      return;
    }

    const { from, to } = rename;
    this.newIds.delete(to);
    // Renamed twice: whoever knows the first ID goes straight to the last one
    for (const [older, newer] of this.newIds) if (newer === from) this.newIds.set(older, to);
    this.newIds.delete(from);
    this.newIds.set(from, to);
    const oldest = this.newIds.keys().next();
    if (this.newIds.size > RENAMES_MAX && !oldest.done) this.newIds.delete(oldest.value);
  }

  private forget(isStale: (from: string, to: string) => boolean): void {
    for (const [from, to] of this.newIds) if (isStale(from, to)) this.newIds.delete(from);
  }
}
