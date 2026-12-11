// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, nextTick, ref } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { fetchEntityProperties } from "@/services/entitiesService";
import type { EntityProperties } from "@/types/entity";
import type { Entry } from "@/types/entry";

import { useSwitchAsBack } from "../useSwitchAsBack";

vi.mock("@/services/entitiesService", () => ({
  fetchEntityProperties: vi.fn<(entityId: string) => Promise<EntityProperties>>(),
}));

const helper = {
  entityId: "light.desk",
  name: "Schreibtisch",
  switchAs: { switchId: "switch.desk", invert: false },
} as Entry;

function setUp() {
  const deleting = ref<Entry | null>(null);
  let back!: ReturnType<typeof useSwitchAsBack>;
  mount(
    defineComponent({
      setup() {
        back = useSwitchAsBack({ deleting });
        return () => null;
      },
    }),
    { global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] } },
  );

  return { deleting, back };
}

beforeEach(() => {
  setActivePinia(createPinia());
  vi.mocked(fetchEntityProperties).mockReset();
});

describe("useSwitchAsBack", () => {
  it('says nothing for an entry that is no "Schalter als …" helper', async () => {
    const { deleting, back } = setUp();

    deleting.value = { entityId: "light.kitchen", name: "Küche" } as Entry;
    await nextTick();

    expect(back.switchAsBack.value).toBe("");
    expect(fetchEntityProperties).not.toHaveBeenCalled();
  });

  it("says the switch shows again when HA hid it", async () => {
    vi.mocked(fetchEntityProperties).mockResolvedValue({
      hiddenBy: "integration",
    } as EntityProperties);
    const { deleting, back } = setUp();

    deleting.value = helper;
    await flushPromises();

    expect(fetchEntityProperties).toHaveBeenCalledWith("switch.desk");
    expect(back.switchAsBack.value).toContain("wieder sichtbar");
  });

  it("says the switch stays hidden when the user hid it", async () => {
    vi.mocked(fetchEntityProperties).mockResolvedValue({ hiddenBy: "user" } as EntityProperties);
    const { deleting, back } = setUp();

    deleting.value = helper;
    await flushPromises();

    expect(back.switchAsBack.value).toContain("bleibt ausgeblendet");
  });

  it('falls back to "shows again" when HA does not answer', async () => {
    vi.mocked(fetchEntityProperties).mockRejectedValue(new Error("offline"));
    const { deleting, back } = setUp();

    deleting.value = helper;
    await flushPromises();

    expect(back.switchAsBack.value).toContain("wieder sichtbar");
  });
});
