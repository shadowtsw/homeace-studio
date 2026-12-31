# Changelog (Preview)

Versions of the Preview channel. Once a version becomes the normal HomeAce Studio, its full notes are in
the normal changelog.

## 0.18.0-preview.1

What is new since 0.17.3.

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

## 0.17.3-preview.1

What is new since 0.17.2.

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

## 0.17.2-preview.1

What is new since 0.17.1.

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

## 0.17.1-preview.1

What is new since 0.17.0.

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

## 0.17.0-preview.6

What is new since 0.17.0-preview.5.

- "Choose" can get more options and an "Else", each with its own places for conditions and actions.
- "Triggered by" lists the triggers of the flow to tick, and the ID they need is set for you.
- A trigger shows its ID, and a "Triggered by" whose ID no trigger has is marked.
- The copy of a trigger starts without an ID, so "Triggered by" keeps meaning the original.
- Options, loops and groups without an active condition say what Home Assistant does with them.
- In your own blueprint, the value of an ingredient offers its states, such as "Detected", and a state word you type
  is saved as that state.
- In your own blueprint, an ingredient you change to "Set" without a value now has a field for it.
- While you fill in a blueprint, the list shows its ingredients with their values, and a click brings the tile into
  view.
- The list says why something does not quite fit a blueprint, and you can drag it onto the tile anyway.
- "Only mine" is now two buttons, "All" and "Changed"; searching switches to "All".
- Formulas and short forms written by hand in YAML are shown, and a click no longer replaces them.
- Triggers and conditions that need a threshold are greyed out and say why.

## 0.17.0-preview.5

What is new since 0.17.0-preview.4.

- A copy of a copy is now named "… (copy)" instead of taking the name of an earlier copy that was renamed and
  deleted.

## 0.17.0-preview.4

What is new since 0.17.0-preview.3.

- When you change the event type or the device of a trigger set up with "Check a button …", its ID and every
  "Triggered by" check follow, so a copied automation no longer shows the old type.
- After you swap the device, the button checks follow the new device too; a value it does not send shows as "Value
  missing".
- If a formula reads the trigger ID, the ID stays as it is and the line under the trigger says why.
- A value you already chose in a value window stays readable when the pointer is over it.
- Selecting text in a dialog and letting go of the mouse outside it no longer closes the dialog.
- When you switch an ingredient to Required, Optional or Set while its window is open, the group it moves to now
  opens and the window stays at its tile instead of jumping to the top left corner.
- Dropping something on the tile of a place for own steps keeps the page where it is; the tile flashes and shows its
  new count.
- With the Flow folded, clicking a row in the list of a place for own steps now adds it instead of doing nothing.

## 0.17.0-preview.3

What is new since 0.17.0-preview.2.

- While you drag, the pointer holds the icon and a card with the name and what letting go does hangs below it, so
  the place under the pointer stays visible.
- That card is narrower than before and wraps long texts.
- Links look the same everywhere: bold, and underlined only when you point at them.
- Switching an automation to your own blueprint keeps each device on the right ingredient, also after you deleted or
  swapped steps.
- A missing fixed value stays marked, and saving stays blocked, when you move, delete or add another step.
- "Make a blueprint from it" in the right-click menu asks "Discard the new blueprint?" before unsaved work is replaced.
- Making a blueprint from an automation also turns zones and scenes into ingredients.
- Steps in a place for own steps can be dragged between two others and keep their description.
- "Before it goes out" also finds email addresses, phone numbers, chat IDs, your own notify services and scenes.
- A damaged version file no longer hides all blueprints: "Versions" names it and offers "Start version history anew".
- "Make it a place for own steps" is grey with a reason where the flow would change, for steps that run at the same
  time or set a variable.
- Names and descriptions keep signs like "<" and ">"; only HTML tags are removed, and the preview says so.
- An automation with a step name Home Assistant accepts, such as a number, can be saved again.
- "Delete" and "Optional"/"Required" are grey with a reason where they cannot work, instead of failing or doing
  nothing.
