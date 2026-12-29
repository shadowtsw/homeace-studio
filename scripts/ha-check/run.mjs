// HA check: a throwaway Home Assistant (by default the current beta) with the demo integration and the
// app, both in Docker. Fills HA with a small test home and runs the quick checks of
// docs/ha-compatibility.md in the UI and through the app's API. See docs/recipes.md#ha-release-check.
//
//   node scripts/ha-check/run.mjs                    → HA beta, app built from this working tree
//   node scripts/ha-check/run.mjs --ha stable        → another HA image tag (e.g. 2026.12.0); what an
//                                                      older HA cannot do is left out and said so
//   node scripts/ha-check/run.mjs --image <tag>      → an app image built before (no build)
//   node scripts/ha-check/run.mjs --mitternacht      → also wait for HA's midnight with a schedule
//                                                      (moves HA's time zone; up to half an hour more)
//   node scripts/ha-check/run.mjs --down             → remove containers, volumes and network
//
// Every run starts HA and the app from scratch. Afterwards both keep running to look around
// (addresses at the end). Needs Docker and Node.js 22+; the UI check needs Edge or Chrome.
// Exit code 1 when a check failed.

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { delimiter, join, resolve } from "node:path";
import { argument, sleep } from "../devtools.mjs";
import { BLUEPRINT_CHECKS } from "./checks-blueprints.mjs";
import { FLOW_CHECKS } from "./checks-flows.mjs";
import { ENTITY_CHECKS } from "./checks-entities.mjs";
import { GROUP_CHECKS } from "./checks-groups.mjs";
import { HELPER_VALUE_CHECKS } from "./checks-helper-values.mjs";
import { SCHEDULE_CHECKS } from "./checks-schedules.mjs";
import { SWITCH_AS_CHECKS } from "./checks-switch-as.mjs";
import { TEMPLATE_CHECKS } from "./checks-templates.mjs";
import { UNFINISHED_CHECKS } from "./checks-unfinished.mjs";
import { HOME_CHECKS } from "./checks-home.mjs";
import { RUN_CHECKS } from "./checks-runs.mjs";
import { runChecks } from "./checks.mjs";
import { waitForHa } from "./clients.mjs";
import {
  APP_IMAGE,
  APP_URL,
  CONTAINER_PORT,
  DEFAULT_HA_TAG,
  DOCKER_NAME,
  HA_CONFIGURATION,
  HA_IMAGE,
  HA_LIMITS,
  HA_URL,
  HA_URL_IN_NETWORK,
  OWNER,
  PORT,
  TIMING,
} from "./constants.mjs";
import { setUpHa } from "./ha-setup.mjs";
import { checkUi } from "./ui-check.mjs";

const ROOT = resolve(import.meta.dirname, "../..");
/** Docker Desktop on Windows; its folder also holds the credential helper `docker pull` needs. */
const WINDOWS_DOCKER_DIR = "C:\\Program Files\\Docker\\Docker\\resources\\bin";
/** Writes the configuration from stdin into the fresh volume, plus the empty files it includes. */
const WRITE_CONFIGURATION =
  "cat > /config/configuration.yaml && echo '[]' > /config/automations.yaml" +
  " && touch /config/scripts.yaml /config/scenes.yaml";
const NOT_COVERED =
  "HA user (ingress headers), Supervisor (install, update), icon packs from HACS";
/** What HA logs when it refuses a WebSocket command; the app may have swallowed the answer. */
const REFUSED_COMMAND = new RegExp(
  `Error handling message: (.+?) ${OWNER.name}`,
);
/**
 * Refusals a check provokes on purpose and asserts itself: deleting a blueprint while an automation
 * uses it (checks-blueprints.mjs). Exactly HA's text, so any other refusal still turns the run red.
 */
const EXPECTED_REFUSALS = new Set(["Blueprint in use (home_assistant_error)"]);

const docker = createDocker();

await main();
// Nothing may keep the process alive once the summary is out: since HA 2026.12.1 it no longer ended
// on its own, and pruefen.mjs waits for the end.
process.exit(process.exitCode ?? 0);

