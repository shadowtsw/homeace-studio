# HomeAce Studio Demo

Try HomeAce Studio before you let it touch your home. The demo shows an invented home with folders,
automations, scripts, blueprints, scenes and helpers, and everything works: move, rename, edit, create, delete.

## Nothing reaches your Home Assistant

- **No rights in Home Assistant.** The demo app has no access to Home Assistant or its Supervisor, no
  ports and no folders. You can check that on its page: Settings → Apps → HomeAce Studio Demo.
- **Shared and short-lived.** Everyone using this Home Assistant sees the same demo home. Restarting
  the app resets it.
- **A few parts are left out**, since they need a real home: "AI access" and "Edit in HA". The
  look follows your Home Assistant theme.

HomeAce Studio Demo needs Home Assistant 2025.8 or newer, on amd64 or aarch64.

## Installation

1. Settings → Apps → App store → ⋮ → Repositories: add
   `https://github.com/shadowtsw/homeace-studio` (if it is not there yet).
2. Open "HomeAce Studio Demo", install, start, and turn on "Show in sidebar".

The "Demo" mark in the top bar explains the demo again and leads to the real app.

## Moving to the real app

The real **HomeAce Studio** is in the same repository. Install it, then remove the demo: nothing from
the demo carries over, and nothing needs to be cleaned up in Home Assistant.
