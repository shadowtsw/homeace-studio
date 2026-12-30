# Login with Home Assistant (own container)

HomeAce in its own Docker container, next to an HA without app store (HA Container, HA Core), has no
ingress in front, so nobody logs it in. With `HOMEACE_URL` set, the backend asks for a login **with
Home Assistant**: HA's own login page, HA's users, only admins. Planned as part of the Docker
installation (internal pool #25, packages 1–7); this page covers what is built.

**Status: backend (package 2), page (package 3), the protection around it (package 4), texts and differences
(package 5), image, compose template and guide (package 6), tried behind real proxies, attacked, and used in Firefox
and WebKit (package 7).** The guide for
people is [docker.md](../docker.md): whoever changes an address, a message at the start, the user or the folder in the
image changes it there too (click case 196 runs its template and commands). The app inside HA, the demo and local
development are not touched: there is no `HOMEACE_URL`, or the Supervisor token / demo turns it off; the page then gets a 404 from
`GET /api/auth/session` and changes nothing.

## Chain

```text
page ──POST /api/auth/login (fetch, Origin goes along)──► AuthController.startLogin
   isFromOwnPage: Origin must be HOMEACE_URL's; another page or none → 403, nothing started
   LoginStates.create: state (random, 10 min, once) + browserKey in cookie homeace_login_<hash of state>
     (HttpOnly, lax; one per start, so two tabs logging in at once keep theirs)
   ──{ url }──► the page sends the browser there:
     HA_PUBLIC_URL/auth/authorize?client_id=HOMEACE_URL&redirect_uri=HOMEACE_URL/api/auth/callback&state=…
browser ──GET /api/auth/login (a link, a bookmark, another page's image)──► home, nothing started
HA's login page (password, 2FA: all HA's) ──302──► GET /api/auth/callback?code&state
   LoginStates.consume(state, its own cookie, read and cleared) ── no? → HOMEACE_URL?login=expired
     (code never sent to HA)
   HttpHaLoginRepository.exchangeCode (HA_URL/auth/token) ─► currentUser (WS auth/current_user)
   no admin → revoke at HA, HOMEACE_URL?login=not-admin
   SessionStore.create: new id (cookie homeace_session_<hash of HOMEACE_URL>, HttpOnly, strict) + key
   LoginCodes.create: one-time code (random, 60 s, only with this session's cookie)
     ─► 302 HOMEACE_URL#login-code=<code>   (behind the "#": no server or proxy log sees it)
   the session this browser's cookie still named ends (here and at HA)
page ──POST /api/auth/session { code } (cookie, own Origin)──► { userId, userName, key }   (no-store)
   the only way the key leaves the backend, once per login; used, late, other cookie → 401
page ──GET /api/auth/session (cookie + key)──► { userId, userName }   (no-store, never the key)
   no session → 401 AUTH_REQUIRED · it lives but no key came → 401 AUTH_KEY_MISSING
page ──every /api request: cookie + header x-homeace-session──► createSessionGuard
   path read as Express routes (api-path.ts): any spelling of /api needs a session, only the four
     login routes are open
   AuthService.findSession: both halves, login less than 7 days ago, recheck at HA every 5 min
   ok → x-remote-user-id / -display-name set from the session (outside values removed first)
   no → 401 AUTH_REQUIRED · HA cannot be asked during a due recheck → 503 AUTH_HA_UNREACHABLE
   /api/events: watchStream ties the open stream to its session; it closes when the session ends
     (logout, recheck, 7 days over, room made, replaced) and when its own check fails, which comes when
     the session's recheck is due (5 min after the last one, whoever asked)
7 days after the login ── SessionExpiry (one timer): the session ends, its login at HA too
```

## The page (package 3)

```text
router/index.ts ── keepLoginCode (utils/auth/loginCode.ts): #login-code=… off the address at once,
   before the hash history reads it as a route
main.ts ── authStore.init() before the app mounts
   takeReasonFromAddress: ?login=<code> read once and removed (allow-list, utils/auth/loginReason.ts)
   startSession (services/session.ts), 10 s at most per request
     with a code: POST api/auth/session → key half into memory and the browser's storage, then
       "loggedIn" to the other tabs; refused → on as without a code (a kept key stays)
     else: GET api/auth/session with the kept key
     404 / other / no answer → mode "app": everything as inside HA
     401 → mode "login": LoginPage; reason from the address, else code refused → "stale",
       AUTH_KEY_MISSING → "notKept", this browser was logged in → "expired"
     200 → mode "session": user name for Settings → Über
App.vue ── LoginPage (in the shell EntryPage) or the studio; preferences and the message catalog load only with a session
apiFetch ── header x-homeace-session on every request (only with a key), every answer to authWatch
useLiveUpdates ── in the container useLiveStream (fetch + stream, the header goes along) instead of EventSource
authWatch ── AUTH_REQUIRED → "Abgemeldet · Neu anmelden" · AUTH_HA_UNREACHABLE → "Wartet auf Home Assistant"
             · any ordinary answer → back to fine (top bar, AppTopBar)
             · HA_TOKEN_REFUSED → "Keine Verbindung" and a strip that names HA_TOKEN (TopStrips), until HomeAce
               restarts (which ends the login): an ordinary answer does not end it
"Mit Home Assistant anmelden" ── startLogin (POST api/auth/login) → location to the answer's url
   403 → the page stays and says why ("refused"); in the login window HomeAce's page with ?login=refused
"Neu anmelden" ── window.open(about:blank) during the click, then startLogin → that window to the url
   → HA → back to HOMEACE_URL in that window: it exchanges its code, stores the key, says "loggedIn"
   (services/authTabs.ts, BroadcastChannel "homeace.auth"), finds itself marked on its opener and
   closes; the working window takes the new key from the storage and goes on, drafts untouched
"loggedIn" from another tab, or the storage event of its new key (whichever is first)
   ── GET api/auth/session with the new key: whose is it?
   same user → on with the new key, also in a tab that had noticed no end; the list reads again
   other user → first a running scene trial goes back (services/sceneTrial.ts): POST
     api/scenes/:id/restore with the new key, nothing else, 3 s at most
   other user, nothing unsaved → fresh page HOMEACE_URL?login=switched → toast "Angemeldet als Anna."
   other user, something unsaved → state "otherUser": strip in TopStrips, no other request with the new key
   on the login page → reload, which starts with the kept key
Abmelden (Settings → Über) ── askTabsForUnsavedWork: "askUnsaved" to the other tabs; each with unsaved
     work answers "hasUnsaved" with its user, all get 0.5 s
   → "Ungespeicherte Änderungen" when this tab (useUnsavedWork) or another one has such work;
     confirmed, neither Escape nor a click beside closes it: it would look like a way back
   → POST api/auth/logout: the backend first puts back the scene trials of this login, whichever tab
     they run in, 3 s at most (backend/src/scenes/trials/), then ends the login → { areScenesBack }
   → key out of memory and storage, "loggedOut" with areScenesBack to the other tabs
   → every tab: fresh page HOMEACE_URL?login=logged-out, or logged-out-scene when a trial did not go back
   The page closes in between (services/logoutOnLeave.ts, "pagehide"): POST api/auth/logout with
     `keepalive`, key gone, "loggedOut"; the page is hidden
```

- **The key lands in the browser's storage** (`homeace.sessionKey`, `services/sessionKey.ts`; owner
  27.12.2026), so a reload, a second tab and a restarted browser stay logged in without the backend
  ever giving the key to a cookie alone. The storage is kept apart by port, unlike the cookie, and
  the key is worth nothing without the cookie. Logging out deletes it. Two HomeAce under one address
  in different folders keep their own (`utils/auth/ownFolder.ts`). What could read it is a script in
  HomeAce's own page, which the CSP keeps out and which could use the login anyway.
