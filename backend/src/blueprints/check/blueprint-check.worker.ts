import { parentPort, workerData } from "node:worker_threads";

import { runCheck, type BlueprintCheckRequest } from "./blueprint-check";

// Entry of the worker that checks one blueprint (see BlueprintCheckerService): it gets the text or
// recipe, answers with the result once and ends. Relative imports only: in tests it runs through
// ts-node without the `src/` path alias.
parentPort?.postMessage(runCheck(workerData as BlueprintCheckRequest));
