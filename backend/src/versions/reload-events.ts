import type { HaEvent } from "../ha/ha.types";
import {
  CALL_SERVICE_EVENT,
  REGISTRY_EVENT,
  REGISTRY_REMOVE,
  RELOAD_DOMAINS,
  RELOAD_EVENTS,
  RELOAD_SERVICE,
} from "./versions.constants";

const DOMAIN_SEPARATOR = ".";

/** HA reloaded automations, scripts or scenes (its event, or a call of their reload service). */
export function isReload(event: HaEvent): boolean {
  if (RELOAD_EVENTS.includes(event.event_type)) return true;
  if (event.event_type !== CALL_SERVICE_EVENT) return false;

  return (
    event.data.service === RELOAD_SERVICE &&
    typeof event.data.domain === "string" &&
    RELOAD_DOMAINS.includes(event.data.domain)
  );
}

/** An automation, script or scene left HA's entity registry (deleted in HA, no reload follows). */
export function isRemoval(event: HaEvent): boolean {
  if (event.event_type !== REGISTRY_EVENT || event.data.action !== REGISTRY_REMOVE) return false;
  const entityId = event.data.entity_id;
  const domain = typeof entityId === "string" ? entityId.split(DOMAIN_SEPARATOR)[0] : undefined;

  return domain !== undefined && RELOAD_DOMAINS.includes(domain);
}
