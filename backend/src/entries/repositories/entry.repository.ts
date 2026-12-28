import type { HaList } from "../../common/api/ha-list";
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

/** The two names HA's registry keeps of an entry. */
export type EntryNames = {
  /**
   * The name the user gave the entry; null when it has none (HA shows the name of the entry's file
   * or integration then).
   */
  ownName: string | null;
  /** The name HA loaded from the entry's file or integration last (`original_name`). */
  loadedName: string | null;
};

export interface EntryRepository {
  findAll(): Promise<Entry[]>;
  /** The same, with whether HA is still starting and may be missing some. */
  findList(): Promise<HaList<Entry>>;
  findOne(entityId: string): Promise<Entry | null>;
  /** Writes name, icon, area and labels to HA's entity registry; missing fields stay. */
  update(options: UpdateEntryOptions): Promise<void>;
  /** Whether HA has this area. */
  hasArea(areaId: string): Promise<boolean>;
  /** Fields only `entity_registry/get` has (aliases); null when HA has no registry entry for it. */
  findDetails(entityId: string): Promise<EntryDetails | null>;
  /** The entry's names in HA's registry, read now; both null when HA has no registry entry for it. */
  findNames(entityId: string): Promise<EntryNames>;
  /** Calls an HA service for one entity, e.g. `automation.turn_off`. */
  callService(options: CallServiceOptions): Promise<void>;
}
