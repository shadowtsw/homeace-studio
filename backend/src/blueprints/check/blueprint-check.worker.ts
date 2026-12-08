import { parentPort, workerData } from "node:worker_threads";

import { runCheck, type WorkerRequest } from "./blueprint-check";

// Entry of the worker that checks one blueprint or one YAML value (see BlueprintCheckerService): it
// gets the text, recipe, tree or value, answers with the result once and ends. Relative imports
// only: in tests it runs through ts-node without the `src/` path alias.
parentPort?.postMessage(runCheck(workerData as WorkerRequest));
