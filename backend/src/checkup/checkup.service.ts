import { Inject, Injectable } from "@nestjs/common";

import { BlueprintStandStillService } from "../blueprints/stand-still.service";
import { FLOW_KIND } from "../editor/editor.model";
import { groupHelpersOf, groupsWithoutMembers } from "../groups/group-members";
import { GroupsService } from "../groups/groups.service";
import { OVERLAY_REPOSITORY } from "../overlay/overlay.constants";
import type { OverlayRepository } from "../overlay/repositories/overlay.repository";
import { HomeSnapshotService, type HomeSnapshot } from "../snapshot/home-snapshot.service";
import { normalizeNotifyRecord } from "../battery/battery-notify-options";
import {
  analyzeCheckup,
  CHECKUP_KIND,
  createdTimes,
  type CheckupFinding,
} from "./checkup-analysis";

/**
 * HomeAce's battery notification watches every battery device, so an unavailable or removed one
 * is what it exists for, not a fault of it; the battery card shows those devices.
 */
function isWatcherFinding(finding: CheckupFinding, watcher: string | undefined): boolean {
  return (
    finding.entityId === watcher &&
    (finding.kind === CHECKUP_KIND.unavailable || finding.kind === CHECKUP_KIND.gone)
  );
}

export type CheckupOverview = {
  findings: CheckupFinding[];
  ignoredCount: number;
  checkedAt: string;
};

/** The check-up: what in the home needs a look, read live from HA. */
@Injectable()
export class CheckupService {
  private analyzed: { snapshot: HomeSnapshot; findings: Promise<CheckupFinding[]> } | null = null;

  constructor(
    private readonly snapshots: HomeSnapshotService,
    @Inject(OVERLAY_REPOSITORY) private readonly overlay: OverlayRepository,
    private readonly groups: GroupsService,
    private readonly standStill: BlueprintStandStillService,
  ) {}

  async overview(): Promise<CheckupOverview> {
    const overlay = await this.overlay.read();
    const ignored = new Set(overlay.checkupIgnored);
    const snapshot = await this.snapshots.get();
    const all = await this.findingsOf(snapshot);
    const watcher = normalizeNotifyRecord(overlay.batteryNotify)?.entityId;

    return {
      findings: all.filter(
        (finding) => !ignored.has(finding.key) && !isWatcherFinding(finding, watcher),
      ),
      ignoredCount: ignored.size,
      checkedAt: new Date(snapshot.at).toISOString(),
    };
  }

  async ignore(key: string): Promise<void> {
    await this.overlay.update((overlay) => ({
      ...overlay,
      checkupIgnored: [...new Set([...overlay.checkupIgnored, key])],
    }));
  }

  async restoreIgnored(): Promise<void> {
    await this.overlay.update((overlay) => ({ ...overlay, checkupIgnored: [] }));
  }

  /** The same snapshot gives the same findings; analyzed once. */
  private findingsOf(snapshot: HomeSnapshot): Promise<CheckupFinding[]> {
    if (this.analyzed?.snapshot === snapshot) return this.analyzed.findings;

    const findings = this.analyze(snapshot);
    this.analyzed = { snapshot, findings };
    return findings;
  }

  private async analyze(snapshot: HomeSnapshot): Promise<CheckupFinding[]> {
    // The check-up still works when HA's blueprints cannot be read
    const standStill = await this.standStill.find().catch(() => []);
    const findings = analyzeCheckup({
      entries: snapshot.entries,
      states: snapshot.states,
      registryIds: new Set(snapshot.registry.map((entry) => entry.entity_id)),
      scriptKeys: new Set(
        snapshot.registry
          .filter((entry) => entry.platform === FLOW_KIND.script)
          .map((entry) => entry.unique_id),
      ),
      configs: snapshot.configs,
      groupMembers: new Set(groupHelpersOf(snapshot).flatMap((helper) => helper.memberIds)),
      lastRuns: snapshot.lastRuns,
      createdAt: createdTimes(snapshot.registry),
      now: new Date(snapshot.at),
      ignored: new Set(),
      standStill,
    });

    // A group that shows no members right now may hold a helper nothing else uses
    if (groupsWithoutMembers(snapshot).length === 0) return findings;

    const isInGroup = await Promise.all(
      findings.map(async ({ kind, entityId }) => {
        if (kind !== CHECKUP_KIND.unused) return false;

        return (await this.groups.containing({ entityId, sources: snapshot })).length > 0;
      }),
    );
    return findings.filter((_, index) => !isInGroup[index]);
  }
}
