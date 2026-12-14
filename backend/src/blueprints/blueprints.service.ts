import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { HaAnswerTooLargeError } from "src/ha/ha-answer-too-large.error";
import { HaCommandError } from "src/ha/ha-command.error";
import { MESSAGE_ID } from "src/messages/message-ids";
import {
  BLUEPRINT_DOMAIN,
  GATE_PROBLEM,
  type BlueprintDomain,
  type GateProblem,
} from "../core/blueprints/blueprintFormat";
import { hasOwn, plainText } from "../core/blueprints/tree";
import {
  freePathFor,
  importPathFor,
  isOwnPath,
  isWritablePath,
  reservedFolderOf,
} from "./blueprint-paths";
import { createMarkers, inputKeysOf, summaryOf, toChecked } from "./blueprint-read";
import { markerRounds, mergeRounds } from "./marker-rounds";
import { STAND_STILL_REASON, type StandStill } from "./stand-still";
import {
  BLUEPRINT_REPOSITORY,
  HA_BLUEPRINT_ERROR,
  HA_REASON_MAX_LENGTH,
} from "./blueprints.constants";
import type {
  BlueprintListRow,
  BlueprintSummary,
  BlueprintView,
  ImportPreview,
} from "./blueprints.model";
import type { BlueprintCheck, YamlValueCheck } from "./check/blueprint-check";
import { BlueprintCheckerService } from "./check/blueprint-checker.service";
import { hashOf, InstalledCheckCache } from "./check/installed-check-cache";
import type {
  BlueprintRef,
  BlueprintRepository,
  HaBlueprintEntry,
  SaveBlueprintOptions,
  SubstituteOptions,
} from "./repositories/blueprint.repository";

const DOMAINS: BlueprintDomain[] = [BLUEPRINT_DOMAIN.automation, BLUEPRINT_DOMAIN.script];

export type ImportOptions = {
  text: string;
  path: string;
  allowOverride: boolean;
  /** The link the browser fetched it from (http or https). */
  sourceUrl?: string;
};

/**
 * HA's blueprints in HomeAce: list, read as a recipe, check and import a file from outside, delete.
 * Every text from outside goes through the checker (worker, gate) and only the YAML HomeAce wrote
 * reaches HA. Own blueprints and their versions: OwnBlueprintsService.
 */
@Injectable()
export class BlueprintsService {
  private readonly logger = new Logger(BlueprintsService.name);
  /** Checks of installed blueprints, so opening one again costs no place in the worker. */
  private readonly installedChecks = new InstalledCheckCache();

  constructor(
    @Inject(BLUEPRINT_REPOSITORY) private readonly blueprints: BlueprintRepository,
    private readonly checker: BlueprintCheckerService,
  ) {}

  /**
   * Every automation and script blueprint, sorted by name, with who uses it (scene A1: "benutzt von
   * 3" on every row without a request per row).
   */
  async list(standStill: readonly StandStill[] = []): Promise<BlueprintListRow[]> {
    const lists = await Promise.all(
      DOMAINS.map(async (domain) => {
        const entries = await this.blueprints.list(domain);
        return { domain, entries };
      }),
    );
    const summaries = lists
      .flatMap(({ domain, entries }) =>
        Object.entries(entries).map(([path, entry]) => summaryOf({ domain, path, entry })),
      )
      .sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
    const rows = await Promise.all(
      summaries.map(async (summary) => {
        const users = await this.blueprints.users(summary);
        return { ...summary, users };
      }),
    );
    return [...rows, ...missingRows(standStill)];
  }

  /**
   * The paths HA lists for one domain, without asking who uses each: for free file names, where
   * `list` would ask HA once more per blueprint (review 0.17, R1-F5).
   */
  async paths(domain: BlueprintDomain): Promise<Set<string>> {
    const entries = await this.blueprints.list(domain);
    return new Set(Object.keys(entries));
  }

  /**
   * An installed blueprint as a recipe (scene A2). A blueprint the gate refuses still opens, with the
   * gate's problems instead of the recipe.
   *
   * @throws NotFoundException `BLUEPRINT_NOT_FOUND` when HA does not list it.
   */
  async read(ref: BlueprintRef): Promise<BlueprintView> {
    const { view, hash } = await this.readFile(ref);
    return { ...view, fileHash: hash };
  }

