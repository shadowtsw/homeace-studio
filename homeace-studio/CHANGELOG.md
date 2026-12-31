# Changelog

## 0.18.0

- New: tabs keep up to five entries open at once. Drag entries in from the list, or switch tabs off under "General".
- New: HomeAce Studio also runs in your own Docker container, for a Home Assistant without apps, and you log in with
  your Home Assistant account.
- HomeAce Studio opens for Home Assistant administrators only.
- New: the "Value" tab sets the value of a number, text, selection, date and time, counter or timer helper.
- New: a single value in an action can come from "Helper or formula", and a line says what happens while it is
  unavailable.
- New: "Formula …" works while you fill in a blueprint.
- New: the formula window also offers the attributes of an entity.
- New: Ctrl, Cmd or Shift with a click ticks several rows.
- New: a "Wait until" step shows what Home Assistant 2027.1 runs under "Completed" and "Timed out", and you can edit it.
- An entry you opened before shows at once and is then checked with Home Assistant.
- When Home Assistant gives an entry a new entity ID, its tab and your unsaved changes stay with it.
- Where a selection has fixed options, you pick from them, and a missing option is named.
- A helper you pick as a number in a blueprint stops the run while it is unavailable, instead of counting as 0.
- A blueprint tile takes nothing of another kind, and the search says what it is looking for.
- A text helper in password mode shows "value hidden" instead of its text.
- The flow shows the event data and context of an event trigger.
- When you pick an entity whose name does not say its device, the device shows beside its area.
- "Take a look" also names locks, alarms and gates that a blueprint switches through a device action.
- A scene holds at most 200 devices, and HomeAce says so before the click.
- While you fill in a blueprint, the navigation is dimmed when it has nothing to narrow, and says why.
- The options of a selection in a blueprint are headed "Selection", not with a folder name.
- A text field of a blueprint also takes a sensor or another helper where a formula can go.
- Fixed: a new "Play media" step asks for "Media content ID" and "Media content type", so it runs.
- Fixed: a selection in a blueprint that takes several options keeps all of them.
- Fixed: your own blueprint no longer changes a field called "target" when you save.
- Fixed: "Get blueprint" keeps number keys and the order of variables.
- Fixed: in blueprint tiles, texts keep their line breaks, and an old value no longer blocks saving.
- Fixed: aliases are no longer lost when Home Assistant answers late or not at all.
- Fixed: a quick switch between entries or scenes no longer mixes up what is loading, saving or discarded.
- Fixed: a scene with "Save scenes automatically" no longer saves over a change made in Home Assistant when you come
  back to it.
- Fixed: after "Preview" or "Try" in a scene, devices go back more reliably.
- Fixed: after Home Assistant restarts or the connection drops, the page catches up by itself.
- Fixed: ticks, drags, menus, saving and AI suggestions stay with their entry when an entity ID moves to another one.
- Fixed: a change made in Home Assistant right after a save gets a version of its own.
- Fixed: group and template helpers in the list, unreachable devices and failed runs show up without another change.
- Fixed: "Edit in HA" asks about all unsaved work first.
- Fixed: filled buttons stay readable under the pointer.
- Fixed: a dialog no longer closes on Escape while its action is still running.
- Fixed: the empty space beside a message no longer swallows clicks.
- Fixed: long lists while you fill in a blueprint say how many more there are.
- Fixed: the window that compares two versions scrolls to the end of a long flow.
- Fixed: a helper that only a template helper reads no longer counts as used nowhere, and "Dependencies" names the template
  helper.
- Fixed: "Delete" and "Disable" wait until HomeAce knows what still uses an entry, so the warning is never missing.

## 0.17.3

- Your own blueprint keeps its versions together when you switch between the Preview and the normal app: older versions
  no longer show as blueprints of their own.
- A version whose time this app does not know says "Time unknown".
- "Show on the flow" also marks the blocks a run reached in an automation made from a blueprint.
- A run made on an older version no longer marks today's blocks, and it says why.
- When two entities share a name, their entity ID shows beside the name in lists, pickers, the flow and on blueprint
  tiles.
- A trigger ID that HomeAce suggested follows the trigger's value, and every "Triggered by" condition follows with it.
- Saving, renaming, replacing and bringing back say "Running right now" before the click when they would end a run.
- A group fits a blueprint's input when all its members fit, and a tile whose value does not fit shows a warning.
- Blueprints have a green of their own on the "From blueprint" chip, in the blueprint list and in the head of a
  blueprint.
- Saving your own blueprint without a change says "No change since version N", and saving a new one shows a message.
- "Duplicate" asks whether unsaved changes go into the copy.
- The name field offers "Align" when the file still holds an older name, and a card in the check-up aligns them all.
- "Hide disabled" follows you to your other devices.
- While you drag, only the place under the pointer shows a sign.
- The documentation says that the Preview and the normal app each keep their own version history, favorites, notes and
  folder colors.
- Clearer wording in English, French, Spanish and Russian.
- Fixed: automations and scripts disabled in Home Assistant open in the flow and the run history, also from YAML
  packages.
- Fixed: values changed in Home Assistant meanwhile are never overwritten unseen when you save an automation made from
  a blueprint.
- Fixed: durations in blueprint tiles and timers have the same fields as in the flow.
- Fixed: more of what Home Assistant would refuse is found before your own blueprint is saved, moved or replaced.
- Fixed: "Change entity ID" keeps unsaved changes and says when it could not look for every reference.
- Fixed: "Recently deleted" always brings an automation back and says why it waits.
- Fixed: while Home Assistant is starting, HomeAce says it was briefly unreachable instead of showing an unexpected
  error.
- Fixed: "already exists" no longer flashes while you save a new folder, area or entity ID.

## 0.17.2

