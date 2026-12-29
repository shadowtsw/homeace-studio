/** HA's answer to a login: the access token is short-lived (30 min), the refresh token stays. */
export type HaTokens = { accessToken: string; refreshToken: string };

/** Who logged in, as HA says it right now. */
export type HaLoginUser = { id: string; name: string; isAdmin: boolean };

/**
 * HA's side of the login (OAuth with HomeAce's address as client ID). Every method throws
 * {@link HaLoginUnreachableError} when HA cannot be asked; a refusal by HA is an answer (null), not
 * an error, so that "HA is away" never counts as "still allowed".
 */
export interface HaLoginRepository {
  /** @returns The tokens, or null when HA refuses the code (used, expired, other client). */
  exchangeCode(code: string): Promise<HaTokens | null>;
  /** @returns A new access token, or null when HA refuses (user deactivated, login deleted). */
  refreshAccess(refreshToken: string): Promise<string | null>;
  /** @returns The user, or null when HA refuses the token. */
  currentUser(accessToken: string): Promise<HaLoginUser | null>;
  /** Ends the login at HA; it disappears from the user's profile. */
  revoke(refreshToken: string): Promise<void>;
  /** Logs in once with HA_TOKEN: HA then forgets the failed logins it counted for this address. */
  clearFailedLogins(): Promise<void>;
}

/** HA did not answer, answered with a server error or something unreadable, or bans this address. */
export class HaLoginUnreachableError extends Error {
  constructor(what: string) {
    super(`Home Assistant could not be asked about the login: ${what}`);
    this.name = HaLoginUnreachableError.name;
  }
}
