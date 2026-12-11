import { fileURLToPath } from "node:url";

import { configDefaults, defineConfig, mergeConfig } from "vitest/config";

import viteConfig from "./vite.config";

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      // Only pure logic (utils, stores without DOM) is tested so far.
      environment: "node",
      include: ["src/**/__tests__/*.spec.ts"],
      exclude: [...configDefaults.exclude],
      root: fileURLToPath(new URL("./", import.meta.url)),
      // The image build runs the tests while other builds share the CPU: a test of 0.5 s took 5.9 s
      // there and failed at the default limit of 5 s (11.12.). The limit only catches a test that
      // hangs; how fast something is gets measured in the lab, never in a test.
      testTimeout: 30_000,
    },
  }),
);