  /**
   * Like {@link read}, with the hash of the file as HA handed it back (`null` when it is no
   * blueprint HomeAce can read): own blueprints tell by it whether the file changed outside.
   */
  async readFile(ref: BlueprintRef): Promise<{ view: BlueprintView; hash: string | null }> {
    const entry = await this.requireEntry(ref);
    const summary = summaryOf({ ...ref, entry });
    if (summary.error !== null || !entry.metadata) {
      return { view: { summary, checked: refused(GATE_PROBLEM.notBlueprint) }, hash: null };
    }

    const markers = createMarkers(inputKeysOf(entry.metadata.input));
    // Inputs HA hides by `visible` come back in further rounds (marker-rounds.ts)
    const rounds = markerRounds({ metadata: entry.metadata, markers: markers.input });
    const bodies: unknown[] = [];
    for (const round of rounds) {
      const substituted = await this.substituteWithinLimit({ ...ref, input: round.input });
      const body = substituted === null ? null : markers.restore(substituted);
      if (body === null)
        return { view: { summary, checked: refused(GATE_PROBLEM.limit) }, hash: null };
      bodies.push(body);
    }
    const body = mergeRounds({ bodies, rounds });

    const tree = { ...(body as Record<string, unknown>), blueprint: entry.metadata };
    const check = await this.installedChecks.check({
      ...ref,
      tree,
      run: () => this.checker.check({ tree }),
    });
    return { view: { summary, checked: toChecked(check) }, hash: hashOf(tree) };
  }

  /**
   * HA's filled-in blueprint, or null when HA's answer was too large to read (YAML anchors can blow
   * a small file up): the gate then refuses it as `limit`, like a body too large after reading.
   */
  private async substituteWithinLimit(
    options: SubstituteOptions,
  ): Promise<Record<string, unknown> | null> {
    try {
      return await this.blueprints.substitute(options);
    } catch (error) {
      if (error instanceof HaAnswerTooLargeError) return null;
      throw error;
    }
  }

  /**
   * A text from outside checked, before anything is saved (scene A5): the recipe and where it would
   * go, or why it is refused. Refusing is an answer here, not an error.
   */
  async preview(text: string): Promise<ImportPreview> {
    const check = await this.checker.check({ text });
    if (!check.isOk) return toChecked(check);

    const { domain, name, author } = check.recipe;
    const taken = await this.paths(domain);
    const suggestedPath = importPathFor({ name, author });
    const exists = taken.has(suggestedPath);
    const reservedFolder = reservedFolderOf(author);
    const existing = exists ? await this.existing({ domain, path: suggestedPath }) : {};
    return {
      ...toChecked(check),
      suggestedPath: exists ? freePathFor({ path: suggestedPath, taken }) : suggestedPath,
      exists,
      ...existing,
      ...(reservedFolder !== null ? { reservedFolder } : {}),
    };
  }

  /**
   * The blueprint a text from outside would replace (A5-2): name and author only claim to be the
   * same, so "Ersetzen" shows where each came from and what the new one brings. Without them when
   * it cannot be read; the dialog then says the origin is unknown.
   */
  private async existing(
    ref: BlueprintRef,
  ): Promise<Pick<ImportPreview, "existingPath" | "existingSourceUrl" | "existingLooks">> {
    let view: BlueprintView | null = null;
    try {
      view = await this.read(ref);
    } catch (error) {
      this.logger.warn(`Could not read ${ref.domain}/${ref.path} to compare: ${String(error)}`);
    }
    return {
      existingPath: ref.path,
      existingSourceUrl: view?.summary.sourceUrl ?? "",
      existingLooks: view?.checked.isOk ? view.checked.looks : null,
    };
  }

  /**
   * A value typed as YAML (selector `object`, 0.17 point 6) read in the worker like HA reads it. The
   * browser never reads YAML itself; saving checks the value again (`cleanValues`).
   *
   * @throws HttpException 429 `BLUEPRINT_BUSY` while two texts from outside are being checked.
   */
  readYamlValue(text: string): Promise<YamlValueCheck> {
    return this.checker.checkYamlValue(text);
  }

  /**
   * Checks the text again (never trusts the preview) and saves the YAML HomeAce wrote from it.
   *
   * @throws BadRequestException `BLUEPRINT_PATH_INVALID` for a path HomeAce does not write.
   * @throws UnprocessableEntityException `BLUEPRINT_REFUSED` with the gate's problems.
   * @throws ConflictException `BLUEPRINT_EXISTS` when the path is taken and not to be replaced.
   */
  async importText({
    text,
    path,
    allowOverride,
    sourceUrl,
  }: ImportOptions): Promise<BlueprintSummary> {
    requireWritablePath({ path, isOwn: false });
    const answer = await this.checker.check({ text });
    const check = requireAccepted(answer);
    const domain = check.recipe.domain;

    await this.save({ domain, path, yaml: check.yaml, sourceUrl, allowOverride });
    this.logger.log(`Imported blueprint ${domain}/${path}`);
    return this.summary({ domain, path });
  }

