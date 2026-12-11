import { Inject, Injectable } from "@nestjs/common";

import { BLUEPRINT_DOMAIN, type BlueprintDomain } from "../core/blueprints/blueprintFormat";
import { EDITOR_REPOSITORY } from "../editor/editor.constants";
import type { EditorRepository } from "../editor/repositories/editor.repository";
import { HomeSnapshotService, type HomeSnapshot } from "../snapshot/home-snapshot.service";
import { BLUEPRINT_REPOSITORY } from "./blueprints.constants";
import type { BlueprintRepository } from "./repositories/blueprint.repository";
import {
  blueprintPathOf,
  standStillOf,
  type StandStill,
  type UnavailableBlueprintFlow,
} from "./stand-still";

const DOMAINS: readonly BlueprintDomain[] = [BLUEPRINT_DOMAIN.automation, BLUEPRINT_DOMAIN.script];
const UNAVAILABLE = "unavailable";

/**
 * Automations and scripts that stand still because of their blueprint (0.17: the list's "fehlt",
 * the check-up card "Steht still"). Only unavailable flows are looked at; their stored config
 * (automations.yaml / scripts.yaml) names the blueprint even when HA cannot set them up.
 */
@Injectable()
export class BlueprintStandStillService {
  private found: { snapshot: HomeSnapshot; result: Promise<StandStill[]> } | null = null;

  constructor(
    private readonly snapshots: HomeSnapshotService,
    @Inject(BLUEPRINT_REPOSITORY) private readonly blueprints: BlueprintRepository,
    @Inject(EDITOR_REPOSITORY) private readonly editor: EditorRepository,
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
          return path ? { entityId: state.entity_id, domain, path } : null;
        } catch {
          return null;
        }
      }),
    );
    const blueprintFlows = flows.filter((flow) => flow !== null);
    if (blueprintFlows.length === 0) return [];

    const [automation, script] = await Promise.all(
      DOMAINS.map((domain) => this.blueprints.list(domain)),
    );
    return standStillOf({ flows: blueprintFlows, lists: { automation, script } });
  }
}

function domainOf(entityId: string): BlueprintDomain | null {
  const domain = entityId.split(".")[0];
  return (DOMAINS as readonly string[]).includes(domain) ? (domain as BlueprintDomain) : null;
}