- **A browser that keeps nothing** (storage blocked, full, cleared): the login lasts as long as the
  page; after a reload the login page says "Dein Browser hat die Anmeldung nicht behalten. Bitte
  melde dich neu an." The key then travels to the other tabs in the message "loggedIn" itself (same
  address only), so "Neu anmelden" works there too.
- **Answers are read, not trusted:** the user becomes a fresh object, a key (from the answer, the
  storage or another tab) must look like the backend's (base64url, 16–128 characters), anything else
  counts as logged out. The reason on the address comes from a fixed list; anything else shows no
  line. A code of another form comes off the address and is forgotten.
- **A refused login start names its reason** (owner 27.12.2026; Session 266 N1). Before, the page only
  loaded again. The backend refuses a start from another origin than HOMEACE_URL's: typically
  `HOMEACE_URL=http://nas` opened as `https://nas` (`own-address-guard.ts`), or a proxy that drops
  `Origin` (`own-page.ts`). The check stays as strict and the log names it as before; the page says the
  address must match HOMEACE_URL, http or https too. The login window shows its reason even while
  another login lives in this browser, instead of closing without a word.
- **No tab goes on as another user without a word** (owner 27.12.2026; Session 263 D9). A tab belongs to
  the user it started with (`userId` in `authStore`) and takes a new key only after the backend said
  whose it is. With unsaved work it stays and says "Jetzt ist Anna angemeldet. Die ungespeicherten
  Änderungen hier sind noch von Tim." with "Neu anmelden" (the first user logs in again and saves) and
  "Verwerfen und neu laden". Until then it asks nothing in Anna's name, but for the one way back of a
  scene trial (next point): it keeps the old key, which no longer fits the cookie, and the live
  stream stays closed. A tab that slept through the message finds
  the new key in the storage at its next refused request. Answers to requests sent with an older key do
  not count (`sentKey` in `authWatch.ts`), else a late 401 would log the fresh login out.
