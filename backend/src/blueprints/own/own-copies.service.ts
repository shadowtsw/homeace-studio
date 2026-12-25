import { Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";

import { sameConfig } from "../../common/utils/same-config";
import type { BlueprintDomain } from "../../core/blueprints/import/blueprintFormat";
import type { Recipe } from "../../core/blueprints/recipe/recipe";
import { freePathFor, frozenPathFor } from "../blueprint-paths";
import { BlueprintsService, requireAccepted } from "../blueprints.service";
import { BlueprintCheckerService } from "../check/blueprint-checker.service";
import {
  OWN_HISTORY_REPOSITORY,
  type OwnHistoryRepository,
} from "../repositories/own-history.repository";
import { frozenRecipe, type CopyLanguage } from "./frozen-copy";
import { withCopy, withoutCopy, type OwnHistory, type OwnVersion } from "./own-history";

/**
 * The frozen copies of own blueprints: the files that hold the versions automations stay on
 * (`homeace/<name>_vN.yaml`), each on record in the history of its main file.
 */
@Injectable()
export class OwnCopiesService {
  private readonly logger = new Logger(OwnCopiesService.name);

  constructor(
    private readonly blueprints: BlueprintsService,
    private readonly checker: BlueprintCheckerService,
    @Inject(OWN_HISTORY_REPOSITORY) private readonly histories: OwnHistoryRepository,
  ) {}

  /**
   * Writes the frozen copy of one version once (none yet), keeps its path in the history. A copy HA
   * wrote after it gave no answer (0.17.3, Fund 85) stands at the path, on no record: with the same
   * recipe it is taken as it is, instead of a second copy beside it (`_v1_2.yaml`).
   */
  async write({
    history,
    version,
    language,
  }: {
    history: OwnHistory;
    version: OwnVersion;
    language: CopyLanguage;
  }): Promise<string> {
    if (version.copyPath) return version.copyPath;

    const { domain } = history;
    const { number } = version;
    const wanted = frozenPathFor({ path: history.path, version: number });
    const check = await this.checker.check({
      recipe: frozenRecipe({ recipe: version.recipe, number, language }),
    });
    const frozen = requireAccepted(check);
    const { listed, recorded } = await this.pathsOf(domain);
    const isLeftOver =
      listed.has(wanted) &&
      !recorded.has(wanted) &&
      (await this.holds({ domain, path: wanted }, frozen.recipe));
    const taken = new Set([...listed, ...recorded]);
    const copyPath = isLeftOver ? wanted : freePathFor({ path: wanted, taken });

    if (!isLeftOver) {
      await this.blueprints.save({
        domain,
        path: copyPath,
        yaml: frozen.yaml,
        allowOverride: false,
      });
    }
    await this.histories.update({
      domain,
      path: history.path,
      change: (stored) => withCopy({ history: stored, number, copyPath }),
    });
    const how = isLeftOver ? "took the copy HA wrote after no answer" : "froze it";
    this.logger.log(`Version ${number} of ${domain}/${history.path}: ${how} as ${copyPath}`);
    return copyPath;
  }

  /** Deletes a copy, or finds it gone already; its version stays in the list without a file. */
  async remove({
    domain,
    path,
    copyPath,
  }: Pick<OwnHistory, "domain" | "path"> & { copyPath: string }): Promise<void> {
    try {
      await this.blueprints.delete({ domain, path: copyPath });
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
    }
    await this.histories.update({
      domain,
      path,
      change: (stored) => withoutCopy({ history: stored, copyPath }),
    });
  }

  /** Paths a new file must not take: every listed file and every frozen copy on record. */
  async takenPaths(domain: BlueprintDomain): Promise<Set<string>> {
    const { listed, recorded } = await this.pathsOf(domain);
    return new Set([...listed, ...recorded]);
  }

  /** The files HA lists, and the main files and frozen copies on record. */
  private async pathsOf(domain: BlueprintDomain) {
    const [summaries, histories] = await Promise.all([
      this.blueprints.summaries(domain),
      this.histories.list(domain),
    ]);
    const listed = new Set(summaries.map(({ path }) => path));
    const recorded = new Set<string>();
    for (const history of histories) {
      recorded.add(history.path);
      for (const version of history.versions) if (version.copyPath) recorded.add(version.copyPath);
    }
    return { listed, recorded };
  }

  /** Whether the file holds this recipe; a file HomeAce cannot read does not. */
  private async holds(ref: { domain: BlueprintDomain; path: string }, recipe: Recipe) {
    const view = await this.blueprints.read(ref).catch(() => null);
    return view?.checked.isOk === true && sameConfig(view.checked.recipe, recipe);
  }
}
