import { BadRequestException, Inject, Injectable, Logger } from "@nestjs/common";
import { Subject } from "rxjs";

import { logText } from "../../common/utils/log-text";
import { hasUnsafeInteger } from "../../common/utils/unsafe-integer";
import { EDITOR_REPOSITORY } from "../../editor/editor.constants";
import type { FlowKind } from "../../editor/editor.model";
import { EditorService } from "../../editor/editor.service";
import type { EditorRepository } from "../../editor/repositories/editor.repository";
import { buildCopyPayload } from "../../helpers/helper-payload/stored-helper";
import { HELPER_REPOSITORY, HELPER_TYPES } from "../../helpers/helpers.constants";
import type { HelperRepository } from "../../helpers/repositories/helper.repository";
import type { SceneRepository } from "../../scenes/repositories/scene.repository";
import { SCENE_REPOSITORY } from "../../scenes/scenes.constants";
import { keepVersionBefore } from "../../versions/version-before";
import type { RecordSavedOptions } from "../../versions/versions.model";
import { VersionsService } from "../../versions/versions.service";
import { ENTRY_KIND, type Entry } from "../entry.model";
import {
  NAME_KEPT_REASON,
  nameInFileState,
  type FileName,
  type NameInFileState,
  type NameKeptReason,
} from "./name-in-file";

/**
 * What became of the name in the entry's own config: `written`, `same` (it was the name already),
 * `kept` (HA does not let HomeAce change it there: YAML outside automations.yaml / scripts.yaml /
 * scenes.yaml, a number HomeAce could only save rounded) or `none` (the entry keeps no name of its
 * own beside HA's display name: config-entry helpers, scenes of integrations).
 */
export type NameInFile = "written" | "same" | "kept" | "none";

/**
 * What "Angleichen" did with one entry ({@link NameInFileService.align}). `noVersion`: the state
 * before could not be kept as a version, so nothing was written (Session 152, question 4).
 */
export type AlignOutcome = "written" | "same" | "changed" | "kept" | "noVersion";

export type NameEntry = Pick<Entry, "entityId" | "kind" | "isIntegrationScene">;

/**
 * An entry with the name the user gave it in HA's registry (null: none, see `nameInFileState`), and
 * where known the name HA loaded from its file last.
 */
export type OwnNamedEntry = NameEntry & { ownName: string | null; loadedName?: string | null };

type WriteOptions = { entry: NameEntry; name: string };

/**
 * The name in the entry's own config, and the one way to write it there (null: HomeAce may not).
 * `keepBefore`: the state before as a version of its own, where versions are kept (flows, scenes).
 */
type Located = {
  file: FileName;
  save: ((name: string) => Promise<void>) | null;
  keepBefore?: (whenHaAway?: WhenHaAway) => Promise<boolean>;
};

type WhenHaAway = RecordSavedOptions["whenHaAway"];

const textOrNull = (value: unknown): string | null => (typeof value === "string" ? value : null);

const keptAs = (alias: string | null, reason: NameKeptReason): Located => ({
  file: { isWritable: false, alias, reason },
  save: null,
});

/**
 * Renaming writes the name where it stands (Fund 104, owner 21.12.: "beim Umbenennen erwarte ich als
 * User, dass es an allen Stellen angepasst wird"): HA's display name (the registry, by
 * `EntriesService.update`) and the name in the entry's own config, so HA's editor, its list of
 * actions and every copy say the same. `alias` of automations and scripts, `name` of scenes and
 * stored helpers. The entity ID stays.
 *
 * Reading, renaming and "Angleichen" (0.17.3, questions 4 and 4b) share one look into the file
 * (`locate`), so they never disagree about it; only the name is ever changed there.
 */
@Injectable()
export class NameInFileService {
  private readonly logger = new Logger(NameInFileService.name);
  /** Each entity whose name HomeAce just wrote into its file; the check-up reads it again. */
  readonly written$ = new Subject<string>();
  /**
   * Each entity an "Angleichen" did not write (changed, same, kept, failed, not tried): its file may
   * not say what the check-up remembers, so that reads it again (`AlignNamesService`).
   */
  readonly checked$ = new Subject<string>();

  constructor(
    private readonly flows: EditorService,
    @Inject(EDITOR_REPOSITORY) private readonly editor: EditorRepository,
    @Inject(SCENE_REPOSITORY) private readonly scenes: SceneRepository,
    @Inject(HELPER_REPOSITORY) private readonly helpers: HelperRepository,
    private readonly versions: VersionsService,
  ) {}

  /** Whether the name in the file differs from the entry's own, and whether HomeAce may write it. */
  async read(entry: OwnNamedEntry): Promise<NameInFileState> {
    const { file } = await this.locate(entry);
    return nameInFileState({ ownName: entry.ownName, loadedName: entry.loadedName, file });
  }

  /** Writes `name` into the entry's own config; HA reloads the entry like after any save there. */
  async write({ entry, name }: WriteOptions): Promise<NameInFile> {
    const { file, save, keepBefore } = await this.locate(entry);
    if (file === null) return "none";
    if (!file.isWritable || !save) return "kept";
    if (file.alias === name) return "same";

    // The user typed this name just now: it is written also when the version before failed
    await keepBefore?.();
    await save(name);
    this.written$.next(entry.entityId);
    // Both names: the way back where no version is kept (helpers), in the log of the app
    this.logger.log(
      `Renamed in the file of ${entry.entityId}: ${logText(file.alias)} to ${logText(name)}`,
    );
    return "written";
  }

