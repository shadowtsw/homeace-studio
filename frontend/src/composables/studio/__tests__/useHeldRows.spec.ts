// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, nextTick } from "vue";
import { createI18n } from "vue-i18n";

import { DRAG_KIND, useDragSession, type Drag } from "@/composables/dragDrop/useDragSession";
import { usePlainEntityDrag } from "@/composables/dragDrop/usePlainEntityDrag";
import de from "@/locales/de";
import { useContextMenuStore } from "@/stores/contextMenuStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";
import { CTX_ATTR } from "@/utils/contextMenu";

import { useGoneEntries } from "../useGoneEntries";

/** HA's own ID → its entity ID right now. */
type Home = Record<string, string>;
const START: Home = { a: "x.a", b: "x.b", c: "x.c" };
/** A has a new entity ID, B has A's old one. */
const HANDED_ON: Home = { a: "x.new", b: "x.a", c: "x.c" };

const rows = (home: Home) =>
  Object.entries(home).map(([registryId, entityId]) => ({
    entityId,
    registryId,
    name: registryId.toUpperCase(),
  }));

/** The fresh list of the kind, as after a look at Home Assistant. */
async function list(kind: "entry" | "entity", home: Home): Promise<void> {
  if (kind === "entry") useEntriesStore().entries = rows(home) as unknown as Entry[];
  else useLookupsStore().entities = rows(home) as unknown as EntityOption[];
  await nextTick();
}

const session = useDragSession();
const plainDrag = usePlainEntityDrag();
const onEnd = vi.fn<() => void>();
const drag = (kind: "entry" | "entity", ids: string[]): Drag => ({
  kind: DRAG_KIND[kind],
  id: ids[0] ?? "",
  ids,
  look: { icon: null, fallback: "", tone: "", name: "A" },
  onEnd,
});

let probe: { unmount: () => void } | null = null;
beforeEach(() => {
  setActivePinia(createPinia());
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof globalThis.fetch>(() => new Promise(() => undefined)),
  );
  const Probe = defineComponent({
    setup: () => {
      useGoneEntries({ closeDetail: () => undefined });
      return () => null;
    },
  });
  const i18n = createI18n({ legacy: false, locale: "de", messages: { de } });
  probe = mount(Probe, { global: { plugins: [i18n] } });
});
afterEach(() => {
  session.cancel();
  plainDrag.end();
  onEnd.mockClear();
  probe?.unmount();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe.each(["entry", "entity"] as const)("dragging an %s while its ID is handed on", (kind) => {
  it("goes on with the grabbed one under its new entity ID, and the ticked ones", async () => {
    await list(kind, START);
    session.begin(drag(kind, ["x.a", "x.c"]));

    await list(kind, HANDED_ON);

    expect(session.active.value?.id).toBe("x.new");
    expect(session.active.value?.ids).toEqual(["x.c", "x.new"]);
    expect(session.lifted.value.has("x.new")).toBe(true);
    expect(session.lifted.value.has("x.a")).toBe(false);
  });

  it("ends without a drop when the grabbed one is gone", async () => {
    await list(kind, START);
    session.begin(drag(kind, ["x.a"]));

    await list(kind, { b: "x.a", c: "x.c" });

    expect(session.active.value).toBeNull();
    expect(onEnd).toHaveBeenCalledOnce();
  });

  it("drops only what is still there of the ticked ones", async () => {
    await list(kind, START);
    session.begin(drag(kind, ["x.a", "x.c"]));

    await list(kind, { a: "x.a", b: "x.c" });

    expect(session.active.value?.ids).toEqual(["x.a"]);
  });

  it("hands a flow the grabbed one, not the one with its old entity ID", async () => {
    await list(kind, START);
    plainDrag.start(rows(START)[0] as EntityOption);
    session.begin(drag(kind, ["x.a"]));

    await list(kind, HANDED_ON);

    expect(plainDrag.dragged.value).toMatchObject({ entityId: "x.new", registryId: "a" });
  });
});

/** Opens the menu of a row; the menu says which rows it would act on. */
function openMenu(kind: "entry" | "entity", entityId: string) {
  const store = useContextMenuStore();
  const acted: string[] = [];
  const resolve = (key: string) => ({ title: key, items: [], onPick: () => acted.push(key) });
  const row = document.createElement("div");
  row.setAttribute(CTX_ATTR, `${kind}:${entityId}`);
  document.body.append(row);
  const key = `${kind}:${entityId}`;
  store.show({
    ...resolve(key),
    key,
    anchor: row,
    point: null,
    isKeyboard: false,
    isTouch: false,
    resolve,
  });
  return { store, acted, row };
}

describe.each(["entry", "entity"] as const)("the open menu of an %s", (kind) => {
  it("acts on its own row when the entity ID was handed on, and hangs on it", async () => {
    await list(kind, START);
    const { store, acted, row } = openMenu(kind, "x.a");
    // The page draws the new list: the row is another element, the old one shows the other entry
    const moved = document.createElement("div");
    moved.setAttribute(CTX_ATTR, `${kind}:x.new`);
    document.body.append(moved);

    await list(kind, HANDED_ON);
    await nextTick();
    store.pick("any");

    expect(acted).toEqual([`${kind}:x.new`]);
    expect(store.current?.anchor).toBe(moved);
    expect(store.current?.anchor).not.toBe(row);
  });

  it("closes when its row is gone, also when another one has its entity ID", async () => {
    await list(kind, START);
    const { store } = openMenu(kind, "x.a");

    await list(kind, { b: "x.a", c: "x.c" });

    expect(store.current).toBeNull();
  });

  it("stays as it is when another row has a new entity ID", async () => {
    await list(kind, START);
    const { store } = openMenu(kind, "x.c");
    const shown = store.current;

    await list(kind, HANDED_ON);

    expect(store.current).toBe(shown);
  });

  it("of ticked rows is built again when one of them has a new entity ID", async () => {
    await list(kind, START);
    const studio = useStudioStore();
    const check = kind === "entry" ? studio.setChecked : studio.setEntityChecked;
    check({ entityIds: ["x.a", "x.c"], isChecked: true });
    const { store } = openMenu(kind, "x.c");
    const shown = store.current;

    await list(kind, HANDED_ON);

    expect(store.current?.key).toBe(`${kind}:x.c`);
    expect(store.current).not.toBe(shown);
  });

  // Fund 141: a menu that changes under the pointer lets a click hit another action
  it("of ticked rows stays as it is when none of them changed", async () => {
    await list(kind, START);
    const studio = useStudioStore();
    const check = kind === "entry" ? studio.setChecked : studio.setEntityChecked;
    check({ entityIds: ["x.b", "x.c"], isChecked: true });
    const { store } = openMenu(kind, "x.c");
    const shown = store.current;

    await list(kind, { b: "x.b", c: "x.c" });

    expect(store.current).toBe(shown);
  });

  it.each([
    ["the other", "x.c"],
    ["its own", "x.a"],
  ])("of ticked rows closes when only one is left, %s gone", async (_, menuOf) => {
    await list(kind, START);
    const studio = useStudioStore();
    const check = kind === "entry" ? studio.setChecked : studio.setEntityChecked;
    check({ entityIds: ["x.a", "x.c"], isChecked: true });
    const { store } = openMenu(kind, menuOf);

    await list(kind, { b: "x.b", c: "x.c" });

    expect(store.current).toBeNull();
  });
});
