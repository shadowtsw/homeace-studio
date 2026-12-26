import {
  deviceFits,
  entityFits,
  type DeviceFacts,
  type EntityFacts,
  type EntityFilter,
  type ThingFilter,
} from "@/core/blueprints/import/selectors";

/**
 * How a thing fits a tile (0.18, owner 25.12.: "trotzdem" only for the same kind of another class).
 * `near`: it fits once the device class is left out: a presence sensor for "Bewegungsmelder", a
 * group without a class whose members are not all motion sensors. The list shows it under "Passt
 * eigentlich nicht" and the marked tile takes it anyway. `other`: another kind (a CPU sensor for
 * "Bewegungsmelder", a light, a device of another integration or maker): no list, no tile takes it.
 * Rule of 23.12. ("ein willentliches Setzen zulassen") stays for `near`; HA itself never checks the
 * filter on saving, so a thing of another kind would only give an automation that never runs.
 */
export const FIT = { fits: "fits", near: "near", other: "other" } as const;
export type Fit = (typeof FIT)[keyof typeof FIT];

const anyClass = (filter: EntityFilter): EntityFilter => ({ ...filter, deviceClasses: [] });

/** The same filter with every device class left out (on entities and on a device's entities). */
export function anyClassOf(filter: ThingFilter): ThingFilter {
  return {
    entities: filter.entities.map(anyClass),
    devices: filter.devices.map((device) => ({
      ...device,
      entities: device.entities.map(anyClass),
    })),
  };
}

const fitOf = (isFitting: boolean, isNear: boolean): Fit => {
  if (isFitting) return FIT.fits;
  return isNear ? FIT.near : FIT.other;
};

/** How an entity fits an entity filter (see `FIT`); null when the home does not know it. */
export function entityFitOf(entity: EntityFacts | undefined, filter: ThingFilter): Fit | null {
  if (!entity) return null;
  return fitOf(entityFits(entity, filter), entityFits(entity, anyClassOf(filter)));
}

/** How a device fits a device filter (see `FIT`); null when the home does not know it. */
export function deviceFitOf(device: DeviceFacts | undefined, filter: ThingFilter): Fit | null {
  if (!device) return null;
  return fitOf(deviceFits(device, filter), deviceFits(device, anyClassOf(filter)));
}

/**
 * The flags a row of the list needs: `fits`, and `isOther` for a row of another kind, which the
 * list leaves out (it is not under "Passt eigentlich nicht" either). Unknown to the home: other.
 */
export function rowFitOf(fit: Fit | null): { fits: boolean; isOther: boolean } {
  return { fits: fit === FIT.fits, isOther: fit !== FIT.fits && fit !== FIT.near };
}