- **A scene trial goes back before the login ends** (owner 27.12.2026; Session 269 F1). "Vorschau" and
  "Ausprobieren" switch real devices, and the page that switched them can no longer put them back once
  its login is gone: the lamp stayed on. So **the backend does it itself** on a logout
  (`SceneTrialsService.endLogin`): the session guard notes on each request whose login it came with
  (`auth/request-login.ts`), a trial remembers it, and the logout ends all trials of that login. No tab
  has to be open or awake for that. "Abbrechen" in the question before leaves trials running.
  - Only this login's trials, plus those of an earlier login of the same user that is over by now ("Neu
    anmelden" while a scene was shown). Another person in another browser keeps theirs, also under the
    same HA user while that login lives.
  - Nobody waits longer than 3 s (`END_LOGIN_MS`): when HA does not answer, the login ends all the same
    and the devices stay as tried. Nothing is sent after that, also when HA is back: nobody would expect
    the lamp to change some time later. Every tab then says so instead of "Du bist abgemeldet.", as a
    warning, without the name of the scene and without a reason (`loggedOutScene`, owner 27. and 29.12.2026), whichever tab
    the trial ran in. Only a page that closed while logging out cannot know it; the other tabs then say
    just "Du bist abgemeldet.", and the log has a line.
  - A phone closes a tab without a word, so a trial may be long over. A device it sent to more than 10
    minutes ago (`RECENT_MS`) that was changed since stays as it is.
  - After a restart of HomeAce there is nothing to put back: the kept states and the logins were only in
    its memory.
- **Another user's login takes over a tab with a trial:** the old login may be gone already, so the tab
  itself sends one kind of request with the new key and no other: `restore` of the scene on trial
  (`services/sceneTrial.ts`, 3 s at most, `PUT_BACK_MS`). That is safe to do in Anna's name: it carries
  no values, the backend only brings back what it kept itself, and it calls HA with `HA_TOKEN` for
  everybody, so nothing in HA is noted under her name. **Never send anything else that way.** When it does
  not work, the tab keeps the trial.
- **Logging out loads a fresh page, in every tab** (owner 27.12.2026), so nothing of the user stays in
  memory (a shared computer). Unsaved work in any tab is asked about before, once, in the tab where
  "Abmelden" was clicked; "Abbrechen" keeps every tab logged in. When the work in another tab is another
  user's (that tab shows the strip "Jetzt ist Anna angemeldet"), the question names them: "… Änderungen
  von Tim …" (owner 27.12.2026; a tab says whose page it is, and the name is only ever shown as text). A session already gone counts as
  logged out; any other failure keeps the pages and says so.
- **Closing the tab right after "Abmelden" logs out too** (Session 271 G1). Logging out takes at least a
  second (the other tabs are asked, a scene trial goes back); a page closed in that time sent nothing and
  the browser stayed logged in. Now it says so with one last `keepalive` request.
  It counts from the click on, but never against unsaved work: while the question stands open, or once this
  or another tab has named such work, closing the tab changes nothing and the login lives. Nobody hears
  whether the last request worked; the key is gone from this browser all the same. If the browser brings the
  page back from its memory ("Zurück"), it is blank and loads the login page.
- **What counts as unsaved work** (`useUnsavedWork`): entries with the yellow dot, blueprint work, a
  changed theme draft, and an edited card under "Eigenschaften". Not a dialog with something typed in
  it ("Neue Automation", an import), nor a scene trial. "In HA bearbeiten" in HA's app asks about the same.
- **The question counts for the moment of the click** (known, Session 269 F4): work somebody begins in
  another tab while the dialog stands open is not asked about again and is lost with "Trotzdem
  abmelden".