async function main() {
  // Start from scratch, or only clean up
  removeAll();
  if (process.argv.includes("--down"))
    return console.log("Removed the HA check containers.");

  // HA with the demo integration and the test home
  const haImage = `${HA_IMAGE}:${argument("--ha", DEFAULT_HA_TAG)}`;
  startHa(haImage);
  const appImage = argument("--image", "") || buildApp();
  await waitForHa({
    haUrl: HA_URL,
    timeoutMs: TIMING.haStartMs,
    pollMs: TIMING.pollMs,
  });
  const setup = await setUpHa({ haUrl: HA_URL });
  console.log(`\nHA ${setup.version} (${haImage}) · app ${appImage}`);
  for (const note of setup.notes) console.log(`  HA refused: ${note}`);

  // The app, then the checks: the UI first, it changes nothing
  await startApp({ appImage, token: setup.token });
  const ui = await checkUi({ appUrl: APP_URL });
  printUi(ui);
  const checks = [
    ...FLOW_CHECKS,
    ...HOME_CHECKS,
    ...RUN_CHECKS,
    ...ENTITY_CHECKS,
    ...GROUP_CHECKS,
    ...SWITCH_AS_CHECKS,
    ...TEMPLATE_CHECKS,
    ...HELPER_VALUE_CHECKS,
    ...SCHEDULE_CHECKS,
    ...BLUEPRINT_CHECKS,
    ...UNFINISHED_CHECKS,
  ];
  const { token, leftOut } = setup;
  const results = await runChecks({
    checks,
    appUrl: APP_URL,
    haUrl: HA_URL,
    token,
    leftOut,
  });

  // Summary; HA and the app keep running
  const refused = refusedCommands();
  const isGreen = printSummary({
    ui,
    results,
    refused,
    leftOut: leftOut.items,
  });
  process.exitCode = isGreen ? 0 : 1;
}

/** `docker(args, { input })` runs Docker and throws with its output when it fails. */
function createDocker() {
  const desktopDocker = join(WINDOWS_DOCKER_DIR, "docker.exe");
  const isDesktopOnWindows =
    process.platform === "win32" && existsSync(desktopDocker);
  const pathKey =
    Object.keys(process.env).find((key) => key.toUpperCase() === "PATH") ??
    "PATH";
  const pathWithDocker = `${WINDOWS_DOCKER_DIR}${delimiter}${process.env[pathKey]}`;
  const envWithDocker = { ...process.env, [pathKey]: pathWithDocker };
  const env = isDesktopOnWindows ? envWithDocker : process.env;
  const command = isDesktopOnWindows ? desktopDocker : "docker";

  return function docker(args, { input, mayFail = false, isLog = false } = {}) {
    const result = spawnSync(command, args, {
      cwd: ROOT,
      env,
      input,
      encoding: "utf8",
    });
    const hasFailed = result.status !== 0 && !mayFail;

    if (hasFailed)
      throw new Error(
        `docker ${args[0]} failed:\n${result.stderr || result.error}`,
      );
    // HA and the app log to stderr
    return (isLog ? result.stdout + result.stderr : result.stdout).trim();
  };
}

function removeAll() {
  const containers = [DOCKER_NAME.app, DOCKER_NAME.ha];
  const volumes = [DOCKER_NAME.haVolume, DOCKER_NAME.appVolume];

  docker(["rm", "-f", ...containers], { mayFail: true });
  docker(["volume", "rm", ...volumes], { mayFail: true });
  docker(["network", "rm", DOCKER_NAME.network], { mayFail: true });
}

function startHa(haImage) {
  // The newest image, and its configuration in a fresh volume before the first start
  console.log(`Pulling ${haImage} …`);
  docker(["pull", "--quiet", haImage]);
  const volume = `${DOCKER_NAME.haVolume}:/config`;
  docker(["volume", "create", DOCKER_NAME.haVolume]);
  docker(
    [
      "run",
      "--rm",
      "-i",
      "-v",
      volume,
      "--entrypoint",
      "sh",
      haImage,
      "-c",
      WRITE_CONFIGURATION,
    ],
    {
      input: HA_CONFIGURATION,
    },
  );

  // HA in its own network, so the app reaches it by name
  const ports = `${PORT.ha}:${CONTAINER_PORT.ha}`;
  docker(["network", "create", DOCKER_NAME.network]);
  docker([
    "run",
    "-d",
    "--name",
    DOCKER_NAME.ha,
    "--network",
    DOCKER_NAME.network,
    ...HA_LIMITS,
    "-p",
    ports,
    "-v",
    volume,
    haImage,
  ]);
}