  /**
   * Writes the entry's own name into its file, but only while the file still says `alias`, the name
   * the page showed: never by a list that is out of date (question 4b). The same writing as a rename.
   *
   * @returns `written`; `same` when nothing differs any more; `changed` when the file says another
   *   name now; `kept` when HomeAce may not write the file; `noVersion` when the state before
   *   could not be kept as a version: aligning is never urgent, so nothing is written without the
   *   way back (helpers keep no versions, their way back is the log line).
   * @throws when HA is away or too slow while the state before is read: that is no `noVersion`, and
   *   "Alle angleichen" stops there like at any lost HA.
   */
  async align({ entry, alias }: { entry: OwnNamedEntry; alias: string }): Promise<AlignOutcome> {
    const { file, save, keepBefore } = await this.locate(entry);
    const state = nameInFileState({ ownName: entry.ownName, file });
    if (state.status === "same" || state.status === "none" || entry.ownName === null) return "same";
    if (state.status === "kept" || !save) return "kept";
    if (state.alias !== alias) return "changed";
    if (keepBefore && !(await keepBefore("throw"))) return "noVersion";

    await save(entry.ownName);
    this.written$.next(entry.entityId);
    this.logger.log(
      `Aligned the name in the file of ${entry.entityId}: ${logText(alias)} to ${logText(entry.ownName)}`,
    );
    return "written";
  }

  /**
   * The way back from a name written into a file: the state before as a version of its own, also
   * when HomeAce saved the entry a moment ago (Session 151 Fund 1). Helpers keep no versions.
   */
  private keepBefore(entityId: string, whenHaAway?: WhenHaAway): Promise<boolean> {
    const { versions, logger } = this;
    return keepVersionBefore({ versions, entityId, logger, whenHaAway });
  }

  private locate(entry: NameEntry): Promise<Located> {
    if (entry.kind === ENTRY_KIND.automation || entry.kind === ENTRY_KIND.script) {
      return this.locateFlow({ kind: entry.kind, entityId: entry.entityId });
    }
    if (entry.kind === ENTRY_KIND.scene) {
      return entry.isIntegrationScene
        ? Promise.resolve({ file: null, save: null })
        : this.locateScene(entry.entityId);
    }
    return this.locateHelper(entry.entityId);
  }

  /** An automation or script of automations.yaml / scripts.yaml, also one disabled in HA. */
  private async locateFlow({
    kind,
    entityId,
  }: {
    kind: FlowKind;
    entityId: string;
  }): Promise<Located> {
    let found: Awaited<ReturnType<EditorService["requireStoredFlow"]>>;
    try {
      found = await this.flows.requireStoredFlow(entityId);
    } catch (error) {
      if (!(error instanceof BadRequestException)) throw error;
      // Outside automations.yaml / scripts.yaml: HA keeps the alias of the YAML file
      const running = await this.editor.loadConfig({ kind, entityId }).catch(() => null);
      return keptAs(textOrNull(running?.alias), NAME_KEPT_REASON.outside);
    }
    const { key, stored } = found;
    const alias = textOrNull(stored.alias);
    // Saved again, a number would come back rounded (the flow is read-only for the same reason)
    if (hasUnsafeInteger(stored)) return keptAs(alias, NAME_KEPT_REASON.number);

    const save = async (name: string): Promise<void> => {
      await this.editor.saveConfig({ kind: found.kind, key, config: { ...stored, alias: name } });
      // The versions tab shows HomeAce's change after the version before it (never throws)
      await this.versions.recordSaved({ entityId });
    };
    const keepBefore: Located["keepBefore"] = (whenHaAway) => this.keepBefore(entityId, whenHaAway);
    return { file: { isWritable: true, alias }, save, keepBefore };
  }

  /** A scene of scenes.yaml; one from a package keeps its name there. */
  private async locateScene(entityId: string): Promise<Located> {
    const id = await this.scenes.findStorageId(entityId);
    const config = id ? await this.scenes.loadConfig(id) : null;
    if (!id || !config) return keptAs(null, NAME_KEPT_REASON.yaml);

    const save = async (name: string): Promise<void> => {
      await this.scenes.saveConfig({ id, config: { ...config, name } });
      await this.versions.recordSaved({ entityId });
    };
    const keepBefore: Located["keepBefore"] = (whenHaAway) => this.keepBefore(entityId, whenHaAway);
    return { file: { isWritable: true, alias: textOrNull(config.name) }, save, keepBefore };
  }

  /** A stored helper (input_*, counter, timer, schedule); config-entry helpers have none. */
  private async locateHelper(entityId: string): Promise<Located> {
    const registration = await this.helpers.findRegistration(entityId);
    const type = HELPER_TYPES.find((helperType) => helperType === registration?.platform);
    if (!registration || !type) return { file: null, save: null };

    const stored = await this.helpers.findStored({ type, helperId: registration.uniqueId });
    // A helper from YAML: HA keeps the name of the file
    if (!stored) return keptAs(null, NAME_KEPT_REASON.yaml);

    // HA replaces the stored helper: everything else goes along unchanged, as for a copy
    const save = async (name: string): Promise<void> => {
      const payload = buildCopyPayload({ stored, name });
      await this.helpers.update({ type, helperId: registration.uniqueId, payload });
    };
    return { file: { isWritable: true, alias: textOrNull(stored.name) }, save };
  }
}
