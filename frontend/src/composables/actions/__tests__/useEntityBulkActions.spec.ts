// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { updateEntities } from "@/services/entitiesService";
import { useEntriesStore } from "@/stores/entriesStore";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";

import { useEntityBulkActions } from "../useEntityBulkActions";

vi.mock("@/services/entitiesService", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/entitiesService")>()),
  updateEntities: vi.fn<typeof updateEntities>(),
}));

const updateMock = vi.mocked(updateEntities);

beforeEach(() => {
  setActivePinia(createPinia());
  updateMock.mockReset().mockResolvedValue([]);
});

describe("useEntityBulkActions: who the dialog means", () => {
  it.each(["area", "more"] as const)(
    "„%s“ takes HA's own ID from the entity list, not from an older entry list",
    async (dialog) => {
      useLookupsStore().entities = [
        { entityId: "sensor.s0", registryId: "new" } as unknown as EntityOption,
      ];
      // Read earlier, when another one still had this entity ID
      useEntriesStore().entries = [
        { entityId: "sensor.s0", registryId: "old" } as unknown as Entry,
      ];
      vi.spyOn(useEntityDetailStore(), "refresh").mockResolvedValue();
      const bulk = useEntityBulkActions({ run: async (action) => (await action(), true) });

      if (dialog === "area") {
        bulk.openBulkArea(["sensor.s0"]);
        await bulk.confirmBulkArea({ areaId: null, useDeviceArea: false });
      } else {
        bulk.openBulkMore(["sensor.s0"]);
        await bulk.confirmBulkMore({ isHidden: true });
      }

      expect(updateMock.mock.calls[0]?.[0].entities).toEqual([
        { entityId: "sensor.s0", registryId: "new" },
      ]);
    },
  );
});
