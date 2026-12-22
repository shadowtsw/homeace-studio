import { Inject, Injectable, type OnModuleInit } from "@nestjs/common";
import { Subject, type Observable } from "rxjs";

import { isRecord } from "../common/utils/record";
import { HaConnectionService } from "../ha/ha-connection.service";
import type { HaEntityRegistryEntry, HaEvent } from "../ha/ha.types";
import { EDITOR_REPOSITORY } from "./editor.constants";
import { FLOW_KIND, type FlowKind } from "./editor.model";
import type { EditorRepository, StoredRef } from "./repositories/editor.repository";

type Config = Record<string, unknown>;

const FLOW_KINDS: readonly FlowKind[] = [FLOW_KIND.automation, FLOW_KIND.script];
const DOMAIN_SEPARATOR = ".";
/** HA fires it for every service call; a reload of automations or scripts is one. */
const CALL_SERVICE_EVENT = "call_service";
const RELOAD_SERVICE = "reload";

/** "automation.x" → "automation"; null for anything that is no automation or script. */
function flowKindOf(entityId: string): FlowKind | null {
  const domain = entityId.split(DOMAIN_SEPARATOR)[0];
  return FLOW_KINDS.find((kind) => kind === domain) ?? null;
}

/**
 * What a `call_service` event lets HA read from the files again: one automation
 * (`automation.reload` with `id`), or every automation or script. Null for any other call.
 */
export function reloadedBy(event: Pick<HaEvent, "data">): Partial<StoredRef> | null {
  const { domain, service, service_data: sent } = event.data;
  const kind = FLOW_KINDS.find((item) => item === domain);
  if (!kind || service !== RELOAD_SERVICE) return null;
  const id = isRecord(sent) ? sent.id : undefined;
  return typeof id === "string" && id ? { kind, key: id } : { kind };
}

/**
 * The stored configs of the automations and scripts disabled in HA (registry `disabled_by`), read
 * from `automations.yaml` / `scripts.yaml` and kept (0.17.3, Fund 4 of the counter-review of
 * Session 149). HA never sets such a flow up, so only its file has it, and HA hands a file out one
 * flow at a time: for each it reads and parses the whole file (measured on HA 2026.12.3: 76 ms per
 * flow with a file of 300 KB). So each is read once and kept until its file may have changed:
 *
 * - HomeAce wrote or deleted it (`storedWritten$` of the repository, at once),
 * - HA loads the files again (`automation.reload`, `script.reload`, seen as `call_service`: HA's
 *   own editor does that after every save, and so does "YAML neu laden"),
 * - the connection was gone or an event was dropped (a reload may have been missed).
 *
 * A file changed by hand counts from HA's next reload on, like for every flow HA has set up. One
 * whose file does not have it (a package, another YAML file) is kept as missing. Who is disabled
 * says only the registry, never a state.
 */
@Injectable()
export class DisabledFlowFiles implements OnModuleInit {
  /** By kind and storage key; a read in progress is shared. */
  private readonly kept = new Map<string, Promise<Config | null>>();
  private readonly forgotten = new Subject<void>();

  /** Fires when a kept read was dropped: who built on it reads again. */
  readonly changed$: Observable<void> = this.forgotten;

  constructor(
    @Inject(EDITOR_REPOSITORY)
    private readonly editor: Pick<EditorRepository, "loadStoredConfig" | "storedWritten$">,
    // The class itself, no Pick<>: Nest finds the provider by the type it sees here
    private readonly ha: HaConnectionService,
  ) {}

  onModuleInit(): void {
    this.editor.storedWritten$.subscribe((ref) => this.forget(ref));
    this.ha.subscribe({
      eventType: CALL_SERVICE_EVENT,
      handler: (event) => {
        const reloaded = reloadedBy(event);
        if (reloaded) this.forget(reloaded);
      },
    });
    this.ha.onRestored(() => this.forget());
    this.ha.onEventDropped(() => this.forget());
  }

  /** Drops what is kept of one flow, of one kind, or of all. */
  forget({ kind, key }: Partial<StoredRef> = {}): void {
    const before = this.kept.size;

    if (kind && key) this.kept.delete(idOf({ kind, key }));
    else if (kind) {
      for (const id of [...this.kept.keys()])
        if (id.startsWith(idOf({ kind, key: "" }))) this.kept.delete(id);
    } else this.kept.clear();

    if (this.kept.size !== before) this.forgotten.next();
  }

  /**
   * The stored config of every automation and script the registry has as disabled, by entity ID.
   * One after the other per file: HA parses the whole file for each. One that cannot be read (its
   * file does not have it, HA does not answer) is left out; only an answer of HA is kept.
   */
  async storedOf(registry: readonly HaEntityRegistryEntry[]): Promise<Map<string, Config>> {
    const wanted = registry.flatMap((entry) => {
      const kind = flowKindOf(entry.entity_id);
      if (!entry.disabled_by || !kind || !entry.unique_id) return [];
      return [{ kind, key: entry.unique_id, entityId: entry.entity_id }];
    });
    const found = new Map<string, Config>();

    await Promise.all(
      FLOW_KINDS.map(async (kind) => {
        for (const flow of wanted.filter((item) => item.kind === kind)) {
          const stored = await this.read(flow);
          if (stored) found.set(flow.entityId, stored);
        }
      }),
    );
    this.keepOnly(new Set(wanted.map(idOf)));

    return found;
  }

  private read(ref: StoredRef): Promise<Config | null> {
    const id = idOf(ref);
    const kept = this.kept.get(id);
    if (kept) return kept.catch(() => null);

    const reading = this.editor.loadStoredConfig(ref);
    this.kept.set(id, reading);
    return reading.catch(() => {
      // HA did not answer: not kept, the next one asks again
      if (this.kept.get(id) === reading) this.kept.delete(id);
      return null;
    });
  }

  /** A flow that is enabled again or deleted is not kept any longer. */
  private keepOnly(ids: ReadonlySet<string>): void {
    for (const id of [...this.kept.keys()]) if (!ids.has(id)) this.kept.delete(id);
  }
}

const idOf = ({ kind, key }: StoredRef): string => `${kind}:${key}`;
