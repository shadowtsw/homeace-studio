// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import de from "@/locales/de";
import { ApiError } from "@/services/api";
import { restartOwnVersions } from "@/services/ownHistoryService";
import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";

import BlueprintVersions from "../BlueprintVersions.vue";

vi.mock("@/services/ownHistoryService", async (original) => {
  const actual = await original<object>();

  return {
    ...actual,
    restartOwnVersions: vi.fn<() => Promise<string | null>>(() => Promise.resolve("kept")),
  };
});

const target = { domain: "automation", path: "homeace/bad.yaml" } as const;
const FILE = "automation-aG9tZWFjZS9iYWQueWFtbA.json.gz";

function mountBroken() {
  useMessagesStore().catalog = {
    BLUEPRINT_VERSIONS_BROKEN: "Die Versionsdatei dieser Blueprint ist beschädigt ({file}).",
  };
  const versions = useBlueprintVersionsStore();
  versions.reads = {
    "automation:homeace/bad.yaml": {
      status: "error",
      error: new ApiError("BLUEPRINT_VERSIONS_BROKEN", 409, { params: { file: FILE } }),
    },
  };
  const refresh = vi.spyOn(versions, "refresh").mockResolvedValue(undefined);
  const wrapper = mount(BlueprintVersions, {
    props: { target },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { ConfirmDialog: true },
    },
  });
  return { wrapper, refresh };
}

/** Review 16.12., finding 6 v2: the tab names the damaged file and offers the way out. */
describe("BlueprintVersions: a version file that cannot be read", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(restartOwnVersions).mockClear();
  });

  it("says which file is damaged instead of a general error", () => {
    const { wrapper } = mountBroken();

    const note = wrapper.get("[data-blueprint-versions-broken]");
    expect(note.text()).toContain(`beschädigt (${FILE})`);
    expect(note.get("[data-blueprint-versions-restart]").text()).toBe(
      "Versionsgeschichte neu beginnen",
    );
    expect(wrapper.text()).not.toContain("unerwarteter Fehler");
  });

  it("starts anew only after the question, then reads the versions again", async () => {
    const { wrapper, refresh } = mountBroken();

    await wrapper.get("[data-blueprint-versions-restart]").trigger("click");
    const dialog = wrapper.findComponent(ConfirmDialog);
    expect(dialog.props("title")).toBe("Versionsgeschichte neu beginnen?");
    expect(dialog.props("text")).toContain("nichts wird gelöscht");
    expect(restartOwnVersions).not.toHaveBeenCalled();

    dialog.vm.$emit("confirm");
    await flushPromises();

    expect(restartOwnVersions).toHaveBeenCalledWith(target);
    expect(refresh).toHaveBeenCalledWith(target);
    expect(wrapper.findComponent(ConfirmDialog).exists()).toBe(false);
  });

  it.each([
    ["kept", "Versionsgeschichte neu begonnen. Die beschädigte Datei liegt daneben."],
    [null, "Nichts zu tun: Die Versionsgeschichte wurde schon neu begonnen."],
  ])(
    "says what happened when the file was kept aside as %j (counter-review G5)",
    async (keptAs, text) => {
      vi.mocked(restartOwnVersions).mockResolvedValueOnce(keptAs);
      const { wrapper } = mountBroken();
      const show = vi.spyOn(useToastStore(), "show");

      await wrapper.get("[data-blueprint-versions-restart]").trigger("click");
      wrapper.findComponent(ConfirmDialog).vm.$emit("confirm");
      await flushPromises();

      expect(show).toHaveBeenCalledWith({ text });
    },
  );

  it("asks nothing when the dialog is closed", async () => {
    const { wrapper } = mountBroken();

    await wrapper.get("[data-blueprint-versions-restart]").trigger("click");
    wrapper.findComponent(ConfirmDialog).vm.$emit("cancel");
    await flushPromises();

    expect(restartOwnVersions).not.toHaveBeenCalled();
    expect(wrapper.findComponent(ConfirmDialog).exists()).toBe(false);
  });
});
