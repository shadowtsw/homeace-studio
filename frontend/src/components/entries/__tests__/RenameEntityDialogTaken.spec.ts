// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { fetchReferences, type EntityReference } from "@/services/renameService";
import type { RenameTarget } from "@/types/entry";

import RenameEntityDialog from "../RenameEntityDialog.vue";

vi.mock("@/services/renameService", () => ({
  fetchReferences: vi.fn<() => Promise<EntityReference[]>>(),
}));

const OLD = "light.flur";
const NEW = "light.diele";

async function open() {
  const wrapper = mount(RenameEntityDialog, {
    props: {
      entry: { entityId: OLD, name: "Flur" } as RenameTarget,
      preset: null,
      takenIds: new Set<string>(),
      isBusy: false,
    },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  await flushPromises();
  return wrapper;
}

beforeEach(() => {
  setActivePinia(createPinia());
  vi.mocked(fetchReferences).mockResolvedValue([]);
});

describe("RenameEntityDialog keeps the verdict from the click while the rename runs", () => {
  it("our own new ID appearing in the list during the save does not say it is taken", async () => {
    const wrapper = await open();
    await wrapper.find("input.field-input").setValue("diele");
    expect(wrapper.text()).not.toContain(de.renameId.taken);

    await wrapper.setProps({ isBusy: true });
    await wrapper.setProps({ takenIds: new Set([NEW]) });

    expect(wrapper.text()).not.toContain(de.renameId.taken);
  });

  it("without a running rename an ID that is taken is still named", async () => {
    const wrapper = await open();
    await wrapper.find("input.field-input").setValue("diele");
    await wrapper.setProps({ takenIds: new Set([NEW]) });

    expect(wrapper.text()).toContain(de.renameId.taken);
  });
});
