// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { defineComponent, ref } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useStudioStore } from "@/stores/studioStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";

import { useListTicking } from "../useListTicking";

const row = (registryId: string, entityId: string) => ({
  registryId,
  entityId,
  isInRegistry: true,
});
const before = [row("a", "x.a"), row("b", "x.b"), row("c", "x.c"), row("d", "x.d")];
/** A got a new ID, D has A's old one. */
const after = [row("a", "x.new"), row("b", "x.b"), row("c", "x.c"), row("d", "x.a")];

function ticking() {
  const openEntries = ref(before as unknown as Entry[]);
  const openEntities = ref(before as unknown as EntityOption[]);
  let api: ReturnType<typeof useListTicking> | null = null;
  const Host = defineComponent({
    setup: () => {
      api = useListTicking({ openEntries, openEntities });
      return () => null;
    },
  });
  mount(Host, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  return { ...api!, openEntries, openEntities };
}

beforeEach(() => setActivePinia(createPinia()));

/** Unticks `clicked` and leaves a tick on C: with no tick at all the range start is forgotten. */
function standingTick(
  set: (options: { entityIds: string[]; isChecked: boolean }) => unknown,
  clicked: string,
): void {
  set({ entityIds: ["x.c"], isChecked: true });
  set({ entityIds: [clicked], isChecked: false });
}

/** Fund 135: a range starts at the row that was clicked, not at the one with its old entity ID. */
describe("a shift-click range after an entity ID was handed on", () => {
  it("starts at the entry clicked last", () => {
    const { onCheck, openEntries } = ticking();
    onCheck("x.a", false);
    standingTick(useStudioStore().setChecked, "x.a");
    openEntries.value = after as unknown as Entry[];

    onCheck("x.b", true);

    expect([...useStudioStore().checkedIds]).toEqual(["x.c", "x.new", "x.b"]);
  });

  it("starts at the plain entity clicked last", () => {
    const { onEntityCheck, openEntities } = ticking();
    onEntityCheck("x.a", false);
    standingTick(useStudioStore().setEntityChecked, "x.a");
    openEntities.value = after as unknown as EntityOption[];

    onEntityCheck("x.b", true);

    expect([...useStudioStore().checkedEntityIds]).toEqual(["x.c", "x.new", "x.b"]);
  });

  it("ticks only the clicked row when the first one is gone", () => {
    const { onCheck, openEntries } = ticking();
    onCheck("x.a", false);
    standingTick(useStudioStore().setChecked, "x.a");
    openEntries.value = after.slice(1) as unknown as Entry[];

    onCheck("x.d", true);

    expect([...useStudioStore().checkedIds]).toEqual(["x.c", "x.d"]);
  });
});

describe("the start of a shift-click range once no tick of its kind is left", () => {
  const ticked = () => [...useStudioStore().checkedIds];
  const tickedEntities = () => [...useStudioStore().checkedEntityIds];

  it("is forgotten however the ticks went: cleared, unticked one by one, the other kind", () => {
    const { onCheck, onEntityCheck } = ticking();

    onCheck("x.a", false);
    useStudioStore().clearChecked();
    onCheck("x.d", true);
    expect(ticked()).toEqual(["x.d"]);

    onCheck("x.d", false);
    onCheck("x.b", true);
    expect(ticked()).toEqual(["x.b"]);

    onEntityCheck("x.a", false);
    onCheck("x.d", true);
    expect(ticked()).toEqual(["x.d"]);
    onEntityCheck("x.c", true);
    expect(tickedEntities()).toEqual(["x.c"]);
  });

  it("is not brought back by ticks made another way", () => {
    const { onCheck, checkAll, openEntries } = ticking();
    onCheck("x.a", false);
    useStudioStore().clearChecked();
    openEntries.value = before.slice(0, 1) as unknown as Entry[];
    checkAll();
    openEntries.value = before as unknown as Entry[];

    onCheck("x.d", true);

    expect(ticked()).toEqual(["x.a", "x.d"]);
  });
});
