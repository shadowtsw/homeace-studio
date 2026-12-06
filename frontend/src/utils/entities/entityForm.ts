import type { EntityOption } from "@/types/editor";
import type { EntityChanges, EntityProperties } from "@/types/entity";

import { entryFormChanges, type EntryFormValues } from "../entries/entryForm";

/**
 * The identity form of a plain entity: name (the part after the device's), icon, area, labels. It
 * holds the same values as an entry's form and sends changes the same way (only what the user
 * changed since it was filled); the area follows HA's rule for entities of a device.
 */

export function entityFormValuesOf(properties: EntityProperties): EntryFormValues {
  return {
    name: properties.name ?? "",
    icon: properties.icon ?? "",
    areaId: properties.areaId,
    labelIds: [...properties.labelIds],
  };
}

export type CanOwnAreaOptions = {
  properties: Pick<EntityProperties, "deviceId" | "deviceName" | "originalName">;
  /** The name as typed now. */
  name: string;
};

/**
 * Whether it may have an area of its own with this name: without a device always; with one only
 * with a name of its own, typed or from the integration, as long as that is not just the device's
 * (since HA 2026.11 an entity named like its device takes the device's area). The same estimate as
 * the backend's `hasOwnName` (entity-properties.ts); HA's answer decides.
 */
export function canOwnArea({ properties, name }: CanOwnAreaOptions): boolean {
  if (properties.deviceId === null || name.trim() !== "") return true;

  const original = properties.originalName?.trim();
  if (!original) return false;

  const device = properties.deviceName;
  return device === null || original.toLocaleLowerCase() !== device.toLocaleLowerCase();
}

export type EntityFormChangesOptions = {
  form: EntryFormValues;
  base: EntryFormValues;
  properties: EntityProperties;
};

/**
 * What "Speichern" sends. Without a name of its own the area belongs to the device, so an own area
 * it had goes (HA would refuse it anyway); labels are applied to the ones it has now.
 */
export function entityFormChanges({
  form,
  base,
  properties,
}: EntityFormChangesOptions): EntityChanges {
  const areaId = canOwnArea({ properties, name: form.name }) ? form.areaId : null;

  return entryFormChanges({
    form: { ...form, areaId },
    base,
    currentLabelIds: properties.labelIds,
  });
}

/**
 * Whether a listed entity seems to be named like its device (its full name is the device's): since
 * HA 2026.11 such an entity has no area of its own. An estimate for the bulk dialog; HA's answer
 * decides, and the result names the ones it refused.
 */
export function isNamedLikeDevice(
  entity: Pick<EntityOption, "deviceId" | "deviceName" | "name">,
): boolean {
  return (
    entity.deviceId !== null && entity.deviceName !== null && entity.name === entity.deviceName
  );
}
