import { createHash } from "node:crypto";

import { GATE_PROBLEM, type BlueprintDomain } from "../../core/blueprints/import/blueprintFormat";
import type { BlueprintCheck } from "./blueprint-check";

/** Installed blueprints whose check is kept; the one used longest ago goes first beyond this. */
export const MAX_KEPT_CHECKS = 200;
/** Kept checks together, as the length of their JSON text (a large blueprint is a few MB). */
export const MAX_KEPT_CHECKS_LENGTH = 24_000_000;

type Kept = { hash: string; check: BlueprintCheck; length: number };

/**
 * The checks of installed blueprints, by domain and path and the hash of what HA handed back. A file
 * HA hands back unchanged is not checked again, so opening it over and over costs no place in the
 * worker; a changed one is always checked in full. While a file is being checked, a second request
 * for the same content waits for that check instead of starting another one.
 *
 * Kept answers are shared: callers read them and never change them.
 */
export class InstalledCheckCache {
  private readonly kept = new Map<string, Kept>();
  private readonly running = new Map<string, Promise<BlueprintCheck>>();
  private keptLength = 0;

  constructor(
    private readonly maxChecks = MAX_KEPT_CHECKS,
    private readonly maxLength = MAX_KEPT_CHECKS_LENGTH,
  ) {}

  /** The kept check of this tree, or the one `run` gives (kept when it is a real answer). */
  check({
    domain,
    path,
    tree,
    run,
  }: {
    domain: BlueprintDomain;
    path: string;
    tree: unknown;
    run: () => Promise<BlueprintCheck>;
  }): Promise<BlueprintCheck> {
    const key = `${domain}:${path}`;
    const hash = hashOf(tree);
    const kept = this.kept.get(key);

    if (kept?.hash === hash) {
      // Used just now: to the end of the line, so it is the last to go
      this.kept.delete(key);
      this.kept.set(key, kept);
      return Promise.resolve(kept.check);
    }

    const runningKey = `${key}#${hash}`;
    const running = this.running.get(runningKey);
    if (running) return running;

    const started = run()
      .then((check) => {
        if (isLasting(check)) this.keep({ key, hash, check });
        return check;
      })
      .finally(() => this.running.delete(runningKey));
    this.running.set(runningKey, started);
    return started;
  }

  private keep({ key, hash, check }: { key: string; hash: string; check: BlueprintCheck }): void {
    this.forget(key);
    const length = JSON.stringify(check).length;
    if (length > this.maxLength) return;

    this.kept.set(key, { hash, check, length });
    this.keptLength += length;
    for (const [oldest] of this.kept) {
      if (this.kept.size <= this.maxChecks && this.keptLength <= this.maxLength) break;
      this.forget(oldest);
    }
  }

  private forget(key: string): void {
    const kept = this.kept.get(key);
    if (!kept) return;
    this.kept.delete(key);
    this.keptLength -= kept.length;
  }
}

/**
 * An answer about the file itself. A time or memory limit, or a worker that broke off, says
 * something about the moment (a busy app), so the next request checks again.
 */
function isLasting(check: BlueprintCheck): boolean {
  if (check.isOk) return true;
  return !check.problems.some(
    (problem) =>
      problem.code === GATE_PROBLEM.timeout ||
      (problem.code === GATE_PROBLEM.unreadable && problem.path === ""),
  );
}

/** The hash a tree of an installed blueprint is kept by; the same content gives the same hash. */
export function hashOf(tree: unknown): string {
  return createHash("sha256").update(JSON.stringify(tree)).digest("hex");
}
