import type { Run, RunConfig } from "@/services/tracesService";
import { isSameConfig } from "@/utils/drafts";

type Config = Record<string, unknown>;

/**
 * Whether a run goes onto the blocks shown now (`current`), and if not, why (0.17.3):
 * - `older` / `unknown`: as the backend compared the run with today's flow (`configAtRun`);
 * - `unsaved`: the flow shown has unsaved edits of its blocks, HA's paths of the run may name others;
 * - `rereading`: the runs were compared with another flow than the one shown (right after a save or
 *   a change in HA) and are being read again.
 */
export type RunFit = RunConfig | "unsaved" | "rereading";

/** The keys of a config that hold blocks, in both of HA's spellings; the head moves none. */
const BLOCK_KEYS = [
  "triggers",
  "trigger",
  "conditions",
  "condition",
  "actions",
  "action",
  "sequence",
];

function blocksOf(config: Config): Config {
  return Object.fromEntries(
    BLOCK_KEYS.filter((key) => key in config).map((key) => [key, config[key]]),
  );
}

/**
 * The same blocks in both configs, key order aside; name, mode, `trace` and the rest of the head
 * do not count. Both come from the same place (HA's config, or what HomeAce saved), so the spelling
 * is the same as well.
 */
export const isSameBlocks = (first: Config, second: Config): boolean =>
  isSameConfig(blocksOf(first), blocksOf(second));

type RunFitOptions = {
  run: Run;
  /** The flow shown has unsaved edits of its blocks (or of a blueprint's values). */
  isEdited: boolean;
  /** The runs were compared with exactly the blocks of the flow shown. */
  isCompared: boolean;
  /** The runs or the flow are being read. */
  isLoading: boolean;
};

/**
 * Better no mark than a wrong one: a run marks blocks only when the backend compared it with the
 * flow shown and found it the same, and nothing unsaved changed the blocks since.
 */
export function runFitOf({ run, isEdited, isCompared, isLoading }: RunFitOptions): RunFit {
  if (isEdited) return "unsaved";
  if (isCompared) return run.configAtRun;
  if (isLoading) return "rereading";
  // Compared with another flow than the one shown, and nothing is being read: the flow shown is not
  // the one the run was found to have run
  return run.configAtRun === "unknown" ? "unknown" : "older";
}
