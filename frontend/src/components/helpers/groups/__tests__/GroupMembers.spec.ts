// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import type { GroupKind } from "@/constants/groupHelpers";
import de from "@/locales/de";

import GroupMembers from "../GroupMembers.vue";

vi.mock("@/services/editorService", () => ({
  fetchEntities: vi.fn<() => Promise<never[]>>(() => Promise.resolve([])),
}));
vi.mock("@/services/groupHelpersService", () => ({
  // As HA 2025.8 answers: no "first_available", so no sentence about the order
  fetchSensorGroupTypes: vi.fn<() => Promise<string[]>>(() =>
    Promise.resolve(["last", "max", "mean", "median", "min", "product", "range", "stdev", "sum"]),
  ),
}));

async function hintOf({ kind, canDrop }: { kind: GroupKind | null; canDrop: boolean }) {
  const wrapper = mount(GroupMembers, {
    props: {
      members: [],
      kind,
      missing: [],
      selfId: null,
      canDrop,
      isTechnicalDetailsVisible: false,
    },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  await flushPromises();

  return wrapper.get(".group-members__hint").text();
}

beforeEach(() => setActivePinia(createPinia()));

describe("GroupMembers: where helpers that fit are found", () => {
  it("a sensor group names number helpers of the „Helfer“ tab", async () => {
    expect(await hintOf({ kind: "sensor", canDrop: true })).toBe(
      "Nur Entitäten, die zu einer Sensor-Gruppe passen. Zahl-Helfer ziehst du aus dem Reiter „Helfer“.",
    );
  });

  it("a button group names button helpers", async () => {
    expect(await hintOf({ kind: "button", canDrop: true })).toContain(
      "Tasten-Helfer ziehst du aus dem Reiter „Helfer“.",
    );
  });

  it("a group without a kind yet names both", async () => {
    expect(await hintOf({ kind: null, canDrop: true })).toBe(
      "Die erste Entität legt die Art der Gruppe fest. Zahl- und Tasten-Helfer ziehst du aus dem Reiter „Helfer“.",
    );
  });

  it("says nothing about helpers where none fits or nothing can be dragged (dialog)", async () => {
    expect(await hintOf({ kind: "light", canDrop: true })).not.toContain("Helfer");
    expect(await hintOf({ kind: "sensor", canDrop: false })).not.toContain("Helfer");
  });
});
