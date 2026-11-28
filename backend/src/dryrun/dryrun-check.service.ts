import { Injectable } from "@nestjs/common";

import { runDryRunAsking } from "../core/dryrun/runDryRun";
import { HaConnectionService } from "../ha/ha-connection.service";
import {
  answersFromTrace,
  compareRun,
  entityIdsOf,
  haErrorOf,
  inputFromTrace,
  isComparable,
  stepsByPath,
  type HaHistory,
  type HaRunTrace,
  type Miss,
} from "./trace-replay";

/** HA's read-only commands of the counter-check. */
const CHECK_COMMAND = {
  config: "get_config",
  traceList: "trace/list",
  traceGet: "trace/get",
  history: "history/history_during_period",
} as const;

/** Upper bounds, so a large home never makes one check heavy for HA. */
export const CHECK_LIMIT = { automations: 200, runs: 500, misses: 300 } as const;

type TraceSummary = { item_id: string; run_id: string; state?: string; script_execution?: string };

export type CheckMiss = Miss & { automation: string; runId: string };
export type CheckHaError = { automation: string; runId: string; path: string; error: string };

/** The result of one counter-check; the script in Werkzeuge turns it into the statistics. */
export type DryRunCheckReport = {
  checkedAt: string;
  haVersion: string;
  automations: number;
  runs: number;
  runsHit: number;
  /** Runs still going, cancelled or never started: not compared. */
  runsSkipped: number;
  /** Runs where HA itself recorded an error: not compared (the engine runs nothing). */
  runsHaError: number;
  haErrors: CheckHaError[];
  blocks: number;
  blocksHit: number;
  notCheckable: number;
  misses: CheckMiss[];
};

/**
 * Probelauf Paket 3: replays the runs HA kept and compares the engine's way with HA's. Read only:
 * traces, the history at each run's start, HA's config (version, time zone). Nothing runs, and the
 * dry run's own HA help (Paket 2) is not used: it would answer with today's states, not the run's.
 */
@Injectable()
export class DryRunCheckService {
  constructor(private readonly ha: HaConnectionService) {}

  async check(): Promise<DryRunCheckReport> {
    const config = await this.ha.call<{ version?: string; time_zone?: string }>({
      type: CHECK_COMMAND.config,
    });
    const timeZone = config.time_zone ?? "UTC";
    const summaries = await this.ha.call<TraceSummary[]>({
      type: CHECK_COMMAND.traceList,
      payload: { domain: "automation" },
    });
    const automations = [...new Set(summaries.map((summary) => summary.item_id))].slice(
      0,
      CHECK_LIMIT.automations,
    );

    const report: DryRunCheckReport = {
      checkedAt: new Date().toISOString(),
      haVersion: config.version ?? "",
      automations: automations.length,
      runs: 0,
      runsHit: 0,
      runsSkipped: 0,
      runsHaError: 0,
      haErrors: [],
      blocks: 0,
      blocksHit: 0,
      notCheckable: 0,
      misses: [],
    };

    const runs = summaries.filter((summary) => automations.includes(summary.item_id));
    // One after the other, so HA is never asked for many traces at once.
    for (const summary of runs.slice(0, CHECK_LIMIT.runs)) {
      await this.checkRun({ summary, timeZone, report });
    }
    return report;
  }

  private async checkRun({
    summary,
    timeZone,
    report,
  }: {
    summary: TraceSummary;
    timeZone: string;
    report: DryRunCheckReport;
  }): Promise<void> {
    const trace = await this.ha
      .call<HaRunTrace>({
        type: CHECK_COMMAND.traceGet,
        payload: { domain: "automation", item_id: summary.item_id, run_id: summary.run_id },
      })
      .catch(() => null);
    if (!trace || !isComparable(trace)) {
      report.runsSkipped += 1;
      return;
    }

    const haError = haErrorOf(trace);
    if (haError) {
      report.runsHaError += 1;
      if (report.haErrors.length < CHECK_LIMIT.misses) {
        report.haErrors.push({ automation: summary.item_id, runId: summary.run_id, ...haError });
      }
      return;
    }

    const history = await this.historyAt(trace);
    const steps = stepsByPath(trace);
    const input = inputFromTrace({ trace, history, timeZone });
    const result = await runDryRunAsking(input, (questions) =>
      Promise.resolve(answersFromTrace(questions, steps)),
    );
    const comparison = compareRun({ trace, result, steps });

    report.runs += 1;
    report.runsHit += comparison.isHit ? 1 : 0;
    report.blocks += comparison.blocks;
    report.blocksHit += comparison.blocksHit;
    report.notCheckable += comparison.notCheckable;
    for (const miss of comparison.misses) {
      if (report.misses.length >= CHECK_LIMIT.misses) break;
      report.misses.push({ ...miss, automation: summary.item_id, runId: summary.run_id });
    }
  }

  /** The states of the entities the run's config names, at the moment the run started. */
  private async historyAt(trace: HaRunTrace): Promise<HaHistory> {
    const entityIds = entityIdsOf(trace.config);
    if (!entityIds.length) return {};

    const start = Date.parse(trace.timestamp.start);
    return this.ha
      .call<HaHistory>({
        type: CHECK_COMMAND.history,
        payload: {
          start_time: new Date(start).toISOString(),
          end_time: new Date(start + 1000).toISOString(),
          entity_ids: entityIds,
          include_start_time_state: true,
          minimal_response: false,
          no_attributes: false,
          significant_changes_only: false,
        },
      })
      .catch(() => ({}));
  }
}
