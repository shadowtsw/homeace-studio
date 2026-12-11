// @vitest-environment jsdom
import { undo } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";

import CodeEditor from "../CodeEditor.vue";
import { CODE_LANGUAGE } from "../codeEditor/codeLanguage";
import { createCodeEditor } from "../codeEditor/createCodeEditor";

// jsdom measures nothing; CodeMirror asks ranges for their boxes once it has the focus
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

const i18n = () => createI18n({ legacy: false, locale: "de", messages: { de } });

function setup(props: Record<string, unknown> = {}) {
  return mount(CodeEditor, {
    props: {
      modelValue: "light:\n  - kitchen\n",
      language: CODE_LANGUAGE.yaml,
      label: "Licht",
      ...props,
    },
    attachTo: document.body,
    global: { plugins: [i18n()] },
  });
}

describe("CodeEditor (0.17 point 6, technical text)", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("shows the text with line numbers, labelled for screen readers, at a fixed height", async () => {
    const wrapper = setup({ describedBy: "note-1" });
    await flushPromises();
    await flushPromises();

    const content = wrapper.get(".cm-content");
    expect(content.attributes("aria-label")).toBe("Licht");
    expect(content.attributes("aria-describedby")).toBe("note-1");
    expect(content.attributes("aria-multiline")).toBe("true");
    expect(wrapper.findAll(".cm-line").map((line) => line.element.textContent)).toEqual([
      "light:",
      "  - kitchen",
      "",
    ]);
    expect(wrapper.find(".cm-lineNumbers").exists()).toBe(true);
    // 8 lines of 19.5 px, 8 px above and below, the border
    expect(wrapper.get("[data-code-editor]").attributes("style")).toContain("height: 174px");
  });

  it("offers insertAtCursor to buttons beside it", async () => {
    const wrapper = setup({ modelValue: "" });
    await flushPromises();
    await flushPromises();
    (wrapper.vm as unknown as { insertAtCursor: (text: string) => void }).insertAtCursor("a: 1");
    expect(wrapper.emitted("update:modelValue")).toEqual([["a: 1"]]);
  });

  it("marks a refused text for screen readers too", async () => {
    const wrapper = setup({ isInvalid: true });
    await flushPromises();
    await flushPromises();
    expect(wrapper.get(".cm-content").attributes("aria-invalid")).toBe("true");
    await wrapper.setProps({ isInvalid: false });
    expect(wrapper.get(".cm-content").attributes("aria-invalid")).toBeUndefined();
  });
});

describe("createCodeEditor", () => {
  function make(language: (typeof CODE_LANGUAGE)[keyof typeof CODE_LANGUAGE], text: string) {
    const parent = document.createElement("div");
    document.body.append(parent);
    const changes: string[] = [];
    const editor = createCodeEditor({
      parent,
      text,
      language,
      label: "Feld",
      rows: 8,
      phrases: { Find: "Suchen" },
      onChange: (changed) => changes.push(changed),
    });
    return { parent, editor, changes };
  }

  it("colors YAML keys and values with the app's tokens", () => {
    const { parent, editor } = make(CODE_LANGUAGE.yaml, "brightness: 60\nname: Flur # hall\n");
    const colored = [...parent.querySelectorAll(".cm-line span")].map((span) => span.className);
    expect(colored.some((name) => name.startsWith("ͼ"))).toBe(true);
    editor.destroy();
  });

  it("reads Jinja too (for the templates later)", () => {
    const { parent, editor } = make(CODE_LANGUAGE.jinja2, "{{ states('sensor.x') | float }}");
    expect(parent.querySelectorAll(".cm-line span").length).toBeGreaterThan(0);
    editor.destroy();
  });

  it("inserts at the cursor in place of a selection; focus stays, cursor behind, undo works", () => {
    const { parent, editor, changes } = make(CODE_LANGUAGE.jinja2, "{{ states('x') }}");
    const view = EditorView.findFromDOM(parent.querySelector<HTMLElement>(".cm-editor")!)!;
    view.dispatch({ selection: { anchor: 11, head: 12 } }); // the "x"

    editor.insertAtCursor("sensor.flur");

    expect(view.state.doc.toString()).toBe("{{ states('sensor.flur') }}");
    expect(view.state.selection.main.empty).toBe(true);
    expect(view.state.selection.main.head).toBe(11 + "sensor.flur".length);
    expect(document.activeElement).toBe(view.contentDOM);
    expect(changes).toEqual(["{{ states('sensor.flur') }}"]);

    undo(view);
    expect(view.state.doc.toString()).toBe("{{ states('x') }}");
    editor.destroy();
  });

  it("puts a text in from outside without reporting it as typed", () => {
    const { parent, editor, changes } = make(CODE_LANGUAGE.yaml, "a: 1");
    editor.setText("b: 2");
    expect(parent.querySelector(".cm-content")?.textContent).toBe("b: 2");
    expect(changes).toEqual([]);
    editor.destroy();
  });

  it("shares a text read-only: no typing, marked lines framed, all selected for Ctrl+C (0.17 sharing)", async () => {
    const wrapper = setup({ modelValue: "a: 1\nb: 2\nc: 3", isReadOnly: true, markedLines: [2] });
    await flushPromises();
    await flushPromises();

    const view = EditorView.findFromDOM(wrapper.get(".cm-editor").element as HTMLElement)!;
    expect(view.state.readOnly).toBe(true);
    const marked = () =>
      wrapper
        .findAll(".cm-line")
        .filter((line) => line.classes("cm-marked-line"))
        .map((line) => line.text());
    expect(marked()).toEqual(["b: 2"]);

    await wrapper.setProps({ markedLines: [1, 3, 99] });
    expect(marked()).toEqual(["a: 1", "c: 3"]);

    (wrapper.vm as unknown as { selectAll: () => void }).selectAll();
    expect(view.state.selection.main.from).toBe(0);
    expect(view.state.selection.main.to).toBe(view.state.doc.length);
    expect(document.activeElement).toBe(view.contentDOM);
    expect(wrapper.emitted("update:modelValue")).toBeUndefined();
  });
});
