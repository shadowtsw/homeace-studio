import { randomUUID } from "node:crypto";

import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { forEachLimited } from "src/common/utils/for-each-limited";
import { hasUnsafeInteger } from "src/common/utils/unsafe-integer";
import { MESSAGE_ID } from "src/messages/message-ids";
import { isHaAway } from "../ha/ha-away";
import { HaConnectionService } from "../ha/ha-connection.service";
import { numberNotExact } from "../ha/ha-rest.service";
import type { HaEvent } from "../ha/ha.types";
import type { VersionTargetRepository } from "./repositories/version-target.repository";
import type { VersionsRepository } from "./repositories/versions.repository";
import { VersionRestoreGuard } from "./restore-guard";
import {
  addVersion,
  applyRenames,
  closeOpenVersion,
  isOpen,
  nameVersion,
  sameConfig,
} from "./version-history";
import {
  CALL_SERVICE_EVENT,
  REGISTRY_EVENT,
  REGISTRY_REMOVE,
  COMPARE_CONCURRENCY,
  MAX_NAMED_VERSIONS,
  MAX_UNNAMED_VERSIONS,
  RELOAD_DOMAINS,
  RELOAD_EVENTS,
  RELOAD_SERVICE,
  RELOAD_SETTLE_MS,
  VERSION_TARGET_REPOSITORY,
  DAY_MS,
  TRASH_DAYS,
  VERSIONS_CLOCK,
  VERSIONS_REPOSITORY,
} from "./versions.constants";
import {
  VERSION_KIND,
  VERSION_SOURCE,
  type DeletedWhere,
  type EntityRename,
  type RecordSavedOptions,
  type VersionKind,
  type Version,
  type VersionHistory,
  type VersionRef,
  type VersionUser,
} from "./versions.model";

/** How long a save in HomeAce Studio keeps the compare after HA's reload from calling it "outside". */
const OWN_SAVE_GRACE_MS = 15_000;

/** What the UI gets: the versions, oldest first, and which one is still open. */
export type VersionsView = {
  ref: VersionRef;
  versions: Version[];
  /** The version later saves in HomeAce Studio still join, if any. */
  openVersionId: string | null;
};

/** An entry in the trash, for "Kürzlich gelöscht". */
export type TrashItem = {
  kind: VersionKind;
  key: string;
  /** The entity ID it had. */
  entityId: string;
  name: string;
  deletedAt: string;
  where: DeletedWhere;
  /** Days until it is removed for good. */
  daysLeft: number;
  versionCount: number;
};

export type RestoreResult = VersionsView & {
  /** Entity IDs that were renamed since that version and were replaced by their current ones. */
  renamed: EntityRename[];
};

/**
 * Keeps earlier versions of automations, scripts and scenes ("Git light"). A version is taken when
 * HomeAce Studio saves, when HA reports a reload and the stored config changed (HA's editor, a YAML
 * file, another tool), and on start for changes while HomeAce Studio was not running.
 *
 * Versions hold whole configs, so they are only reachable through the app's own API, never through
 * the AI access (MCP).
 */
/** What a compare calls the changes it finds. */
type CompareSource = typeof VERSION_SOURCE.outside | typeof VERSION_SOURCE.offline;

