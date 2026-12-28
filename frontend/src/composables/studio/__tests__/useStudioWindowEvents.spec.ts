// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { computed, defineComponent, nextTick, ref } from "vue";

import { useEntryForm } from "@/composables/useEntryForm";
import { usePlaceForm } from "@/composables/usePlaceForm";

import { useBlueprintFillStore, type BlueprintFill } from "@/stores/blueprintFillStore";
import { useOwnBlueprintStore, type FreshDraft, type OwnDraft } from "@/stores/ownBlueprintStore";
import { useStudioStore } from "@/stores/studioStore";
import type { Entry } from "@/types/entry";
import type { Recipe } from "@/core/blueprints/recipe/recipe";

import { useStudioWindowEvents } from "../useStudioWindowEvents";

const recipe = (name: string) => ({ name, ingredients: [], flow: {} }) as unknown as Recipe;

function draft(changed: boolean): OwnDraft {
  return {
    target: null,
    base: recipe("A"),
    recipe: recipe(changed ? "B" : "A"),
    was: {},
    fallbacks: {},
    missing: [],
    ops: [],
    baseHash: null,
  };
}

/** Mounts the page's window events and asks the browser to leave. @returns Whether it asks first. */
function leaving(unsaved: string[] = []): boolean {
  const wrapper = mount(
    defineComponent({
      setup() {
        useStudioWindowEvents({
          entry: computed(() => null),
          unsavedIds: computed(() => new Set(unsaved)),
        });
        return () => null;
      },
    }),
  );
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  wrapper.unmount();
  return event.defaultPrevented;
}

beforeEach(() => setActivePinia(createPinia()));

describe("useStudioWindowEvents: F2 renames the open entry", () => {
  const open = { entityId: "script.a", isInRegistry: true } as Entry;

  /** Presses F2 on the first `[data-target]` in this markup. @returns The rename asked for. */
  function pressF2(html: string): unknown {
    const wrapper = mount(
      defineComponent({
        setup() {
          useStudioWindowEvents({
            entry: computed(() => open),
            unsavedIds: computed(() => new Set()),
          });
          return () => null;
        },
      }),
    );
    document.body.innerHTML = html;
    const target = document.querySelector("[data-target]") ?? document.body;
    target.dispatchEvent(
      new KeyboardEvent("keydown", { key: "F2", bubbles: true, cancelable: true }),
    );
    wrapper.unmount();
    document.body.innerHTML = "";
    return useStudioStore().renaming;
  }

  it("from the page: renames", () => {
    expect(pressF2("<div data-target></div>")).not.toBeNull();
  });

  // Fund 108: the code editor types into an editable element, not into an input
  it("in the code editor or a field: the key stays the typing's", () => {
    expect(
      pressF2('<div contenteditable="true" role="textbox"><p data-target>x</p></div>'),
    ).toBeNull();
    expect(pressF2("<input data-target />")).toBeNull();
  });
});

describe("useStudioWindowEvents: the browser asks before unsaved work goes (R36-8)", () => {
  it("nothing unsaved: it lets go", () => {
    expect(leaving()).toBe(false);
  });

  it("an entry with unsaved edits: it asks, as before", () => {
    expect(leaving(["automation.a"])).toBe(true);
  });

  it("a changed own blueprint: it asks; an opened but unchanged one does not", () => {
    const own = useOwnBlueprintStore();
    own.drafts = { "own/a.yaml": draft(false) };
    expect(leaving()).toBe(false);
    own.drafts = { "own/a.yaml": draft(true) };
    expect(leaving()).toBe(true);
  });

  it("„Blueprint daraus machen“ not saved yet: it asks; saved and unchanged: it lets go", () => {
    const own = useOwnBlueprintStore();
    const fresh = { ...draft(false), savedAs: null } as unknown as FreshDraft;
    own.fresh = fresh;
    expect(leaving()).toBe(true);
    own.fresh = { ...fresh, savedAs: { path: "homeace/a.yaml" } } as unknown as FreshDraft;
    expect(leaving()).toBe(false);
  });

  it("a filling in with something typed: it asks", () => {
    const fill = useBlueprintFillStore();
    fill.fill = {
      recipe: recipe("A"),
      name: "Neu",
      icon: "",
      categoryPath: "",
      areaId: null,
      values: {},
    } as unknown as BlueprintFill;
    expect(leaving()).toBe(true);
  });

  it("something typed in an open form under „Eigenschaften“: it asks until reset or closed", async () => {
    let identity!: ReturnType<typeof useEntryForm>;
    let place!: ReturnType<typeof usePlaceForm>;
    const entry = { entityId: "script.a", name: "A", icon: null, area: null, labels: [] };
    const page = mount(
      defineComponent({
        setup() {
          identity = useEntryForm({
            entry: ref(entry as unknown as Entry),
            onSave: () => undefined,
          });
          place = usePlaceForm({
            of: ref({ entityId: "script.a" }),
            values: ref({ folder: "", areaId: null }),
            onSave: () => undefined,
          });
          return () => null;
        },
      }),
    );
    expect(leaving()).toBe(false);

    identity.name.value = "B";
    expect(leaving()).toBe(true);
    identity.reset();
    expect(leaving()).toBe(false);

    place.folder.value = "Flur";
    expect(leaving()).toBe(true);
    page.unmount();
    await nextTick();
    expect(leaving()).toBe(false);
  });
});