- Fixed: "Template" in the flow of your own blueprint can be filled in and changed.
- Fixed: your own blueprint is saved only when every step is filled in, and it says which one is missing.
- Fixed: an automation stays on its version of your blueprint when Home Assistant would not load the new one, and the
  window says why.
- Fixed: a version saved with an unfinished step no longer gets in the way: the next save brings the automations that
  stand still back.
- Fixed: the check-up names the right reason when an automation made from a blueprint stands still.
- Fixed: "Run" no longer ends in an error message when an automation takes longer than 15 seconds.
- Fixed: "Run" says when an automation or a script is already running and was not started again.
- Fixed: "Run" says when Home Assistant did not start an automation.
- The message after deleting a block names the block.

## 0.17.1

- New: "Duplicate" and "Delete" sit right in a block's row in the flow, and "Undo" brings a deleted block back.
- New: a scene, script, helper or entity can be dragged onto a tile of an automation that already uses a blueprint.
- When you fill in a blueprint, the list starts with what is closest to the folder or area you are in, under headings
  that fold.
- Things look the same in the list, while you fill in a blueprint and in the windows that pick an entity.
- The windows that pick an entity or a state are larger and keep their size while you search.
- New: the settings link to the tutorial site with a short clip for every step.
- Fixed: a blueprint's target that names an area, a device, a floor or a label keeps it when you add or remove an
  entity.
- Fixed: what you change while something is being saved is no longer lost and stays unsaved until you save again.
- Fixed: scripts, scenes and helpers in folders show up in their folder while you fill in a blueprint.
- Fixed: moving entries into an area shows its progress, and says how many entries failed.
- Fixed: a long formula or a long word no longer pushes the flow out of its column.
- Fixed: in a flow, blocks you open stay open, and blocks you close stay closed.
- Fixed: in a schedule, the edge of the chosen time block can be grabbed first where two blocks meet.
- Fixed: the unit stays beside its field in a blueprint's tile.

## 0.17.0

- New in the Navigation: "Blueprints", where every blueprint for automations and scripts reads in plain words.
- "Use" fills in a blueprint and gives you an automation or a script; later you change its values right in the flow.
- When you use a blueprint, scripts and scenes go into a place for own steps with a click, or by dragging them into
  the place or onto its tile.
- Each ingredient tile has "Go to the place", which shows where it is used in the flow, and it says so when the flow
  does not use it.
- "Get blueprint" brings a blueprint from a link, a file or pasted text and checks it before anything is saved.
- A blueprint that needs a newer Home Assistant says so before you get it or use it.
- A blueprint's source link is saved without private parts such as a token.
- "Make a blueprint from it" turns an automation or a script into your own blueprint and leaves the original as it is.
- In your own blueprints you change the name, the flow, the mode and what everyone picks for themselves.
- In your own blueprint, "Make it a place for own steps" turns steps into a place that each automation fills with
  its own steps.
- The ingredients of your own blueprint change their order by dragging or with "Move forward" and "Move back".
- Every save of your own blueprint is a new version, and automations you leave on an older one keep running, also
  without HomeAce.
- The "Versions" tab compares the versions of your own blueprint and brings older ones back.
- If a version file is damaged, "Versions" says so and can start the version history anew; the damaged file is kept.
- "Share" shows what is personal in your blueprint before you export it as a file or copy it as text.
- "Depending on" picks a value by conditions while you fill in a blueprint, and "Try it out" shows the result without
  switching anything.
- Blueprints can be deleted like automations once nothing uses them.
- Simple formulas read as words in the flow, and the window of any formula shows the result right now.
- Blocks in a flow can be dragged to another place, also into another branch, or moved with "Move to …".
- Blocks with branches can be collapsed to one line, and any block can get a "Description" that stays visible when
  collapsed.
- "Choose" can get more options and an "Else", each with its own places for conditions and actions.
- "Triggered by" lists the triggers of the flow to tick, and the ID they need is set for you.
- A trigger shows its ID, and a "Triggered by" whose ID no trigger has is marked.
- Options, loops and groups without an active condition say what Home Assistant does with them.
- Schedule helpers get a weekly plan where you drag blocks.
- Template sensors and binary sensors can be created and changed here.
- "Show as light, cover …" shows a switch in Home Assistant as a light, a cover or another kind of device.
- Wide screens show "Properties" and "Dependencies" side by side.
- While you drag, every place you can drop on lights up from the start.
- While you drag, the pointer holds the icon and a card with the name and what letting go does hangs below it, so
  the place under the pointer stays visible.
- Dragging a button or a remote into "When" lets you pick the press right away ("Event: …") or "Any event".
- For a remote that sends which button was pressed, such as a dimmer remote, you pick the button too, and an
  If / then in "Then" checks it.
- "Check another button …" under such a trigger offers the buttons seen so far, and a missing one shows up as soon
  as you press it.
- Greyed-out buttons say why when you click them.
- "Good to know" says what "Save to HA" covers and what takes effect right away.
- Forms with a save button look the same everywhere.
- If a message from Home Assistant is too large to read, the top bar says "Connected" instead of "Live" and explains
  why.
- Fixed: "Save to HA" no longer silently overwrites a change made in Home Assistant meanwhile; it warns first.
- Fixed: a very large automation or script no longer slows HomeAce Studio down; it says so and leaves it to Home
  Assistant.
- Fixed: deleting the open entry, here or in Home Assistant, closes its details.
- Fixed: a mouse drag starts only after a slightly longer move, so nothing moves by accident, and moving entries into
  a folder or an area can be undone.
