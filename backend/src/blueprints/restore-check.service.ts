import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";

import { logError } from "../common/utils/log-text";
import { BLUEPRINT_DOMAIN, type BlueprintDomain } from "../core/blueprints/import/blueprintFormat";
import { isRecord, own, type Raw } from "../core/blueprints/import/tree";
import type { Recipe } from "../core/blueprints/recipe/recipe";
import {
  VersionRestoreGuard,
  type RestoredConfig,
  type RestoreRefusal,
} from "../versions/restore-guard";
import { BlueprintsService } from "./blueprints.service";
import { SILENT_REFUSAL, silentRefusalError, silentRefusalOf } from "./silent-refusals";
import { ownKeysOf } from "./trigger-variables";

/**
 * "Version zurückholen" and "Kürzlich gelöscht" write an old config back as it was (0.17.3, Fund
 * 80). Its values were fine on the blueprint back then; by now a trigger may read one of them, and a
 * helper there leaves the automation on and never starting. So bringing a version back gets the lock
 * that changing its values has (`silentRefusalOf`): `BLUEPRINT_VALUE_FIXED_ONLY` names the
 * ingredient, `BLUEPRINT_RUN_*_INVALID` a run setting HA does not take. The trash brings one with a
 * helper back anyway and says why (`why`: the `SilentRefusal`); a run setting HA would not even
 * save stays in the trash with the same answer. Without the blueprint, or one HomeAce cannot read,
 * nothing is held back: HA decides then, as before.
 */
@Injectable()
export class BlueprintRestoreCheckService implements OnModuleInit {
  private readonly logger = new Logger(BlueprintRestoreCheckService.name);

  constructor(
    private readonly guard: VersionRestoreGuard,
    private readonly blueprints: BlueprintsService,
  ) {}

  onModuleInit(): void {
    this.guard.use((restored) => this.check(restored));
  }

  /** Why the blueprint would not run with these values; null when it would, or HA decides. */
  async check({ kind, config }: RestoredConfig): Promise<RestoreRefusal | null> {
    const domain = domainOf(kind);
    const use = own(config, "use_blueprint");
    const path = isRecord(use) ? own(use, "path") : undefined;
    if (!domain || typeof path !== "string") return null;

    const recipe = await this.recipeOf(domain, path);
    if (!recipe) return null;
    const input = own(use as Raw, "input");
    const found = silentRefusalOf(recipe, isRecord(input) ? input : {}, ownKeysOf(config));
    // A run setting HA's schema refuses is refused on saving too (400, measured on 2026.12.3)
    const isRefusedByHa = found?.kind === SILENT_REFUSAL.runSetting;
    return found && { error: silentRefusalError(found), why: found, isRefusedByHa };
  }

  private async recipeOf(domain: BlueprintDomain, path: string): Promise<Recipe | null> {
    try {
      const { checked } = await this.blueprints.read({ domain, path });
      return checked.isOk ? checked.recipe : null;
    } catch (error) {
      this.logger.warn(`Could not read ${domain}/${path} before bringing back: ${logError(error)}`);
      return null;
    }
  }
}

function domainOf(kind: string): BlueprintDomain | null {
  if (kind === BLUEPRINT_DOMAIN.automation) return BLUEPRINT_DOMAIN.automation;
  return kind === BLUEPRINT_DOMAIN.script ? BLUEPRINT_DOMAIN.script : null;
}
