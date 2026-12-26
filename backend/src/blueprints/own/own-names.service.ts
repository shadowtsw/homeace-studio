import { Injectable } from "@nestjs/common";

import { BlueprintCheckerService } from "../check/blueprint-checker.service";
import { FlowCheckService } from "../flow-check.service";
import type { NameCheck } from "../trigger-names";
import { acceptedOwn } from "./own-finished";

/**
 * What the names in a recipe's trigger formulas mean for saving it, before it is an own blueprint
 * (0.17.3, Fund 86 for a new one): the page greys "Speichern" out with the reason before the click,
 * as `own/plan` does for one already in HA. The same worker check and bridges as saving it
 * (`acceptedOwn`), the same question to HA (`nameCheck`); nothing is saved.
 */
@Injectable()
export class OwnNamesService {
  constructor(
    private readonly checker: BlueprintCheckerService,
    private readonly checks: FlowCheckService,
  ) {}

  /** @throws UnprocessableEntityException `BLUEPRINT_REFUSED` when the worker refuses it. */
  async names(recipe: unknown): Promise<NameCheck> {
    const checked = await acceptedOwn(this.checker, recipe);
    return this.checks.nameCheck(checked.recipe);
  }
}