- **A sleeping tab does not answer** (known, owner 27.12.2026): a tab the browser has frozen says
  nothing within the half second, so its unsaved work is not asked about, and when it wakes it reads
  "loggedOut", loads the fresh page and the work is gone. Without a login it could not have been saved
  either; waiting longer would only make every logout slower.
- **The login window** is found by a mark the opener sets on itself, not by `window.opener` alone:
  a tab opened from HomeAce for something else never closes itself. If the browser blocks the window,
  a message says so. If the mark is lost (a browser that cuts the opener on the way through HA), the
  window simply stays open as a second HomeAce tab; the working window still hears the channel.
- **Scenes restored on leaving** use a `keepalive` fetch with the header in the container (a beacon
  cannot send one); inside HA it stays `sendBeacon`.

Everything after the guard reads the user from the same headers ingress sets inside HA
(`preferences/ha-user.ts`), so preferences, themes and formulas follow the HA user as in the app.

## Protection around it (package 4)

Decided 01.12. (protections a–i) and 15.12. (warning for http). Every refusal says why in the log.

```text
start (main.ts)
   checkOpenWithoutLogin: no login and listening beyond this computer → no start (a)
     way out in the log: HOMEACE_URL (with HA_URL). HOMEACE_NO_LOGIN_UNSAFE=true with the port on 127.0.0.1
     (compose "ha", lab) starts it too, but only docs/setup.md says so, the log does not
     with it: a warning in the log and a strip at the top of the page (REQUEST_GUARD, NO_LOGIN_UNSAFE)
   plainHttpWarning: HOMEACE_URL over http outside the home network → warning (i)
   readHaToken: HA_TOKEN or HA_TOKEN_FILE (a Docker secret), not both, the file holds only the token (g)
   checkDataFolder: /config and what HomeAce keeps in it can be written → else no start, with the way out
   checkDataFormat: overlay.json has a higher format number than this version → no start, with the way out
   notMountedWarning: no volume on /config → warning, the data would go with the next update
every request (login mode, in this order)
   createOwnAddressGuard: Host must be HOMEACE_URL's (d) · a change must come from its own page (c)
     → 403 text/plain, one log line per refused value (20 at most)
   securityHeaders: CSP, no frame around HomeAce, nosniff, referrer same-origin (e)
   createSessionGuard: both halves (package 2)
towards HA (outside HA only)
   HaTokenGate: HA refused HA_TOKEN (WS auth_invalid or REST 401) → HomeAce asks HA nothing more on its own
     until it restarts, answers 503 HA_TOKEN_REFUSED, one log line with the way out (check the token, then restart)
   HaBanNotice: HA has banned this address → 503 as when HA is away, a log line with ip_bans.yaml
```

- **The data folder** (`backend/src/overlay/data-folder-check.ts`, only in the container). The template runs
  HomeAce as user 1000 without root. A new volume takes the owner of the image's empty `/config`, which the
  Dockerfile gives to 1000:1000. Files brought over from the app belong to root; every save would then
  answer 500, so the start stops and names the folder and `chown -R`. What HomeAce makes there counts
  (the overlay file, `versions/`, `blueprint-versions/`, `dryrun-check/` with everything in them: `versions/` can
  belong to somebody else while `/config` does not); anything else, such as `lost+found` on a disk of its own, does
  not. A new folder next to the overlay file goes into `OWN_FOLDERS` there. Inside HA nothing of this runs: the Supervisor
  mounts its folder over `/config` and the app is root there.
- **Data of a newer version** (`backend/src/overlay/data-format-check.ts`, 0.18, Fund 165). Going back to an older
  image is one line in `compose.yaml`, and it brings no data back: the older version would read the newer
  `overlay.json` as its own and write it back in the old form. So a format number above `OVERLAY_VERSION` ends the
  start; the file stays as it is. Inside HA, where a restored backup brings app and data together, it is one warning
  in the log. No number, or a file that cannot be read: as before. **Raise `OVERLAY_VERSION` when an older version
  would misread the new form of a field**; a new field with a default needs no new number. `versions/` and
  `blueprint-versions/` carry no format number of their own.
- **A start that ends** says why in one line marked `ERROR`, so `docker compose logs homeace | grep -E "ERROR|WARN"`
  shows it (the guide names this command). Throw `StartProblem` (`backend/src/common/start-problem.ts`) for what the
  person can put right; any other error keeps its stack trace.
- **Ways out when a setting locks out.** A wrong `HOMEACE_URL` or a proxy that changes the Host header:
  the browser shows "does not answer under this address", the log names the name asked and the one
  set; fix `HOMEACE_URL` (or let the proxy pass the Host header on) and restart. A wrong token: the
  log and the page say so; check the token, then restart HomeAce.
