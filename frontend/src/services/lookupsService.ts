import type { Area, Floor, Label, Tag } from "@/types/entry";

import { apiFetch } from "./api";

export function fetchAreas(): Promise<Area[]> {
  return apiFetch<Area[]>({ path: "/areas" });
}

/** HA's floors in its own order (by level). */
export function fetchFloors(): Promise<Floor[]> {
  return apiFetch<Floor[]>({ path: "/floors" });
}

export function fetchLabels(): Promise<Label[]> {
  return apiFetch<Label[]>({ path: "/labels" });
}

/** The tags HA knows (NFC, QR codes), by name. */
export function fetchTags(): Promise<Tag[]> {
  return apiFetch<Tag[]>({ path: "/tags" });
}
