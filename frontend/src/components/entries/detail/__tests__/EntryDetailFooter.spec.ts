// @vitest-environment jsdom
import { shallowMount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { fetchFlow } from "@/services/editorService";
import { useEditorStore } from "@/stores/editorStore";
import type { Flow } from "@/types/editor";
import type { Entry } from "@/types/entry";

import EntryDetail from "../EntryDetail.vue";
import FlowSaveFooter from "../FlowSaveFooter.vue";

vi.mock("@/services/editorService", () => ({
  fetchFlow: vi.fn<(entityId: string) => Promise<Flow>>(),
}));

const entryOf = (entityId: string) => ({ entityId, kind: "automation", name: entityId }) as Entry;
const flowOf = (entityId: string) =>
  ({
    entityId,
    kind: "automation",
    config: { alias: entityId },
    entityNames: {},
    isEditable: true,
  }) satisfies Flow;

beforeEach(() => setActivePinia(createPinia()));

it("an entry whose flow still loads shows no save footer of the entry before it", async () => {
  const editor = useEditorStore();
  vi.mocked(fetchFlow).mockResolvedValueOnce(flowOf("automation.flur"));
  await editor.loadFlow("automation.flur");
  editor.applyChange({ type: "set", path: ["description"], value: "neu" });
  const wrapper = shallowMount(EntryDetail, {
    props: {
      entry: entryOf("automation.flur"),
      isRenaming: false,
      isTechnicalDetailsVisible: false,
      allCategoryPaths: [],
      areas: [],
      labels: [],
      isBusy: false,
      displayFlow: null,
      catalog: null,
      findings: [],
    },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { EntryDetailFooter: false },
    },
  });
  expect(wrapper.findComponent(FlowSaveFooter).exists()).toBe(true);

  // Home Assistant takes its time with the next one
  vi.mocked(fetchFlow).mockReturnValueOnce(new Promise(() => undefined));
  void editor.loadFlow("automation.kueche");
  await wrapper.setProps({ entry: entryOf("automation.kueche") });

  expect(wrapper.findComponent(FlowSaveFooter).exists()).toBe(false);
});
