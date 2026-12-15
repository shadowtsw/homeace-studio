# Login with Home Assistant (own container)

HomeAce in its own Docker container, next to an HA without app store (HA Container, HA Core), has no
ingress in front, so nobody logs it in. With `HOMEACE_URL` set, the backend asks for a login **with
Home Assistant**: HA's own login page, HA's users, only admins. Planned as part of the Docker
installation (internal pool #25, packages 1–7); this page covers what is built.

**Status: backend only (package 2).** The page does not log in yet (package 3); without it the API
answers `401 AUTH_REQUIRED` to everything in the container. The app inside HA, the demo and local
development are not touched: there is no `HOMEACE_URL`, or the Supervisor token / demo turns it off.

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

## Pitfalls

- **Requests that cannot carry a header** do not get through in the container: the scene restore on
  closing uses `sendBeacon` (to become `fetch` with `keepalive`, package 3), and live updates use
  `EventSource` (open question for package 3).
- HA checks the `redirect_uri` only at the password step (403 "Invalid redirect URI"), not when the
  login page opens. A `redirect_uri` on another host than the client ID works only if the client ID's
  page names it (`<link rel="redirect_uri">`); HomeAce always uses the same host, so HA never fetches
  anything from it.
- Deleting the refresh token a WebSocket runs on makes HA close that socket without an answer.
