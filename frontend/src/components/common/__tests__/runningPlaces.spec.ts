// @vitest-environment jsdom
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import FlowSaveFooter from "@/components/entries/detail/FlowSaveFooter.vue";
import RenameReferenceList from "@/components/entries/RenameReferenceList.vue";
import RunKeepMore from "@/components/history/RunKeepMore.vue";
import VersionRestoreNotes from "@/components/versions/VersionRestoreNotes.vue";
import de from "@/locales/de";
import { fetchRunning } from "@/services/blueprintsService";
import type { EntityReference } from "@/services/renameService";
import { useEditorStore } from "@/stores/editorStore";
import type { Entry } from "@/types/entry";
import { domainOf } from "@/utils/entities/entityId";

vi.mock("@/services/blueprintsService", async (original) => ({
  ...(await original<typeof import("@/services/blueprintsService")>()),
  fetchRunning: vi.fn<(entityIds: string[]) => Promise<string[]>>(),
}));

const FLOW = "automation.flur_licht";
const LINE = "[data-running-line]";
const plugins = () => [createI18n({ legacy: false, locale: "de", messages: { de } })];
const flow = { entityId: FLOW, name: "Flur Licht", kind: "automation" } as Entry;

/** Every place asks before the click; what runs is HA's answer, never on or off. */
function runs(...entityIds: string[]): void {
  vi.mocked(fetchRunning).mockImplementation((asked) =>
    Promise.resolve(asked.filter((entityId) => entityIds.includes(entityId))),
  );
}

async function shown<T>(wrapper: VueWrapper<T>): Promise<VueWrapper<T>> {
  await flushPromises();
  return wrapper;
}

beforeEach(() => {
  setActivePinia(createPinia());
  vi.mocked(fetchRunning).mockReset();
  runs();
});

describe('"Läuft gerade" at every place that writes a flow (0.17.3, Fund 114)', () => {
  describe('"In HA speichern" in the flow editor', () => {
    const footer = () =>
      shown(mount(FlowSaveFooter, { props: { entityId: FLOW }, global: { plugins: plugins() } }));

    it("says that saving ends the run, and saving stays possible", async () => {
      runs(FLOW);
      const wrapper = await footer();

      expect(wrapper.text()).toContain(de.save.runningNote);
      expect(wrapper.find(".btn--primary").attributes("disabled")).toBeUndefined();
      await wrapper.find(".btn--primary").trigger("click");
      expect(wrapper.emitted("save")).toHaveLength(1);
    });

    it("says nothing while nothing runs", async () => {
      const wrapper = await footer();

      expect(fetchRunning).toHaveBeenCalledWith([FLOW]);
      expect(wrapper.text()).not.toContain(de.save.runningNote);
    });

    it("names the change in HA first: saving overwrites it", async () => {
      runs(FLOW);
      const editor = useEditorStore();
      vi.spyOn(editor, "hasRemoteChange", "get").mockReturnValue(true);
      const wrapper = await footer();

      expect(wrapper.text()).toContain(de.save.remoteChanged);
      expect(wrapper.text()).not.toContain(de.save.runningNote);
    });
  });

  describe('"Version zurückholen …"', () => {
    const notes = (entry: Entry) =>
      shown(mount(VersionRestoreNotes, { props: { entry }, global: { plugins: plugins() } }));

    it("says before the confirm that bringing back ends the run", async () => {
      runs(FLOW);
      const wrapper = await notes(flow);

      expect(wrapper.text()).toContain(de.versions.compare.restoreKeep);
      expect(wrapper.find(LINE).text()).toBe(de.versions.compare.runningRestore);
    });

    it("keeps the place of the line for a flow, so the dialog does not move when it comes", async () => {
      const wrapper = await notes(flow);

      expect(wrapper.find(LINE).exists()).toBe(false);
      expect(wrapper.find("[data-running-place]").exists()).toBe(true);
    });

    it("asks nothing for a scene: only automations and scripts run", async () => {
      const wrapper = await notes({ ...flow, entityId: "scene.abend", kind: "scene" } as Entry);

      expect(fetchRunning).not.toHaveBeenCalled();
      expect(wrapper.find("[data-running-place]").exists()).toBe(false);
    });
  });

  describe('"Die letzten 20 merken" on the "Verlauf" tab', () => {
    const keep = () =>
      shown(
        mount(RunKeepMore, {
          props: { entityId: FLOW, isBusy: false },
          global: { plugins: plugins() },
        }),
      );

    it("says before the click that it ends the run, and the button stays", async () => {
      runs(FLOW);
      const wrapper = await keep();

      expect(wrapper.find(LINE).text()).toBe(de.history.keepRunning);
      expect(wrapper.find("button").attributes("disabled")).toBeUndefined();
      await wrapper.find("button").trigger("click");
      expect(wrapper.emitted("keep")).toHaveLength(1);
    });

    it("says nothing while nothing runs", async () => {
      const wrapper = await keep();

      expect(wrapper.find(LINE).exists()).toBe(false);
    });
  });

  describe('"Entity-ID ändern" with the places in flows', () => {
    const reference = (entityId: string, more: Partial<EntityReference> = {}): EntityReference => ({
      entityId,
      name: entityId,
      kind: domainOf(entityId),
      count: 1,
      isEditable: true,
      ...more,
    });
    const references = [
      reference(FLOW, { name: "Flur Licht" }),
      reference("script.abend", { name: "Abend" }),
      reference("automation.paket", { name: "Paket", isEditable: false }),
      reference("light.gruppe", { name: "Gruppe", kind: "group" }),
    ];
    const list = (isRewriting: boolean) =>
      shown(
        mount(RenameReferenceList, {
          props: { references, draftCounts: {}, isRewriting },
          global: { plugins: plugins() },
        }),
      );
    const runningRows = (wrapper: VueWrapper<unknown>) =>
      wrapper
        .findAll("li")
        .filter((row) => row.find("[data-rename-running]").exists())
        .map((row) => row.find("span").text());

    it("names the flows that run and get rewritten, on their rows", async () => {
      runs(FLOW, "automation.paket");
      const wrapper = await list(true);

      expect(fetchRunning).toHaveBeenCalledWith([FLOW, "script.abend"]);
      expect(runningRows(wrapper)).toEqual(["Flur Licht"]);
      expect(wrapper.find("[data-rename-running]").text()).toBe(de.renameId.runningRow);
    });

    it("says nothing while the places are not renamed too: nothing is written then", async () => {
      runs(FLOW);
      const wrapper = await list(false);

      expect(fetchRunning).not.toHaveBeenCalled();
      expect(runningRows(wrapper)).toEqual([]);
    });
  });
});
