// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { computed, defineComponent } from "vue";

import { useBlueprintFillStore, type BlueprintFill } from "@/stores/blueprintFillStore";
import { useOwnBlueprintStore, type FreshDraft, type OwnDraft } from "@/stores/ownBlueprintStore";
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
});
