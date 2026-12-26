// Import rules of the backend, checked by `npm run lint:check` (scripts/check-imports.mjs).
// What they stand for and the sketch of the layers: docs/architecture.md → Import rules.
// Every rule is an error; there is no list of tolerated old breaches. `import type` counts for
// "not-to-controller" and the two repository rules, so a type never has to live in a controller.

/** Test code: specs and the stubs only specs use. */
const TEST = "[.](spec|stub)[.]ts$";
const TYPE_ONLY = ["type-only"];

/** @type {import("dependency-cruiser").IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-runtime-circle",
      comment:
        "No import circle at run time; a circle that closes only through `import type` is fine.",
      severity: "error",
      from: {},
      to: { circular: true, viaOnly: { dependencyTypesNot: TYPE_ONLY } },
    },
    {
      name: "core-stands-alone",
      comment:
        "src/core/ is the copy of core/ (shared with the frontend): it knows nothing of the app.",
      severity: "error",
      from: { path: "^src/core/" },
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
      comment:
        "App code runs without devDependencies (the image drops them). express is the one " +
        "exception: it comes with @nestjs/platform-express, only its types are a devDependency.",
      severity: "error",
      from: { path: "^src/", pathNot: TEST },
      to: {
        dependencyTypes: ["npm-dev"],
        dependencyTypesNot: TYPE_ONLY,
        pathNot: "^node_modules/express/",
      },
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
      name: "repository-implementation-only-wired",
      comment:
        "ha-*, file-* and memory-*.repository.ts are named only where they are wired: modules, " +
        "tests and the demo. Everything else knows the interface.",
      severity: "error",
      from: { pathNot: ["[.]module[.]ts$", TEST, "^src/demo/"] },
      to: { path: "(^|/)(ha|file|memory)-[^/]*[.]repository[.]ts$" },
    },
    {
      name: "controller-not-to-repository",
      comment: "A controller talks to its service, never to a repository.",
      severity: "error",
      from: { path: "[.]controller[.]ts$" },
      to: { path: "[.]repository[.]ts$" },
    },
    {
      name: "not-to-controller",
      comment: "Only its module (and its tests) name a controller; types live in *.model.ts.",
      severity: "error",
      from: { pathNot: ["[.]module[.]ts$", TEST] },
      to: { path: "[.]controller[.]ts$" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    // Reads the TypeScript as written, so `import type` is seen (and told apart from a real import)
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
      mainFields: ["main", "types", "typings"],
    },
  },
};
