import { apiFetch, apiPost, apiSend } from "./api";

/** The Home Assistant user who opened HomeAce Studio. */
export type HaUser = { id: string; name: string };

/** Name → value, e.g. { locale: "de", technicalDetails: true }. */
export type UserPreferences = Record<string, unknown>;

export type PreferencesAnswer = {
  /** Null when HomeAce Studio was not opened through HA's sidebar (locally, in the demo). */
  user: HaUser | null;
  /** The user's kept settings; null on the first visit through HA (nothing kept yet). */
  values: UserPreferences | null;
  /** The demo app: an invented home inside HA without rights in HA (docs/api.md). */
  demoAddon: boolean;
  /** Started open without a login on HOMEACE_NO_LOGIN_UNSAFE (tests only): a strip at the top. */
  noLoginUnsafe?: boolean;
};

export function fetchPreferences(): Promise<PreferencesAnswer> {
  return apiFetch<PreferencesAnswer>({ path: "/preferences" });
}

/** First visit: this browser's values become the user's, unless another device came first. */
export function importPreferences(values: UserPreferences): Promise<UserPreferences> {
  return apiPost<UserPreferences>({ path: "/preferences/import", body: { values } });
}

export type SavePreferenceOptions = {
  name: string;
  value: unknown;
};

export function savePreference({ name, value }: SavePreferenceOptions): Promise<UserPreferences> {
  return apiSend<UserPreferences>({
    method: "PUT",
    path: `/preferences/${encodeURIComponent(name)}`,
    body: { value },
  });
}