- **A refused token is not tried again** (`ha/ha-token-gate.ts`): HA counts each refusal and never forgets it by itself,
  and waiting hardly ever helps: HA loads its users before it answers anybody, so a restart of HA refuses no valid token
  (read in HA's code, and three restarts on 2026-12-29, HA 2026.12.2). The one known exception is a clock of HA that is
  behind the day the token was made; it costs a restart of HomeAce, the safe side. So a refusal stops the
  WebSocket, REST, the recheck of the sessions and the login that clears the count. Until HA has taken the token once,
  REST requests go one after the other. HomeAce's page still opens and says what is wrong: the strip "Home Assistant
  lehnt den Schlüssel HA_TOKEN ab. Prüfe ihn und starte HomeAce neu." stands in the place of "Home Assistant ist gerade
  nicht erreichbar.", without "Erneut versuchen" (`authStore.sessionState` "tokenRefused"). A page nobody clicks in
  hears it over the live stream (`HaTokenGate.onRefused` → `LiveService`, "something changed") and asks
  again; otherwise it would say "Live" until the next check of the session, up to five minutes. The text is the frontend's
  own: five minutes after the last check of the session the message catalog is refused like everything else. Without a
  login (`HOMEACE_NO_LOGIN_UNSAFE`, local development) a fresh page shows the general strip, an open one stays as
  it is.
  After the restart it asks for, the page is logged out: "Abgemeldet" stands alone, the load error stays out.
- **The CSP** allows scripts and workers only from HomeAce itself (no inline script, no eval; vue-i18n
  compiles without eval), inline styles (Vue `style` attributes, the code editor's style elements),
  and `connect-src https: http:` because a blueprint link is fetched by the browser itself, without
  cookies. A new way to load code (a CDN, an inline script) is blocked in the container: add it here
  or, better, bundle it.
- **The app inside HA keeps none of this**: it is shown in HA's frame (`frame-ancestors` would break it)
  and the Supervisor's token is never wrong for long; the gate is off there.
- **HOMEACE_NO_LOGIN_UNSAFE is a promise of the person running it** (named so on 26.12.2026, owner;
  it was `HOMEACE_LOCAL_ONLY` before, never published, and the old name is not taken): inside a
  container HomeAce listens on every address and cannot see how Docker publishes the port. With the
  flag the "local" guard applies (localhost and IP addresses only, changes only from the own page), but
  an IP from the home network would get in if the port were published as `8099:8099`; the start log
  says so, and every page shows a strip at the top: "Ohne Anmeldung gestartet: nur für Tests auf diesem
  Rechner." (`surroundings.noLoginUnsafe` from `GET /api/preferences`, only yes or no; `TopStrips.vue`, the row of the
  load error under the top bar, in the warning colour). For tests only, in no public text.

## Behind a proxy (package 7)

Measured on 2026-12-29 (HA 2026.12.2) with the third way of the guide: Nginx Proxy Manager 2.17.1 (set up in its own
page), Caddy 2.11.9, Traefik 3.8.3 and nginx 1.30.9. Login, reload, second tab, "Live" also after five minutes of
silence, save, logout, restarts of HomeAce and of the proxy all work; click case 198 keeps Caddy.

- **What a proxy has to do:** pass `Host` as the browser sent it, pass `Origin`, not hold `/api/events` back.
  HomeAce reads no `X-Forwarded-*` header; https comes from `HOMEACE_URL` alone (`isSecure`: cookie `Secure`).
- **nginx without `proxy_set_header Host $http_host`** sends the name of its upstream: 403 with one line of text in
  the browser, and the log names both addresses (`own-address-guard.ts`).
- **In a folder below HA's address** (`https://ha.example.org/homeace/`) it works when the proxy strips the folder: the
  page uses relative addresses only (Vite `base: "./"`), the cookie has the folder as its path. HA's service worker
  is in charge of the whole host and keeps HomeAce's page and assets, too. It asks the network first for pages, so
  an update shows at once, and it keeps no answer of `/homeace/api/`. Never use an absolute path (`/api/…`) in the
  page. The folder shares HA's origin, so a script in HA's pages (a custom card) can read the key half and use the
  login; the guide says so and prefers a name of its own.

## Rules

- **Two HomeAce on one host** (one for tests, one for real, other ports) stay logged in side by side: the
  session cookie's name ends with a hash of `HOMEACE_URL` (`sessionCookieName` in `auth-cookies.ts`, D17),
  so neither overwrites the other's. It covers port, http next to https and a folder below the host. The
  name protects nothing, the two halves do. A changed `HOMEACE_URL` means logging in again.
- **Two halves.** Browsers do not keep cookies apart by port: another service on the same host gets
  HomeAce's cookie sent along and could plant one. The key half lives only in HomeAce's own page and
  storage, so both are needed for every API request, logout included.
- **The cookie alone never gets the key** (owner 27.12.2026; Session 263 G1). Until then
  `GET /api/auth/session` answered it to the cookie: a service on another port that received the
  cookie only had to ask, without a browser, and had both halves. Now the key leaves once per login,
  for the one-time code on HomeAce's own address and the cookie of the same session. Never add
  another way that gives it out.
- **Only admins**, as HA's own configuration pages. Rechecked every 5 minutes with HA's refresh token:
  deactivated, admin rights taken, or the login deleted in HA's profile ("Refresh tokens", listed
  there with HomeAce's address, no name) → the session ends and its login at HA is revoked.
- **No backdoor.** When a recheck is due and HA cannot be asked, the answer is 503; the session stays
  and works again once HA answers.
- **Guards read the path as Express routes** (`auth/api-path.ts`, Session 260 F1). Express matches
  routes without regard to case and with one trailing slash or none: `/API/entries` reaches the handler
  of `/api/entries`. "Needs a session" therefore takes any spelling that might reach the API (upper
  case, doubled slashes, backslashes, `;` parameters, escapes), "open" only the exact login routes the
  router sends there (`AUTH_PATH`). Never compare `request.path` with `startsWith` in a guard.
- **An open live stream ends with its session.** It is checked once when it opens; `watchStream`
  closes it when the session ends and checks on its own whenever the session's recheck at HA is due
  (5 minutes after the last one, whoever asked; Session 263 G3). So the states stop at most 5 minutes
  after the last check once the admin right is gone, and HA is asked no more often than before. The
  page opens it again and hears 401 or 503.
- **A session ends 7 days after the login, however much it is used** (owner 27.12.2026). Using HomeAce
  every day does not make it longer, and nothing has to tell use from quiet reloads any more. The end
  comes on its own, also when no browser asks: one timer (`session-expiry.ts`) ends the session, its
  streams and its login at HA. No timer of the login waits longer than it ever has to
  (`timer-wait.ts`): set back by weeks, the clock would else ask for a wait `setTimeout` cannot do,
  and Node would fire without a pause (Session 269 F5). Ending while somebody works shows "Abgemeldet · Neu anmelden" on top,
  the work stays. `lastUsedAt` only decides which of 50 sessions makes room.
- **A refused login code never gets HomeAce banned at HA** (Session 307, `auth/code-exchange.ts`). HA counts every
  refused code and every refused refresh as a failed login of HomeAce's address; with `login_attempts_threshold` set
  it bans the address for good, and forgets the count only at the next login that works. So no code goes to HA
  without a valid state, codes go one at a time, and after a refused one HomeAce logs in once with `HA_TOKEN`
  (`clearFailedLogins`), which clears the count; also after a session HA has ended. HA's count is
  one per address, whoever sits behind it, so that login stays rare on purpose: only a few codes may be refused in a
  while (`refused-codes.ts`), then new logins get "busy"; who is logged in works on.
- **HA's ban of this address is not "no admin any more"** (`ha/ha-ban-notice.ts`). HA then answers everything with the
  bare text `403: Forbidden`; a refused user gets JSON. The ban counts as "HA cannot be asked" (503, the session
  stays), and the log names `ip_bans.yaml`, also when the WebSocket or REST meets it, e.g. at start.
- **Login starts are limited** (`AUTH_LIMITS`). Only HomeAce's own page starts one: a POST whose
  `Origin` is HOMEACE_URL's (Session 263 G2), so another site's `<img>` or form cannot use the limit
  up and keep everybody at "busy". Browsers send `Origin` with every POST, over http too;
  `Sec-Fetch-Site` they send only to https and localhost, so it could not tell under `http://nas:8099`
  or a LAN IP. A start without `Origin` is refused (only a script lacks it; the log says so once, in
  case a reverse proxy drops the header). A GET of `/api/auth/login` only goes home. The
  limits are shared by everybody who can open the address; the guide advises to open the name only at home or over a VPN.
- **A new login ends the browser's earlier session** (the one its cookie still named), here and at
  HA, so "Neu anmelden" does not pile up logins in HA's profile. A cookie of no session here (another
  HomeAce on the same host) is ignored. This only works when HA and HomeAce are on the same site
  (e.g. both under `nas.lan`, or `ha.example.org` and `homeace.example.org`): from HA on another
  site (`ha.example.org` → `nas.lan`) the way back is a foreign navigation, the strict session cookie
  stays home, and the earlier session lives on until its 7 days are over (Session 263 G5). Same site
  means the same scheme too (both http or both https).
