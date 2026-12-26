import type { HomeFacts } from "@/core/blueprints/form/formModel";
import {
  deviceFits,
  entityFits,
  readThingFilter,
  type DeviceFacts,
  type ThingFilter,
} from "@/core/blueprints/import/selectors";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import type { DeviceOption } from "@/services/blueprintsService";
import type { EntityOption } from "@/types/editor";
import type { Area } from "@/types/entry";

import {
  candidatesFor,
  countsOf,
  fitCountsFor,
  type FillCandidates,
  type FillRow,
  type FillScope,
  type FitCounts,
} from "./fillCandidates";
import { deviceFitOf, domainOnlyOf, entityFitOf, FIT, rowFitOf, split, type Fit } from "./fillFit";
import { isInScope } from "./fillFolders";
import type { ThingKind } from "./targetValue";

/**
 * A target in the list column (0.17.3, Fund 59): its tile says "Entitäten, Geräte oder Bereiche",
 * so the list offers all three as rows, each ticked when the target names it, a click takes it out
 * or puts it in, one by one, as for entities. Fitting follows HA's own picker: a device fits the
 * device filters and, with entity filters, has an entity that fits one; an area has something that
 * fits. Floors and labels have no rows; the list names them (`targetRestOf`).
 */

export const kindOfRow = (row: Pick<FillRow, "isDevice" | "isArea">): ThingKind => {
  if (row.isArea) return "area";
  return row.isDevice ? "device" : "entity";
};

/** A key for `v-for`: an area or a device never shares one with an entity. */
export const rowKeyOf = (row: FillRow): string => `${kindOfRow(row)}:${row.id}`;

const isTarget = (ingredient: Pick<Ingredient, "selector">): boolean =>
  ingredient.selector.kind === "target";

/** Whether the tile of a thing takes this kind: a target all three, a device field devices, the rest entities. */
export function takesKind(ingredient: Pick<Ingredient, "selector">, kind: ThingKind): boolean {
  if (isTarget(ingredient)) return true;
  return kind === (ingredient.selector.kind === "device" ? "device" : "entity");
}

/** A target read as a device field, with its device filters and its entity filters for the entities. */
function asDeviceField<T extends Pick<Ingredient, "selector">>(ingredient: T): T {
  const { device, entity } = ingredient.selector.options;
  const options =
    entity === undefined ? { filter: device ?? [] } : { filter: device ?? [], entity };
  return { ...ingredient, selector: { kind: "device", options } };
}

/**
 * The areas with something that fits the target; null: every area (the target has no filter).
 * `isDomainOnly`: with something of the domain asked for, of any class or maker (`FIT.near`, 0.18).
 */
function fittingAreaIds(
  ingredient: Pick<Ingredient, "selector">,
  home: HomeFacts,
  isDomainOnly = false,
): Set<string> | null {
  const read = (selector: Ingredient["selector"]): ThingFilter => {
    const filter = readThingFilter(selector);
    return isDomainOnly ? domainOnlyOf(filter) : filter;
  };
  const filter = read(ingredient.selector);
  if (filter.entities.length === 0 && filter.devices.length === 0) return null;
  const deviceFilter = read(asDeviceField(ingredient).selector);
  const fitting = new Set<string>();
  for (const entity of home.entities) {
    if (entity.areaId && entityFits(entity, filter)) fitting.add(entity.areaId);
  }
  for (const device of home.devices) {
    if (device.areaId && deviceFits(device, deviceFilter)) fitting.add(device.areaId);
  }
  return fitting;
}

/** How a device fits a target (see above). */
function targetDeviceFit(
  device: DeviceFacts | undefined,
  ingredient: Pick<Ingredient, "selector">,
): Fit | null {
  return deviceFitOf(device, readThingFilter(asDeviceField(ingredient).selector));
}

/** How an area fits: it has something that fits (`fitting`), or something of the domain asked for (`near`). */
function areaFitIn(id: string, fitting: Set<string> | null, near: Set<string> | null): Fit {
  if (fitting?.has(id) ?? true) return FIT.fits;
  return near?.has(id) ? FIT.near : FIT.other;
}

const areaFit = (ingredient: Pick<Ingredient, "selector">, home: HomeFacts, id: string): Fit =>
  areaFitIn(id, fittingAreaIds(ingredient, home), fittingAreaIds(ingredient, home, true));