- Switching an automation to your own blueprint keeps the automation's own values, also when you changed a fixed
  value on the new blueprint before making it an ingredient.
- When a required value is empty in the automation, the grey "Switch the automation to the blueprint …" says so
  instead of calling it missing.
- Group helpers: on a wide screen, "Members" stands in the left column, next to the list you drag from.
- In "Make a blueprint from it", you see before saving if the automation can't be switched to the blueprint
  afterwards, and why.

## 0.17.0-preview.2

What is new since 0.17.0-preview.1.

- In your own blueprint, "Make it a place for own steps" turns steps into a place that each automation fills with
  its own steps.
- The ingredients of your own blueprint change their order by dragging or with "Move forward" and "Move back".
- When you use a blueprint, scripts and scenes go into a place for own steps with a click, or by dragging them into
  the place or onto its tile.
- Each ingredient tile has "Go to the place", which shows where it is used in the flow, and it says so when the flow
  does not use it.
- A blueprint that needs a newer Home Assistant says so before you get it or use it.
- A blueprint's source link is saved without private parts such as a token.
- Blocks in a flow can be dragged to another place, also into another branch, or moved with "Move to …".
- Blocks with branches can be collapsed to one line, and any block can get a "Description" that stays visible when
  collapsed.
- For a remote that sends which button was pressed, such as a dimmer remote, you pick the button too, and an
  If / then in "Then" checks it.
- "Check another button …" under such a trigger offers the buttons seen so far, and a missing one shows up as soon
  as you press it.
- Greyed-out buttons say why when you click them.
- The source of a shared blueprint can also start with http://.
- Fixed: jumping from an ingredient to its place in the flow shows the place in the middle of the screen and opens
  what is collapsed.
- Fixed: long names wrap inside their tile instead of running out of it.
- Fixed: "Switch the automation to the blueprint …" works right after "Make a blueprint from it".
- Fixed: a schedule block over midnight stays one block when it has extra values.

## 0.17.0-preview.1

The next release, complete, before it becomes the normal HomeAce Studio.

- New in the Navigation: "Blueprints", where every blueprint for automations and scripts reads in plain words.
- "Use" fills in a blueprint and gives you an automation or a script; later you change its values right in the flow.
- "Get blueprint" brings a blueprint from a link, a file or pasted text and checks it before anything is saved.
- "Make a blueprint from it" turns an automation or a script into your own blueprint and leaves the original as it is.
- In your own blueprints you change the name, the flow, the mode and what everyone picks for themselves.
- Every save of your own blueprint is a new version, and automations you leave on an older one keep running, also
  without HomeAce.
- The "Versions" tab compares the versions of your own blueprint and brings older ones back.
- "Share" shows what is personal in your blueprint before you export it as a file or copy it as text.
- "Depending on" picks a value by conditions while you fill in a blueprint, and "Try it out" shows the result without
  switching anything.
- Blueprints can be deleted like automations once nothing uses them.
- Formulas read as words in the flow, and their window shows the result right now.
- Schedule helpers get a weekly plan where you drag blocks.
- Template sensors and binary sensors can be created and changed here.
- "Show as light, cover …" shows a switch in Home Assistant as a light, a cover or another kind of device.
- Wide screens show "Properties" and "Dependencies" side by side.
- While you drag, every place you can drop on lights up from the start.
- Dragging a button or a remote into "When" lets you pick the press right away ("Event: …") or "Any event".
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

## 0.16.4-preview.1

- "Search everywhere" no longer stays silent when the hits elsewhere are of other kinds only: a search without hits
  then offers, for example, "Search everywhere: 3 entities" or "Search everywhere: 2 other entries", and a click
  widens the filter like "Show entities" and shows exactly these hits.

## 0.16.3-preview.1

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

## 0.16.2-preview.1

- Fixed: when Home Assistant is too slow to send its data, HomeAce Studio no longer stops and stays off. It says
  "Home Assistant did not answer in time. Reload to see whether it worked anyway." instead.