- Fixed: the "History" tab updates while an automation or script runs.
- Fixed: in the "History" tab, "Wait until" shows which trigger ended the wait.
- Fixed: the folder picker in a dialog is no longer cut off.
- Fixed: disabled entities can be dragged into folders too.
- Fixed: groups in the list can be collapsed during a search.
- Fixed: after renaming, a step in a flow shows the new name.
- Fixed: event entities show what came last and when, like Home Assistant.
- Fixed: values in the entity list and the entity details update without reloading.
- Fixed: units of time, such as a light's transition, read in your language instead of always in English.
- Fixed: the last limit of a number trigger or condition can no longer be removed, since Home Assistant would refuse
  to save it.
- Fixed: a value you already chose in a value window stays readable when the pointer is over it.
- Fixed: selecting text in a dialog and letting go of the mouse outside it no longer closes the dialog.
- Fixed: duplicating a script or helper always names the copy "… (copy)", even after an earlier copy was renamed and
  deleted.
- Fixed: the copy of a trigger starts without an ID, so "Triggered by" keeps meaning the original.
- Fixed: formulas and short forms written by hand in YAML are shown, and a click no longer replaces them.
- Fixed: triggers and conditions that need a threshold are greyed out and say why.

## 0.16.4

- "Search everywhere" no longer stays silent when the hits elsewhere are of other kinds only: a search without hits
  then offers, for example, "Search everywhere: 3 entities" or "Search everywhere: 2 other entries", and a click
  widens the filter like "Show entities" and shows exactly these hits.

## 0.16.3

- Scenes can be duplicated like automations: "Duplicate" in the right-click menu, or the copy button in the list
  row and in the details header. The copy "… (copy)" keeps the folder, labels and area and sets the same devices
  to the same values; nothing is switched while duplicating.
- Fixed: scenes of integrations (such as Hue) no longer offer "Delete", which always failed for them, and get no
  "Duplicate" either; opened, they say that HomeAce Studio only shows them.
- With a group open, a row under the tabs shows what the list leaves out: "… don't fit the group · hide" now works
  in both directions, "… disabled · hide" sits there too, and a tab shows "7/11" when a filter hides some of its
  entries. Entities already in the group are marked "member".
- A search without hits says where nothing was found and offers "Clear search" and "Search everywhere (N)". While
  a search narrows the list, the row under the tabs says "Search results for "…"" with "Clear search".
- "What's what" in "Good to know" explains how the Navigation, the filters and the search work together.
- Fixed: after renaming a folder that holds entities, the Navigation shows only the new folder, also after "Undo",
  without reloading.
- Fixed: a right-click menu near the bottom of the window no longer reaches past its edge.
- Fixed: the editor, scenes and the "Settings" of helpers and groups no longer show an older state after saving,
  which could overwrite the newer one on the next save.

## 0.16.2

- New in the same repository: **HomeAce Studio Demo**. It shows HomeAce Studio on an invented home and has no rights
  in Home Assistant, so you can try everything without touching your setup. A "Demo" mark in its top bar explains
  it and leads to the real app.
- Fixed: when Home Assistant is too slow to send its data, HomeAce Studio no longer stops and stays off. It says
  "Home Assistant did not answer in time. Reload to see whether it worked anyway." instead.
- A request that is too large is now answered as such, instead of as a server error.

## 0.16.1

- The window that opens on a chip in a flow stands out from the flow below: in dark mode it is a little lighter,
  and it has a frame in the accent color.
- Fixed: for an entity whose area comes from its device, a long device name no longer pushes the locked "Area"
  field ("Kitchen (from device …)") and the hint below it out of the "Identity" card. The text ends with "…", the
  whole text shows as a tooltip.
