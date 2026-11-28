// Copied from core/dryrun/triggerVariables.ts by scripts/sync-core.mjs. Edit it there and run the script.
import type { DryRunInput } from "./dryrunFormat";
import { cleanTrigger } from "./runDryRun";
import { asList, asText, entityIdsIn, isRecord, keyIn, stateOf, type Raw } from "./values";

/** Triggers whose `trigger` variable carries the changed entity and its new state. */
const STATE_TRIGGERS = ["state", "numeric_state"];

/**
 * The `trigger` variable HA gives the run, as far as the config and the states tell it: for whoever
 * asks HA (Paket 2), so templates and conditions that read `trigger.id` or `trigger.entity_id` get
 * an answer. HA's own run by hand ("Run actions") gives `{ platform: null }`, so
 * `trigger.id is defined` is false there too. Values the engine cannot know (the old state, times)
 * are left out; a template that needs them stays unanswered.
 */
export function triggerVariables(input: DryRunInput): { trigger: Raw } {
  const trigger = cleanTrigger(input.trigger);
  const config: Raw = isRecord(input.config) ? input.config : {};
  const triggers = asList(config[keyIn(config, ["triggers", "trigger"])]);
  const fired = trigger.kind === "trigger" ? triggers[trigger.index] : undefined;

  if (trigger.kind !== "trigger" || !isRecord(fired)) return { trigger: { platform: null } };

  const platform = asText(fired.trigger) ?? asText(fired.platform) ?? null;
  const variable: Raw = {
    id: asText(fired.id) ?? String(trigger.index),
    idx: String(trigger.index),
    platform,
  };

  if (platform && STATE_TRIGGERS.includes(platform)) {
    const entityId = trigger.entityId ?? entityIdsIn(fired.entity_id)[0];
    const states = isRecord(input.states) ? input.states : {};
    const current = entityId ? stateOf(states, entityId) : null;
    if (entityId) variable.entity_id = entityId;
    if (entityId && current) {
      variable.to_state = {
        entity_id: entityId,
        state: current.state,
        attributes: current.attributes ?? {},
      };
    }
  }
  return { trigger: variable };
}
