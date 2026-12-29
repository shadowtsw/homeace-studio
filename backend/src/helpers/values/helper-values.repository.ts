import type { ValueHelperKind } from "../../core/helpers/helperValue";

export const HELPER_VALUES_REPOSITORY = Symbol("HELPER_VALUES_REPOSITORY");

/** A state as HA sent it; what it says is read in core `readHelperValue`. */
export type HelperState = {
  state: string;
  attributes: Record<string, unknown>;
  /** When the state last changed (seconds), null when HA does not say. */
  lastChanged: number | null;
};

export type HelperServiceCall = {
  domain: ValueHelperKind;
  service: string;
  /** The service's own fields, e.g. `{ value: 21 }`. */
  data: Record<string, unknown>;
};

/** The value of one helper in HA: its state and the services that change it. */
export interface HelperValuesRepository {
  /** The state HA has right now, or null when it has none (disabled, not loaded, unknown). */
  findState(entityId: string): Promise<HelperState | null>;

  /** Whether HA's registry knows the entity, with or without a state. */
  isRegistered(entityId: string): Promise<boolean>;

  /** Calls the service on this one entity; answers when HA is done with it. */
  callService(options: HelperServiceCall & { entityId: string }): Promise<void>;
}
