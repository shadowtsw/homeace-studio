<h1 align="center"><img src="homeace-studio/logo.png" alt="HomeAce Studio" width="300"></h1>

**A calmer, clearer home for your Home Assistant automations, scripts, blueprints, scenes and
helpers.** Real folders instead of one long list, flows and blueprints you read like sentences, and no
YAML in sight.

![HomeAce Studio: folder tree, entry list and the visual editor of an automation](docs/images/overview-light.png)

**See it in action:** the [tutorial](https://shadowtsw.github.io/homeace-studio/) shows every step in a short clip.

HomeAce Studio is a Home Assistant app (add-on). It works on top of what HA already stores: your
categories, entities, automations and blueprints stay in Home Assistant and keep working without it.

> **Status: young.** It is used on its author's own Home Assistant, and every release is tested on a real
> Home Assistant first. Make a backup before you let it change things.

## What it does

**Folders that fit your home.** HA categories are flat; HomeAce Studio nests them, so `House/Terrace`
is a folder inside `House`, and HA's own UI still reads it. Drag entries and devices onto a folder or
move several at once. Names like `Office - Heating` become real subfolders after a preview you check
line by line, and the area view sorts every entry into its rooms without any setup, saying why it
belongs there.

![Sorting a device into a folder by dragging it onto the tree](docs/images/sort-into-folder-light.gif)

**Flows you read like sentences.** Automations read as *When … / And only if … / Then …*, scripts as
a sequence. Click a value to change it right in the flow, or drag a device straight in from the list:
the motion sensor onto *When*, the lamp onto *Then*. Devices are picked by room, with their state
right now. Blocks can be dragged to another place, blocks with branches collapse to one line, and
simple formulas read as words. Nothing reaches Home Assistant until you choose *Save to HA*.

![Dragging a motion sensor and a lamp from the list into an automation](docs/images/drag-into-flow-light.gif)

**Blueprints you can read, use and make.** Every blueprint for automations and scripts reads in plain
words. *Use* fills one in and gives you an automation or a script; *Get blueprint* brings new ones from
a link, a file or pasted text and checks them before anything is saved. *Make a blueprint from it* turns
an automation or a script into your own blueprint. Every save of it is a version, and automations you
leave on an older one keep running, also without HomeAce Studio. *Share* shows what is personal in it
before it leaves your home.

![Using a blueprint: fill in its tiles from the list and create the automation](docs/images/use-blueprint-light.gif)

**Scenes without your lights changing.** Set brightness, colour, covers and thermostats while the
room stays as it is; each device shows what it is doing right now. *Preview* shows the whole scene,
*Try* a single device, and both put everything back afterwards.

![Editing a scene: the sliders move, the lights stay as they are until Preview](docs/images/scenes-dark.gif)

**Every entry and every device in one place.** Automations, scripts, scenes and helpers, and lights,
sensors and every other device too: name, icon, area, labels, entity ID, aliases, enabled or hidden,
a note and a star. Change an entity ID and every flow that uses it follows. Helpers get their
settings, schedules a weekly plan you drag, template sensors are made right here, and groups are put
together by dragging their members in from the list. One right-click menu has what you can do with a
row, also for several at once.

![A light group open in the details, with what cannot join it dimmed in the list](docs/images/group-helper-light.png)

**See what needs a look.** Without sorting anything, the check-up shows automations that use devices
which are gone or offline, runs that stopped with an error, helpers nothing uses, and weak or silent
batteries, with a notification set up in one click. Every entry also says what it uses and what uses
it, so deleting something does not break a flow by surprise.

![The check-up as cards, with a flow that points to a removed device](docs/images/checkup-light.png)

**What changed, and what ran.** Every change to an automation, script or scene becomes a version,
also one made in Home Assistant: compare it side by side with today and bring it back in one click.
*Keep* holds on to the versions you want for good; deleted entries stay 30 days. The *History* tab
goes through a run block by block: what triggered it, what each condition found and which way it went.

![Comparing an earlier version of an automation side by side with today](docs/images/versions-light.png)

### Also included

- A folder plan from an AI such as Claude (optional, through MCP): it suggests, you check and apply.
  Flows, states and notes are never shown to it.
- Themes: ready-made, in the colours of your Home Assistant or your own, to share as a file or text.
- Five languages (German, English, French, Spanish and Russian), light and dark mode.
- Drag a remote into *When* and pick its button right away.
- *Show as light, cover …*: a switch with a lamp behind it shows up in Home Assistant as a light.
- Rename in place with a double click or F2; duplicate with folder, labels and area.
- Labels managed where you use them, with a warning before one that is still used is deleted.
- *Edit in HA* for whatever HomeAce Studio only shows.
- Live: changes made in Home Assistant show up right away.
- Opened from the Home Assistant sidebar, your settings follow you to every device.

## Good to know

A few things worth knowing; the *Good to know* tab in the settings window has more:

- **Saving:** changes to a flow, a scene or the settings of a helper reach Home Assistant only with
  *Save to HA*. Single actions apply at once, such as dragging into a folder or renaming in the list.
- **Combine filters:** Ctrl+click (⌘+click on a Mac) adds a filter, for example *Automations* and
  *Entities* together; a plain click shows only that one.
- **Right-click menu:** also with Shift+F10 or *⋮* on a row; Shift+right click gives the browser's
  own menu.
- **Walk the list** with the arrow keys; the details follow.

## What comes next

What is released and what might come later is in the [roadmap](ROADMAP.md).

## Install on Home Assistant

HomeAce Studio needs Home Assistant 2025.8 or newer, as Home Assistant OS or Supervised (the app
store), on amd64 or aarch64 (Raspberry Pi 4/5, HA Green and Yellow).

[![Add the repository to your Home Assistant](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fshadowtsw%2Fhomeace-studio)

1. Click the button above, or add the repository by hand: Settings → Apps → App store → ⋮ →
   Repositories → `https://github.com/shadowtsw/homeace-studio`.
2. Open **HomeAce Studio** in the app store, install and start it, and turn on **Show in sidebar**.

Updates arrive like for any other app. The app documentation explains the AI access:
[homeace-studio/DOCS.md](homeace-studio/DOCS.md).

The same repository also has **HomeAce Studio Preview**: the next release a few days before it is
announced, installable next to the normal app ([homeace-studio-preview/DOCS.md](homeace-studio-preview/DOCS.md)).

**Want to look first?** The same repository has **HomeAce Studio Demo**: HomeAce Studio on an invented home, with no
rights in Home Assistant, so nothing it does reaches your setup
([homeace-studio-demo/DOCS.md](homeace-studio-demo/DOCS.md)).

## Help and contributing

Bug reports and ideas are welcome as [issues](https://github.com/shadowtsw/homeace-studio/issues/new/choose).
Code, translations, and how to run HomeAce Studio without Home Assistant in demo mode are in
[CONTRIBUTING.md](CONTRIBUTING.md). Security issues please privately, see [SECURITY.md](SECURITY.md).

**Translations:** the Russian one comes from [pcmaster4u](https://github.com/pcmaster4u), thank you! French
and Spanish are machine-assisted; if one of them is your language, corrections are very welcome.

## Support

HomeAce Studio is free and open source. If it saves you time, you can buy me a coffee:

<a href="https://ko-fi.com/gerrul3r"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support me on Ko-fi" height="36"></a>
<a href="https://buymeacoffee.com/gerrul3r"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy me a coffee" height="36"></a>

## License

[MIT](LICENSE). HomeAce Studio is an independent project and not affiliated with Home Assistant or
Nabu Casa.
