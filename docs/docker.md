# HomeAce Studio in your own Docker container

For a Home Assistant without apps, for example Home Assistant Container. If your Home Assistant has
**Settings → Apps**, install the app instead: it needs none of this.

You log in with your Home Assistant account, and only administrators get in. HomeAce never sees your
password: you type it on Home Assistant's own login page.

- [Set it up](#set-it-up)
- [Who can open it: three ways](#who-can-open-it-three-ways)
- [The three addresses](#the-three-addresses)
- [Update](#update) · [Back up](#back-up) · [Move from the app and back](#move-from-the-app-and-back)
- [AI access](#ai-access) · [What is different from the app](#what-is-different-from-the-app)
- [When something does not work](#when-something-does-not-work)

**You need** Home Assistant 2025.8.0 or newer, an administrator account there, and a 64-bit computer (amd64
or arm64) with Docker and Docker Compose.

## Set it up

**1. Make a folder** for the two files below:

```bash
mkdir homeace
cd homeace
```

**2. Create a token in Home Assistant.** Log in as an administrator, open your profile (your name at the
bottom left) → **Security** → **Long-lived access tokens** → **Create token**. Copy it right away and save
it, and nothing else, in the file `ha_token.txt` in the new folder. Then make sure only HomeAce can read it
(the container runs as user 1000). On Windows with Docker Desktop skip these two lines:

```bash
chmod 600 ha_token.txt
sudo chown 1000:1000 ha_token.txt
```

The token opens your Home Assistant with all your rights. Never post it or put it into the compose file.
You can delete it in the same place at any time, and HomeAce is locked out.

**3. Save this as `compose.yaml`** in the same folder and change the two addresses:

```yaml
services:
  homeace:
    image: ghcr.io/shadowtsw/homeace-studio:latest
    restart: unless-stopped
    environment:
      # Your Home Assistant. Not "localhost": inside the container that is the container itself.
      HA_URL: http://192.168.1.10:8123
      # HomeAce, exactly as you open it in the browser.
      HOMEACE_URL: http://localhost:8099
      HA_TOKEN_FILE: /run/secrets/ha_token
    ports:
      # Only this computer can open it. For your home network see "Who can open it".
      - "127.0.0.1:8099:8099"
      # AI access: only needed for an AI client, see "AI access".
      # - "127.0.0.1:8098:8098"
    volumes:
      - homeace-config:/config
    secrets:
      - ha_token
    # No root, no extra rights, and nothing can be written but /config.
    user: "1000:1000"
    init: true
    read_only: true
    cap_drop:
      - ALL
    security_opt:
      - no-new-privileges:true

secrets:
  ha_token:
    file: ./ha_token.txt

volumes:
  homeace-config:
    name: homeace-config
```

**4. Start it** and open the address from `HOMEACE_URL`:

```bash
docker compose up -d
```

Click **Log in with Home Assistant**. When something is wrong, see
[When something does not work](#when-something-does-not-work).

**Trying a Preview?** The first version for your own container is 0.18.0. A Preview has a name of its own and
always its full version, for example `ghcr.io/shadowtsw/homeace-studio-preview:0.18.0-preview.1`. Make a
[backup](#back-up) first.

## Who can open it: three ways

### 1. Only this computer

This is the template as it stands. `127.0.0.1` in front of the port keeps everyone else out
(Docker 28 or newer; with an older one a device in your network may still reach the login page).

### 2. Your home network

Change two lines. `192.168.1.20` stands for the computer that runs HomeAce, and it should keep that address:

```yaml
      HOMEACE_URL: http://192.168.1.20:8099
```

```yaml
      - "8099:8099"
```

Then run `docker compose up -d` again. From now on HomeAce opens only under this address, also on the computer
itself.

- Plain `http` is not encrypted: someone in your network could read along. With guests or devices you do not
  trust in it, use the third way.
- A firewall such as `ufw` does not block a port that Docker publishes.

### 3. Behind a proxy with https

The proxy answers the browser with https and passes everything on to HomeAce. Example with **Nginx Proxy
Manager**, where Home Assistant is `https://ha.example.org` and HomeAce becomes `https://homeace.example.org`:

1. Put both containers into one Docker network, so HomeAce needs no open port. Here it is called `proxy`, exists
   already and Nginx Proxy Manager is in it (`docker network ls` lists the names; if yours has another one, write
   that one below, both times). In HomeAce's `compose.yaml` remove `ports:` with its lines and add:

   ```yaml
       networks:
         - proxy

   networks:
     proxy:
       external: true
   ```

   (`networks:` with `- proxy` belongs to the service `homeace`, the second part stands at the very left.)

2. Set the addresses:

   ```yaml
         HA_URL: http://192.168.1.10:8123
         HA_PUBLIC_URL: https://ha.example.org
         HOMEACE_URL: https://homeace.example.org
   ```

3. In Nginx Proxy Manager add a proxy host: domain `homeace.example.org`, scheme `http`, forward hostname
   `homeace`, port `8099`. Under **SSL** choose a certificate and switch on **Force SSL**. Leave **Cache Assets**
   off; **Websockets Support**, **Block Common Exploits** and **HTTP/2 Support** may be on or off.
4. Run `docker compose up -d`.

Home Assistant itself also has to trust your proxy, see
[Remote access](https://www.home-assistant.io/docs/configuration/remote/) in its documentation.

If you do not need HomeAce from outside, let `homeace.example.org` open only in your home network or over a VPN. Then
nobody else even sees its login page.

**Other proxies.** Caddy, Traefik and nginx work as well. Three things matter:

- **Address:** HomeAce must hear the name the browser asked for (the `Host` header, with the port if it is not
  443) and the `Origin` header. Traefik and Caddy pass both on by themselves. In your own nginx configuration add
  `proxy_set_header Host $http_host;`.
- **Buffering:** HomeAce keeps one answer open to show changes at once. Traefik and Caddy pass such answers on
  without waiting, and nginx does as long as `proxy_ignore_headers` does not name `X-Accel-Buffering`.
- **Size:** your own nginx refuses everything over 1 MB, for example a very large blueprint. Add
  `client_max_body_size 5m;`.

**A folder instead of a name of its own**, for example `https://ha.example.org/homeace/`, works too. **A name of its own
is the safer way: below Home Assistant's address, scripts in its pages, such as cards from the community, can use your
login to HomeAce too.**

The proxy has to take the folder off again, and `HOMEACE_URL` then is `https://ha.example.org/homeace/`. In a Caddyfile:

```text
ha.example.org {
  redir /homeace /homeace/
  handle_path /homeace/* {
    reverse_proxy homeace:8099
  }
  reverse_proxy 192.168.1.10:8123
}
```

In your own nginx configuration, next to Home Assistant's `location /` (the `/` at the end of `proxy_pass` takes the
folder off):

```text
location /homeace/ {
  proxy_pass http://homeace:8099/;
  proxy_set_header Host $http_host;
  client_max_body_size 5m;
}
```

### Not a way: the port open to the internet

Do not forward port 8099 in your router. HomeAce can change everything in your home, and without https
anyone on the way can read your login. From outside use a VPN (the safest way) or the proxy with https.

## The three addresses

| Setting | Whose address | Example |
| --- | --- | --- |
| `HA_URL` | Home Assistant, as the **container** reaches it | `http://192.168.1.10:8123` |
| `HA_PUBLIC_URL` | Home Assistant, as your **browser** reaches it. Only when it differs from `HA_URL` | `https://ha.example.org` |
| `HOMEACE_URL` | HomeAce, exactly as you open it in the browser | `https://homeace.example.org` |

After a change run `docker compose up -d`. A changed `HOMEACE_URL` means logging in again.

## Update

[Back up](#back-up) first, then:

```bash
docker compose pull
docker compose up -d
```

`latest` always is the newest release. To decide yourself when a bigger step comes, write its number instead:
`:0.18` gets only the fixes of 0.18, and `:0.18.0` stays as it is. Everyone has to log in again after an update
or a restart.

Going back to an older version works only together with the backup from before the update: put the older number into
`compose.yaml`, then [bring the backup back](#back-up). With data of a newer version HomeAce may not start; the log
then says why.

What is new in each version stands in the [release notes](https://github.com/shadowtsw/homeace-studio/releases).

If you use GitHub's command line, you can check that an image really comes from this project:

```bash
gh attestation verify oci://ghcr.io/shadowtsw/homeace-studio:latest --repo shadowtsw/homeace-studio
```

## Back up

Automations, scripts, scenes and helpers are kept in Home Assistant and are part of its backups. What HomeAce
itself keeps is **not**: settings, favorites, notes, folder colors, versions and the trash. All of it is in the
folder `/config` of the container, here the volume `homeace-config`.

Save it to `homeace-config.tgz` in the current folder. A backup with this name from before is replaced, so rename it
first if you want to keep it:

```bash
docker run --rm -v homeace-config:/config:ro -v "$PWD":/backup alpine sh -c "umask 077 && ls /config/overlay.json && tar czf /backup/homeace-config.new -C /config . && mv /backup/homeace-config.new /backup/homeace-config.tgz"
```

It is done when it shows `/config/overlay.json` and no error. If it finds nothing to save, it stops and leaves an
older backup alone. The file belongs to root, and only root can read it: with the AI access switched on, its token
is in it.

Bring it back, from the folder that holds `homeace-config.tgz`. This replaces **everything** HomeAce keeps now with
what is in the backup:

```bash
docker compose stop
docker run --rm -v homeace-config:/config -v "$PWD":/backup:ro alpine sh -c "mkdir /new && tar xzf /backup/homeace-config.tgz -C /new && ls /new/overlay.json && find /config -mindepth 1 -delete && cp -a /new/. /config/"
docker compose up -d
```

The backup is unpacked and looked at first. If the file is missing or damaged, you see an error instead of
`/new/overlay.json`, and everything stays as it was.

## Move from the app and back

Your automations stay where they are, in Home Assistant. Only HomeAce's own folder moves. Personal settings
belong to your Home Assistant user: they are there again as long as it is the same Home Assistant, or one restored
from its backup. The one you move to must be at least as new as the one you come from.

**From the app into the container**

This replaces what HomeAce in the container has kept so far. [Back it up](#back-up) first if you need it. The app keeps
its own folder, nothing is deleted there.

1. In Home Assistant open the app HomeAce Studio, press **Stop** and switch off **Start on boot**.
2. Copy the app's folder to your computer, for example with the Samba app. It lies in `app_configs` (older
   versions: `addon_configs`), and its name ends in `_homeace_studio` (the Preview: `_homeace_studio_preview`). Put
   what is inside into a folder `from-app` next to `compose.yaml`, so that there is a file `from-app/overlay.json`.
3. Fill the volume and start:

   ```bash
   docker compose create
   docker compose stop
   docker run --rm -v homeace-config:/config -v "$PWD/from-app":/from:ro alpine sh -c "ls /from/overlay.json && cp -a /from /new && find /config -mindepth 1 -delete && cp -a /new/. /config/ && chown -R 1000:1000 /config"
   docker compose up -d
   ```

   If you see an error instead of `/from/overlay.json`, the files are not where they should be, and nothing was replaced.

**From the container into the app**

This replaces what the app has kept so far.

1. Install the app, start it once and stop it again.
2. Stop the container and copy its folder out:

   ```bash
   docker compose stop
   mkdir to-app
   docker run --rm -v homeace-config:/config:ro -v "$PWD/to-app":/to alpine sh -c "cp -a /config/. /to/ && ls /to/overlay.json"
   ```

   Go on only when it shows `/to/overlay.json` and no error.

3. Open the app's folder in `app_configs` (older versions: `addon_configs`). Move what is in it to a safe place on your
   computer, put in what is in `to-app`, and start the app.

When HomeAce shows everything again, delete `from-app` or `to-app`.

## AI access

An AI client such as Claude Desktop can read your folders and propose changes, which you review in HomeAce
([what it can do](../homeace-studio/DOCS.md)). It is off until you switch it on under **Settings → AI access**.

It has a port of its own: take the `#` away in front of `- "127.0.0.1:8098:8098"` and run
`docker compose up -d`. Then only this computer reaches it. For an AI on another computer in your home network
write `"8098:8098"`; every device in the network then reaches the port, and the token in HomeAce's settings is what
keeps them out. Never open it to the internet.

**Two HomeAce on one computer** (one for tests, for example) need everything twice: a folder of its own **with
another name**, another name for the volume, and other ports. For the second one, put the name of its volume in place
of `homeace-config` in the commands under [Back up](#back-up) and [Move](#move-from-the-app-and-back) too. The AI
access needs its own number inside the container as well, or HomeAce shows the address of the other one:

```yaml
    environment:
      HOMEACE_URL: http://localhost:8199
      MCP_PORT: "8198"
    ports:
      - "127.0.0.1:8199:8099"
      - "127.0.0.1:8198:8198"
```

## What is different from the app

- You log in, at the latest every 7 days and after each restart. **Settings → About HomeAce** has **Log out**.
- Home Assistant's backups do not contain HomeAce's folder: [back it up](#back-up) yourself.
- **Edit in HA** opens Home Assistant in a new tab.
- Icons from icon packs are not shown. Home Assistant still shows them, and you can type their names.
- Home Assistant does not tell you about updates of HomeAce.
- HomeAce cannot take over the look of your Home Assistant theme.

## When something does not work

HomeAce says in its log what is wrong. This shows only the lines that matter (on Windows leave out
the part from `|` on):

```bash
docker compose logs homeace | grep -E "ERROR|WARN"
```

| What you see | What to do |
| --- | --- |
| `docker compose up`: "bind source path does not exist: …/ha_token.txt" | The file with the token is missing. It belongs next to `compose.yaml`. Docker Desktop only warns and starts: see the row "cannot read". |
| "HA_TOKEN_FILE: … must hold only the token, on one line" | The file is empty or holds more than the token. |
| "HA_TOKEN_FILE: cannot read …" | HomeAce may not read the file: `sudo chown 1000:1000 ha_token.txt`. If `ha_token.txt` is a folder, Docker made it because the file was missing: delete it, create the file and run `docker compose up -d --force-recreate`. |
| "it cannot save in /config (EACCES)" | The files there belong to somebody else. Run once: `docker run --rm -v homeace-config:/config alpine chown -R 1000:1000 /config` |
| "it cannot save in /config (EROFS)" | The lines under `volumes:` are missing, or `:ro` stands behind the volume. |
| "HOMEACE_URL must be a plain http(s) address", or the same with `HA_URL` | Write the address with `http://` or `https://` in front. |
| "Cannot reach Home Assistant at …" | `HA_URL` is wrong, or Home Assistant is not running. `localhost` does not work here: use the address of the computer. HomeAce keeps trying by itself. |
| "Home Assistant has banned HomeAce's address" | After several failed logins Home Assistant bans an address if `login_attempts_threshold` is set there, and never lifts that by itself. Open `ip_bans.yaml` in Home Assistant's configuration folder, delete the address named there for HomeAce (if Home Assistant runs on another computer, usually that of the computer with Docker) and restart Home Assistant. |
| "Home Assistant refused HA_TOKEN" or "rejected the token" | The token is wrong, was deleted in Home Assistant, or its user is no administrator. HomeAce does not ask again on its own. If it worked before, restart HomeAce once first (`docker compose restart`): Home Assistant also refuses a valid token while its clock is wrong. Otherwise create a new token, put it into `ha_token.txt` and run `docker compose restart`. |
| In the browser: "HomeAce Studio does not answer under this address" | Open exactly the address from `HOMEACE_URL`, or change `HOMEACE_URL`. `localhost` and `127.0.0.1` are two addresses. Behind a proxy: it does not pass the `Host` header on. The log names both addresses. |
| In the browser: the button leads to a page that does not open | Your browser does not reach Home Assistant under `HA_URL`. Set `HA_PUBLIC_URL` to the address that works there. |
| "Your Home Assistant account is not an admin" | An administrator changes it in Home Assistant: **Settings → People → Users → Administrator**. |
| "There were too many login attempts just now" | Many logins were started, or Home Assistant refused several. Wait ten minutes. Who is logged in can go on. If it keeps coming back, somebody is trying: see [Behind a proxy](#3-behind-a-proxy-with-https) on who can open the login page. |
| Changes made in Home Assistant do not show up by themselves | A proxy holds the answers back, see [Buffering](#3-behind-a-proxy-with-https). |
| A second HomeAce on the same computer shows the wrong address for the AI access | Give it a `MCP_PORT` of its own, see [AI access](#ai-access). |

A changed file or setting counts after `docker compose up -d`, a changed token after `docker compose restart`.

