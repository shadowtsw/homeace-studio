import type { ThingRef } from "@/utils/entries/listChanges";
import type { DeviceNow, SceneValue } from "@/utils/sceneValues";

import { API_BASE_URL, apiFetch, apiPost, apiSend } from "./api";
import { sameEntryHeader } from "./registryIds";
import { currentSessionKey, sessionHeaders } from "./sessionKey";

/** One device of a scene: what the scene sets and what the device does right now. */
export type SceneDevice = {
  entityId: string;
  name: string;
  domain: string;
  /** null for scenes HomeAce Studio cannot read (not in scenes.yaml). */
  values: SceneValue | null;
  current: DeviceNow | null;
  /** A text helper whose value stays hidden because HA does not know it any more. */
  isHelperGone?: true;
};

export type SceneView = {
  entityId: string;
  isEditable: boolean;
  devices: SceneDevice[];
  /** The unit HA shows temperatures in ("°C" or "°F"). */
  temperatureUnit: string;
};

const scenePath = (entityId: string): string => `/scenes/${encodeURIComponent(entityId)}`;

/** Deletes a scene from scenes.yaml; it stays 30 days under "Kürzlich gelöscht". */
export async function deleteScene(ref: ThingRef): Promise<void> {
  await apiFetch<null>({
    path: scenePath(ref.entityId),
    options: { method: "DELETE", headers: sameEntryHeader(ref) },
  });
}

export function fetchScene(entityId: string): Promise<SceneView> {
  return apiFetch<SceneView>({ path: scenePath(entityId) });
}

/** A device as it would join a scene, with its current state as the starting values. */
export function fetchSceneDevice(deviceId: string): Promise<SceneDevice> {
  return apiFetch<SceneDevice>({ path: `/scenes/device/${encodeURIComponent(deviceId)}` });
}

export type SaveSceneOptions = {
  entityId: string;
  entities: Record<string, SceneValue>;
  /**
   * The values as the view shows HA's version; when HA's differs, nothing is saved (409
   * `FLOW_CHANGED_IN_HA`). Without it the save overwrites.
   */
  base?: Record<string, SceneValue>;
};

export function saveScene({ entityId, entities, base }: SaveSceneOptions): Promise<SceneView> {
  return apiSend<SceneView>({
    method: "PUT",
    path: scenePath(entityId),
    body: { entities, base },
    headers: sameEntryHeader({ entityId }),
  });
}

/** One trial of a scene on the devices; the page names each anew, so the backend knows whose it is. */
export type SceneTrialRef = { entityId: string; trialId: string };

export type PreviewSceneOptions = SceneTrialRef & {
  entities: Record<string, SceneValue>;
};

/** `leftOut`: devices that stay as they are, HomeAce cannot read their hidden value since a restart. */
export type ScenePreview = { leftOut: string[] };

/** Shows the values on the devices now; the backend keeps their previous states. */
export function previewScene(options: PreviewSceneOptions): Promise<ScenePreview> {
  const { entityId, trialId, entities } = options;
  return apiPost<ScenePreview>({
    path: `${scenePath(entityId)}/preview`,
    body: { trialId, entities },
  });
}

export type RestoreSceneOptions = SceneTrialRef & {
  entityIds?: string[];
  /** The login to ask with when it is not this page's own (a login that ends or changed). */
  key?: string | null;
};

/** Brings the given devices back to how they were; without any the whole trial, which ends it. */
export async function restoreScene(options: RestoreSceneOptions): Promise<void> {
  const { entityId, trialId, entityIds, key } = options;
  await apiPost<null>({
    path: `${scenePath(entityId)}/restore`,
    body: { trialId, entityIds },
    key,
    keepalive: true,
  });
}

/**
 * Restore while the page goes away: sendBeacon still arrives when a fetch would be cancelled. In
 * HomeAce's own container a beacon cannot carry the session key, so a `keepalive` fetch goes instead
 * (it outlives the page the same way).
 */
export function restoreSceneOnLeave({ entityId, trialId }: SceneTrialRef): void {
  const url = `${API_BASE_URL}${scenePath(entityId)}/restore`;
  const body = JSON.stringify({ trialId });

  if (currentSessionKey() !== null) {
    void fetch(url, {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json", ...sessionHeaders() },
      body,
    }).catch(() => undefined);
    return;
  }

  navigator.sendBeacon(url, new Blob([body], { type: "application/json" }));
}
