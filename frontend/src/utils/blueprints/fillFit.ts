import {
  deviceFits,
  entityFits,
  type DeviceFacts,
  type DeviceFilter,
  type EntityFacts,
  type EntityFilter,
  type ThingFilter,
} from "@/core/blueprints/import/selectors";

import type { FillCandidates, FillRow, FillScope } from "./fillCandidates";

/**
 * How a thing fits a tile (0.18, owner 25.12. and 26.12.: only another domain is refused).
 * `near`: it fits once everything but the domain is left out: another class (a presence sensor for
 * "Bewegungsmelder", a group whose members are not all motion sensors), another integration (an
 * MQTT light for "Licht, nur ZHA"), another maker or model (a Shelly plug for a "mobile_app"
 * device). The list shows it under "Passt eigentlich nicht" and the marked tile takes it anyway,
 * with the warning at the tile. `other`: another domain (a CPU sensor for "Bewegungsmelder", a
 * light), a device without an entity of the domain asked for, an area with nothing of it: no list,
 * no tile takes it. HA itself never checks the filter on saving, so a thing of another domain would
 * only give an automation that never runs.
 */
export const FIT = { fits: "fits", near: "near", other: "other" } as const;
export type Fit = (typeof FIT)[keyof typeof FIT];

const domainOnly = ({ domains }: EntityFilter): EntityFilter => ({
  domains,
  deviceClasses: [],
  integrations: [],
  supportedFeatures: [],
});

const deviceDomainOnly = ({ entities }: DeviceFilter): DeviceFilter => ({
  integrations: [],
  manufacturers: [],
  models: [],
  modelIds: [],
  entities: entities.map(domainOnly),
});

/** The same filter with only its domains left (on entities and on a device's entities). */
export function domainOnlyOf(filter: ThingFilter): ThingFilter {
  return {
    entities: filter.entities.map(domainOnly),
    devices: filter.devices.map(deviceDomainOnly),
  };
}

const fitOf = (isFitting: boolean, isNear: boolean): Fit => {
  if (isFitting) return FIT.fits;
  return isNear ? FIT.near : FIT.other;
};

/** How an entity fits an entity filter (see `FIT`); null when the home does not know it. */
export function entityFitOf(entity: EntityFacts | undefined, filter: ThingFilter): Fit | null {
  if (!entity) return null;
  return fitOf(entityFits(entity, filter), entityFits(entity, domainOnlyOf(filter)));
}

/** How a device fits a device filter (see `FIT`); null when the home does not know it. */
export function deviceFitOf(device: DeviceFacts | undefined, filter: ThingFilter): Fit | null {
  if (!device) return null;
  return fitOf(deviceFits(device, filter), deviceFits(device, domainOnlyOf(filter)));
}

/**
 * The flags a row of the list needs: `fits`, and `isOther` for a row of another domain, which the
 * list leaves out (it is not under "Passt eigentlich nicht" either). Unknown to the home: other.
 */
export function rowFitOf(fit: Fit | null): { fits: boolean; isOther: boolean } {
  return { fits: fit === FIT.fits, isOther: fit !== FIT.fits && fit !== FIT.near };
}

/** A row as `split` gets it. */
export type SplitRow = {
  row: FillRow;
  fits: boolean;
  isOther?: boolean;
  isHere: boolean;
  isLoose: boolean;
};

/**
 * The rows split by what fits and where the navigation points. Another domain stands nowhere
 * (0.18), unless the value holds it already (`isKept`, owner 26.12.): then it stays ticked under
 * "Passt eigentlich nicht", marked `isOtherKind`, so one click takes just that value out. The
 * rest of it, where the navigation points, is `otherKind`: what the search found of another
 * domain, for the line under the search.
 */
export function split(
  rows: SplitRow[],
  scope: FillScope,
  isKept: (row: FillRow) => boolean = () => false,
): FillCandidates {
  const fitting = rows.filter((item) => item.fits);
  const here = rows.filter((item) => item.isHere);
  const kept = (item: SplitRow): boolean => item.isOther === true && isKept(item.row);
  return {
    here: fitting.filter((item) => item.isHere).map((item) => item.row),
    loose:
      scope.kind === "all"
        ? []
        : fitting.filter((item) => !item.isHere && item.isLoose).map((item) => item.row),
    others: here
      .filter((item) => !item.fits && (!item.isOther || kept(item)))
      .map((item) => (kept(item) ? { ...item.row, isOtherKind: true } : item.row)),
    otherKind: here.filter((item) => item.isOther && !kept(item)).map((item) => item.row),
    fitCount: fitting.length,
  };
}
