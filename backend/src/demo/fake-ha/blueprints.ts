import { readHaYaml } from "../../blueprints/check/ha-yaml";
import { readBlueprint } from "../../core/blueprints/import/readBlueprint";
import { substitute } from "../../core/blueprints/form/substitute";
import { isRecord, own } from "../../core/blueprints/import/tree";
import { HaCommandError } from "../../ha/ha-command.error";
import { DEMO_BLUEPRINTS } from "../demo-blueprints";
import type { FakeHaData } from "./data";
import { loadError, showLoaded } from "./loading";
import { requireBlueprintRoom } from "./limits";
import { flowKindOf, text, type FlowKind, type Payload } from "./shared";

/** HA's error codes of `blueprint/*`, as measured on HA 2026.12 (blueprints.constants.ts). */
const BLUEPRINT_ERROR = {
  alreadyExists: "already_exists",
  invalidFormat: "invalid_format",
  homeAssistantError: "home_assistant_error",
  unknownError: "unknown_error",
} as const;

const SUFFIX = ".yaml";
const RELATED_SUFFIX = "_blueprint";

/** Blueprint files by domain and path, read from the demo's own YAML. */
export function seedBlueprints(): Map<FlowKind, Map<string, Payload>> {
  const files = new Map<FlowKind, Map<string, Payload>>([
    ["automation", new Map()],
    ["script", new Map()],
  ]);
  for (const { domain, path, yaml } of DEMO_BLUEPRINTS) {
    const read = readHaYaml(yaml);
    if (read.isOk && isRecord(read.tree)) files.get(domain)?.set(path, read.tree);
  }
  return files;
}

function filesOf(ha: FakeHaData, payload: Payload): Map<string, Payload> {
  const kind = flowKindOf(payload.domain);
  const files = kind && ha.blueprints.get(kind);
  if (!files) throw new HaCommandError(BLUEPRINT_ERROR.unknownError, "Invalid domain");
  return files;
}

/** `blueprint/list`: the header of every file by path. */
export function listBlueprints({ ha, payload }: { ha: FakeHaData; payload: Payload }): unknown {
  const files = filesOf(ha, payload);
  return Object.fromEntries(
    [...files].map(([path, tree]) => [path, { metadata: structuredClone(tree.blueprint) }]),
  );
}

/** `blueprint/substitute`: the body with the values; HA only checks that none is missing. */
export function substituteBlueprint({
  ha,
  payload,
}: {
  ha: FakeHaData;
  payload: Payload;
}): unknown {
  const path = text(payload.path);
  const tree = filesOf(ha, payload).get(path);
  if (!tree) {
    throw new HaCommandError(
      BLUEPRINT_ERROR.unknownError,
      `Failed to load blueprint: Unable to find ${path}`,
    );
  }
  const blueprint = readBlueprint(tree);
  const values = isRecord(payload.input) ? payload.input : {};
  const result = substitute({
    body: blueprint.body,
    inputs: blueprint.inputs,
    sections: blueprint.sections,
    values,
  });
  if (!result.config) {
    throw new HaCommandError(BLUEPRINT_ERROR.unknownError, `Missing input ${result.missing[0]}`);
  }
  return { substituted_config: result.config };
}

/** `blueprint/save`: refuses an existing path without `allow_override`, like HA. */
export function saveBlueprint({ ha, payload }: { ha: FakeHaData; payload: Payload }): unknown {
  const files = filesOf(ha, payload);
  const raw = text(payload.path);
  const path = raw.endsWith(SUFFIX) ? raw : raw + SUFFIX;
  const read = readHaYaml(text(payload.yaml));
  const header = read.isOk && isRecord(read.tree) ? own(read.tree, "blueprint") : null;
  if (!read.isOk || !isRecord(read.tree) || !isRecord(header)) {
    throw new HaCommandError(BLUEPRINT_ERROR.invalidFormat, "Invalid blueprint");
  }
  if (own(header, "domain") !== payload.domain) {
    throw new HaCommandError(BLUEPRINT_ERROR.invalidFormat, "Found incorrect blueprint type");
  }

  const exists = files.has(path);
  if (exists && payload.allow_override !== true) {
    throw new HaCommandError(BLUEPRINT_ERROR.alreadyExists, "File already exists");
  }
  requireBlueprintRoom({ count: files.size, isNew: !exists, yaml: text(payload.yaml) });
  if (typeof payload.source_url === "string") header.source_url = payload.source_url;
  files.set(path, read.tree);
  if (exists) reloadUsers({ ha, kind: flowKindOf(payload.domain), path });
  return { overrides_existing: exists };
}