- When Home Assistant does not answer in time, the message now says so ("Home Assistant did not answer in time.
  Reload to see whether it worked anyway.") instead of "An unexpected error occurred."

## 0.16.0

- Group helpers can be created and changed here. "New helper" has a tile "Group", and New → Group starts a group in
  the detail column; Home Assistant gets it with "Create in HA". Drag members in from the list; the first member
  decides the kind of group. Change the members and their order, "Hide members", "All entities" and, for sensor
  groups, "Type"; copy and delete groups. "Combine into a group" makes one from ticked entities.
- Entity details: a click on an entity opens "Properties" and "Dependencies". Change its name, icon, area, labels
  and entity ID, enable, disable or hide it, give it aliases, a note and a star, and set "Display in Home
  Assistant". Ticked entities get "Move to …", area, labels and "More …" for all of them at once. Disabled entities
  are dimmed; "Hide disabled" takes them out of the list.
- One right-click menu for entries, entities, folders and areas: right click, a long press on the phone, "⋮" on a
  row or Shift+F10. On ticked rows it applies to all of them; "Good to know" explains it.
- Dragging shows a chip at the pointer that says in green what letting go does ("Drop: …") and in grey why not.
  Letting go where it does not fit, or Escape, changes nothing.
- While a group is open, rows that cannot join it are dimmed, with the reason. "Hide entities that don't fit an open
  group" (General, on by default) leaves them out of the "Entities" tab.
- A member's name in a group opens its details, and every jump by link into another detail shows "← <where it came
  from>" to go back step by step.
- Helpers in the list say which kind they are ("Helper · Number", "Helper · Light group"), the "Settings" tab has
  sections like "Properties", and the row under the mouse stands out in every theme.
- Fixed: changing an entity ID also changes it in group helpers; saving a group or helper and opening another one
  right away keeps their members apart; deleting an entry drops its unsaved changes; the right-click menu no longer
  scrolls sideways.

## 0.15.7

- Fixed: required fields are marked with *. "Create" and "Save to HA" stay clickable while one is empty: a click
  saves nothing, frames every empty required field, puts the cursor into the first one and says "Still missing: …"
  next to the button.
- Fixed: a new area without an icon could not be created; Home Assistant refused it.
- Fixed: the "Properties" tab keeps what you type after "Save". When Home Assistant refused the save, or the saved
  entry arrived late, the next update could throw the typing away. Fields you did not touch still show what Home
  Assistant has.

## 0.15.6

- Fixed: an automation or script that Home Assistant does not find, for example because it was just deleted, now
  reads "This entry no longer exists in Home Assistant." instead of an error, and the app's log stays quiet.
- Fixed: in Spanish, the name of an entity reads "Nombre descriptivo" with Home Assistant 2026.12, as on Home
  Assistant's own page; older versions keep "Nombre (alias)".

## 0.15.5

- Fixed: many blocks showed as "Unknown block". Tag, Sentence, Persistent notification, Zone, Calendar and
  Geolocation as triggers, lists of triggers, "All of", "Any of" and "None of" in short form, and "Set
  conversation response" are now shown and can be changed. Device triggers, conditions and actions are shown in
  Home Assistant's words; they are changed in Home Assistant.
- Fixed: the conditions of "Repeat" "while" and "until" showed as raw text; they are now blocks that can be
  opened, changed, added, moved and deleted. "for each" is a list of texts and numbers, and "Wait" with a template
  in a part of the time reads part by part.
- Fixed: an action named by a template showed as "Unknown block". It now reads "Perform action" with its
  template, target and data; it is shown only, because which action it is is known only when it runs.
- Fixed: lists and objects in the data of an action, and other values that cannot be changed here, showed as raw
  text; they now read as words.
- Fixed: groups made as a helper or in YAML were not recognized. What belongs to such a group now says so under
  "Dependencies", when deleting it and when changing its entity ID (Home Assistant keeps the old ID in the group,
  so please adjust it there), and the group itself lists its members. A helper that is only in a group is no
  longer listed as "Not used anywhere" in the check-up.
- Fixed: an area of its own for an entry without a name of its own, such as a switch shown as a light, ended in
  "An unexpected error occurred" and took the rest of the save with it. HomeAce Studio now says why and keeps the
  rest; anything else Home Assistant refuses comes with its reason, and an area that no longer exists is refused.
- Fixed: an entity ID with which a group would contain itself can no longer be chosen.
- Fixed: the "Versions" tab said "Nothing named yet" under "All" when only the open version existed.
- Fixed: on older Home Assistant (2025.8), a "Stop" with a response could not be saved after choosing "No" for
  "because of an error".

## 0.15.4

- New: much more can be changed right in the flow. What Home Assistant sets on its own, such as "For at
  least" or "Trigger when", is in a second, quiet line of its block; click it to change it. Until now that
  was only possible in Home Assistant.
- New: triggers, conditions and waits can do what Home Assistant's own editor can: several states, "Is not"
  and "any state", several times, weekdays, a helper or sensor as the time (with an offset), "Value of an
  entity" as a limit, several event types and zones, milliseconds, and whether to go on after a timeout. MQTT
  triggers can be added and changed here as well.
- New: states and attributes read in Home Assistant's own words everywhere: "Below horizon" instead of
  below_horizon, "Open" instead of on for a door, "Fan mode" instead of fan_mode. You choose from what the
  device itself offers, such as its modes and effects, and can type the words too. In Home Assistant everything
  is stored as before.
- New: an entity can also be dropped into the conditions of an "If / then" block, of an option or of a group,
  and into a "Wait until". Lists that can take it are dashed while you drag.
- New: dropping an entity on "When" also offers what is often used, such as "State changes", "No motion for 5
  minutes" or "Unavailable for 5 minutes".
- Lists show when something is in words ("Today, 23:28") and numbers the way your language writes them;
  comparing versions says "Ignore" instead of single.
- Security: the app now only accepts connections from Home Assistant's ingress.
- Fixed: the battery notification used the sentence of a percentage for every reason. A low battery without a
  percentage and a device that is no longer reporting have a sentence of their own now, and a device without
  an area no longer leaves empty brackets (#15). A device whose battery was changed during the quiet time is no
  longer reported. An existing notification is adjusted where HomeAce Studio's own text still stands; texts of
  your own stay.
- Fixed: a state trigger last saved in Home Assistant's editor, modes given as a list and durations with
  fractions of a second could not be changed here.
- Fixed: the copy button in the list and "Hide" over an entry show that they work, and take no second click
  meanwhile.

## 0.15.3

- New: "Edit in HA" to the right of the tabs opens an automation, a script or a scene in Home Assistant's
  own editor, for everything HomeAce Studio only shows so far. In a browser it opens a new tab; in the Home
  Assistant app it stays in the same window and asks first when something is not saved. Where Home Assistant
  cannot edit an entry either, it reads "View in HA".
- Fixed: an offset before the sun event, such as 30 minutes before sunset, was shown without its minus
  sign; opening it and choosing "Apply" turned it into 30 minutes after. It now shows "-30 min" and stays
  what it is. If you opened and applied such an offset, please check it.
- Fixed: "Wait" with fractions of a second showed "0 s" when given in milliseconds, and "Apply" removed
  them. A duration written as hours and minutes ("00:05") was read as minutes and seconds.
- Fixed: very large numbers without quotes, such as long IDs, were rounded whenever the automation,
  script or scene was saved. HomeAce Studio now leaves them unchanged: the flow is read-only and says why.
  Put the number in quotes in Home Assistant's YAML file to edit it here again. "Versions" of such an
  entry hold the rounded number, so please compare it with the original ID or a backup.
- Fixed: an MQTT trigger asked for its topic although it was set. Topic and payload are now shown,
  read-only; adding a new one is done in Home Assistant.
- Fixed: "Duplicate" in the menu of a block did nothing, and 16 triggers of the sun and the calendar, such
  as "Sunset", could not be added.
- Fixed: "Apply" turned numbers and yes/no into text, even when nothing was changed; a trigger or condition
  on an attribute then no longer matched. Now nothing changes unless you change it, and a number stays a
  number. If you applied such a value, please check it: in Home Assistant's YAML it must not be in quotes.
- Fixed: changing a text with several lines in a one-line field removed its line breaks, and a list, such as
  the options of a dropdown, looked like an empty field; typing replaced it. Such a text now gets a large
  field, and such a list is read-only.
- Fixed: "Last run failed" in the check-up stayed empty, and Home Assistant's log got an error line each
  time. It now lists what failed; the first time, that can be several entries at once.

## 0.15.2

- Choices look like HomeAce everywhere: lists that opened in the browser's own style are now lists in
  HomeAce's colours, for example "Language", "Keep runs", "Starting from" in the theme editor, the
  battery bar, rules and notification, areas and helper settings. Arrow keys, Enter and a typed letter
  work as before; Escape closes only the list. Phones keep their own picker.
- New under Settings → General: "Details when opening an entry: Unfold / Keep folded". Folded, a slim
  strip on the right names the open entry; a click on it unfolds the details. On phones the details
  always open as a full page.
- Closing the settings window with unsaved changes to a theme asks first, as "Cancel" does ("Discard
  changes?"); "Continue editing" goes back to the editor.
- With the folder tree open (e.g. in "New"), Escape closes only the tree; before, it could close the
  whole dialog, together with the name already typed.
- The check-up's eye button is called "Hide", as in "What's new".
- Fixed: without a Home Assistant user, a 21st own theme was dropped silently; it is now refused with a
  message, and "Edit as a copy" stays locked until one is deleted.
- Fixed: after moving or switching entries, the list could show an older state for a moment.
- Fixed: after Home Assistant restarted, changes made in the meantime showed up under "Versions" only
  later; an automation or script created again under the name of a deleted one no longer keeps the
  old deletion date.
- Less work in the background when many things change in Home Assistant at once.


## 0.15.1

- Automations and scripts made from a blueprint stay linked to it: the editor shows them read-only and
  names the blueprint; their inputs are changed in Home Assistant. Before, saving one in HomeAce Studio,
  even unchanged, turned it into a normal automation. One saved like that gets its blueprint back with
  "Versions → Starting point".
- Versions of a blueprint automation show the blueprint and each input, so a changed input no longer
  reads "no change to the flow".
- Automations, scripts and scenes deleted in Home Assistant show up in "Recently deleted" right away,
  not only after the next change in Home Assistant.

## 0.15.0

- Versions of automations, scripts and scenes: a new tab "Versions" keeps every change, also one made
  in Home Assistant's own editor or while HomeAce Studio was off. Saves within ten minutes count as
  one version; the footer says which one is open.
- Compare any version side by side with today or with the one before it, block by block, or only the
  changes. Bring a version back after a preview; today's state is kept as a version first, and
  entities renamed since are brought along.
- "Keep" holds on to up to ten versions under a name; the last 20 without a name stay.
- Recently deleted: automations, scripts and scenes deleted in HomeAce Studio or in Home Assistant
  stay 30 days under Check-up → "Recently deleted", with their versions, and come back with one
  click. Nothing is deleted when its backup cannot be kept. Scenes can now be deleted too.
- Versions stay in the add-on's own folder and in Home Assistant's backups; they are never shared
  through the AI access.
- Batteries in the check-up: every device with a battery sensor, which are weak and which stopped
  reporting, and which automations, scripts and scenes use them. Rules for "silent" by label, device
  type, area or a piece of the name; battery types entered by you or read from Battery Notes. Devices
  can be left out; phones and tablets of the HA app are left out by default.
- Battery notification: set up from the battery view as a normal Home Assistant automation that also
  runs without HomeAce Studio, to one or more targets (each phone, all phones, Home Assistant's own
  notification, other services); "Change targets" changes them later. New battery devices are added by
  themselves; run by hand, it reports every device that is due right now (HomeAce asks first and says
  how many messages).
- The check-up shows its findings as cards: pick one on the left, the entries show on the right.
- Themes: "Settings → Appearance" (new, second section) sets the brightness Light / Dark / System
  on each device and a theme that follows the Home Assistant user: Standard (unchanged), Fjord, Forest,
  Sand, Midnight (dark only), Contrast. Triggers, conditions and actions keep their colours in
  every theme.
- "Like my HA" shows HomeAce Studio in the colours Home Assistant shows, when opened from the HA
  sidebar; its brightness follows HA. If the text reads poorly in those colours, a hint offers
  "Use Contrast". "Keep as own theme" turns them into an own theme.
- Own themes, up to 20 per Home Assistant user: a theme editor with four base colours and three flow
  colours per version, "Derive dark automatically", readability hints with "Use suggestion",
  a preview and a phone preview. Ready-made themes can be edited as a copy.
- Share own themes as a file or as text for a forum; import a file or paste text. Every import is
  checked first and shown as a preview with a check report, and nothing is kept before "Use".
- Settings on phones: the settings window lists its sections with their current values, each opens
  as a page, and the back gesture goes back exactly one step. On wider screens the tabs show words only.
- Loading indicators: buttons that wait for Home Assistant show a spinner after a short moment and
  cannot be clicked twice; switches and moved entries show the result at once and go back if Home
  Assistant refuses. After 8 seconds HomeAce says Home Assistant is answering slowly; after 60
  seconds it stops waiting and offers "Reload".
- Choosing a folder looks like HomeAce everywhere: type to filter, or pick from the folder tree.
- The detail header names the entry's folder; one click shows that folder in the list.
- Every toggle shares one look and stays readable in every theme.
- Entity lists in flows show one chip per entity, five at first, the rest on demand.
- New in "Good to know": "Batteries" and "Sharing themes"; "What is stored where" names the new
  settings.
- Fixed: a long folder name widened the navigation and cut the numbers off.

## 0.14.1

- Active filters stand out: a filter other than "Alle" gets a coloured border, and an empty list
  says what the filter hides ("Der Filter „Szenen“ blendet 35 andere Einträge aus") with a button
  "Alle zeigen". Before, a folder hidden by the filter claimed to be empty.
- Folders in the navigation are faded with 0 whenever the chosen filter finds nothing in them,
  also folders created in HomeAce Studio, which stayed bright before. Faded folders can still be
  opened and take dropped entries.
- New in "Gut zu wissen": "Zahlen und blasse Ordner" explains what the navigation counts while a
  filter is chosen.
- "Gut zu wissen": the topics stay in place while a long text scrolls.
- Thermostats in scenes show Home Assistant's unit in the "gerade:" line (°F too), not always °C.
- Numbers follow the UI language as in Home Assistant: "21,5 °C" and "1.527 W" in German, "25%"
  without a space in English, Spanish and Russian. Only the display changes; stored values stay
  as they are.

## 0.14.0

- Needs Home Assistant 2025.8 or newer.
- Folders for devices: the new filter "Entitäten" shows lights, sensors and every other plain entity,
  each in its folder after the automations and helpers there. Drag one onto a folder to sort it in, or
  onto "Ohne Kategorie" to take it out. Or tick several and pick "Verschieben nach …", or drag one of them. The folders
  are stored in Home Assistant and its backups, without crowding HA's own label and category lists.
- Drag devices into flows: drop a motion sensor on "Wenn" and pick "Bewegung erkannt", a lamp on
  "Dann" and pick HA's "Einschalten". Fitting sections light up, the others say why not (a sensor
  cannot be switched). Branches of a Wenn/Sonst block are targets of their own; dropped next to them,
  HomeAce Studio asks where exactly. A measured value starts with its current value as the limit.
  Dropped on a scene, a device joins with its current state. On a phone, tap the entity instead.
  Helpers, scripts, scenes and automations from the list can be dragged in the same way ("Gästemodus
  ist aus", "Szene aktivieren"); an automation or script never into itself. A script either runs and
  the automation waits for it ("Ausführen"), or starts while the automation goes on ("Starten, ohne zu
  warten", HA's "Einschalten", which now has a short explanation in the flow).
- Filters can be combined: Strg+Klick (⌘+Klick on a Mac), right-click or a long press on a filter
  adds it, a plain click shows only that one. The choice is kept, and the filter bar wraps instead of
  scrolling.
- Labels: the properties show an entry's labels as chips, "+ Label" opens a search to tick, create or
  edit labels (name, colour, icon). Several ticked entries get or lose a label in one go with "Label"
  in the selection bar. Before a label is deleted, HomeAce Studio shows where it is used, including
  automations and scripts that switch everything with that label. New setting "Labels in der Liste
  zeigen" (off by default).
- Icons from icon packs: icons of packs like custom-brand-icons now show in the list, the details and
  on labels and areas. "Auswählen …" next to the icon of an entry or label opens a search over HA's
  standard icons and your packs. It also works when HomeAce Studio is opened before any dashboard.
- Ready for Home Assistant 2026.12, which splits plugs with several outlets into one device per
  outlet: each outlet stays in the room of its plug and is named with it ("Eve Energy Top").
- Automations and scripts that switch a whole floor or everything with a label show it ("Etage
  Erdgeschoss", "Label Nachtlicht") instead of asking for a device, and what such a block leaves out
  shows as "ohne Küche".
- Settings window: the gear opens a larger window with tabs (Allgemein, Bearbeiten, Werkzeuge,
  KI-Zugang, Gut zu wissen, Über HomeAce) instead of the short menu. The language sits right next to
  the gear ("DE ▾"). Every setting shows whether it applies to you on every device or only on this
  one.
- Your settings follow you: opened from Home Assistant's sidebar, HomeAce Studio knows which HA user
  you are. What you set on purpose (language, technical details, auto-save, kept runs) follows you to
  every device; what it remembers on its own (column widths, chosen filters) stays on the device. The
  first time, the values of this browser are taken over. Every HA user keeps their own view.
- "Gut zu wissen" in the settings: short answers on how HomeAce Studio behaves, e.g. why editing a
  scene switches nothing or what happens when a folder is renamed in Home Assistant. The first topic,
  "Was ist was", names the three columns (Navigation, Liste, Details), so everyone uses the same words
  when helping each other.
- "Durchläufe merken" (tab "Bearbeiten"): how many runs Home Assistant keeps for new automations and
  scripts (5, 10, 20 or 50). More runs help when you look for an error.
- The Home Assistant name of a folder only shows with "Technische Details" switched on.
- What's new: after an update, a gift next to the gear shows the highlights of the new version in
  plain words. "Zeigen" leads to the feature, "OK" puts the gift away; "Über HomeAce" in the
  settings keeps "Was ist neu" for later. Skipped updates show too; a fresh install starts without it.
- Helper settings: storage helpers (toggle, button, number, text, dropdown, date/time, counter, timer)
  have a tab "Einstellungen" for their ranges, steps, options, lengths and durations. A setting that
  Home Assistant would refuse is marked in red before saving. Fields HomeAce Studio does not show stay
  as they are. Template and group helpers follow later.
- Duplicate helpers like automations and scripts: the copy icon next to the pencil keeps settings,
  folder, labels and area; the value starts fresh.
- Clicking through the list keeps the tab you picked in the details (e.g. "Verlauf"), so entries
  are easy to compare. An entry without that tab opens on its first one.
- Scene editor: edit scenes without your lights changing. Each device gets its controls (on/off,
  brightness that runs up to the light's colour, white tones and colours as the light can do them,
  cover position, thermostat). Nothing switches while editing; "Vorschau" shows the whole scene and
  "Ausprobieren" one device, and both go back to how it was afterwards. "Aktuellen Zustand
  übernehmen" reads a device without switching it. What the editor has no control for (an effect, a
  fan speed) stays as it is and is named. Scenes outside scenes.yaml are shown read-only.
- "In HA speichern" moved to a footer at the bottom of the details, always in view, for flows,
  helper settings and scenes. The header and tabs of the details no longer scroll away.
- "Szenen automatisch speichern" in the settings, tab "Bearbeiten" (off by default): scenes save shortly after the
  last change. The footer shows "Speichert gleich von selbst …" and then "Automatisch gespeichert",
  with "Alles rückgängig" back to how the scene was when you opened it.
- Unsaved helper settings and scene edits are no longer lost when you open another tab or entry. Like
  automations and scripts, they show a dot in the list, and the browser asks before closing the tab.
- The fold button of the details no longer covers the list's scrollbar; folded, it has a slim rail of
  its own at the right edge.
- Check-up: an automation counts as "Lange nicht gelaufen" after 30 days without a run instead of 90.
  A new automation gets these 30 days from when it was created, and a new helper gets a week before
  "Wird nirgends benutzt", so neither shows up right after creating it.
- Helpers and scripts you just created can be dragged into a flow right away, without reloading.
- The selection bar of ticked entries floats at the bottom of the list, so ticking no longer pushes
  the list down and the next box stays where it was.
- Menus and pickers with a title (an entity's menu, editing a value in a flow, "Gerät hinzufügen",
  "Was ist neu") also close with an X, not only by clicking next to them.
- "Neu" → "Szene" creates an empty scene in the chosen folder and opens it in the scene editor; add
  devices by dragging them in or with "Gerät hinzufügen".
- The run history says "Von Hand gestartet" for an automation started with "Ausführen" instead of
  "Von einer Automation oder einem Skript gestartet".
- "Aktion hinzufügen" lists your scripts by their name instead of `script.<key>`. Actions that Home
  Assistant has no translation for show its English name instead of their technical key.

## 0.13.0

- Five languages: German and English as before, now also Russian, French and Spanish. The Russian
  translation comes from the community (thanks, pcmaster4u!); French and Spanish are machine-assisted,
  so native speakers are very welcome to improve them.
- Without a choice in the settings, HomeAce Studio now starts in the browser language if it has it,
  else in German. A language picked under the gear stays as before.

## 0.12.1

- Fixed: opening an entry made HomeAce Studio load the whole entity registry and every state from
  Home Assistant, which cost noticeable CPU in both. It now asks for that one entry only: clicking
  through all entries takes about a seventh of the CPU time and much less memory.

## 0.12.0

- The details pane folds away with the round button in the middle of the column splitter, for a
  wider list; opening an entry brings it back.
- Rename in place: double click the name in the list or the title, the pencil on hover, or F2.
  The toast offers "Rückgängig".
- Double click a folder or area name in the tree to rename it in place, also with "Rückgängig".
- Duplicate an automation or script from the icon next to the pencil, in the list row or the title: the copy keeps
  folder, labels and area (HA's own duplicate does not) and opens with its name ready to change. An
  automation copy starts switched off so nothing runs twice.
- "Aktion hinzufügen" and other long menus are wider, in two columns, with one scroll area; entries
  with the same name say which kind they are for ("Einschalten · Licht"). Popovers stay inside the
  window.
- Popovers (device picker, value editors) and dialogs keep their search field and their buttons in
  view; only the list in between scrolls.
- "Neuer Ordner" moved from the list head into the "Neu" menu; the list head is calmer.
- Arrow keys up and down walk through the list and open the entry.
- After "Später" the tidy-up hint stays as a single line instead of disappearing.
- Sort folders by dragging them between their siblings. The order is only in HomeAce Studio (HA keeps
  categories alphabetical); the A–Z icon next to "Kategorien" brings the default back.
- Fixed: the toast after disabling an entry showed a raw text key. A test now checks that every
  text the app uses exists in German and English.
- Properties: new section "Sichtbarkeit & Sprache" with enabled, hidden and aliases for Assist.
  Disabling asks first and names the automations and scripts that still use the entry; a disabled
  entry says so in its header and can be enabled again from there.
- Change an entity ID: "Ändern …" next to it in the properties, or "Angleichen …" when it no
  longer fits the name. Before renaming you see every automation, script and scene that uses it;
  HomeAce Studio rewrites the automations and scripts with it (only the whole ID, never a script
  call by its key). Favorite and note move along.

## 0.11.0

- Dependencies: every automation, script, scene and helper has a tab "Abhängigkeiten". It shows what
  the entry uses, grouped by what it does with it (triggers on, checks, controls, reads values,
  starts), with device names, areas and the current state; "+2 more" shows who else uses a device.
  And it shows who uses the entry itself, e.g. which automations read a helper.
- Deleting a helper or script that is still used names the flows that would then point into the void.
- Helpers and scenes now have tabs too (properties, dependencies).
- Area view: a switch above the tree shows areas instead of folders. Entries without an area of
  their own count in the areas of the devices they use, helpers in those of the flows that use
  them; every row says why ("über Bewegungsmelder Terrasse · auch in Garten"). Nothing to set up.
- Run history: automations and scripts have a tab "Verlauf" with the runs Home Assistant kept, by
  day: finished, condition not met, stopped by an error, running, interrupted (restarted), ignored
  (was already running). The selected run goes block by block: what triggered it, what each
  condition found ("war ‚an‘, verlangt: aus"), which branch an if took, how long it waited, and
  errors in plain words.
- "Im Ablauf zeigen" puts a run on the flow: every block shows what it did in it.
- "Die letzten 20 merken" lets Home Assistant keep 20 runs instead of 5 (writes `trace: stored_traces`).
- Check-up: "Zuletzt mit Fehler" lists automations and scripts whose last run stopped with an error.
- Create areas right here: "+" next to "Bereiche", "+ Neuer Bereich …" in an entry's properties, or
  from "Bereich" for ticked entries. Name and icon (guessed from the name, e.g. Schlafzimmer → bed).
  Edit and delete them in the area tree. Drag entries onto an area to give them their own area;
  dropping on "Ohne Bereich" takes it away. Empty areas show too, so you can drop onto them.
- Unsaved changes in an entry's properties no longer get lost when something changes in HA meanwhile.
- "Ordnung in einem Klick": sorts entries into folders by area, after a preview. Existing folders
  named like the area are used, missing ones created; entries in several areas get a choice;
  every row can be unticked.

## 0.10.0

- Check-up ("Durchsicht"): shows what needs a look, without any setup. Automations and scripts
  that use devices which no longer exist (shown in red in the flow) or are unavailable, helpers no
  automation or script uses, and automations idle for more than 90 days. Every finding can be
  ignored; the entry shows the finding with what to do about it.
- New device picker in the flow editor: pick by area, then device, then its function ("Front door
  sensor → Battery"), or search with words in any order. Filter by area, label or kind; suggestions
  from the flow and the automation's area; every row shows the current state. "All lights · Living
  room" targets the whole area, including lights added later.
- Local test environment outside Home Assistant: `node scripts/local.mjs` or `docker compose`.

## 0.9.1

- The settings (gear icon) show the app version.
- Move several entries at once: tick them (Shift ticks a range), then "Move to …" or "Take out of
  folder" in the bar above the list, or drag one of the ticked rows onto a folder.
- "New subfolder" button right below the folder title ("New folder" in the overview); after creating
  it, the new folder opens and the tree unfolds down to it.
- The tree opens down to the selected folder however it was selected.
- Folder actions in the tree are easier to see and always shown on the selected folder.
- An empty folder explains how to fill it.
- The tree keeps all folders when you switch between All, Automations, Scripts, Scenes and Helpers;
  folders without entries of that kind are shown dimmed instead of disappearing.

## 0.9.0

- First public release: install it from the app repository; HA downloads a ready-made image for
  amd64 or aarch64 instead of building it.
- AI access (MCP): an AI like Claude can read folders and entries and propose a folder plan. You
  review it in HomeAce Studio, untick what you do not want and apply the rest; the AI cannot change
  anything itself. Off by default: needs a host port in the app's network settings, the switch in
  Settings → AI access, and a token.
- Fixed: live updates stopped after the first change in Home Assistant.
- The tidy-up assistant no longer proposes empty categories.

## 0.8.0

- Tidy-up assistant: old categories that fake subfolders with dashes ("Office - Heating") become
  real subfolders, and near-duplicates ("Routine" / "Routines") are merged. Every line is your
  choice, with a preview of each change in Home Assistant. Open it from the hint in the tree or
  from the settings.
- The scope tabs above the list no longer show a scrollbar.

## 0.7.2

- Fixed: a strip at the bottom of the window where the columns ended too early.
- Fixed: short labels inside a value (e.g. "Message") no longer break in the middle of the word.
- Opening a value editor no longer shifts the columns.

## 0.7.1

- Subfolders without a color of their own take the color of their nearest colored parent folder.

## 0.7.0

- "Neu" in the list now creates automations and scripts as well as helpers: give a name and a
  folder, and the new, empty flow opens right away for filling in.
- Delete automations and scripts (those kept in automations.yaml / scripts.yaml).

## 0.6.0

- Add triggers, conditions and actions with "+ Auslöser", "+ Bedingung" and "+ Aktion", also inside
  if/then/else, choose, repeat and groups. The picker offers the common blocks first, then every type
  Home Assistant describes, with search.
- Block menu (⋮): move up or down, duplicate, disable (kept in the config) or enable, delete.
- Values a block still needs are shown in orange until they are set.

## 0.5.1

- Folder groups in the list can be collapsed and expanded. Subfolders start collapsed; the folder's own
  entries, the open entry and search results stay visible. Each group shows how many entries it holds.

## 0.5.0

- Edit automations and scripts in the tab "Ablauf": tap a value (entity, state, number, duration,
  time, choice, template) to change it, add optional fields with "+ Option", remove them again.
- Choose how a running flow reacts when it starts again (ignore, restart, queue, parallel).
- Edits stay unsaved until "In HA speichern"; the list marks entries with unsaved edits. Fields
  HomeAce Studio does not know are saved back unchanged.
- Flows outside automations.yaml / scripts.yaml (packages, blueprints) are shown read-only.

## 0.4.0

- New tab "Ablauf" for automations and scripts: triggers, conditions and actions as readable blocks with
  names from Home Assistant (German and English). Read-only for now; editing follows.

## 0.3.0

- Edit name, icon, area and labels of an entry (saved in Home Assistant).
- Switch automations and toggles on or off; run automations, scripts and scenes; press buttons.
- Delete helpers (toggle, button, number, text, dropdown, date/time, counter, timer).
- Favorites, own notes and folder colors (kept in HomeAce Studio only).
- Live updates: changes in Home Assistant show up on their own.

## 0.2.0

- Create empty folders in the tree, also as subfolders; delete empty ones.
- Create helpers with a form per type, sorted into a folder right away.

## 0.1.0

- First version: automations, scripts, scenes and helpers in one list with nested categories
  (`Haus/Terrasse`), move entries by drag and drop, rename folders with a preview.
