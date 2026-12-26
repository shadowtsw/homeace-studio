import { readHaYaml } from "../../blueprints/check/ha-yaml";
import { isRecord } from "../../core/blueprints/import/tree";
import { DEMO_BLUEPRINTS } from "../demo-blueprints";
import type { FlowKind, Payload } from "./shared";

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
