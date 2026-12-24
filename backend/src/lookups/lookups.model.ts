/** What the lookups hand to the UI: HA's areas, floors, labels and tags. */
export type Area = { areaId: string; name: string; icon: string | null };
export type Floor = { floorId: string; name: string; icon: string | null };
export type Label = { labelId: string; name: string; icon: string | null; color: string | null };
export type Tag = { tagId: string; name: string };