/**
 * Whether the home has this thing and how it fits what the tile asks for (`FIT`); null when the
 * home does not know it (a tile never takes a thing from nowhere).
 */
export function thingFit({
  ingredient,
  kind,
  id,
  home,
}: {
  ingredient: Pick<Ingredient, "selector">;
  kind: ThingKind;
  id: string;
  home: HomeFacts;
}): Fit | null {
  if (kind === "area") return home.areaIds.includes(id) ? areaFit(ingredient, home, id) : null;
  if (kind === "device") {
    const device = home.devices.find((item) => item.id === id);
    if (isTarget(ingredient)) return targetDeviceFit(device, ingredient);
    return deviceFitOf(device, readThingFilter(ingredient.selector));
  }
  const entity = home.entities.find((item) => item.entityId === id);
  return entityFitOf(entity, readThingFilter(ingredient.selector));
}

type CandidateOptions = {
  ingredient: Ingredient;
  entities: readonly EntityOption[];
  devices: readonly DeviceOption[];
  home: HomeFacts;
  scope: FillScope;
  search: string;
  /** What the value holds: a row of another domain stays then (`split`). */
  isKept?: (row: FillRow) => boolean;
};

/** The areas as rows; an area lies in no folder and in its own area. */
function areaCandidates({
  ingredient,
  areas,
  home,
  scope,
  search,
  isKept,
}: CandidateOptions & { areas: readonly Area[] }): FillCandidates {
  const words = search.trim().toLocaleLowerCase();
  const fitting = fittingAreaIds(ingredient, home);
  const near = fittingAreaIds(ingredient, home, true);
  const rows = areas
    .filter((area) => !words || area.name.toLocaleLowerCase().includes(words))
    .map((area) => ({
      row: {
        id: area.areaId,
        name: area.name,
        areaId: area.areaId,
        folder: null,
        isDevice: false,
        isArea: true,
      },
      ...rowFitOf(areaFitIn(area.areaId, fitting, near)),
      isHere: isInScope({ areaId: area.areaId, folder: null }, scope),
      isLoose: false,
    }));
  return split(rows, scope, isKept);
}

function joined(parts: FillCandidates[]): FillCandidates {
  return {
    here: parts.flatMap((part) => part.here),
    loose: parts.flatMap((part) => part.loose),
    others: parts.flatMap((part) => part.others),
    otherKind: parts.flatMap((part) => part.otherKind),
    fitCount: parts.reduce((sum, part) => sum + part.fitCount, 0),
  };
}

/**
 * What the list offers for a thing (`candidatesFor`); a target adds its areas and devices, first
 * in every group: the room as a whole, its devices, then the entities one by one.
 */
export function thingCandidatesFor({
  areas,
  ...options
}: CandidateOptions & { areas: readonly Area[] }): FillCandidates {
  if (!isTarget(options.ingredient)) return candidatesFor(options);
  return joined([
    areaCandidates({ ...options, areas }),
    candidatesFor({ ...options, ingredient: asDeviceField(options.ingredient) }),
    candidatesFor(options),
  ]);
}

function summed(parts: FitCounts[]): FitCounts {
  const sum = (count: (part: FitCounts) => number): number =>
    parts.reduce((total, part) => total + count(part), 0);
  return {
    total: sum((part) => part.total),
    folder: (path) => sum((part) => part.folder(path)),
    area: (areaId) => sum((part) => part.area(areaId)),
  };
}

/**
 * The navigation's counts while a thing is marked (`fitCountsFor`); a target counts its fitting
 * areas and devices too, the same rows the list shows (an area in no folder, in its own area).
 */
export function thingFitCountsFor(options: Omit<CandidateOptions, "scope" | "search">): FitCounts {
  if (!isTarget(options.ingredient)) return fitCountsFor(options);
  const fitting = fittingAreaIds(options.ingredient, options.home);
  const areas = options.home.areaIds
    .filter((areaId) => fitting?.has(areaId) ?? true)
    .map((areaId) => ({ folders: [null], areaId }));
  return summed([
    countsOf(areas),
    fitCountsFor({ ...options, ingredient: asDeviceField(options.ingredient) }),
    fitCountsFor(options),
  ]);
}
