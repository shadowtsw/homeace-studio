# Login with Home Assistant (own container)

HomeAce in its own Docker container, next to an HA without app store (HA Container, HA Core), has no
ingress in front, so nobody logs it in. With `HOMEACE_URL` set, the backend asks for a login **with
Home Assistant**: HA's own login page, HA's users, only admins. Planned as part of the Docker
installation (internal pool #25, packages 1–7); this page covers what is built.

**Status: backend (package 2) and page (package 3).** Image, compose template, guide and the lab with a
real proxy follow (packages 4–7). The app inside HA, the demo and local development are not touched:
there is no `HOMEACE_URL`, or the Supervisor token / demo turns it off; the page then gets a 404 from
`GET /api/auth/session` and changes nothing.

## Chain

```text
browser ──GET /api/auth/login──► AuthController.login
   LoginStates.create: state (random, 10 min, once) + browserKey in cookie homeace_login (HttpOnly, lax)
   ──302──► HA_PUBLIC_URL/auth/authorize?client_id=HOMEACE_URL&redirect_uri=HOMEACE_URL/api/auth/callback&state=…
HA's login page (password, 2FA: all HA's) ──302──► GET /api/auth/callback?code&state
   LoginStates.consume(state, cookie) ── no? → HOMEACE_URL?login=expired (code never sent to HA)
   HttpHaLoginRepository.exchangeCode (HA_URL/auth/token) ─► currentUser (WS auth/current_user)
   no admin → revoke at HA, HOMEACE_URL?login=not-admin
   SessionStore.create: new id (cookie homeace_session, HttpOnly, strict) + key ─► 302 HOMEACE_URL
page ──GET /api/auth/session (cookie)──► { userId, userName, key }   (no-store)
page ──every /api request: cookie + header x-homeace-session──► createSessionGuard
   AuthService.findSession: both halves, idle < 7 days, recheck at HA every 5 min
   ok → x-remote-user-id / -display-name set from the session (outside values removed first)
   no → 401 AUTH_REQUIRED · HA cannot be asked during a due recheck → 503 AUTH_HA_UNREACHABLE
```

## The page (package 3)

```text
main.ts ── authStore.init() before the app mounts
   takeReasonFromAddress: ?login=<code> read once and removed (allow-list, utils/auth/loginReason.ts)
   checkSession (services/session.ts): GET api/auth/session, cookie only, 10 s at most
     404 / other / no answer → mode "app": everything as inside HA
     401 → mode "login": LoginPage (reason from the address, else "expired" if this browser was logged in)
     200 → mode "session": key half kept in memory only, user name for Settings → Über
App.vue ── LoginPage or the studio; preferences and the message catalog load only with a session
apiFetch ── header x-homeace-session on every request (only with a key), every answer to authWatch
useLiveUpdates ── in the container useLiveStream (fetch + stream, the header goes along) instead of EventSource
authWatch ── AUTH_REQUIRED → "Abgemeldet · Neu anmelden" · AUTH_HA_UNREACHABLE → "Wartet auf Home Assistant"
             · any ordinary answer → back to fine (top bar, AppTopBar)
"Neu anmelden" ── window.open(api/auth/login) → HA → back to HOMEACE_URL in that window: it finds itself
   marked on its opener, says "loggedIn" on the BroadcastChannel "homeace.auth" and closes; the
   working window fetches the new key (the cookie is new) and goes on, drafts untouched
Abmelden (Settings → Über) ── "Ungespeicherte Änderungen" first (useUnsavedWork) → POST api/auth/logout
   → forget the key, "loggedOut" to the other tabs → fresh page HOMEACE_URL?login=logged-out
```

- **The key never lands in the browser's storage.** A reload asks `GET /api/auth/session` again;
  only "this browser was logged in" is kept (`homeace.wasLoggedIn`, for the line "abgelaufen").
- **Answers are read, not trusted:** the session view becomes a fresh object, the key must look like
  the backend's (base64url, 16–128 characters), anything else counts as logged out. The reason on the
  address comes from a fixed list; anything else shows no line.
- **Logging out loads a fresh page**, so nothing of the user stays in memory (a shared computer). A
  session already gone counts as logged out; any other failure keeps the page and says so.
- **The login window** is found by a mark the opener sets on itself, not by `window.opener` alone:
  a tab opened from HomeAce for something else never closes itself. If the browser blocks the window,
  a message says so. If the mark is lost (a browser that cuts the opener on the way through HA), the
  window simply stays open as a second HomeAce tab; the working window still hears the channel.
- **Scenes restored on leaving** use a `keepalive` fetch with the header in the container (a beacon
  cannot send one); inside HA it stays `sendBeacon`.

Everything after the guard reads the user from the same headers ingress sets inside HA
(`preferences/ha-user.ts`), so preferences, themes and formulas follow the HA user as in the app.

## Rules

- **Two halves.** Browsers do not keep cookies apart by port: another service on the same host could
  send or plant a cookie. The key half lives only in HomeAce's own page (another page cannot read
  `GET /api/auth/session`), so both are needed for every API request, logout included.
