import type { Entry, EntryChanges, EntryDetails } from "../entry.model";

export type UpdateEntryOptions = {
  entityId: string;
  changes: EntryChanges;
};

export type CallServiceOptions = {
  domain: string;
  service: string;
  entityId: string;
};

export interface EntryRepository {
  findAll(): Promise<Entry[]>;
  findOne(entityId: string): Promise<Entry | null>;
  /** Writes name, icon, area and labels to HA's entity registry; missing fields stay. */
  update(options: UpdateEntryOptions): Promise<void>;
  /** Whether HA has this area. */
  hasArea(areaId: string): Promise<boolean>;
  /** Fields only `entity_registry/get` has (aliases); null when HA has no registry entry for it. */
  findDetails(entityId: string): Promise<EntryDetails | null>;
  /**
   * The name the user gave the entry in HA's registry, read now; null when it has none (HA shows the
   * name of the entry's file or integration then) or HA has no registry entry for it.
   */
  findOwnName(entityId: string): Promise<string | null>;
  /** Calls an HA service for one entity, e.g. `automation.turn_off`. */
  callService(options: CallServiceOptions): Promise<void>;
}
