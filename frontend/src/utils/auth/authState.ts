/**
 * Where the page stands: the app as always (inside HA, demo, local), the login page of the
 * container, or working in the container with a session.
 */
export type AuthMode = "app" | "login" | "session";

/**
 * While working in the container: all fine, the login ended, HA cannot confirm it right now, HA
 * refused HomeAce's own token (until HomeAce restarts, which ends the login too), or another user is
 * logged in than the one whose unsaved work this tab holds. That tab then asks the backend nothing in
 * the new user's name.
 */
export type SessionState = "ok" | "loggedOut" | "waiting" | "tokenRefused" | "otherUser";
