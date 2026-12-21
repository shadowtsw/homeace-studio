import { Inject, Injectable, Logger } from "@nestjs/common";

import type { BlueprintDomain } from "../core/blueprints/import/blueprintFormat";
import { EDITOR_REPOSITORY } from "../editor/editor.constants";
import type { EditorRepository } from "../editor/repositories/editor.repository";
import { HomeSnapshotService, type HomeSnapshot } from "../snapshot/home-snapshot.service";
import { isRecord, type Raw } from "../core/blueprints/import/tree";
import type { Recipe } from "../core/blueprints/recipe/recipe";
import { BLUEPRINT_DOMAINS, BLUEPRINT_REPOSITORY } from "./blueprints.constants";
import { BlueprintsService } from "./blueprints.service";
import { FlowCheckService } from "./flow-check.service";
import type { BlueprintRepository } from "./repositories/blueprint.repository";
import {
  blueprintPathOf,
  STAND_STILL_REASON,
  standStillOf,
  type StandStill,
  type UnavailableBlueprintFlow,
} from "./stand-still";
import { whyStill } from "./stand-still-why";
import { fixedOnlyIn, hasEarlyHelper } from "./trigger-variables";

const UNAVAILABLE = "unavailable";

/**
 * Automations and scripts that stand still because of their blueprint (0.17: the list's "fehlt",
 * the check-up card "Steht still"). Unavailable flows: their stored config (automations.yaml /
 * scripts.yaml) names the blueprint even when HA cannot set them up. And automations HA shows as on
 * that never start, because a trigger reads a helper (0.17.3, Fund 80, `fixedOnly`).
 */
@Injectable()
export class BlueprintStandStillService {
  private readonly logger = new Logger(BlueprintStandStillService.name);
  private found: { snapshot: HomeSnapshot; result: Promise<StandStill[]> } | null = null;

  constructor(
    private readonly snapshots: HomeSnapshotService,
    @Inject(BLUEPRINT_REPOSITORY) private readonly blueprints: BlueprintRepository,
    @Inject(EDITOR_REPOSITORY) private readonly editor: EditorRepository,
    private readonly files: BlueprintsService,
    private readonly checks: FlowCheckService,
  ) {}

  /** The same snapshot gives the same answer; read once. */
  async find(): Promise<StandStill[]> {
    const snapshot = await this.snapshots.get();
    if (this.found?.snapshot !== snapshot) {
      const result = this.read(snapshot);
      this.found = { snapshot, result };
      // A failed read is not kept; the next call tries again
      result.catch(() => {
        if (this.found?.result === result) this.found = null;
      });
    }
    return this.found.result;
  }

  private async read(snapshot: HomeSnapshot): Promise<StandStill[]> {
    const [still, neverStarting] = await Promise.all([
      this.unavailable(snapshot),
      this.fixedOnly(snapshot),
    ]);
    return [...still, ...neverStarting];
  }

  /**
   * On, but never starting (0.17.3, Fund 80): a trigger of the blueprint reads a value the automation
   * gives a helper or a formula; HA only logs it. Only automations whose filled-in trigger variables
   * use such a function (`hasEarlyHelper`, from the snapshot) are read any further.
   */
  private async fixedOnly(snapshot: HomeSnapshot): Promise<StandStill[]> {
    const keys = new Map(snapshot.registry.map((entry) => [entry.entity_id, entry.unique_id]));
    const off = snapshot.states.filter((state) => state.state === UNAVAILABLE);
    const offIds = new Set(off.map((state) => state.entity_id));
    const domain = "automation" as const;
    const candidates = [...snapshot.configs].filter(
      ([entityId, config]) =>
        domainOf(entityId) === domain && !offIds.has(entityId) && isRecord(config),
    );
    const found = await Promise.all(
      candidates.map(async ([entityId, config]): Promise<StandStill | null> => {
        const key = keys.get(entityId);
        if (!key || !hasEarlyHelper(config as Raw)) return null;
        const stored = await this.editor.loadStoredConfig({ kind: domain, key }).catch(() => null);
        const path = blueprintPathOf(stored);
        const recipe = path ? await this.recipeOf({ domain, path }) : null;
        const fixed = recipe && fixedOnlyIn(recipe, config as Raw);
        if (!path || !recipe || !fixed) return null;
        const reason = STAND_STILL_REASON.fixedOnly;
        return { entityId, domain, path, blueprintName: recipe.name, reason, detail: fixed.name };
      }),
    );
    return found.filter((item) => item !== null);
  }

  private async unavailable(snapshot: HomeSnapshot): Promise<StandStill[]> {
    const keys = new Map(snapshot.registry.map((entry) => [entry.entity_id, entry.unique_id]));
    const candidates = snapshot.states.filter(
      (state) => state.state === UNAVAILABLE && domainOf(state.entity_id) !== null,
    );
    if (candidates.length === 0) return [];

    const flows = await Promise.all(
      candidates.map(async (state): Promise<UnavailableBlueprintFlow | null> => {
        const domain = domainOf(state.entity_id);
        const key = keys.get(state.entity_id);
        // A YAML flow without unique ID has no stored config HomeAce can read
        if (!domain || !key) return null;
        try {
          const stored = await this.editor.loadStoredConfig({ kind: domain, key });
          const path = blueprintPathOf(stored);
          return path ? { entityId: state.entity_id, domain, path, stored: stored as Raw } : null;
        } catch {
          return null;
        }
      }),
    );
    const blueprintFlows = flows.filter((flow) => flow !== null);
    if (blueprintFlows.length === 0) return [];

    const [automation, script] = await Promise.all(
      BLUEPRINT_DOMAINS.map((domain) => this.blueprints.list(domain)),
    );
    const found = standStillOf({ flows: blueprintFlows, lists: { automation, script } });
    const recipes = new Map<string, Promise<Recipe | null>>();
    const whys: StandStill[] = [];
    for (const [index, item] of found.entries()) {
      if (item.reason !== STAND_STILL_REASON.unknown) {
        whys.push(item);
        continue;
      }
      const key = `${item.domain}:${item.path}`;
      const recipe = recipes.get(key) ?? this.recipeOf(item);
      recipes.set(key, recipe);
      const { domain, stored } = blueprintFlows[index];
      const why = await whyStill({ domain, stored, recipe: await recipe }, this.checks);
      whys.push({ ...item, ...why });
    }
    return whys;
  }

  /** The blueprint as a recipe; null when HomeAce cannot read it (now). */
  private async recipeOf({
    domain,
    path,
  }: Pick<StandStill, "domain" | "path">): Promise<Recipe | null> {
    try {
      const { checked } = await this.files.read({ domain, path });
      return checked.isOk ? checked.recipe : null;
    } catch (error) {
      this.logger.warn(
        `Could not read ${domain}/${path}, which a flow stands still on: ${String(error)}`,
      );
      return null;
    }
  }
}

function domainOf(entityId: string): BlueprintDomain | null {
  const domain = entityId.split(".")[0];
  return (BLUEPRINT_DOMAINS as readonly string[]).includes(domain)
    ? (domain as BlueprintDomain)
    : null;
}
