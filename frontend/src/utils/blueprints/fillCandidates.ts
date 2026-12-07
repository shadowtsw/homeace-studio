import type { HomeFacts } from "@/core/blueprints/formModel";
import type { Ingredient } from "@/core/blueprints/recipe";
import { deviceFits, entityFits, readThingFilter } from "@/core/blueprints/selectors";
import { CATEGORY_FILTER } from "@/constants/entries";
import type { DeviceOption } from "@/services/blueprintsService";
import type { EntityOption } from "@/types/editor";
import { areaOfFilter } from "@/utils/entries/entryFilter";

/**
 * What the list column offers for the marked ingredient while filling in (0.17 scene A3, dummy
 * version 74): "Ein Klick markiert. Die Liste zeigt, was hinein kann. Links grenzt du ein."
 */

/** Where the navigation narrows the list to: everything, one area, or one folder. */
export type FillScope =
  | { kind: "all" }
  | { kind: "area"; areaId: string | null }
  | { kind: "folder"; path: string | null };

/** The navigation's pick as a scope; special nodes (Alle, Favoriten, Blueprints …) narrow nothing. */
export function scopeOf(category: string): FillScope {
  const areaId = areaOfFilter(category);
  if (areaId !== undefined) return { kind: "area", areaId };
  if (category === CATEGORY_FILTER.uncategorized) return { kind: "folder", path: null };
  if (category.startsWith("__")) return { kind: "all" };
  return { kind: "folder", path: category };
}

export type FillRow = { id: string; name: string; areaId: string | null; isDevice: boolean };

export type FillCandidates = {
  /** What fits, where the navigation points. */
  here: FillRow[];
  /** What fits and belongs to no room and no folder: always shown below (persons, weather …). */
  loose: FillRow[];
  /** What does not fit, where the navigation points; only on request. */
  others: FillRow[];
  /** Everything that fits, anywhere (for "Überall zeigen (n)"). */
  fitCount: number;
};

const inFolder = (categoryPath: string | null, path: string | null): boolean =>
  path === null
    ? categoryPath === null
    : categoryPath === path || (categoryPath?.startsWith(`${path}/`) ?? false);

export function candidatesFor({
  ingredient,
  entities,
  devices,
  home,
  scope,
  search,
}: {
  ingredient: Ingredient;
  entities: readonly EntityOption[];
  devices: readonly DeviceOption[];
  home: HomeFacts;
  scope: FillScope;
  search: string;
}): FillCandidates {
  const words = search.trim().toLocaleLowerCase();
  const named = (name: string): boolean => !words || name.toLocaleLowerCase().includes(words);
  const filter = readThingFilter(ingredient.selector);

  if (ingredient.selector.kind === "device") {
    const facts = new Map(home.devices.map((device) => [device.id, device]));
    const folderOf = (id: string): (string | null)[] =>
      entities.filter((entity) => entity.deviceId === id).map((entity) => entity.categoryPath);
    const rows = devices
      .filter((device) => named(device.name))
      .map((device) => {
        const fact = facts.get(device.deviceId);
        return {
          row: { id: device.deviceId, name: device.name, areaId: device.areaId, isDevice: true },
          fits: fact ? deviceFits(fact, filter) : false,
          isHere:
            scope.kind === "all" ||
            (scope.kind === "area"
              ? device.areaId === scope.areaId
              : folderOf(device.deviceId).some((path) => inFolder(path, scope.path))),
          isLoose: device.areaId === null,
        };
      });
    return split(rows, scope);
  }

  const facts = new Map(home.entities.map((entity) => [entity.entityId, entity]));
  const rows = entities
    .filter((entity) => named(entity.name) || named(entity.entityId))
    .map((entity) => {
      const fact = facts.get(entity.entityId);
      return {
        row: { id: entity.entityId, name: entity.name, areaId: entity.areaId, isDevice: false },
        fits: fact ? entityFits(fact, filter) : false,
        isHere:
          scope.kind === "all" ||
          (scope.kind === "area"
            ? entity.areaId === scope.areaId
            : inFolder(entity.categoryPath, scope.path)),
        isLoose: entity.areaId === null && entity.categoryPath === null,
      };
    });
  return split(rows, scope);
}

function split(
  rows: { row: FillRow; fits: boolean; isHere: boolean; isLoose: boolean }[],
  scope: FillScope,
): FillCandidates {
  const fitting = rows.filter((item) => item.fits);
  return {
    here: fitting.filter((item) => item.isHere).map((item) => item.row),
    loose:
      scope.kind === "all"
        ? []
        : fitting.filter((item) => !item.isHere && item.isLoose).map((item) => item.row),
    others: rows.filter((item) => !item.fits && item.isHere).map((item) => item.row),
    fitCount: fitting.length,
  };
}
