/**
 * The languages of `CodeEditor`. Kept apart from `createCodeEditor.ts`, so a caller can name one
 * without pulling CodeMirror into the main bundle.
 */
export const CODE_LANGUAGE = {
  yaml: "yaml",
  jinja2: "jinja2",
} as const;
export type CodeLanguage = (typeof CODE_LANGUAGE)[keyof typeof CODE_LANGUAGE];
