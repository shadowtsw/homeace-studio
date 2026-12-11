import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { yaml } from "@codemirror/lang-yaml";
import {
  bracketMatching,
  HighlightStyle,
  indentOnInput,
  StreamLanguage,
  syntaxHighlighting,
} from "@codemirror/language";
import { jinja2 } from "@codemirror/legacy-modes/mode/jinja2";
import { highlightSelectionMatches, search, searchKeymap } from "@codemirror/search";
import {
  EditorState,
  RangeSetBuilder,
  StateEffect,
  StateField,
  Transaction,
  type Extension,
} from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import { tags } from "@lezer/highlight";

import { CODE_LANGUAGE, type CodeLanguage } from "./codeLanguage";

/**
 * The CodeMirror part of `CodeEditor.vue`, in a chunk of its own: only someone who opens a YAML or
 * template field loads it. It shows and edits text only; checking stays in the backend.
 */

export type CodeEditorOptions = {
  parent: HTMLElement;
  text: string;
  language: CodeLanguage;
  /** The field's name for screen readers. */
  label: string;
  /** The id of the note below (problem, hint). */
  describedBy?: string;
  /** Visible lines; the editor keeps this height and scrolls inside. */
  rows: number;
  /** CodeMirror's words (search panel, go to line) in the app's language. */
  phrases: Record<string, string>;
  /** Long lines wrap (a formula is mostly one long line); YAML keeps its lines as they are. */
  isWrapping?: boolean;
  /** Only to read and copy (the text of a blueprint to share): selecting works, typing does not. */
  isReadOnly?: boolean;
  /** Lines (from 1) framed in the accent color, e.g. where something personal stands. */
  markedLines?: readonly number[];
  onChange: (text: string) => void;
};

export type CodeEditorHandle = {
  /** Puts a text in from outside (another field, a reset) without calling `onChange`. */
  setText: (text: string) => void;
  setInvalid: (isInvalid: boolean) => void;
  /**
   * Puts a text in where the cursor is (a selection is replaced), like typing it: `onChange` is
   * called, it can be undone, the focus stays in the editor and the cursor stands behind the text.
   * For "In Formel einfügen" of the formula window (#7).
   */
  insertAtCursor: (text: string) => void;
  /** Frames these lines (from 1) and scrolls the first into view; others lose their frame. */
  setMarkedLines: (lines: readonly number[]) => void;
  /** Selects the whole text and takes the focus, so Ctrl+C copies it (clipboard closed). */
  selectAll: () => void;
  focus: () => void;
  destroy: () => void;
};

/** Line height in the editor, also for the fixed height. */
const LINE_HEIGHT_PX = 19.5;
const PADDING_PX = 8;

/** Colors from the app's tokens (tokens.css), so light and dark follow the app. */
const APP_HIGHLIGHT = HighlightStyle.define([
  { tag: [tags.propertyName, tags.definition(tags.propertyName)], color: "var(--accent)" },
  { tag: [tags.string, tags.special(tags.string)], color: "var(--ok)" },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: "var(--kind-script)" },
  { tag: [tags.keyword, tags.controlKeyword, tags.operatorKeyword], color: "var(--flow-if)" },
  { tag: [tags.variableName, tags.function(tags.variableName)], color: "var(--kind-scene)" },
  { tag: [tags.meta, tags.typeName, tags.labelName, tags.annotation], color: "var(--warn)" },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: "var(--faint)" },
  { tag: [tags.comment], fontStyle: "italic" },
  { tag: [tags.invalid], color: "var(--err)" },
]);

function appTheme(rows: number): Extension {
  return EditorView.theme({
    "&": {
      height: `${rows * LINE_HEIGHT_PX + PADDING_PX * 2}px`,
      border: "1px solid var(--line-strong)",
      borderRadius: "8px",
      background: "var(--surface-2)",
      color: "var(--fg)",
      fontSize: "12.5px",
    },
    "&.cm-focused": {
      outline: "0",
      borderColor: "var(--accent)",
      boxShadow: "0 0 0 3px var(--accent-soft)",
      background: "var(--surface)",
    },
    "&.is-invalid": { borderColor: "var(--err)" },
    ".cm-scroller": {
      fontFamily: "var(--font-mono)",
      lineHeight: `${LINE_HEIGHT_PX}px`,
      overflow: "auto",
    },
    ".cm-content": { padding: `${PADDING_PX}px 0`, caretColor: "var(--fg)" },
    ".cm-line": { padding: "0 10px 0 6px" },
    ".cm-gutters": {
      background: "transparent",
      color: "var(--faint)",
      border: "0",
      borderRight: "1px solid var(--line)",
      borderRadius: "8px 0 0 8px",
    },
    ".cm-activeLine": { background: "var(--hover)" },
    // A frame all round in the accent color, never a stripe on the left edge (app rule)
    ".cm-line.cm-marked-line": {
      background: "var(--accent-soft)",
      boxShadow: "inset 0 0 0 1px var(--accent)",
    },
    ".cm-activeLineGutter": { background: "transparent", color: "var(--fg)" },
    "&.cm-focused .cm-cursor": { borderLeftColor: "var(--fg)" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
      background: "var(--accent-soft)",
    },
    "&.cm-focused .cm-matchingBracket": {
      background: "var(--accent-soft)",
      outline: "1px solid var(--accent)",
    },
    ".cm-searchMatch": { background: "var(--warn-soft)", outline: "1px solid var(--warn)" },
    ".cm-searchMatch.cm-searchMatch-selected": { background: "var(--accent-soft)" },
    ".cm-selectionMatch": { background: "var(--accent-soft)" },
    ".cm-panels": {
      background: "var(--surface-raised)",
      color: "var(--fg)",
      borderColor: "var(--line)",
    },
    ".cm-panels input, .cm-panels button": { font: "inherit", fontSize: "12.5px" },
    ".cm-textfield": {
      border: "1px solid var(--line-strong)",
      borderRadius: "6px",
      background: "var(--surface-2)",
      color: "var(--fg)",
    },
    ".cm-button": {
      backgroundImage: "none",
      background: "var(--surface-2)",
      border: "1px solid var(--line-strong)",
      borderRadius: "6px",
      color: "var(--fg)",
    },
  });
}