/** Builds the app image from this working tree, uncommitted changes included (lint and tests run). */
function buildApp() {
  console.log("Building the app from this working tree (lint, tests, build) …");
  const buildArgs = ["--build-arg", "BUILD_VERSION=ha-check", "-t", APP_IMAGE];
  docker([
    "build",
    "--quiet",
    "-f",
    "homeace-studio/Dockerfile",
    ...buildArgs,
    ".",
  ]);
  return APP_IMAGE;
}

async function startApp({ appImage, token }) {
  // This computer only: the app runs without a login here (HOMEACE_NO_LOGIN_UNSAFE below)
  const ports = `127.0.0.1:${PORT.app}:${CONTAINER_PORT.app}`;
  const volume = `${DOCKER_NAME.appVolume}:/config`;
  const env = [
    "-e",
    `HA_URL=${HA_URL_IN_NETWORK}`,
    "-e",
    `HA_TOKEN=${token}`,
    "-e",
    "HOMEACE_DEMO=false",
    // No login in the lab: the image refuses to start without it unless told (open-without-login.ts)
    "-e",
    "HOMEACE_NO_LOGIN_UNSAFE=true",
  ];
  docker([
    "run",
    "-d",
    "--name",
    DOCKER_NAME.app,
    "--network",
    DOCKER_NAME.network,
    "-p",
    ports,
    ...env,
    "-v",
    volume,
    appImage,
  ]);

  const deadline = Date.now() + TIMING.appStartMs;
  while (Date.now() < deadline) {
    const status = await fetch(`${APP_URL}/api/entries`).then(
      (response) => response.status,
      () => null,
    );
    if (status === 200) return;
    await sleep(TIMING.pollMs);
  }
  throw new Error(
    `The app did not answer at ${APP_URL}:\n${docker(["logs", "--tail", "20", DOCKER_NAME.app])}`,
  );
}

function printUi({ flows, consoleErrors }) {
  console.log("\nUI");
  for (const flow of flows) {
    const { name, blocks, unknown, clicks, problems } = flow;
    const mark = isFlowOk(flow) ? "✅" : "❌";
    const summary = `${blocks} blocks, ${unknown} unknown, ${clicks} clicks, ${problems.length} problems`;
    console.log(`${mark} "${name}": ${summary}`);
    for (const problem of problems) console.log(`   ${problem}`);
  }
  const errors = [...new Set(consoleErrors)].join("\n   ") || "none";
  console.log(
    `${consoleErrors.length ? "❌" : "✅"} console errors: ${errors}\n\nAPI`,
  );
}

function isFlowOk({ blocks, unknown, problems }) {
  return blocks > 0 && unknown === 0 && problems.length === 0;
}

/** The commands HA refused while the checks ran, each once; the ones provoked on purpose left out. */
function refusedCommands() {
  const lines = docker(["logs", DOCKER_NAME.ha], { isLog: true }).split("\n");
  const messages = lines
    .map((line) => REFUSED_COMMAND.exec(line)?.[1])
    .filter((message) => message && !EXPECTED_REFUSALS.has(message));

  return [...new Set(messages)];
}

function printSummary({ ui, results, refused, leftOut }) {
  const failedChecks = results.filter((result) => !result.isOk);
  const failedFlows = ui.flows.filter((flow) => !isFlowOk(flow));
  const failures = [
    ...failedChecks,
    ...failedFlows,
    ...ui.consoleErrors,
    ...refused,
  ];
  const isGreen = failures.length === 0;
  const greenCount = results.length - failedChecks.length;
  const clickCount = ui.flows.reduce((sum, flow) => sum + flow.clicks, 0);

  console.log(
    `${refused.length ? "❌" : "✅"} commands HA refused: ${refused.join("\n   ") || "none"}`,
  );

  if (leftOut.length > 0) {
    console.log(
      `\n⏭️ Left out, this HA is too old for it:\n   ${leftOut.join("\n   ")}`,
    );
  }
  const isComplete = leftOut.length === 0;
  const greenText = isComplete
    ? "✅ All green"
    : "🟡 Not everything checked, the rest is green";

  console.log(
    `\n${isGreen ? greenText : "❌ Not green"}: API ${greenCount}/${results.length}, UI ${ui.flows.length - failedFlows.length}/${ui.flows.length} flows, ${clickCount} clicks`,
  );
  console.log(`Not covered here: ${NOT_COVERED}.`);
  console.log(
    `HA: ${HA_URL} (${OWNER.username} / ${OWNER.password}) · app: ${APP_URL} · remove: --down`,
  );
  return isGreen;
}
