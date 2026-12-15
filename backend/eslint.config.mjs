// @ts-check
import eslint from '@eslint/js';
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['eslint.config.mjs'],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  eslintPluginPrettierRecommended,
  {
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.jest,
      },
      sourceType: 'commonjs',
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    rules: {
      '@typescript-eslint/no-floating-promises': 'warn',
      '@typescript-eslint/no-unsafe-argument': 'warn',
      "prettier/prettier": ["error", { endOfLine: "auto", "singleQuote": false}],
    },
  },
  // Rules the guidelines ask for (Guidelines general/coding.md, stacks/nestjs.md).
  // Table with each rule and its state: docs/setup.md → Lint rules.
  {
    rules: {
      eqeqeq: 'error',
      // "Avoid any; use unknown and narrow it." The preset has it on; the scaffold had switched it off.
      '@typescript-eslint/no-explicit-any': 'error',
      'no-nested-ternary': 'error',
      // The guideline allows 2 levels; 3 as a warning is the start (code quality 0.17, point 9).
      'max-depth': ['warn', 3],
      '@typescript-eslint/no-non-null-assertion': 'error',
      // No `!!` and no `+text`: say what is checked. A warning until the old places are rebuilt by hand.
      'no-implicit-coercion': 'warn',
    },
  },
  {
    // Tests are not checked for `!` yet (a test that reads a missing value simply fails); open decision.
    files: ['**/*.spec.ts'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
);
