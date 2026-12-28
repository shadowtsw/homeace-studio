import { isDeepStrictEqual } from "node:util";
import { HaCommandError } from "../../ha/ha-command.error";
import { HaRestError } from "../../ha/ha-rest.service";
import { HA_REST_PATH } from "../../ha/ha.constants";
import type { DemoTrace } from "../demo-traces";
import { blueprintFlowError, filledIn } from "./blueprints";
import { emit, type FakeHaData } from "./data";
import { loadError, showLoaded } from "./loading";
import { addEntity, freeEntityId, removeEntity, requireEntity } from "./registry";
import { requireRoom, requireSmallConfig } from "./limits";
import { isSetUp, reloadFlows } from "./set-up";
import { stopDemoRuns } from "./runs";
import {
  ERROR_CODE,
  HTTP_BAD_REQUEST,
  HTTP_NOT_FOUND,
  slugify,
  type FlowKind,
  type Payload,
} from "./shared";

function parseFlowPath(path: string): { kind: FlowKind; key: string } {
  for (const kind of ["automation", "script"] as const) {
    const prefix =
      kind === "automation" ? HA_REST_PATH.automationConfig : HA_REST_PATH.scriptConfig;

    if (path.startsWith(prefix)) {
      return { kind, key: decodeURIComponent(path.slice(prefix.length)) };
    }
  }

  throw new HaRestError(HTTP_NOT_FOUND, "Resource not found");
}

/** REST GET of an automation's or script's config; null when there is none, like HA's 404. */
export function readFlow({ ha, path }: { ha: FakeHaData; path: string }): unknown {
  const { kind, key } = parseFlowPath(path);
  const config = ha.flowConfigs.get(kind)?.get(key);

  return config ? structuredClone(config) : null;
}

/**
 * REST POST: saves an automation or script; a new key creates its entity. Like HA, a changed one
 * starts afresh: what it was doing ends.
 */
export function saveFlow({
  ha,
  path,
  body,
}: {
  ha: FakeHaData;
  path: string;
  body: unknown;
}): unknown {
  const { kind, key } = parseFlowPath(path);
  const config = structuredClone(body) as Payload;

  if (typeof config !== "object" || config === null || Array.isArray(config)) {
    throw new HaRestError(HTTP_BAD_REQUEST, "Message malformed: expected a dictionary");
  }
  requireSmallConfig(config);

  const blueprintError = blueprintFlowError({ ha, kind, config });
  if (blueprintError) throw new HaRestError(HTTP_BAD_REQUEST, blueprintError);
  const error = config.use_blueprint === undefined ? loadError({ ha, config }) : null;
  if (error) throw new HaRestError(HTTP_BAD_REQUEST, `Message malformed: ${error}`);

  const existing = [...ha.registry.values()].find(
    (entry) => entry.platform === kind && entry.unique_id === key,
  );
  if (!existing) requireRoom({ ha, kind: "entries" });

  const before = ha.flowConfigs.get(kind)?.get(key);
  if (existing && !isDeepStrictEqual(before, config)) {
    stopDemoRuns({ ha, entityId: existing.entity_id });
  }

  ha.flowConfigs.get(kind)?.set(key, config);
  const name = typeof config.alias === "string" && config.alias ? config.alias : key;

  if (existing) {
    // Like HA after a save: this automation, or all scripts, are loaded again
    reloadFlows({ ha, kind, ...(kind === "automation" ? { uniqueId: key } : {}) });
    const attributes = { friendly_name: name };
    showLoaded({ ha, kind, entityId: existing.entity_id, isLoaded: true, attributes });
  } else {
    const objectId = kind === "script" ? key : slugify(name);
    const entityId = freeEntityId({ ha, domain: kind, objectId });
    addEntity({
      ha,
      entity: {
        entityId,
        name,
        state: kind === "automation" ? "on" : "off",
        platform: kind,
        uniqueId: key,
      },
    });
    emit({
      ha,
      eventType: "entity_registry_updated",
      data: { action: "create", entity_id: entityId },
    });
  }

  return { result: "ok" };
}

/** REST DELETE: removes an automation or script and its entity; its runs end. */
export function deleteFlow({ ha, path }: { ha: FakeHaData; path: string }): void {
  const { kind, key } = parseFlowPath(path);
  const configs = ha.flowConfigs.get(kind);

  if (!configs?.has(key)) throw new HaRestError(HTTP_NOT_FOUND, "Resource not found");

  const entry = [...ha.registry.values()].find(
    (item) => item.platform === kind && item.unique_id === key,
  );
  if (entry) stopDemoRuns({ ha, entityId: entry.entity_id });
  configs.delete(key);

  if (entry) removeEntity({ ha, entityId: entry.entity_id });
}

/**
 * The config HA runs for an automation or script, looked up by its entity; blueprint ones filled in.
 *
 * @throws HaCommandError `not_found` for one HA has not set up: disabled, or enabled and not reloaded.
 */
export function flowConfigOf({
  ha,
  kind,
  entityId,
}: {
  ha: FakeHaData;
  kind: FlowKind;
  entityId: string;
}): Payload {
  const entry = requireEntity({ ha, entityId });
  // Like HA: it only knows the config of what it has set up, so not of a disabled one (Fund 109)
  if (!isSetUp({ ha, entityId })) throw new HaCommandError(ERROR_CODE.notFound, "Entity not found");
  const config = ha.flowConfigs.get(kind)?.get(entry.unique_id);

  if (!config) throw new HaCommandError(ERROR_CODE.notFound, "Config not found");

  return structuredClone(filledIn({ ha, kind, config }));
}

/** Like HA: summaries without steps, context and config, of one item or of a whole domain. */
export function listTraces({ ha, payload }: { ha: FakeHaData; payload: Payload }): unknown[] {
  // Like HA: the domain is required, the item narrows it down
  if (typeof payload.domain !== "string") {
    throw new HaCommandError(ERROR_CODE.invalid, "id at 'domain'. Got None");
  }

  return ha.home.traces
    .filter(
      (trace) =>
        trace.domain === payload.domain &&
        (payload.item_id === undefined || trace.item_id === payload.item_id),
    )
    .map((trace) => {
      const summary: Partial<DemoTrace> = structuredClone(trace);
      delete summary.trace;
      delete summary.context;
      delete summary.config;
      return summary;
    });
}

export function getTrace({ ha, payload }: { ha: FakeHaData; payload: Payload }): unknown {
  const trace = ha.home.traces.find(
    (item) =>
      item.domain === payload.domain &&
      item.item_id === payload.item_id &&
      item.run_id === payload.run_id,
  );
  if (!trace) throw new HaCommandError(ERROR_CODE.notFound, "The trace could not be found");
  return structuredClone(trace);
}

/**
 * Like HA, each run keeps the flow it ran (filled in from its blueprint): the invented runs get the
 * flows the demo starts with. Runs started later get theirs in runs.ts.
 */
export function keepConfigsOfRuns(ha: FakeHaData): void {
  for (const trace of ha.home.traces) {
    const config = ha.flowConfigs.get(trace.domain)?.get(trace.item_id);
    if (!trace.config && config) {
      trace.config = structuredClone(filledIn({ ha, kind: trace.domain, config }));
    }
  }
}