@Injectable()
export class VersionsService implements OnModuleInit, OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(VersionsService.name);
  /** Storage keys HomeAce Studio just saved, until this time (epoch ms). */
  private readonly ownSaves = new Map<string, number>();
  private compareTimer: NodeJS.Timeout | null = null;
  private comparing: Promise<void> = Promise.resolve();
  /**
   * Whether a compare got through since the start. Until then a compare finds what changed while
   * HomeAce Studio could not look (`offline`), e.g. HA was not up yet when it started (A1-05).
   */
  private hasCompared = false;
  /** The source of the planned compare; "offline" wins, it also covers the time before. */
  private plannedSource: CompareSource = VERSION_SOURCE.outside;

  constructor(
    @Inject(VERSIONS_REPOSITORY) private readonly versions: VersionsRepository,
    @Inject(VERSION_TARGET_REPOSITORY) private readonly target: VersionTargetRepository,
    @Inject(VERSIONS_CLOCK) private readonly now: () => number,
    private readonly ha: HaConnectionService,
    private readonly guard: VersionRestoreGuard,
  ) {}

  onModuleInit(): void {
    const handler = (event: HaEvent): void => {
      if (isReload(event) || isRemoval(event)) this.scheduleCompare();
    };
    for (const eventType of [...RELOAD_EVENTS, CALL_SERVICE_EVENT, REGISTRY_EVENT]) {
      this.ha.subscribe({ eventType, handler });
    }
    // Back after a drop (HA restarted, or was not up at the start): look again, nothing was heard
    this.ha.onRestored(() =>
      this.scheduleCompare(this.hasCompared ? VERSION_SOURCE.outside : VERSION_SOURCE.offline),
    );
  }

  /** Catches what changed while HomeAce Studio was not running; never holds up the start. */
  onApplicationBootstrap(): void {
    void this.compareAll(VERSION_SOURCE.offline);
  }

  onModuleDestroy(): void {
    if (this.compareTimer) clearTimeout(this.compareTimer);
  }

  /**
   * Takes a version after HomeAce Studio saved an entry: the config as HA stored it, so it never
   * differs from what the next compare reads. Never throws; a failure only costs the version.
   *
   * @returns Whether the versions hold that state now; false for an entry that keeps none.
   * @throws only with `whenHaAway: "throw"`: HA being away or too slow, which is no failed version.
   */
  async recordSaved({ entityId, user, whenHaAway }: RecordSavedOptions): Promise<boolean> {
    try {
      const ref = await this.target.resolveRef(entityId);
      if (!ref) return false;

      this.ownSaves.set(refId(ref), this.now() + OWN_SAVE_GRACE_MS);
      const stored = await this.target.loadStoredConfig(ref);
      if (!stored) return false;

      await this.versions.update({
        ref,
        change: (history) =>
          addVersion({
            history: withRef({ history, ref }),
            config: stored,
            source: VERSION_SOURCE.homeace,
            now: this.now(),
            newId: randomUUID,
            user,
          }),
      });
      return true;
    } catch (error) {
      if (whenHaAway === "throw" && isHaAway(error)) throw error;
      this.logger.warn(`No version for ${entityId}: ${String(error)}`);
      return false;
    }
  }

  /**
   * Keeps what HA stores now as a version, before HomeAce writes an entry on its own
   * (`keepVersionBefore`). It is no save of HomeAce, so unlike `recordSaved` it starts no grace: a
   * write HA refuses afterwards would else hide a change from outside for 15 s (0.17.3, Session
   * 217). A state no compare has seen yet becomes `outside`, as before bringing a version back, and
   * never joins (and replaces) the open version of a save in HomeAce.
   *
   * @returns Whether the versions hold that state now; false for an entry that keeps none.
   * @throws only with `whenHaAway: "throw"`: HA being away or too slow, which is no failed version.
   */
  async keepCurrent({ entityId, whenHaAway }: Omit<RecordSavedOptions, "user">): Promise<boolean> {
    try {
      const ref = await this.target.resolveRef(entityId);
      if (!ref) return false;

      const stored = await this.target.loadStoredConfig(ref);
      if (!stored) return false;

      await this.keepLatest({ ref, config: stored });
      return true;
    } catch (error) {
      if (whenHaAway === "throw" && isHaAway(error)) throw error;
      this.logger.warn(`No version of ${entityId} before the write: ${String(error)}`);
      return false;
    }
  }

  /** Remembers a renamed entity ID, so older versions can be brought back with the new one. */
  async recordRename({ from, to }: { from: string; to: string }): Promise<void> {
    try {
      await this.versions.addRename({ from, to, at: new Date(this.now()).toISOString() });
    } catch (error) {
      this.logger.warn(`Rename ${from} → ${to} not kept for versions: ${String(error)}`);
    }
  }

  /**
   * The versions of an entry. An entry HomeAce Studio has not seen yet gets its first version now.
   *
   * @throws NotFoundException `VERSIONS_UNSUPPORTED` for entries that keep no versions.
   */
  async list(entityId: string): Promise<VersionsView> {
    const ref = await this.requireRef(entityId);
    const stored = await this.versions.read(ref);
    if (stored && stored.versions.length > 0) return this.view(withRef({ history: stored, ref }));

    const config = await this.target.loadStoredConfig(ref);
    if (!config) throw unsupported(entityId);

    const history = await this.versions.update({
      ref,
      change: (current) =>
        addVersion({
          history: withRef({ history: current, ref }),
          config,
          source: VERSION_SOURCE.base,
          now: this.now(),
          newId: randomUUID,
        }),
    });
    return this.view(history);
  }

  /**
   * Gives a version a name (kept beyond the limit), renames it, or takes the name away (null).
   *
   * @throws NotFoundException `VERSION_NOT_FOUND`; BadRequestException `VERSION_NAMES_FULL`;
   *   ConflictException `VERSION_WOULD_DROP` (unnaming would delete it and `confirmDrop` is not set).
   */
  async name({
    entityId,
    versionId,
    name,
    confirmDrop = false,
  }: {
    entityId: string;
    versionId: string;
    name: string | null;
    confirmDrop?: boolean;
  }): Promise<VersionsView> {
    const ref = await this.requireRef(entityId);
    // Filled inside the queued change, read after it; an object, so TypeScript does not narrow it.
    const outcome: { failure: "notFound" | "tooManyNamed" | "wouldDrop" | null } = {
      failure: null,
    };

    const history = await this.versions.update({
      ref,
      change: (current) => {
        const result = nameVersion({ history: current, versionId, name, allowDrop: confirmDrop });
        if (result.ok) return result.history;

        outcome.failure = result.reason;
        return current;
      },
    });

    if (outcome.failure === "notFound") throw versionNotFound(versionId);
    if (outcome.failure === "wouldDrop") {
      throw new ConflictException(
        apiError({
          message: MESSAGE_ID.versionWouldDrop,
          details: { params: { max: MAX_UNNAMED_VERSIONS } },
        }),
      );
    }
    if (outcome.failure === "tooManyNamed") {
      throw new BadRequestException(
        apiError({
          message: MESSAGE_ID.versionNamesFull,
          details: { params: { max: MAX_NAMED_VERSIONS } },
        }),
      );
    }
    return this.view(history);
  }

  /** Closes the open version, so the next save in HomeAce Studio starts a new one. */
  async closeOpen(entityId: string): Promise<VersionsView> {
    const ref = await this.requireRef(entityId);
    const history = await this.versions.update({ ref, change: closeOpenVersion });

    return this.view(history);
  }

  /**
   * Brings an earlier version back: writes it to HA and keeps it as a new version, so the state
   * before stays in the list and bringing back can be undone. Entity IDs renamed since then are
   * replaced by their current ones.
   *
   * @throws NotFoundException `VERSION_NOT_FOUND`; what `VersionRestoreGuard` refuses (Fund 80).
   */
  async restore({
    entityId,
    versionId,
    user,
  }: {
    entityId: string;
    versionId: string;
    user?: VersionUser;
  }): Promise<RestoreResult> {
    const ref = await this.requireRef(entityId);
    const stored = await this.versions.read(ref);
    const version = stored?.versions.find((item) => item.id === versionId);
    if (!version) throw versionNotFound(versionId);

    const renames = await this.versions.readRenames();
    const { config, applied } = applyRenames({
      config: version.config,
      renames,
      since: version.at,
    });
    // The id ties an automation or scene to its entity; it never changes, whatever the version says.
    const toSave = ref.kind === VERSION_KIND.script ? config : { ...config, id: ref.key };
    await this.guard.check({ kind: ref.kind, config: toSave });

    // What HA has now stays a version, also when no compare has seen it yet (a change from outside a
    // moment ago, or one within the grace after an own save); the dialog promises it stays.
    const before = await this.target.loadStoredConfig(ref);
    if (before) await this.keepLatest({ ref, config: before });

    await this.writeOwn({
      ref,
      write: () => this.target.saveStoredConfig({ ref, config: toSave }),
    });
    const savedConfig = (await this.target.loadStoredConfig(ref)) ?? toSave;

    const history = await this.versions.update({
      ref,
      change: (current) =>
        addVersion({
          history: closeOpenVersion(withRef({ history: current, ref })),
          config: savedConfig,
          source: VERSION_SOURCE.restore,
          now: this.now(),
          newId: randomUUID,
          user,
          restoredFrom: version,
        }),
    });
    this.logger.log(`Brought back version ${versionId} of ${entityId}`);

    return { ...this.view(history), renamed: applied };
  }

  /**
   * Compares every stored config with its newest version and keeps changes as versions. Runs on
   * start (`offline`) and after HA reloads (`outside`); one compare at a time.
   */
  compareAll(source: typeof VERSION_SOURCE.outside | typeof VERSION_SOURCE.offline): Promise<void> {
    const run = this.comparing.then(() => this.runCompare(source));
    this.comparing = run.catch(() => undefined);

    return run;
  }

  private scheduleCompare(source: CompareSource = VERSION_SOURCE.outside): void {
    if (this.compareTimer) clearTimeout(this.compareTimer);
    if (this.plannedSource !== VERSION_SOURCE.offline) this.plannedSource = source;
    this.compareTimer = setTimeout(() => {
      this.compareTimer = null;
      const planned = this.plannedSource;
      this.plannedSource = VERSION_SOURCE.outside;
      void this.compareAll(planned);
    }, RELOAD_SETTLE_MS);
  }

  private async runCompare(
    source: typeof VERSION_SOURCE.outside | typeof VERSION_SOURCE.offline,
  ): Promise<void> {
    try {
      const since = await this.versions.readLastSeen();
      const refs = await this.target.listRefs();
      let changed = 0;

      await forEachLimited({
        items: refs,
        limit: COMPARE_CONCURRENCY,
        task: async (ref) => {
          // One entry HA cannot hand out or a broken history file must not stop all the others.
          try {
            if (await this.compareOne({ ref, source, since })) changed++;
          } catch (error) {
            this.logger.warn(`Versions compare of ${ref.entityId} failed: ${String(error)}`);
          }
        },
      });

      await this.sweepTrash(refs);
      await this.versions.writeLastSeen(new Date(this.now()).toISOString());
      this.hasCompared = true;
      if (changed > 0)
        this.logger.log(`Versions: ${changed} changed ${source} (${refs.length} checked)`);
    } catch (error) {
      this.logger.warn(`Versions compare failed: ${String(error)}`);
    }
  }

  /** @returns Whether a version was added. */
  private async compareOne({
    ref,
    source,
    since,
  }: {
    ref: VersionRef;
    source: typeof VERSION_SOURCE.outside | typeof VERSION_SOURCE.offline;
    since: string | null;
  }): Promise<boolean> {
    const ownUntil = this.ownSaves.get(refId(ref));
    if (ownUntil !== undefined && this.now() < ownUntil) return false;

    const config = await this.target.loadStoredConfig(ref);
    if (!config) return false;

    const stored = await this.versions.read(ref);
    const newest = stored?.versions.at(-1);
    if (newest && sameConfig(newest.config, config)) {
      // Made again with the same key and content (a script of the same name): it is no longer deleted
      if (stored?.deleted)
        await this.versions.update({ ref, change: (history) => withRef({ history, ref }) });
      return false;
    }

    const isFirst = !newest;
    const firstSource = isFirst ? VERSION_SOURCE.base : source;
    const offlineSince = !isFirst && source === VERSION_SOURCE.offline ? since : null;

    await this.versions.update({
      ref,
      change: (history) =>
        addVersion({
          history: withRef({ history, ref }),
          config,
          source: firstSource,
          now: this.now(),
          newId: randomUUID,
          since: offlineSince ?? undefined,
        }),
    });
    return !isFirst;
  }

  /**
   * Before HomeAce Studio deletes an entry: keeps its last config, so the trash can bring it back.
   * Returns the ref to mark as deleted afterwards.
   *
   * @throws ServiceUnavailableException `TRASH_NOT_KEPT` when no backup could be kept (no place for
   *   versions, a write error, a broken file). The caller must then not delete: the app promises 30
   *   days in "Kürzlich gelöscht", and HA itself has no trash (owner 29.11.).
   */
  async prepareDelete(entityId: string): Promise<VersionRef> {
    try {
      const ref = await this.target.resolveRef(entityId);
      if (!ref) throw new Error("no version place for this entry");

      const config = await this.target.loadStoredConfig(ref);
      // The trash could only bring it back with the rounded number
      if (hasUnsafeInteger(config)) throw numberNotExact();
      // No stored config: the last known version is the one in the trash
      if (config) await this.keepLatest({ ref, config });
      return ref;
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      this.logger.warn(`No trash entry prepared for ${entityId}, not deleted: ${String(error)}`);
      throw new ServiceUnavailableException(
        apiError({ message: MESSAGE_ID.trashNotKept, details: { params: { entityId } } }),
      );
    }
  }

  /** Puts a deleted entry into the trash, with its versions. Never throws. */
  async markDeleted({ ref, where }: { ref: VersionRef; where: DeletedWhere }): Promise<void> {
    try {
      await this.versions.update({
        ref,
        change: (history) => {
          const name = nameOf(history.versions.at(-1)?.config) ?? ref.entityId;
          const deleted = { at: new Date(this.now()).toISOString(), where, name };
          return { ...closeOpenVersion(history), deleted };
        },
      });
    } catch (error) {
      this.logger.warn(`${ref.entityId} not put into the trash: ${String(error)}`);
    }
  }

  /** Deleted entries with their versions, newest deletion first; older than TRASH_DAYS are gone. */
  async trash(): Promise<TrashItem[]> {
    const histories = await this.missingHistories(await this.target.listRefs());

    return histories
      .flatMap((history): TrashItem[] => {
        const mark = history.deleted;
        if (!mark) return [];
        const item: TrashItem = {
          kind: history.ref.kind,
          key: history.ref.key,
          entityId: history.ref.entityId,
          name: mark.name,
          deletedAt: mark.at,
          where: mark.where,
          daysLeft: this.daysLeft(mark.at),
          versionCount: history.versions.length,
        };
        return [item];
      })
      .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  }

  /**
   * Brings a deleted entry back under its storage key (HA gives it its entity ID again) and keeps a
   * version "aus dem Papierkorb"; also when the guard says it would not run (`still`, Fund 80).
   *
   * @throws NotFoundException `TRASH_NOT_FOUND` when it is not in the trash; `forTrash`'s answer.
   */
  async restoreFromTrash({
    kind,
    key,
    user,
  }: {
    kind: VersionKind;
    key: string;
    user?: VersionUser;
  }): Promise<{ entityId: string; name: string; still: Record<string, unknown> | null }> {
    const history = await this.versions.read({ kind, key });
    const last = history?.versions.at(-1);
    if (!history?.deleted || !last) {
      throw new NotFoundException(
        apiError({ message: MESSAGE_ID.trashNotFound, details: { params: { key } } }),
      );
    }

    const ref = history.ref;
    const config = ref.kind === VERSION_KIND.script ? last.config : { ...last.config, id: ref.key };
    const refusal = await this.guard.forTrash({ kind: ref.kind, config });
    await this.writeOwn({ ref, write: () => this.target.saveStoredConfig({ ref, config }) });
    const entityId = (await this.target.waitForEntityId(ref)) ?? ref.entityId;
    const restoredRef = { ...ref, entityId };

    await this.versions.update({
      ref: restoredRef,
      change: (current) =>
        addVersion({
          history: withRef({ history: current, ref: restoredRef }),
          config,
          source: VERSION_SOURCE.restore,
          now: this.now(),
          newId: randomUUID,
          user,
          fromTrash: true,
        }),
    });
    this.logger.log(`Brought ${entityId} back from the trash`);

    return { entityId, name: history.deleted.name, still: refusal?.why ?? null };
  }

  /** Entries deleted outside HomeAce Studio go into the trash; the trash forgets after TRASH_DAYS. */
  private async sweepTrash(refs: readonly VersionRef[]): Promise<void> {
    for (const history of await this.missingHistories(refs)) {
      if (history.deleted) {
        if (this.daysLeft(history.deleted.at) <= 0) await this.versions.remove(history.ref);
        continue;
      }
      // Gone from the registry; only a missing stored config makes it "deleted" (HA may be starting).
      const stored = await this.target.loadStoredConfig(history.ref);
      if (!stored) await this.markDeleted({ ref: history.ref, where: "outside" });
    }
  }

  /** Histories of entries HA no longer lists (deleted ones, or ones HA did not report). */
  private async missingHistories(refs: readonly VersionRef[]): Promise<VersionHistory[]> {
    const known = new Set(refs.map(refId));
    const missing = (await this.versions.listKeys()).filter((key) => !known.has(refId(key)));
    // A broken file only costs its own entry, not the whole trash or the compare.
    const histories = await Promise.all(
      missing.map((key) =>
        this.versions.read(key).catch((error: unknown) => {
          this.logger.warn(`Versions of ${key.kind} ${key.key} unreadable: ${String(error)}`);
          return null;
        }),
      ),
    );

    return histories.flatMap((history) => (history ? [history] : []));
  }

  private daysLeft(deletedAt: string): number {
    const passed = (this.now() - Date.parse(deletedAt)) / DAY_MS;
    return Math.max(0, Math.ceil(TRASH_DAYS - passed));
  }

  /** Adds the stored config as a version when it is newer than the history knows. */
  private async keepLatest({
    ref,
    config,
  }: {
    ref: VersionRef;
    config: Record<string, unknown>;
  }): Promise<void> {
    await this.versions.update({
      ref,
      change: (history) =>
        addVersion({
          history: withRef({ history, ref }),
          config,
          source: history.versions.length === 0 ? VERSION_SOURCE.base : VERSION_SOURCE.outside,
          now: this.now(),
          newId: randomUUID,
        }),
    });
  }

  /**
   * Writes under the grace of an own save. A write that fails ends the grace it started, so a
   * refused write (a number HA would round, HA saying no) hides no change from outside after it
   * (0.17.3, Session 217).
   */
  private async writeOwn({
    ref,
    write,
  }: {
    ref: VersionRef;
    write: () => Promise<void>;
  }): Promise<void> {
    const id = refId(ref);
    const before = this.ownSaves.get(id);
    this.ownSaves.set(id, this.now() + OWN_SAVE_GRACE_MS);
    try {
      await write();
    } catch (error) {
      if (before === undefined) this.ownSaves.delete(id);
      else this.ownSaves.set(id, before);
      throw error;
    }
  }

  private async requireRef(entityId: string): Promise<VersionRef> {
    const ref = await this.target.resolveRef(entityId);
    if (!ref) throw unsupported(entityId);

    return ref;
  }

  private view(history: VersionHistory): VersionsView {
    const newest = history.versions.at(-1);
    const openVersionId = newest && isOpen({ version: newest, now: this.now() }) ? newest.id : null;

    return { ref: history.ref, versions: history.versions, openVersionId };
  }
}

