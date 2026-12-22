import { Injectable, type OnModuleInit } from "@nestjs/common";

import type { Entry } from "../entries/entry.model";
import { nameCandidates } from "../entries/names/name-in-file";
import { NameInFileService } from "../entries/names/name-in-file.service";
import { isRecord } from "../common/utils/record";
import type { HomeSnapshot } from "../snapshot/home-snapshot.service";

/** Files read side by side at most: each read parses a whole YAML file in HA. */
const READS_AT_ONCE = 2;

/** What HA says about an entry's name; while it stays the same, so does the file (see below). */
function markOf(entry: Entry, snapshot: HomeSnapshot): string | null {
  const registered = snapshot.registry.find((item) => item.entity_id === entry.entityId);
  // A flow disabled in HA has no config HA runs: only its file tells, so it is read every time
  if (!registered || registered.disabled_by) return null;
  const config = snapshot.configs.get(entry.entityId);
  const alias = isRecord(config) ? config.alias : null;
  return JSON.stringify([registered.name, registered.original_name, alias]);
}

type Candidate = { entry: Entry; ownName: string | null; mark: string | null };

/**
 * The entries of the card "Name in der Datei weicht ab" (0.17.3, question 4b): those whose file says
 * another name HomeAce can write, with that name. Only the few `nameCandidates` are read from their
 * file (`NameInFileService.read`, the one decision). A read is kept while HA says the same about the
 * entry's name (registry name, the name HA loaded, the alias HA runs; HA reloads an entry after its
 * file was saved, so these change with it) and forgotten when HomeAce writes the name itself or an "Angleichen" did
 * not write it (the file was changed by hand without a reload in HA: HA still says the same).
 */
@Injectable()
export class NamesInFilesService implements OnModuleInit {
  private readonly known = new Map<string, { mark: string; alias: string | null }>();

  constructor(private readonly names: NameInFileService) {}

  onModuleInit(): void {
    this.names.written$.subscribe((entityId) => this.known.delete(entityId));
    this.names.checked$.subscribe((entityId) => this.known.delete(entityId));
  }

  /** Entity ID → the name in its file, for the entries where it differs and HomeAce may write it. */
  async differing(snapshot: HomeSnapshot): Promise<Map<string, string>> {
    const ownNames = new Map(snapshot.registry.map((item) => [item.entity_id, item.name]));
    const candidates = nameCandidates(snapshot);
    const found = new Map<string, string>();

    for (let start = 0; start < candidates.length; start += READS_AT_ONCE) {
      const part = candidates.slice(start, start + READS_AT_ONCE);
      await Promise.all(
        part.map(async (entry) => {
          const ownName = ownNames.get(entry.entityId) ?? null;
          const alias = await this.aliasOf({ entry, ownName, mark: markOf(entry, snapshot) });
          if (alias !== null) found.set(entry.entityId, alias);
        }),
      );
    }
    const asked = new Set(candidates.map((entry) => entry.entityId));
    for (const entityId of this.known.keys()) if (!asked.has(entityId)) this.known.delete(entityId);
    return found;
  }

  private async aliasOf({ entry, ownName, mark }: Candidate): Promise<string | null> {
    const kept = this.known.get(entry.entityId);
    if (mark !== null && kept?.mark === mark) return kept.alias;

    // A file that cannot be read now is left out and read again next time
    const state = await this.names.read({ ...entry, ownName }).catch(() => null);
    const alias = state?.status === "differs" ? state.alias : null;
    if (state && mark !== null) this.known.set(entry.entityId, { mark, alias });
    return alias;
  }
}
