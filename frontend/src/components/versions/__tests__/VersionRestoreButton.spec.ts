// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { fetchVersions, type VersionsView } from "@/services/versionsService";
import { useVersionsStore } from "@/stores/versionsStore";

import VersionRestoreButton from "../VersionRestoreButton.vue";

vi.mock("@/services/versionsService", () => ({
  fetchVersions: vi.fn<(entityId: string) => Promise<VersionsView>>(),
}));

const A = "automation.a";
const viewOf = (entityId: string) =>
  ({
    ref: { kind: "automation", key: entityId, entityId },
    versions: [],
  }) as unknown as VersionsView;

it("„Jetzt“ is from before: nothing is brought back until Home Assistant has answered", async () => {
  setActivePinia(createPinia());
  const versions = useVersionsStore();
  vi.mocked(fetchVersions).mockImplementation(async (entityId) => viewOf(entityId));
  await versions.load(A);
  await versions.load("automation.b");
  let answer!: (view: VersionsView) => void;
  vi.mocked(fetchVersions).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
  void versions.load(A);

  const wrapper = mount(VersionRestoreButton, {
    props: { entityId: A, isBusy: false },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  await wrapper.get("button").trigger("click");
  expect(wrapper.emitted("restore")).toBeUndefined();
  expect(wrapper.get("[data-blocked-reason]").text()).toBe(de.save.earlier.blocked);

  answer(viewOf(A));
  await flushPromises();
  await wrapper.get("button").trigger("click");
  expect(wrapper.emitted("restore")).toHaveLength(1);
});