- **Only admins**, as HA's own configuration pages. Rechecked every 5 minutes with HA's refresh token:
  deactivated, admin rights taken, or the login deleted in HA's profile ("Refresh tokens", listed
  there with HomeAce's address, no name) → the session ends and its login at HA is revoked.
- **No backdoor.** When a recheck is due and HA cannot be asked, the answer is 503; the session stays
  and works again once HA answers.
- **No code to HA without a valid state.** A refused code counts at HA as a failed login from
  HomeAce's address; with HA's IP ban on, junk at the callback could otherwise lock HomeAce out. Login
  starts are limited (20 per minute, 50 open).
- **The way back is fixed**: always `HOMEACE_URL`, with `?login=<problem>` at most (`not-admin`,
  `expired`, `failed`, `busy`). No address from outside is followed.
- **Addresses are checked at start** (`auth-config.ts`): `HOMEACE_URL`, `HA_URL`, `HA_PUBLIC_URL` only
  http(s), no user, password, query or fragment; a wrong value stops the start. A path is fine (behind
  a reverse proxy's folder).
- **Sessions in memory only** (50 at most, the one unused longest goes): a restart logs everybody out,
  and HA's refresh token never lands on a disk or in a backup. HA keeps its own login, so it is one
  click. `HA_TOKEN` stays the backend's own token for everything else.
- **Nothing secret in logs or answers**: users appear as the first 8 characters of their ID; HA's
  tokens are never logged or sent to the page.

## Where what lives

| What | File |
| --- | --- |
| Constants: environment names, cookies, header, times, limits, problem codes | `backend/src/auth/auth.constants.ts` |
| Addresses from the environment, strict check, "off inside HA and in the demo" | `backend/src/auth/auth-config.ts` |
| State + browser key, limits | `backend/src/auth/login-states.ts` |
| Sessions, idle expiry, room | `backend/src/auth/session-store.ts` |
| Login, recheck, logout | `backend/src/auth/auth.service.ts` |
| Routes (404 without `HOMEACE_URL`) | `backend/src/auth/auth.controller.ts` |
| Cookies (read without a parser, set) | `backend/src/auth/auth-cookies.ts` |
| HA's side: `/auth/token`, `/auth/revoke`, WS `auth/current_user` | `backend/src/auth/repositories/http-ha-login.repository.ts` |
| Guard in front of `/api` | `backend/src/auth/session-guard.ts`, installed in `main.ts` for `requestGuard() === "login"` |
| Behaviour against a real HA (12 checks) | internal tool `Werkzeuge/anmelde-probe` |
| Page: session check, key half, header | `frontend/src/services/session.ts`, `services/api.ts` |
| Page: what the guard said → top bar | `frontend/src/services/authWatch.ts`, `stores/authStore.ts`, `components/layout/AppTopBar.vue` |
| Page: login page, reasons, address | `components/layout/LoginPage.vue`, `utils/auth/loginReason.ts`, `utils/auth/pageAddress.ts` |
| Page: live stream with the header | `composables/useLiveStream.ts`, `utils/live/sseParser.ts` |
| Page: who is logged in, log out | `components/settings/SettingsAboutTab.vue`, `composables/studio/useUnsavedWork.ts` |

## Pitfalls

- **Requests that cannot carry a header** do not get through in the container: `sendBeacon`,
  `EventSource`, `<img src="api/…">`, a plain link to `api/…`. Everything goes through `apiFetch`,
  `useLiveStream` or `restoreSceneOnLeave`; a new way to the API needs the header too.
- HA checks the `redirect_uri` only at the password step (403 "Invalid redirect URI"), not when the
  login page opens. A `redirect_uri` on another host than the client ID works only if the client ID's
  page names it (`<link rel="redirect_uri">`); HomeAce always uses the same host, so HA never fetches
  anything from it.
- Deleting the refresh token a WebSocket runs on makes HA close that socket without an answer.