  /**
   * @throws NotFoundException `BLUEPRINT_NOT_FOUND`.
   * @throws ConflictException `BLUEPRINT_IN_USE` while an automation or script uses it.
   */
  async delete(ref: BlueprintRef): Promise<void> {
    await this.requireEntry(ref);
    try {
      await this.blueprints.delete(ref);
    } catch (error) {
      if (error instanceof HaCommandError && error.code === HA_BLUEPRINT_ERROR.inUse) {
        throw new ConflictException(
          apiError({ message: MESSAGE_ID.blueprintInUse, details: { params: { path: ref.path } } }),
        );
      }
      throw error;
    }
    this.logger.log(`Deleted blueprint ${ref.domain}/${ref.path}`);
  }

  /** The automations or scripts made from the blueprint, by entity ID. */
  async users(ref: BlueprintRef): Promise<string[]> {
    await this.requireEntry(ref);
    return this.blueprints.users(ref);
  }

  /**
   * Writes YAML HomeAce wrote itself; HA's refusals become messages.
   *
   * @throws ConflictException `BLUEPRINT_EXISTS`; UnprocessableEntityException `BLUEPRINT_INVALID`.
   */
  async save(options: SaveBlueprintOptions): Promise<void> {
    try {
      await this.blueprints.save(options);
    } catch (error) {
      throw toSaveError(error, options.path);
    }
  }

  async summary(ref: BlueprintRef): Promise<BlueprintSummary> {
    const entry = await this.requireEntry(ref);
    return summaryOf({ ...ref, entry });
  }

  /** @throws NotFoundException `BLUEPRINT_NOT_FOUND` when HA does not list it. */
  async requireEntry({ domain, path }: BlueprintRef): Promise<HaBlueprintEntry> {
    const entries = await this.blueprints.list(domain);
    if (!hasOwn(entries, path)) {
      throw new NotFoundException(
        apiError({ message: MESSAGE_ID.blueprintNotFound, details: { params: { path } } }),
      );
    }
    return entries[path];
  }
}

function refused(code: GateProblem["code"]): { isOk: false; problems: GateProblem[] } {
  return { isOk: false, problems: [{ code, path: "" }] };
}

/** @throws BadRequestException `BLUEPRINT_PATH_INVALID`. */
export function requireWritablePath({ path, isOwn }: { path: string; isOwn: boolean }): void {
  if (!isWritablePath({ path, isOwn })) {
    throw new BadRequestException(
      apiError({ message: MESSAGE_ID.blueprintPathInvalid, details: { params: { path } } }),
    );
  }
}

/** @throws UnprocessableEntityException `BLUEPRINT_REFUSED` with the gate's problems. */
export function requireAccepted(check: BlueprintCheck): Extract<BlueprintCheck, { isOk: true }> {
  if (check.isOk) return check;
  throw new UnprocessableEntityException(
    apiError({ message: MESSAGE_ID.blueprintRefused, details: { problems: check.problems } }),
  );
}

function toSaveError(error: unknown, path: string): unknown {
  if (!(error instanceof HaCommandError)) return error;
  if (error.code === HA_BLUEPRINT_ERROR.alreadyExists) {
    return new ConflictException(
      apiError({ message: MESSAGE_ID.blueprintExists, details: { params: { path } } }),
    );
  }
  if (error.code === HA_BLUEPRINT_ERROR.invalidFormat) {
    const reason = plainText({ text: error.message, maxLength: HA_REASON_MAX_LENGTH });
    return new UnprocessableEntityException(
      apiError({ message: MESSAGE_ID.blueprintInvalid, details: { params: { reason } } }),
    );
  }
  return error;
}

/** One row per missing file, with the flows that still name it (sorted like the list). */
function missingRows(standStill: readonly StandStill[]): BlueprintListRow[] {
  const rows = new Map<string, BlueprintListRow>();
  for (const item of standStill) {
    if (item.reason !== STAND_STILL_REASON.missing) continue;
    const key = `${item.domain}:${item.path}`;
    const row = rows.get(key) ?? {
      domain: item.domain,
      path: item.path,
      name: item.blueprintName,
      description: "",
      author: "",
      sourceUrl: "",
      inputCount: 0,
      isOwn: isOwnPath(item.path),
      error: null,
      users: [],
      isMissing: true,
    };
    row.users.push(item.entityId);
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
}
