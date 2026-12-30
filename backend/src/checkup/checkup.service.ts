import { Inject, Injectable } from "@nestjs/common";

import { OwnVersionMarksService, type VersionMark } from "../blueprints/own/own-version-marks";
import { BlueprintsService } from "../blueprints/blueprints.service";
import { BlueprintStandStillService } from "../blueprints/stand-still.service";
import type { BlueprintDomain } from "../core/blueprints/import/blueprintFormat";
import { templateHelperIndex } from "../dependencies/dependency-analysis";
import { FLOW_KIND } from "../editor/editor.model";
import { groupHelpersOf, groupsWithoutMembers } from "../groups/group-members";
import { GroupsService } from "../groups/groups.service";
import {
  TemplateFormulasService,
  type TemplateFormulas,
} from "../helpers/templates/template-formulas.service";
import { OVERLAY_REPOSITORY } from "../overlay/overlay.constants";
import type { OverlayRepository } from "../overlay/repositories/overlay.repository";
import { HomeSnapshotService, type HomeSnapshot } from "../snapshot/home-snapshot.service";
import { unreadFlowsOf, type UnreadFlow } from "../snapshot/unread-flows";
import { NamesInFilesService } from "./names-in-files.service";
import { normalizeNotifyRecord } from "../battery/battery-notify-options";
import {
  analyzeCheckup,
  CHECKUP_KIND,
  createdTimes,
  type CheckupFinding,
  type OlderVersion,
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
  /**
   * Automations and scripts disabled in HA, and template helpers, that HomeAce could not read
   * (`unreadFlowsOf`): a helper the card calls unused may be used by one of them, so the card names
   * them (0.17.3).
   */
  unread: UnreadFlow[];
  ignoredCount: number;
  checkedAt: string;
};

/**
 * Flows whose blueprint file is a frozen copy of an own blueprint, by entity ID. The users come from
 * HA per copy (`blueprint/…` usage), not from the flow configs: those are handed out filled in,
 * without `use_blueprint`.
 */
export async function olderVersionsOf(
  marks: Record<BlueprintDomain, ReadonlyMap<string, VersionMark>>,
  usersOf: (ref: { domain: BlueprintDomain; path: string }) => Promise<string[]>,
): Promise<Map<string, OlderVersion>> {
  const older = new Map<string, OlderVersion>();
  const copies = (Object.keys(marks) as BlueprintDomain[]).flatMap((domain) =>
    [...marks[domain]]
      // Another app's copy (Fund 118) is no older version of this one: nothing here moves it on
      .filter(([, mark]) => mark.number < mark.latest && mark.isForeign !== true)
      .map(([path, mark]) => ({ domain, path, mark })),
  );
  const users = await Promise.all(
    copies.map(({ domain, path }) => usersOf({ domain, path }).catch((): string[] => [])),
  );
  copies.forEach(({ mark }, index) => {
    for (const entityId of users[index] ?? []) {
      older.set(entityId, {
        name: mark.name,
        path: mark.mainPath,
        number: mark.number,
        latest: mark.latest,
      });
    }
  });
  return older;
}

/** What the check-up found, and the template helpers it had to go without. */
type Analysis = { findings: CheckupFinding[]; failedHelpers: string[] };

/** The check-up: what in the home needs a look, read live from HA. */
@Injectable()
export class CheckupService {
  private analyzed: { snapshot: HomeSnapshot; analysis: Promise<Analysis> } | null = null;

  constructor(
    private readonly snapshots: HomeSnapshotService,
    @Inject(OVERLAY_REPOSITORY) private readonly overlay: OverlayRepository,
    private readonly groups: GroupsService,
    private readonly standStill: BlueprintStandStillService,
    private readonly marks: OwnVersionMarksService,
    private readonly blueprints: BlueprintsService,
    private readonly namesInFiles: NamesInFilesService,
    private readonly formulas: TemplateFormulasService,
  ) {}

  async overview(): Promise<CheckupOverview> {
    const overlay = await this.overlay.read();
    const ignored = new Set(overlay.checkupIgnored);
    const snapshot = await this.snapshots.get();
    const { findings: all, failedHelpers } = await this.analysisOf(snapshot);
    const watcher = normalizeNotifyRecord(overlay.batteryNotify)?.entityId;

    return {
      findings: all.filter(
        (finding) => !ignored.has(finding.key) && !isWatcherFinding(finding, watcher),
      ),
      unread: unreadFlowsOf({ snapshot, failedHelpers }),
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
  private analysisOf(snapshot: HomeSnapshot): Promise<Analysis> {
    if (this.analyzed?.snapshot === snapshot) return this.analyzed.analysis;

    const analysis = this.analyze(snapshot);
    this.analyzed = { snapshot, analysis };
    return analysis;
  }

  private async analyze(snapshot: HomeSnapshot): Promise<Analysis> {
    const formulas = await this.formulas.of(snapshot.registry);
    const findings = await this.findingsIn({ snapshot, formulas });

    return { findings, failedHelpers: formulas.failed };
  }

  private async findingsIn({
    snapshot,
    formulas,
  }: {
    snapshot: HomeSnapshot;
    formulas: TemplateFormulas;
  }): Promise<CheckupFinding[]> {
    const ofTemplates = templateHelperIndex({ ...snapshot, formulas: formulas.stored });
    // The check-up still works when HA's blueprints cannot be read
    const standStill = await this.standStill.find().catch(() => []);
    const marks = await this.marks.marks().catch(() => null);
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
      disabledConfigs: snapshot.disabledConfigs,
      groupMembers: new Set(groupHelpersOf(snapshot).flatMap((helper) => helper.memberIds)),
      templateUses: new Set([...ofTemplates.values()].flatMap((refs) => [...refs.keys()])),
      lastRuns: snapshot.lastRuns,
      createdAt: createdTimes(snapshot.registry),
      now: new Date(snapshot.at),
      ignored: new Set(),
      standStill,
      namesInFiles: await this.namesInFiles.differing(snapshot).catch(() => new Map()),
      olderVersions: marks
        ? await olderVersionsOf(marks, (ref) => this.blueprints.users(ref))
        : new Map(),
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