- **Refused attempts have a line in the log** (Session 307): the brake on login starts, a way back from HA that is
  late, used up or made up (`AuthService.refuseReturn`), a code HA refuses and the wait after several
  (`code-exchange.ts`), and a missing or wrong token at the AI port
  (`mcp-http.server.ts`). Anybody can cause them in a loop, so each kind is named at most once an hour
  (`common/utils/rare-warning.ts`). A plain 401 without a login has no line on purpose: every page left open
  over a restart causes it.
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
| Codes to HA one at a time, few refused ones | `backend/src/auth/code-exchange.ts`, `refused-codes.ts` |
| HA has banned this address | `backend/src/ha/ha-ban-notice.ts`, shared by the login, `ha-connection.service.ts` and `ha-rest.service.ts` |
| Sessions, their end after 7 days, room | `backend/src/auth/session-store.ts`, the timer `session-expiry.ts` (how long it waits: `timer-wait.ts`) |
| Login, recheck, logout | `backend/src/auth/auth.service.ts` |
| Routes (404 without `HOMEACE_URL`) | `backend/src/auth/auth.controller.ts` |
| Cookies (read without a parser, set) | `backend/src/auth/auth-cookies.ts` |
| HA's side: `/auth/token`, `/auth/revoke`, WS `auth/current_user` | `backend/src/auth/repositories/ha-login.repository.ts`, interface `login.repository.ts` |
| Guard in front of `/api` | `backend/src/auth/session-guard.ts`, installed in `main.ts` for `requestGuard() === "login"` |
| How guards read the path | `backend/src/auth/api-path.ts` |
| Live stream tied to its session | `backend/src/auth/stream-watch.ts`, `session-ends.ts`; `stream-tie.ts` is shared with "administrators only" inside HA |
| One-time codes for the key half | `backend/src/auth/login-codes.ts` |
| Login start and code exchange only from the own page (POST with own Origin) | `backend/src/auth/own-page.ts` |
| Lines about refused attempts, once an hour | `backend/src/common/utils/rare-warning.ts` |
| Own host name and origin (c, d) | `backend/src/auth/own-address-guard.ts` |
| CSP and other browser rules (e) | `backend/src/auth/security-headers.ts` |
| Warning for http outside the home network (i) | `backend/src/auth/plain-http-warning.ts` |
| No start open to the network without a login (a), `HOMEACE_NO_LOGIN_UNSAFE` | `backend/src/ha/open-without-login.ts`, worked out once in `backend/src/auth/request-guard.providers.ts` |
| Strip "Ohne Anmeldung gestartet" | `frontend/src/components/layout/TopStrips.vue` in `views/StudioView.vue`, flag `stores/surroundingsStore.ts` |
| Token from a file (g) | `backend/src/ha/ha-token-file.ts` |
| Data folder writable, volume mounted | `backend/src/overlay/data-folder-check.ts`, called by `main.ts`; the folder's owner: `homeace-studio/Dockerfile` |
| Data written by a newer version | `backend/src/overlay/data-format-check.ts`, called by `main.ts` |
| Leave HA alone after a refused token | `backend/src/ha/ha-token-gate.ts`, shared by `ha-connection.service.ts` and `ha-rest.service.ts` (`ha.module.ts`) |
| Behaviour against a real HA (12 checks) | internal tool `Werkzeuge/anmelde-probe` |
| Page: session check, code exchange, login start | `frontend/src/services/session.ts` |
| Page: key half in memory and storage, header | `services/sessionKey.ts`, sent by `services/api.ts` |
| Page: one-time code off the address | `utils/auth/loginCode.ts`, called by `router/index.ts` |
| Page: what the tabs tell each other | `services/authTabs.ts`, the messages and how they are read `services/tabMessages.ts` |
| A logout puts scene trials back | `backend/src/scenes/trials/scene-trials.service.ts` (`endLogin`), called by `auth.controller.ts`; whose login a request came with: `backend/src/auth/request-login.ts` |
| Page: a scene trial goes back when another user logs in | `services/sceneTrial.ts`, told how by `composables/scenes/useScenePreview.ts` (`putBack`) |
| Page: what the guard said → top bar | `frontend/src/services/authWatch.ts`, `stores/authStore.ts`, `components/layout/AppTopBar.vue` |
| Page: login page, reasons, address | `components/layout/LoginPage.vue`, `utils/auth/loginReason.ts`, `services/startReason.ts`, `utils/auth/pageAddress.ts` |
| Page: window "Neu anmelden" | `services/relogin.ts`, `utils/auth/loginWindow.ts`, the button's action `composables/useRelogin.ts` |
| Page: another user logged in | `takeNewSession` in `stores/authStore.ts`, strip `components/layout/TopStrips.vue`, toast `App.vue` |
| Page: live stream with the header | `composables/useLiveStream.ts`, `utils/live/sseParser.ts` |
| Page: who is logged in, log out | `components/settings/SettingsLoginAccount.vue`, the way out `services/logout.ts` (the page closes meanwhile: `services/logoutOnLeave.ts`), `composables/studio/useUnsavedWork.ts`, handed to the other tabs by `useStudioWindowEvents.ts` |

