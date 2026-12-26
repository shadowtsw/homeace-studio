// Import rules of the frontend, checked by `npm run lint:check` (scripts/check-imports.mjs).
// What they stand for and the sketch of the layers: docs/architecture.md → Import rules.
// Every rule is an error; there is no list of tolerated old breaches. The layer rules look at run
// time: `import type` across layers is allowed.

/** Test code. */
const TEST = "(^|/)__tests__/|[.](spec|test)[.]ts$";
const TYPE_ONLY = ["type-only"];
/** A block draws its branches, which hold blocks again: the one circle that is meant. */
const FLOW_BLOCK_CIRCLE =
  "^src/components/flow/(FlowBlock|FlowBlockBranches|FlowBranchList)[.]vue$";

/** @type {import("dependency-cruiser").IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-runtime-circle",
      comment:
        "No import circle at run time; a circle that closes only through `import type` is fine. " +
        "The one exception is the circle of exactly the three flow block components.",
      severity: "error",
      from: {},
      to: {
        circular: true,
        via: { pathNot: FLOW_BLOCK_CIRCLE },
        viaOnly: { dependencyTypesNot: TYPE_ONLY },
      },
    },
    {
      name: "core-stands-alone",
      comment:
        "src/core/ is the copy of core/ (shared with the backend): it knows nothing of the app.",
      severity: "error",
      from: { path: "^src/core/", pathNot: TEST },
      to: { path: "^src/", pathNot: "^src/core/" },
    },
    {
      name: "not-to-unresolvable",
      comment: "Every import leads to a file or a package that exists.",
      severity: "error",
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: "not-to-test",
      comment: "App code does not import test code.",
      severity: "error",
      from: { pathNot: TEST },
      to: { path: TEST },
    },
    {
      name: "not-to-dev-dependency",
      comment: "App code is built without devDependencies.",
      severity: "error",
      from: { path: "^src/", pathNot: TEST },
      to: { dependencyTypes: ["npm-dev"], dependencyTypesNot: TYPE_ONLY },
    },
    {
      name: "no-unimported",
      comment:
        "A file nobody imports is dead (the entry, workers, tests, type declarations and the " +
        "copy of core/ aside). A file that only tests import counts as used.",
      severity: "error",
      module: {
        path: "^src/",
        pathNot: ["^src/main[.]ts$", TEST, "[.]d[.]ts$", "[.]worker[.]ts$", "^src/core/"],
        numberOfDependentsLessThan: 1,
      },
      from: {},
    },
    {
      name: "utils-stay-pure",
      comment:
        "utils/ is plain logic: at run time no store, component, view, composable or service, " +
        "and no Vue, Pinia, vue-i18n, vue-router or VueUse. What needs one is a composable.",
      severity: "error",
      from: { path: "^src/utils/", pathNot: TEST },
      to: {
        path: [
          "^src/(stores|components|views|composables|services)/",
          "^node_modules/(vue|pinia|vue-i18n|vue-router|@vue|@vueuse)/",
        ],
        dependencyTypesNot: TYPE_ONLY,
      },
    },
    {
      name: "services-stay-low",
      comment: "services/ only call the API: at run time no store, component, view or composable.",
      severity: "error",
      from: { path: "^src/services/", pathNot: TEST },
      to: { path: "^src/(stores|components|views|composables)/", dependencyTypesNot: TYPE_ONLY },
    },
    {
      name: "logic-not-to-component",
      comment:
        "Stores, composables, services and utils take nothing from components/ or views/ at run " +
        "time, also no .ts file that lies there.",
      severity: "error",
      from: { path: "^src/(stores|composables|services|utils)/", pathNot: TEST },
      to: { path: "^src/(components|views)/", dependencyTypesNot: TYPE_ONLY },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    // Reads the TypeScript as written, so `import type` is seen (and told apart from a real import)
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.app.json" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
      mainFields: ["module", "main", "types", "typings"],
      extensions: [".ts", ".vue", ".js", ".mjs", ".json"],
    },
  },
};
