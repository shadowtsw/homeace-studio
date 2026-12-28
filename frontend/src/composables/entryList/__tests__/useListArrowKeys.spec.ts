// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { effectScope, ref, type EffectScope } from "vue";
import { createI18n } from "vue-i18n";

import CodeEditor from "@/components/common/CodeEditor.vue";
import { CODE_LANGUAGE } from "@/components/common/codeEditor/codeLanguage";
import de from "@/locales/de";
import type { Entry } from "@/types/entry";

import { useListArrowKeys } from "../useListArrowKeys";

let scope: EffectScope | null = null;

/** Two entries, the first one open; the keys go to an element put into the page. */
function setup() {
  const selectedEntityId = ref<string | null>("input_boolean.a");
  const entries = ref([
    { entityId: "input_boolean.a" },
    { entityId: "input_boolean.b" },
  ] as Entry[]);
  scope = effectScope();
  scope.run(() =>
    useListArrowKeys({
      entries,
      selectedEntityId,
      select: (entityId) => (selectedEntityId.value = entityId),
    }),
  );

  /** Presses a key on the first `[data-target]` in this markup; returns whether it was taken. */
  function press(html: string, key = "ArrowDown"): KeyboardEvent {
    document.body.innerHTML = html;
    const target = document.querySelector("[data-target]") ?? document.body;
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event;
  }

  return { selectedEntityId, press };
}

afterEach(() => {
  scope?.stop();
  document.body.innerHTML = "";
});

describe("useListArrowKeys", () => {
  it("walks through the list from a row or the page", () => {
    const { selectedEntityId, press } = setup();

    press('<div role="button" data-target>Row</div>');
    expect(selectedEntityId.value).toBe("input_boolean.b");
    press("<div data-target></div>", "ArrowUp");
    expect(selectedEntityId.value).toBe("input_boolean.a");
  });

  it("leaves the keys to fields", () => {
    const { selectedEntityId, press } = setup();

    press("<input data-target />");
    press("<textarea data-target></textarea>");
    expect(selectedEntityId.value).toBe("input_boolean.a");
  });

  // Fund 108: ↑/↓ in the code editor of a template helper's state switched the entry
  it("leaves the keys to the code editor (it types into an editable element)", () => {
    const { selectedEntityId, press } = setup();

    press(
      '<div class="cm-content" contenteditable="true" role="textbox"><div data-target>x</div></div>',
    );
    press('<div contenteditable="" data-target></div>');
    expect(selectedEntityId.value).toBe("input_boolean.a");
  });

  it("leaves the keys to the real code editor (the Zustand field of a template helper)", async () => {
    const { selectedEntityId } = setup();
    const editor = mount(CodeEditor, {
      props: {
        modelValue: "{{ true }}\n{{ false }}",
        language: CODE_LANGUAGE.jinja2,
        label: "Zustand",
      },
      attachTo: document.body,
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
    });
    // CodeMirror comes in a chunk of its own: longer than vi.waitFor's 1 s on a busy machine
    const content = await vi.waitFor(() => editor.get(".cm-content").element, { timeout: 20_000 });

    const seen = ["ArrowDown", "ArrowDown", "ArrowUp"].map((key) => {
      content.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
      return selectedEntityId.value;
    });
    expect(seen).toEqual(["input_boolean.a", "input_boolean.a", "input_boolean.a"]);
    editor.unmount();
  });

  it("leaves the keys to controls that walk with them themselves", () => {
    const { selectedEntityId, press } = setup();

    for (const role of [
      "menu",
      "listbox",
      "combobox",
      "slider",
      "radiogroup",
      "grid",
      "spinbutton",
    ]) {
      press(`<div role="${role}"><button data-target>x</button></div>`);
    }
    expect(selectedEntityId.value).toBe("input_boolean.a");
  });

  it("leaves a key alone that someone has already used", () => {
    const { selectedEntityId } = setup();
    document.body.innerHTML = "<div data-target></div>";
    const target = document.querySelector("[data-target]") as HTMLElement;
    target.addEventListener("keydown", (event) => event.preventDefault());

    target.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
    );
    expect(selectedEntityId.value).toBe("input_boolean.a");
  });

  // Session 144 Punkt 4 (owner 22.12.): a horizontal control walks with ← → only
  it("walks on with ↓ ↑ from a horizontal control, e.g. a segmented control", () => {
    const { selectedEntityId, press } = setup();

    press(
      '<div role="radiogroup" aria-orientation="horizontal"><button role="radio" data-target>x</button></div>',
    );
    expect(selectedEntityId.value).toBe("input_boolean.b");
    press(
      '<div role="radiogroup" aria-orientation="horizontal"><button data-target /></div>',
      "ArrowUp",
    );
    expect(selectedEntityId.value).toBe("input_boolean.a");
  });

  it("still leaves ↓ ↑ to a field inside a horizontal control, and to vertical ones", () => {
    const { selectedEntityId, press } = setup();

    press('<div role="radiogroup" aria-orientation="horizontal"><input data-target /></div>');
    press('<div role="radiogroup" aria-orientation="vertical"><button data-target /></div>');
    expect(selectedEntityId.value).toBe("input_boolean.a");
  });

  it("leaves the keys to an open dialog, as before", () => {
    const { selectedEntityId, press } = setup();

    press('<div role="dialog"><button data-target>OK</button></div>');
    expect(selectedEntityId.value).toBe("input_boolean.a");
  });

  it("still switches when the editable element says no", () => {
    const { selectedEntityId, press } = setup();

    press('<div contenteditable="false" data-target></div>');
    expect(selectedEntityId.value).toBe("input_boolean.b");
  });
});
