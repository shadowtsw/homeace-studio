// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";

import { useOpenTabLook } from "../useOpenTabLook";

function setUp() {
  let look!: ReturnType<typeof useOpenTabLook>;
  const Probe = defineComponent({
    setup() {
      look = useOpenTabLook();
      return () => null;
    },
  });
  mount(Probe, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  return look;
}

describe("useOpenTabLook", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
  });

  it("a tab from before a reload has no name until the list has its entry", () => {
    const ids = ["script.gong"];
    localStorage.setItem("homeace.openTabs", JSON.stringify({ v: 1, ids, active: 0 }));
    const { lookOf } = setUp();
    expect(lookOf("script.gong")).toMatchObject({
      name: "Wird geladen …",
      title: "Wird geladen …",
    });

    useEntriesStore().entries = [{ entityId: "script.gong", name: "Gong" } as Entry];
    expect(lookOf("script.gong").name).toBe("Gong");
  });

  it("an entry has its own icon, and the color of its kind", () => {
    useEntriesStore().entries = [
      { entityId: "script.gong", name: "Gong", kind: "script", icon: "mdi:bell" } as Entry,
    ];

    expect(setUp().lookOf("script.gong")).toMatchObject({
      name: "Gong",
      title: "Gong",
      icon: "mdi:bell",
      tone: "kind-script",
    });
  });

  it("a plain entity has the icon of its domain and no color, also a disabled one", () => {
    const lookups = useLookupsStore();
    lookups.entities = [{ entityId: "light.flur", name: "Flur Licht" } as EntityOption];
    lookups.disabledEntities = [{ entityId: "sensor.alt", name: "Alt" } as EntityOption];
    const { lookOf } = setUp();

    expect(lookOf("light.flur")).toMatchObject({
      name: "Flur Licht",
      icon: null,
      fallback: "mdi-lightbulb-outline",
      tone: "",
    });
    expect(lookOf("sensor.alt").name).toBe("Alt");
  });

  it("two with the same name: the entity ID stands in the tooltip", () => {
    useLookupsStore().entities = [
      { entityId: "light.a", name: "Lampe" },
      { entityId: "light.b", name: "Lampe" },
    ] as EntityOption[];

    expect(setUp().lookOf("light.b")).toMatchObject({ name: "Lampe", title: "Lampe (light.b)" });
  });

  it("what no list has (yet) goes by its ID; an empty tab is a new one", () => {
    const { lookOf } = setUp();

    expect(lookOf("script.neu").name).toBe("script.neu");
    expect(lookOf(null)).toMatchObject({ name: "Neuer Tab", fallback: "mdi-tab", tone: "" });
  });
});
