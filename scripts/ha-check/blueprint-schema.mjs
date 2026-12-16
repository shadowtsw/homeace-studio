#!/usr/bin/env node
/**
 * Compares HA's blueprint schema with HomeAce's gate, without starting HA: it copies
 * `components/blueprint/schemas.py`, `const.py`, `helpers/selector.py` and
 * `helpers/field_visibility.py` out of an HA image and reads the keys they allow.
 *
 *   node scripts/ha-check/blueprint-schema.mjs              → the image `beta` of HA
 *   node scripts/ha-check/blueprint-schema.mjs --ha 2026.12.0
 *
 * A key HA allows and the gate does not (`core/blueprints/import/blueprintFormat.ts`) makes every
 * blueprint with it "nicht lesbar" (0.17.0 test finding 2: `visible`, HA 2026.11): exit code 1.
 * A new selector only gets the YAML field (`core/blueprints/import/selectors.ts`): listed, exit code 0.
 * Part of the HA release check (docs/recipes.md#ha-release-check, docs/ha-compatibility.md).
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { HA_IMAGE } from "./constants.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const HA_SOURCE = "/usr/src/homeassistant/homeassistant";

/** HA's selector types as of HA 2026.12.1 (46); the ones HomeAce has no field for get YAML. */
const KNOWN_SELECTORS = new Set(
  (
    "action app addon area assist_pipeline attribute automation_behavior backup_location boolean " +
    "choose color_rgb color_temp condition config_entry constant conversation_agent country date " +
    "datetime device_class device duration entity file floor icon label language location media " +
    "number numeric_threshold object qr_code select serial_port state_class state statistic " +
    "target template text theme time trigger unit_of_measurement"
  ).split(" "),
);

/** HomeAce's operators of `visible` (`core/blueprints/import/visibility.ts`). */
const OUR_OPERATORS = new Set([
  "eq",
  "not_eq",
  "in",
  "not_in",
  "exists",
  "not_exists",
]);

const tag = argument("--ha", "beta");
const image = `${HA_IMAGE}:${tag}`;
const folder = mkdtempSync(join(tmpdir(), "homeace-blueprint-schema-"));
let failed = false;

try {
  const files = copyFromImage(image, folder, {
    schemas: "components/blueprint/schemas.py",
    blueprintConst: "components/blueprint/const.py",
    haConst: "const.py",
    selector: "helpers/selector.py",
    visibility: "helpers/field_visibility.py",
  });
  const constants = {
    ...constantsIn(files.haConst),
    ...constantsIn(files.blueprintConst),
  };
  const ours = arraysIn(
    readFileSync(join(ROOT, "core/blueprints/import/blueprintFormat.ts"), "utf8"),
  );

  const schema = schemaKeys(files.schemas, constants);
  compare("Eingabe (input)", schema.input, ours.INPUT_KEYS);
  compare("Abschnitt (section)", schema.section, ours.SECTION_KEYS);
  compare("Kopf (blueprint:)", schema.header, ours.HEADER_KEYS);
  compare("homeassistant:", schema.homeassistant, ours.HOMEASSISTANT_KEYS);

  if (files.visibility === null) {
    console.log(
      "visible: nicht in diesem HA (vor 2026.11). HomeAce nimmt es an, HA lehnt es ab.",
    );
  } else {
    compare("visible-Operatoren", operatorsIn(files.visibility), OUR_OPERATORS);
  }

  const selectors = new Set(
    [...files.selector.matchAll(/selector_type = "(\w+)"/g)].map((m) => m[1]),
  );
  const fresh = [...selectors].filter((name) => !KNOWN_SELECTORS.has(name));
  const gone = [...KNOWN_SELECTORS].filter((name) => !selectors.has(name));
  console.log(
    `Selektoren: ${selectors.size}` +
      (fresh.length
        ? `, neu (bekommen das YAML-Feld): ${fresh.join(", ")}`
        : ", nichts Neues") +
      (gone.length ? `, nicht mehr da: ${gone.join(", ")}` : ""),
  );
} finally {
  rmSync(folder, { recursive: true, force: true });
}

console.log(
  failed
    ? `\n${image}: UNTERSCHIED, der Türsteher muss nachziehen.`
    : `\n${image}: passt.`,
);
process.exit(failed ? 1 : 0);

// ---- Helpers -------------------------------------------------------------------------------------