/** Marked lines as line decorations; changed from outside through the `setMarks` effect. */
const setMarks = StateEffect.define<readonly number[]>();
const MARKED_LINE = Decoration.line({ class: "cm-marked-line" });

function marksOf(state: EditorState, lines: readonly number[]): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const wanted = [...new Set(lines)].filter((line) => line >= 1 && line <= state.doc.lines);
  for (const line of wanted.sort((a, b) => a - b)) {
    const from = state.doc.line(line).from;
    builder.add(from, from, MARKED_LINE);
  }
  return builder.finish();
}

function markedLinesField(initial: readonly number[]): Extension {
  return StateField.define<DecorationSet>({
    create: (state) => marksOf(state, initial),
    update(marks, transaction) {
      for (const effect of transaction.effects) {
        if (effect.is(setMarks)) return marksOf(transaction.state, effect.value);
      }
      return marks.map(transaction.changes);
    },
    provide: (field) => EditorView.decorations.from(field),
  });
}

function languageOf(language: CodeLanguage): Extension {
  return language === CODE_LANGUAGE.jinja2 ? StreamLanguage.define(jinja2) : yaml();
}

export function createCodeEditor(options: CodeEditorOptions): CodeEditorHandle {
  const { parent, label, describedBy, rows, phrases, onChange } = options;
  let isOutside = false;

  const contentAttributes: Record<string, string> = {
    "aria-label": label,
    "aria-multiline": "true",
    spellcheck: "false",
    autocorrect: "off",
    autocapitalize: "off",
  };
  if (describedBy) contentAttributes["aria-describedby"] = describedBy;

  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: options.text,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        drawSelection(),
        indentOnInput(),
        bracketMatching(),
        highlightSelectionMatches(),
        search({ top: true }),
        syntaxHighlighting(APP_HIGHLIGHT),
        languageOf(options.language),
        // Tab indents; Escape and then Tab leaves the editor (CodeMirror's way out, no focus trap)
        keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
        EditorState.tabSize.of(2),
        EditorState.phrases.of(phrases),
        EditorView.contentAttributes.of(contentAttributes),
        appTheme(rows),
        options.isWrapping ? EditorView.lineWrapping : [],
        options.isReadOnly ? EditorState.readOnly.of(true) : [],
        markedLinesField(options.markedLines ?? []),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !isOutside) onChange(update.state.doc.toString());
        }),
      ],
    }),
  });

  return {
    setText(text) {
      if (text === view.state.doc.toString()) return;
      isOutside = true;
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
        annotations: Transaction.addToHistory.of(false),
      });
      isOutside = false;
    },
    setInvalid(isInvalid) {
      view.dom.classList.toggle("is-invalid", isInvalid);
      if (isInvalid) view.contentDOM.setAttribute("aria-invalid", "true");
      else view.contentDOM.removeAttribute("aria-invalid");
    },
    insertAtCursor(text) {
      view.dispatch(view.state.replaceSelection(text), {
        scrollIntoView: true,
        userEvent: "input.paste",
      });
      view.focus();
    },
    setMarkedLines(lines) {
      const first = Math.min(...lines.filter((line) => line >= 1 && line <= view.state.doc.lines));
      view.dispatch({
        effects: [
          setMarks.of(lines),
          ...(Number.isFinite(first)
            ? [EditorView.scrollIntoView(view.state.doc.line(first).from, { y: "center" })]
            : []),
        ],
      });
    },
    selectAll() {
      view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
      view.focus();
    },
    focus() {
      view.focus();
    },
    destroy() {
      view.destroy();
    },
  };
}