## What is different in the container

Everything below hangs on one answer, `container` of `stores/surroundingsStore.ts`
([architecture.md](../architecture.md#where-homeace-runs)). The app inside HA and both demos never see it.

- **"In HA bearbeiten" / "In HA ansehen"** opens HA's page under `HA_PUBLIC_URL` in a new tab
  (`composables/useHaPageLink.ts`, `noopener`). HomeAce stays open, so nothing asks about unsaved work.
  The path is checked as everywhere (`isHaPage`), the address comes from the server only.
- **No icon packs**: `/api/icon-packs/resources` is not even asked, no script of HA's page runs next to
  the login. The icon search, the icon field and the fallback icon's tooltip say so
  ([icons.md](icons.md#icon-packs)).
- **Backups:** HA's backups do not cover the container. The storage line of the tab "Versionen" and "Gut
  zu wissen" (`whereStored`, `versions`; `composables/texts/useBackupTexts.ts`) name the folder to back
  up instead, `container.dataFolder`. A new text about HA's backups needs its container form too.
- **HA too old:** HA does not install the app below `homeassistant` in `config.yaml`; nobody checks that
  for a container. The backend does (`backend/src/surroundings/ha-version.service.ts`, `MIN_HA_VERSION`,
  a test keeps both the same): at start and each time HA is back, one warning in the log, and the strip
  "Home Assistant … ist zu alt für HomeAce Studio" (`TopStrips.vue`). It locks nothing. A page that is
  already open learns it with the next load.
- **AI access:** the first step is about Docker ("Port in Docker freigeben") and carries no tick, as
  HomeAce cannot see from inside whether the port is published. The address in the snippet takes the
  container's port, hence "mit derselben Nummer". The note above says who it applies to without the word
  add-on (`SettingsAiTab.vue`, `McpSettingsPanel.vue`).
- **Opened while HA is away:** `GET /api/preferences` is refused like everything (503), so the page
  knows it is a container (`authStore.mode`) but not its facts (`surroundings.isContainerUnread`). Until
  then the sentences about backups are left out and "In HA bearbeiten" is missing. Once the login is
  "ok" again, `App.vue` asks once more (`preferencesStore.loadAgain`, also the backend's texts); settings
  changed meanwhile stay and are saved for the user, the others come from the backend.
- **Not there, on purpose:** no update check and no text pointing to HA's update button; new versions
  are announced as for the app ("Was ist neu", the release notes on GitHub).

## Pitfalls

- **Requests that cannot carry a header** do not get through in the container: `sendBeacon`,
  `EventSource`, `<img src="api/…">`, a plain link to `api/…`. Everything goes through `apiFetch`,
  `useLiveStream` or `restoreSceneOnLeave`; a new way to the API needs the header too.
- HA checks the `redirect_uri` only at the password step (403 "Invalid redirect URI"), not when the
  login page opens. A `redirect_uri` on another host than the client ID works only if the client ID's
  page names it (`<link rel="redirect_uri">`); HomeAce always uses the same host, so HA never fetches
  anything from it.
- **`close()` inside a WebSocket's "error" listener** calls that listener again when the socket was
  still connecting (Node does it before `close()` returns). Without a guard this never ends, and an
  exception in a listener ends the whole app: `askOnce` in `ha-login.repository.ts` finishes only once.
- Deleting the refresh token a WebSocket runs on makes HA close that socket without an answer.