/** The values of `class ConditionOperator` in `field_visibility.py`. */
function operatorsIn(source) {
  const start = source.indexOf("class ConditionOperator");
  if (start < 0) return new Set();
  const end = source.indexOf("\n\n\n", start);
  const block = source.slice(start, end < 0 ? undefined : end);
  return new Set([...block.matchAll(/=\s*"(\w+)"/g)].map((match) => match[1]));
}

function argument(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1]
    ? process.argv[index + 1]
    : fallback;
}

/** The files out of the image; a file the image does not have is null. */
function copyFromImage(imageName, target, paths) {
  const container = execFileSync("docker", ["create", imageName], {
    encoding: "utf8",
  }).trim();
  try {
    const result = {};
    for (const [name, path] of Object.entries(paths)) {
      const file = join(target, `${name}.py`);
      try {
        execFileSync(
          "docker",
          ["cp", `${container}:${HA_SOURCE}/${path}`, file],
          { stdio: "ignore" },
        );
        result[name] = readFileSync(file, "utf8");
      } catch {
        result[name] = null;
      }
    }
    return result;
  } finally {
    execFileSync("docker", ["rm", container], { stdio: "ignore" });
  }
}

/** `CONF_NAME = "name"` and `CONF_NAME: Final = "name"`. */
function constantsIn(source) {
  const constants = {};
  for (const match of (source ?? "").matchAll(
    /^(CONF_\w+)(?::\s*\w+)?\s*=\s*"([^"]+)"/gm,
  ))
    constants[match[1]] = match[2];
  return constants;
}

/** The `as const` arrays of `blueprintFormat.ts`. */
function arraysIn(source) {
  const arrays = {};
  for (const match of source.matchAll(
    /export const (\w+_KEYS) = \[([^\]]*)\] as const/g,
  ))
    arrays[match[1]] = new Set(
      [...match[2].matchAll(/"(\w+)"/g)].map((item) => item[1]),
    );
  return arrays;
}

/** The keys one schema assignment allows (`Optional(CONF_X)` / `Required(CONF_X)`). */
function keysOf(block, constants) {
  return [
    ...block.matchAll(/\.(?:Optional|Required)\(\s*(CONF_\w+|"\w+")/g),
  ].map((match) =>
    match[1].startsWith('"')
      ? match[1].slice(1, -1)
      : (constants[match[1]] ?? match[1]),
  );
}

/** The text of `NAME = …(` up to the next top-level line. */
function assignment(source, name) {
  const start = source.indexOf(`\n${name} = `);
  if (start < 0) throw new Error(`${name} fehlt in schemas.py`);
  const rest = source.slice(start + 1);
  const end = rest.search(/\n(?=[A-Za-z_@])/);
  return end < 0 ? rest : rest.slice(0, end);
}

function schemaKeys(source, constants) {
  const input = keysOf(assignment(source, "BLUEPRINT_INPUT_SCHEMA"), constants);
  const section = keysOf(
    assignment(source, "BLUEPRINT_INPUT_SECTION_SCHEMA"),
    constants,
  );
  const whole = assignment(source, "BLUEPRINT_SCHEMA");
  const haAt = whole.indexOf("(CONF_HOMEASSISTANT)");
  const haBlock =
    haAt < 0 ? "" : whole.slice(haAt, whole.indexOf("}", haAt) + 1);
  const homeassistant = keysOf(haBlock.slice(haBlock.indexOf("{")), constants);
  const header = keysOf(
    whole.replace(haBlock.slice(haBlock.indexOf("{")), ""),
    constants,
  ).filter((key) => key !== "blueprint");
  return {
    input: new Set(input),
    section: new Set(section),
    header: new Set(header),
    homeassistant: new Set(homeassistant),
  };
}

function compare(label, theirs, ours) {
  const missing = [...theirs].filter((key) => !ours.has(key));
  const extra = [...ours].filter((key) => !theirs.has(key));
  if (missing.length > 0) failed = true;
  console.log(
    `${missing.length > 0 ? "✗" : "✓"} ${label}: ` +
      (missing.length
        ? `HA erlaubt, HomeAce nicht: ${missing.join(", ")}`
        : "alles, was HA erlaubt") +
      (extra.length ? ` · nur HomeAce: ${extra.join(", ")}` : ""),
  );
}
