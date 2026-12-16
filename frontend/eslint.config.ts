import { globalIgnores } from "eslint/config";
import { defineConfigWithVueTs, vueTsConfigs } from "@vue/eslint-config-typescript";
import pluginVue from "eslint-plugin-vue";
import pluginVitest from "@vitest/eslint-plugin";
import pluginOxlint from "eslint-plugin-oxlint";
import skipFormatting from "eslint-config-prettier/flat";

// To allow more languages other than `ts` in `.vue` files, uncomment the following lines:
// import { configureVueProject } from '@vue/eslint-config-typescript'
// configureVueProject({ scriptLangs: ['ts', 'tsx'] })
// More info at https://github.com/vuejs/eslint-config-typescript/#advanced-setup

export default defineConfigWithVueTs(
  {
    name: "app/files-to-lint",
    files: ["**/*.{vue,ts,mts,tsx}"],
  },

  globalIgnores(["**/dist/**", "**/dist-ssr/**", "**/coverage/**"]),

  ...pluginVue.configs["flat/essential"],
  vueTsConfigs.recommended,

  {
    ...pluginVitest.configs.recommended,
    files: ["src/**/__tests__/*"],
  },

  ...pluginOxlint.buildFromOxlintConfigFile(".oxlintrc.json"),

  // Rules the guidelines ask for (Guidelines general/coding.md, stacks/vue.md). Script code is checked by
  // oxlint (.oxlintrc.json); these are the template versions oxlint has no counterpart for.
  // Table with each rule and its state: docs/setup.md → Lint rules.
  {
    name: "app/guideline-rules",
    files: ["**/*.vue"],
    rules: {
      "vue/eqeqeq": "error",
      // Conditions first (v-if, v-show; only v-for and is before them); it can fix the order itself.
      "vue/attributes-order": "error",
      // No `!!` and no `+text`: say what is checked. A warning until the old places are rebuilt by hand.
      "vue/no-implicit-coercion": "warn",
    },
  },

  skipFormatting,
);