/** HA loads every flow of a blueprint again once its file was overwritten. */
function reloadUsers(of: { ha: FakeHaData; kind: FlowKind | undefined; path: string }): void {
  const { ha, kind } = of;
  if (!kind) return;
  for (const entityId of usersOf(of)) {
    const config = ha.flowConfigs.get(kind)?.get(ha.registry.get(entityId)?.unique_id ?? "");
    const isLoaded = config !== undefined && blueprintFlowError({ ha, kind, config }) === null;
    showLoaded({ ha, kind, entityId, isLoaded });
  }
}

/** `blueprint/delete`: refused while an automation or script uses it. */
export function deleteBlueprint({ ha, payload }: { ha: FakeHaData; payload: Payload }): null {
  const files = filesOf(ha, payload);
  const path = text(payload.path);
  if (usersOf({ ha, kind: flowKindOf(payload.domain), path }).length > 0) {
    throw new HaCommandError(BLUEPRINT_ERROR.homeAssistantError, "Blueprint in use");
  }
  if (!files.delete(path)) {
    throw new HaCommandError(BLUEPRINT_ERROR.unknownError, "No such file or directory");
  }
  return null;
}

/** Whether `search/related` asks for the users of a blueprint. */
export function isBlueprintSearch(payload: Payload): boolean {
  return text(payload.item_type).endsWith(RELATED_SUFFIX);
}

/** `search/related` for `automation_blueprint` / `script_blueprint`. */
export function blueprintUsers({ ha, payload }: { ha: FakeHaData; payload: Payload }): unknown {
  const kind = flowKindOf(text(payload.item_type).slice(0, -RELATED_SUFFIX.length));
  const users = usersOf({ ha, kind, path: text(payload.item_id) });
  return kind && users.length > 0 ? { [kind]: users } : {};
}

function usersOf({
  ha,
  kind,
  path,
}: {
  ha: FakeHaData;
  kind: FlowKind | undefined;
  path: string;
}): string[] {
  const configs = kind && ha.flowConfigs.get(kind);
  if (!configs) return [];
  const keys = [...configs]
    .filter(([, config]) => {
      const use = own(config, "use_blueprint");
      return isRecord(use) && own(use, "path") === path;
    })
    .map(([key]) => key);
  return (
    [...ha.registry.values()]
      .filter((entry) => entry.platform === kind && keys.includes(entry.unique_id))
      // HA never sets up a disabled flow, so it is no user to it (0.17.3, Fund 85 b)
      .filter((entry) => !entry.disabled_by)
      .map((entry) => entry.entity_id)
  );
}

const USE_BLUEPRINT = "use_blueprint";

/**
 * What HA runs for a flow made from a blueprint (WS `automation/config`): the body with the values,
 * the flow's own keys on top (probe9). Any other flow as it is stored.
 */
export function filledIn({
  ha,
  kind,
  config,
}: {
  ha: FakeHaData;
  kind: FlowKind;
  config: Payload;
}): Payload {
  const use = own(config, USE_BLUEPRINT);
  if (!isRecord(use)) return config;
  const result = substituteUse({ ha, kind, use, config });
  return result?.config ?? config;
}

/**
 * Why HA would refuse to save this flow: its blueprint is missing, a required value is, or a step of
 * what comes out cannot be loaded, said like HA does (it names `use_blueprint`, not the step); null
 * when it is fine or no blueprint flow.
 */
export function blueprintFlowError({
  ha,
  kind,
  config,
}: {
  ha: FakeHaData;
  kind: FlowKind;
  config: Payload;
}): string | null {
  const use = own(config, USE_BLUEPRINT);
  if (use === undefined) return null;
  if (!isRecord(use))
    return "Message malformed: expected a dictionary for dictionary value @ data['use_blueprint']";
  const result = substituteUse({ ha, kind, use, config });
  if (!result)
    return `Message malformed: Failed to load blueprint: Unable to find ${text(use.path)}`;
  if (!result.config) return `Message malformed: Missing input ${result.missing.join(", ")}`;
  return loadError({ ha, config: result.config }) === null
    ? null
    : "Message malformed: required key not provided at 'use_blueprint'";
}

function substituteUse({
  ha,
  kind,
  use,
  config,
}: {
  ha: FakeHaData;
  kind: FlowKind;
  use: Payload;
  config: Payload;
}) {
  const tree = ha.blueprints.get(kind)?.get(text(use.path));
  if (!tree) return null;
  const blueprint = readBlueprint(tree);
  const ownKeys = Object.fromEntries(
    Object.entries(config).filter(([key]) => key !== USE_BLUEPRINT),
  );
  return substitute({
    body: blueprint.body,
    inputs: blueprint.inputs,
    sections: blueprint.sections,
    values: isRecord(use.input) ? use.input : {},
    own: ownKeys,
  });
}
