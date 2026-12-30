// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { updateEntity } from "@/services/entitiesService";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useToastStore } from "@/stores/toastStore";
import type { EntityProperties } from "@/types/entity";

import { useEntityActions } from "../useEntityActions";

vi.mock("@/services/entitiesService", () => ({
  updateEntityExtras: vi.fn<() => Promise<void>>(() => Promise.resolve()),
  updateEntity: vi.fn<(options: { entityId: string }) => Promise<unknown>>(({ entityId }) =>
    Promise.resolve({
      properties: { entityId } as EntityProperties,
      reloadDelay: null,
      requiresRestart: false,
    }),
  ),
}));

function setUp() {
  let actions!: ReturnType<typeof useEntityActions>;
  mount(
    defineComponent({
      setup() {
        actions = useEntityActions();
        return () => null;
      },
    }),
    { global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] } },
  );
  const loadEntities = vi
    .spyOn(useLookupsStore(), "loadEntities")
    .mockImplementation(() => Promise.resolve());

  return { actions, loadEntities };
}

beforeEach(() => setActivePinia(createPinia()));

describe("useEntityActions: what reads the list again (review R5)", () => {
  it("a star or a note changes nothing in HA: the list is not read again", async () => {
    const { actions, loadEntities } = setUp();

    await actions.toggleFavorite({ entityId: "light.kitchen", name: "Küche" });
    await actions.saveNote({ entityId: "light.kitchen", note: "Birne tauschen" });
    await flushPromises();

    expect(loadEntities).not.toHaveBeenCalled();
  });

  it("a save says with HA's own ID which entity the details show (0.18, Fund 132)", async () => {
    const { actions } = setUp();
    const entityId = "light.kitchen";
    useEntityDetailStore().current = { entityId, registryId: "one" } as EntityProperties;

    await actions.save({ entityId, changes: { name: "Küche" } });

    expect(updateEntity).toHaveBeenLastCalledWith({
      entityId,
      registryId: "one",
      changes: { name: "Küche" },
    });
  });

  it("a change in HA reads the list again", async () => {
    const { actions, loadEntities } = setUp();

    await actions.save({ entityId: "light.kitchen", changes: { isHidden: true } });

    expect(loadEntities).toHaveBeenCalledWith(true);
  });
});

describe("useEntityActions: the toast of a card names what was saved (Fund 153)", () => {
  it("names the entity as HA shows it after saving", async () => {
    const { actions } = setUp();
    vi.mocked(updateEntity).mockResolvedValueOnce({
      properties: { entityId: "light.kitchen", displayName: "Küche Decke" } as EntityProperties,
      reloadDelay: null,
      requiresRestart: false,
      flowSetUp: null,
    });

    await actions.save({ entityId: "light.kitchen", changes: { areaId: "flur" } });

    expect(useToastStore().toasts.map((toast) => toast.text)).toEqual([
      "Einstellungen von „Küche Decke“ gespeichert",
    ]);
  });
});