/**
 * The history under the current entity ID (it may have been renamed since). Every caller writes for
 * an entry HA stores right now, so a deleted mark left by an earlier entry with the same key (a
 * script of the same name, made again within the trash days) goes; otherwise deleting the new one
 * later would keep the old date (review A1-06).
 */
function withRef({ history, ref }: { history: VersionHistory; ref: VersionRef }): VersionHistory {
  const current: VersionHistory = { ...history, ref };
  delete current.deleted;
  return current;
}

function refId(ref: Pick<VersionRef, "kind" | "key">): string {
  return `${ref.kind}:${ref.key}`;
}

function isReload(event: HaEvent): boolean {
  if (RELOAD_EVENTS.includes(event.event_type)) return true;
  if (event.event_type !== CALL_SERVICE_EVENT) return false;

  return (
    event.data.service === RELOAD_SERVICE &&
    typeof event.data.domain === "string" &&
    RELOAD_DOMAINS.includes(event.data.domain)
  );
}

const DOMAIN_SEPARATOR = ".";

/** An automation, script or scene left HA's entity registry (deleted in HA, no reload follows). */
function isRemoval(event: HaEvent): boolean {
  if (event.event_type !== REGISTRY_EVENT || event.data.action !== REGISTRY_REMOVE) return false;
  const entityId = event.data.entity_id;
  const domain = typeof entityId === "string" ? entityId.split(DOMAIN_SEPARATOR)[0] : undefined;

  return domain !== undefined && RELOAD_DOMAINS.includes(domain);
}

function unsupported(entityId: string): NotFoundException {
  return new NotFoundException(
    apiError({ message: MESSAGE_ID.versionsUnsupported, details: { params: { entityId } } }),
  );
}

function versionNotFound(versionId: string): NotFoundException {
  return new NotFoundException(
    apiError({ message: MESSAGE_ID.versionNotFound, details: { params: { versionId } } }),
  );
}

/** The name a config gives its entry: `alias` (automations, scripts) or `name` (scenes). */
function nameOf(config: Record<string, unknown> | undefined): string | null {
  const name = config?.alias ?? config?.name;
  return typeof name === "string" && name !== "" ? name : null;
}
