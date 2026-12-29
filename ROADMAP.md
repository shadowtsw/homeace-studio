# Roadmap

What HomeAce Studio can do and what might come later. Every feature starts as a click prototype, is
built step by step and is tested on a real Home Assistant before it is released. Details of each
release are in the [changelog](homeace-studio/CHANGELOG.md).

Status: ✅ released · 🔨 in progress · 📋 planned · 💡 idea · 🅿️ on hold

## Ideas for later

No dates, and plans can change along the way.

| Status | Feature | What it means |
| --- | --- | --- |
| 💡 | Dry run | Play an automation through before it runs, without switching anything |

## On hold

| Status | Feature | Why |
| --- | --- | --- |
| 🅿️ | Schedule planner | Might become its own app; decided later |

## Released

| Version | Highlights |
| --- | --- |
| ✅ 0.17.1 – 0.17.3 | "Duplicate" and "Delete" right in a block's row, with "Undo"; scenes, scripts, helpers and entities dragged onto the tiles of an automation made from a blueprint; when you fill in a blueprint, the list starts with what is closest to your folder or area; a tutorial site with a short clip for every step; the entity ID beside names that exist twice; versions of your own blueprints stay together when you switch between the Preview and the normal app; "Running right now" before a click would end a run; many fixes |
| ✅ 0.17.0 | Blueprints: every blueprint reads in plain words, "Use" turns it into an automation or a script, "Get blueprint" brings new ones from a link, a file or text; your own blueprints from an automation or a script, with versions and "Share"; simple formulas read as words, every formula edited in one window with "Result now"; "Depending on" while you fill in a blueprint; blocks dragged to another place and collapsed with a description; a remote's button picked right away; a weekly plan for schedule helpers; template sensors; "Show as light, cover …" for switches |
| ✅ 0.16.2 – 0.16.4 | HomeAce Studio Demo to try everything on an invented home without touching your setup; duplicate scenes; "Search everywhere" says what it found elsewhere; fixes |
| ✅ 0.16.0 – 0.16.1 | Group helpers: create them, drag members in from the list, change members and their order, copy and delete them, or combine ticked entities into a group; lights, sensors and every other device get the details of an entry: name, icon, area, labels, entity ID, aliases, enabled, hidden, for several at once too; one right-click menu for entries, entities, folders and areas; dragging says what letting go will do; links between details with a way back; the window on a value stands out from the flow |
| ✅ 0.15.1 – 0.15.7 | Automations made from a blueprint stay linked to it; much more can be changed right in the flow, with what Home Assistant's own editor offers for triggers, conditions and waits; every kind of block is shown, and states read in Home Assistant's own words; "Edit in HA" for whatever HomeAce only shows; choices look like HomeAce everywhere; required fields say what is still missing; many fixes |
| ✅ 0.15.0 | Versions of automations, scripts and scenes, compared side by side and brought back in one click, with a trash for 30 days; batteries at a glance with a notification to one or more targets; themes, ready-made, like your Home Assistant or your own, to share as a file or text; loading indicators wherever HomeAce waits |
| ✅ 0.14.0 | Edit scenes without your lights changing, and create them with "New"; devices in folders, moved several at once and dragged into flows; helper settings and duplicate helpers; manage labels, with a warning where one is still used; a settings window that follows the Home Assistant user, with "Good to know"; icons from icon packs; what's new after an update; ready for Home Assistant 2026.12 |
| ✅ 0.13.0 | Five languages: Russian from the community, French and Spanish (machine-assisted, corrections welcome); first start in the browser language |
| ✅ 0.12.1 | Opening an entry no longer loads the whole entity registry: far less CPU when clicking through |
| ✅ 0.12.0 | Change an entity ID with every reference; aliases, hidden, disabled; rename in place (double click, F2) with undo; duplicate with folder, labels and area; sort folders; fold the details pane |
| ✅ 0.11.0 | Dependencies tab; area view with "sort into folders by area"; create and edit areas; run history |
| ✅ 0.10.0 | Check-up; device picker by area → device → function; local test environment |
| ✅ 0.9.0 – 0.9.1 | First public release with ready-made images; AI access (MCP) for folder plans; move several entries at once |
| ✅ 0.8.0 | Tidy-up assistant: "Office - Heating" becomes a real subfolder |
| ✅ 0.7.0 – 0.7.2 | Create and delete automations and scripts |
| ✅ 0.6.0 | Add, move, duplicate, disable and delete blocks |
| ✅ 0.5.0 – 0.5.1 | Edit values in the flow and save to Home Assistant |
| ✅ 0.4.0 | Read-only flow view as sentence blocks |
| ✅ 0.3.0 | Name, icon, area, labels; on/off and run; favorites, notes, folder colors; live updates |
| ✅ 0.2.0 | Create folders and helpers |
| ✅ 0.1.0 | One list for automations, scripts, scenes and helpers with nested folders |

Ideas and wishes are welcome as a GitHub issue.