- Groundwork for the next release; nothing changes in how the app works.
- A request that is too large is now answered as such, instead of as a server error.

## 0.16.1-preview.1

- The window that opens on a chip in a flow stands out from the flow below: in dark mode it is a little lighter,
  and it has a frame in the accent color.
- Fixed: for an entity whose area comes from its device, a long device name no longer pushes the locked "Area"
  field ("Kitchen (from device …)") and the hint below it out of the "Identity" card. The text ends with "…", the
  whole text shows as a tooltip.
- When Home Assistant does not answer in time, the message now says so ("Home Assistant did not answer in time.
  Reload to see whether it worked anyway.") instead of "An unexpected error occurred."

## 0.16.0-preview.2

- Dragging shows a chip at the pointer: the row's icon, its name and "+N" for more ticked rows. Where it fits, it
  says in green what letting go does ("Drop: …"); where it does not, in grey, why. Letting go where it does not
  fit, or Escape, changes nothing and the chip flies back. Dragged rows stay in the list, dimmed. This works
  everywhere you drag: onto folders and areas, sorting folders, into flows, scenes and group members. A right click
  while dragging cancels it. Phones do not drag; a long press still opens the menu.
- While a group is open next to the list, rows that cannot join it are dimmed, with the reason as their tooltip. The
  new setting "Hide entities that don't fit an open group" (General, on by default) leaves them out of the
  "Entities" tab; the list says "N hidden: don't fit the group · Show". Going from one group to the next no longer
  flashes.
- The "Settings" tab has sections like "Properties": for a group "Kind of group", "Members" and "Behavior"; for
  other helpers by topic, for example "Range" and "Display" for a number.
- A member's name in a group opens its details. Every jump by link into another detail, from "Dependencies" or from
  a group's members, shows "← <where it came from>" at the top left; several jumps go back one by one, each to the
  tab it started from, from the check-up back to its card.
- Helpers in the list say which kind they are: "Helper · Number", "Helper · Counter", "Helper · Light group".
- The row under the mouse stands out in every theme. Ticked rows, the open row and the place you drag to keep their
  own color under the mouse.
- Fixed: the right-click menu no longer scrolls sideways with a long name, and it uses the window's height.
- Fixed: saving a group or helper and opening another one right away no longer shows the first one's members in
  the second.
- Fixed: deleting an entry also drops its unsaved changes, so no question about them comes up later.
- Fixed: "←" skips a place that was deleted or renamed in the meantime.
- Fixed: for an entity named like its device, the form no longer offers an area of its own that Home Assistant
  would refuse.
- Faster: starring an entity, a note, and changing several entities at once do less work.

## 0.16.0-preview.1

The next release, complete, before it becomes the normal HomeAce Studio.

- Group helpers can now be created and changed here. "New helper" has a tile "Group", and New → Group starts a
  group in the detail column; Home Assistant gets it only with "Create in HA". Add members by dragging them from
  the list or with "+ Member"; the first member decides the kind of group.
- The settings of a group helper can be changed: its members and their order, "Hide members", "All entities", and
  for sensor groups "Type" and "Ignore non-numeric". Taking out a hidden member asks whether to show it again. A
  group may not contain itself.
- "Combine into a group": tick entities in the list and make one group of them. Disabled entities are left out.
- Changing an entity ID also changes it in group helpers. A copy of a group leaves out members that are missing in
  Home Assistant and says how many; deleting a group says that the members it hid appear again.
- Entity details: a click on an entity opens "Properties" and "Dependencies". Change its name, icon, area, labels
  and entity ID, enable or disable it, hide it, give it aliases, a note and a star ("Favorite"), and under "Display
  in Home Assistant" set "Show as", the unit and "Decimal places". For an entity named like its device, "Change the
  device's area …" moves the device.
- Disabled entities are dimmed and marked "disabled"; "Hide disabled" takes them out of the list.
- Ticked entities: "Move to …", area, labels and "More …" (icon, favorite, hidden, enabled, "Show as", note) for all
  of them at once.
- One right-click menu for entries, entities, folders and areas: right click, a long press on the phone, "⋮" on a
  row, or Shift+F10. On ticked rows it applies to all ticked rows. In text fields the browser's own menu stays.
  "Good to know" has a new topic "Right-click menu".

## 0.15.7-preview.2

- Fixed: the "Properties" tab keeps what you type after "Save". When Home Assistant refused the save, or the saved
  entry arrived late, the next update could throw the typing away. Fields you did not touch still show what Home
  Assistant has.

## 0.15.7-preview.1

- Fixed: required fields are marked with *. "Create" and "Save to HA" stay clickable while one is empty: a click
  saves nothing, frames every empty required field, puts the cursor into the first one and says "Still missing: …"
  next to the button.
- Fixed: a new area without an icon could not be created; Home Assistant refused it.

## 0.15.6-preview.1

- Fixed: an automation or script that Home Assistant does not find, for example because it was just deleted, now
  reads "This entry no longer exists in Home Assistant." instead of an error, and the app's log stays quiet.
- Fixed: in Spanish, the name of an entity reads "Nombre descriptivo" with Home Assistant 2026.12, as on Home
  Assistant's own page; older versions keep "Nombre (alias)".

## 0.15.5-preview.1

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

## 0.15.4-preview.1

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

## 0.15.3-preview.1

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

## 0.15.2-preview.1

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

## 0.15.1-preview.1

- Automations and scripts made from a blueprint stay linked to it: the editor shows them read-only and
  names the blueprint; their inputs are changed in Home Assistant. Before, saving one in HomeAce Studio,
  even unchanged, turned it into a normal automation. One saved like that gets its blueprint back with
  "Versions → Starting point".
- Versions of a blueprint automation show the blueprint and each input, so a changed input no longer
  reads "no change to the flow".
- Automations, scripts and scenes deleted in Home Assistant show up in "Recently deleted" right away,
  not only after the next change in Home Assistant.

## 0.15.0-preview.5

- Bringing back an earlier version now always keeps the current one first, also right after a change in Home Assistant's editor.
- One damaged version file no longer stops versions from being kept for all other entries.
- The battery notification keeps working after its entity ID is renamed: it no longer counts as using every battery device itself, and opening or running it works again.
- A battery choice saved while the notification was being updated ("not watched", rules) is no longer lost.
- Less work in the background: the battery notification looks for new devices at most once a minute, and battery levels are not read while HomeAce is not on screen.
- Changes HomeAce makes on its own (updating references after a rename, keeping more runs, updating the battery notification) appear as HomeAce versions, not as changes from outside.
- Pressing Escape on a question inside the settings window ("discard changes?", "delete theme?") now closes only the question; the window and your theme draft stay.
- On phones, the settings list shows the name of your own theme instead of a technical text.
- A theme file with a broken colour value is now checked and shown with that colour replaced, instead of the import saying the check is not available; one damaged saved theme no longer hides all others.
- On phones, "Show" at the battery highlight in "What's new" opens the battery view, not only the list of check-up cards.

## 0.15.0-preview.4

- Deleting is safe: if HomeAce cannot keep the backup for "Recently deleted", nothing is deleted and it
  says so; the entry can still be deleted directly in Home Assistant.
- The battery type field closes when you click beside it or leave the battery view; before, it stayed
  open, also after switching away and back. Its suggestions now look like HomeAce.

## 0.15.0-preview.3

- Battery notification to several targets: tick each phone, "all phones" (new ones too), Home
  Assistant's own notification or other services. "Change targets" next to the switch changes only who
  gets the messages; the rest of the automation stays as it is in Home Assistant. A notification set
  up with an earlier Preview is brought up to date by itself, with its name kept.
- Scenes can be deleted like automations and scripts; they stay 30 days under "Recently deleted".
- The battery bar wraps tidily: in one line its controls sit on the right; on a narrow screen they move
  below the filters, with the notification on the right.

## 0.15.0-preview.2

- Choosing a folder looks like HomeAce everywhere: the battery notification ("Put in"), "New" for
  automations, scripts, scenes and helpers, "Move to …" and the category in the details. Type
  to filter, or pick from the folder tree; long lists no longer show in the browser's own style. Near
  the bottom of a window the list opens upwards.

## 0.15.0-preview.1

The next release, complete, for testing before it becomes the normal HomeAce Studio.

- Versions of automations, scripts and scenes: a new tab "Versions" keeps every change, also one made
  in Home Assistant's own editor or while HomeAce Studio was off. Saves within ten minutes count as
  one version; the footer says which one is open.
- Compare any version side by side with today or with the one before it, block by block, or only the
  changes. Bring a version back after a preview; today's state is kept as a version first, and
  entities renamed since are brought along.
- "Keep" holds on to up to ten versions under a name; the last 20 without a name stay.
- Recently deleted: automations, scripts and scenes deleted in HomeAce Studio or in Home Assistant
  stay 30 days under Check-up → "Recently deleted", with their versions, and come back with one
  click.
- Versions stay in the add-on's own folder and in Home Assistant's backups; they are never shared
  through the AI access.
- Batteries in the check-up: every device with a battery sensor, which are weak and which stopped
  reporting, and which automations, scripts and scenes use them. Rules for "silent" by label, device
  type, area or a piece of the name; battery types entered by you or read from Battery Notes. Devices
  can be left out; phones and tablets of the HA app are left out by default.
- Battery notification: set up from the battery view as a normal Home Assistant automation that also
  runs without HomeAce Studio. New battery devices are added by themselves; run by hand, it reports
  every device that is due right now (HomeAce asks first and says how many messages).
- The check-up shows its findings as cards: pick one on the left, the entries show on the right.
- The detail header names the entry's folder; one click shows that folder in the list.
- Every toggle shares one look and stays readable in every theme.
- Entity lists in flows show one chip per entity, five at first, the rest on demand.
- Deleting an automation or script says it can be restored from "Recently deleted" for 30 days.
- Fixed: a long folder name widened the navigation and cut the numbers off.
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
  A theme holds only colours; text that would be too faint is made readable.
- Settings on phones: the settings window lists its sections with their current values, each opens
  as a page with "‹ Settings", and "Good to know" topics open as pages. The back gesture or
  button goes back exactly one step. On wider screens the tabs show words only.
- New in "Good to know": "Sharing themes". "What is stored where" now names the theme, own themes
  and the brightness.
- Loading indicators: buttons that wait for Home Assistant (save, run, delete, restore, create, apply …)
  show a spinner after a short moment, keep their width and cannot be clicked twice; only the clicked
  button spins. Switches and entries moved to a folder show the result at once and go back with a
  message if Home Assistant refuses. Battery rules show a check mark next to the changed field once
  saved; a loading flow, scene or helper shows a thin bar.
- Long waits: after 8 seconds HomeAce says once that Home Assistant is answering slowly; after 60
  seconds it stops waiting and offers "Reload", which shows the real state.
- "Create automation" for battery notifications waits once, in the dialog, until the new automation
  is in the list.

## 0.14.2-preview.2

- The "Preview" mark in the top bar opens a short note: what the Preview is, what carries over to the
  normal app, and how to give feedback. A dot shows until you have opened it.
- Choosing a device or entity: after picking an area, the area list closes and the matches show at
  once. Long area lists scroll, and the window keeps its size.
- On narrow phones the top bar fits the screen again; below 420 px the name gives way, the logo stays.
- Link buttons such as "Give feedback" are no longer underlined.

## 0.14.2-preview.1

- Tidied up inside: clearer code under the hood, ready for the next features. Everything works and
  looks as in 0.14.1.
- New in the Preview: a small "Preview" mark in the top bar and "Give feedback" under About HomeAce.
