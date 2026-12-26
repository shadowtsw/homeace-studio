import type { Raw } from "@/core/blueprints/import/tree";
import { thingsIn, type ThingFound } from "@/core/blueprints/recipe/recipe";
import { fetchDevices } from "@/services/blueprintsService";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { Flow } from "@/types/editor";
import { sameNameWords } from "@/utils/blueprints/sameNameWords";
import { thingIdOf, thingName, thingNames } from "@/utils/blueprints/thingNames";

/** How the things of one flow are called as ingredients, and the device class an entity has. */
export type ThingNaming = {
  nameOf: (thing: ThingFound) => string;
  deviceClassOf: (entityId: string) => string | null;
};

/**
 * Names for the entities, devices and areas of an automation that becomes a blueprint ("Blueprint
 * daraus machen"): the ones HA shows (demo finding 5: a device by its ID).
 */
export function useThingNaming() {
  const lookups = useLookupsStore();

  /** `plain`: the flow as the recipe takes it. */
  async function namingOf({ flow, plain }: { flow: Flow; plain: Raw }): Promise<ThingNaming> {
    const deviceNames = Object.fromEntries(
      Object.entries(flow.deviceNames ?? {}).flatMap(([id, name]) => (name ? [[id, name]] : [])),
    );
    const names: Record<string, string> = {
      ...Object.fromEntries(lookups.areas.map((area) => [area.areaId, area.name])),
      ...lookups.deviceContext.deviceNames,
      ...deviceNames,
      ...lookups.entityNames,
      ...flow.entityNames,
      // A renamed entry by its name now, over the names the flow brought when it opened (Fund 104)
      ...lookups.entryNames,
    };
    // Areas tell same names apart (question b); without the device list numbers do
    const devices = await fetchDevices().catch(() => []);
    const deviceArea = new Map(devices.map((device) => [device.deviceId, device.areaName]));
    const entityArea = new Map(lookups.entities.map((item) => [item.entityId, item.areaName]));
    const named = thingNames({
      things: thingsIn(plain),
      names,
      areaOf: ({ kind, value }) => {
        if (typeof value !== "string") return null;
        if (kind === "device") return deviceArea.get(value) ?? null;
        return kind === "entity" ? (entityArea.get(value) ?? null) : null;
      },
      words: sameNameWords(),
    });
    const deviceClass = new Map(lookups.entities.map((item) => [item.entityId, item.deviceClass]));

    return {
      nameOf: (thing) => named.get(thingIdOf(thing)) ?? thingName({ thing, names }),
      deviceClassOf: (entityId) => deviceClass.get(entityId) ?? null,
    };
  }

  return { namingOf };
}
