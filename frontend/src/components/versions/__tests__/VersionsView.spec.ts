// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { ApiError } from "@/services/api";
import { closeOpenVersion, fetchVersions, type Version, type VersionsView } from "@/services/versionsService";
import { usePreferencesStore } from "@/stores/preferencesStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";

import VersionsViewComponent from "../VersionsView.vue";

vi.mock("@/services/versionsService", async (original) => {
  const actual = await original<typeof import("@/services/versionsService")>();

  return {
    ...actual,
    fetchVersions: vi.fn<() => Promise<VersionsView>>(),
    closeOpenVersion: vi.fn<() => Promise<VersionsView>>(),
  };
});

const ENTRY = { entityId: "automation.licht", kind: "automation", name: "Licht" } as Entry;
const EMPTY_NAMED = de.versions.emptyNamed;

function version(id: string, extra: Partial<Version> = {}): Version {
  return {
    id,
    at: "2026-12-02T10:00:00.000Z",
    source: "homeace",
    config: { alias: "Licht", triggers: [], conditions: [], actions: [] },
    ...extra,
  };
}

async function setup(view: VersionsView, { isDemoAddon = false } = {}) {
  vi.mocked(fetchVersions).mockResolvedValue(view);
  const pinia = createPinia();
  setActivePinia(pinia);
  usePreferencesStore().isDemoAddon = isDemoAddon;
  const wrapper = mount(VersionsViewComponent, {
    props: { entry: ENTRY },
    global: {
      plugins: [pinia, createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { VersionsGuide: true, VersionCompareDialog: true },
    },
  });
  await flushPromises();

  return wrapper;
}

const ref = { kind: "automation" as const, key: "1", entityId: ENTRY.entityId };

describe("VersionsView: the line below the list", () => {
  beforeEach(() => {
    vi.mocked(fetchVersions).mockReset();
  });

  it("says nothing more under 'Alle' when there is only the open version", async () => {
    const open = version("v1", { openUntil: Date.now() + 600_000, saves: 1 });
    const wrapper = await setup({ ref, versions: [open], openVersionId: "v1" });

    expect(wrapper.find(".versions-view__open").exists()).toBe(true);
    expect(wrapper.text()).not.toContain(EMPTY_NAMED);
  });

  it("says that nothing is kept yet under 'Nur gemerkte'", async () => {
    const wrapper = await setup({
      ref,
      versions: [version("v1"), version("v2")],
      openVersionId: null,
    });

    expect(wrapper.text()).not.toContain(EMPTY_NAMED);
    const named = wrapper
      .findAll("button")
      .find((button) => button.text() === de.versions.filter.named);
    await named?.trigger("click");

    expect(wrapper.text()).toContain(EMPTY_NAMED);
  });
});

describe("VersionsView: closing the open version", () => {
  it("says so when it was refused, instead of standing there as if nothing was clicked", async () => {
    const open = version("v1", { openUntil: Date.now() + 600_000, saves: 1 });
    const wrapper = await setup({ ref, versions: [open], openVersionId: "v1" });
    vi.mocked(closeOpenVersion).mockRejectedValue(new Error("refused"));

    await wrapper
      .findAll("button")
      .find((button) => button.text() === de.versions.closeNow)
      ?.trigger("click");
    await flushPromises();

    expect(useToastStore().toasts.at(-1)).toMatchObject({
      text: de.errors.actionFailed,
      tone: "error",
    });
  });
});

describe("VersionsView: the size limit of the demo app", () => {
  const plain = { ref, versions: [version("v1"), version("v2")], openVersionId: null };

  it("says it below the storage rule only in the demo app", async () => {
    const demo = await setup(plain, { isDemoAddon: true });
    expect(demo.find("[data-versions-demo-storage]").text()).toBe(de.versions.demoStorage);

    const addon = await setup(plain);
    expect(addon.find("[data-versions-demo-storage]").exists()).toBe(false);
    expect(addon.text()).toContain(de.versions.storageNote);
  });
});
