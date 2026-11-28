import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  DryRunCheckRunner,
  LATEST_REPORT,
  MAX_REPORTS,
  REPORT_FOLDER,
} from "./dryrun-check.runner";
import type { DryRunCheckReport, DryRunCheckService } from "./dryrun-check.service";

const REPORT: DryRunCheckReport = {
  checkedAt: "2026-11-28T22:00:00.000Z",
  haVersion: "2026.12.0b2",
  automations: 2,
  runs: 3,
  runsHit: 3,
  runsSkipped: 0,
  runsHaError: 0,
  haErrors: [],
  blocks: 20,
  blocksHit: 20,
  notCheckable: 0,
  misses: [],
};

function setup(
  { folder = "", isDemo = false }: { folder?: string; isDemo?: boolean },
  check = () => Promise.resolve(REPORT),
) {
  return new DryRunCheckRunner({ check } as unknown as DryRunCheckService, { folder, isDemo });
}

describe("DryRunCheckRunner", () => {
  let base: string;
  beforeEach(() => (base = mkdtempSync(join(tmpdir(), "dryrun-check-"))));
  afterEach(() => rmSync(base, { recursive: true, force: true }));

  it("writes the report next to the overlay file, also as latest.json", async () => {
    const runner = setup({ folder: join(base, REPORT_FOLDER) });
    await runner.runOnce();

    const folder = join(base, REPORT_FOLDER);
    expect(readdirSync(folder).sort()).toEqual(["2026-11-28T22-00-00-000Z.json", LATEST_REPORT]);
    expect(JSON.parse(readFileSync(join(folder, LATEST_REPORT), "utf8"))).toEqual(REPORT);
  });

  it("keeps only the newest reports", async () => {
    const runner = setup({ folder: join(base, REPORT_FOLDER) });
    const folder = join(base, REPORT_FOLDER);
    await runner.runOnce();
    for (let day = 1; day <= MAX_REPORTS + 5; day += 1) {
      writeFileSync(join(folder, `2026-10-${String(day).padStart(2, "0")}.json`), "{}");
    }
    await runner.runOnce();

    const reports = readdirSync(folder).filter((file) => file !== LATEST_REPORT);
    expect(reports).toHaveLength(MAX_REPORTS);
    expect(reports).toContain("2026-11-28T22-00-00-000Z.json");
  });

  it("never runs twice at the same time, and a failure writes nothing", async () => {
    let release: () => void = () => undefined;
    const slow = () =>
      new Promise<DryRunCheckReport>((resolve) => (release = () => resolve(REPORT)));
    const runner = setup({ folder: join(base, REPORT_FOLDER) }, slow);

    const first = runner.runOnce();
    expect(await runner.runOnce()).toBeNull();
    release();
    expect(await first).toEqual(REPORT);

    const failing = setup({ folder: join(base, "other", REPORT_FOLDER) }, () =>
      Promise.reject(new Error("HA weg")),
    );
    expect(await failing.runOnce()).toBeNull();
    expect(readdirSync(base)).toEqual([REPORT_FOLDER]);
  });

  it("does not start in demo mode", () => {
    jest.useFakeTimers();
    const check = jest.fn(() => Promise.resolve(REPORT));
    const runner = setup({ folder: join(base, REPORT_FOLDER), isDemo: true }, check);
    runner.onApplicationBootstrap();
    jest.advanceTimersByTime(48 * 3_600_000);
    runner.onModuleDestroy();
    jest.useRealTimers();

    expect(check).not.toHaveBeenCalled();
  });
});
