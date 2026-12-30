# Open tabs in the detail column

Several entries stay open at once in the [detail column](../ui/detail.md), like tabs in a browser: the
user switches between them and comes back to where they were.

The user switches them off under "Allgemein" → "Tabs" (`settings.isTabsEnabled`, `PREFERENCES.tabsEnabled`, follows
the user, on at first); the topic "Tabs" in "Gut zu wissen" says how they behave.

Three things are called "tab". Keep them apart in names:

| What | In the code |
| --- | --- |
| Open tabs: several entries in the detail column (this page) | `detailTabsStore`, `utils/detailTabs/`, `OpenTab` |
| Tabs inside a detail: "Ablauf", "Eigenschaften", "Verlauf" … | `DETAIL_TAB`, `DetailTab`, `composables/useDetailTabs.ts` |
| Tabs of the browser (login in HomeAce's own container) | `authTabs`, `tabMessages` |

## Where what lives

| What | File |
| --- | --- |
| The rules as pure functions: open, add, close, switch, several at once, new entity ID, gone | `frontend/src/utils/detailTabs/tabList.ts` |
| The state, and how it and the selection follow each other | `frontend/src/stores/detailTabsStore.ts` |
| Where the detail shows a tab, and the card or blueprint it shows elsewhere | `frontend/src/composables/detailTabs/useTabPlace.ts` (part of the store) |
| The row: tabs, "x", "+", the keys; the details below it as its panel | `frontend/src/components/layout/detailTabs/OpenTabsRow.vue`, `OpenTabItem.vue`, `OpenTabsFrame.vue` (in `StudioView`) |
| Dragging onto a tab, beside the tabs, into the window of an empty tab | `frontend/src/composables/detailTabs/useTabDrop.ts` |
| Name, icon and colour of what is open | `frontend/src/composables/detailTabs/useOpenTabLook.ts`, also for the folded details (`DetailFoldRail`) |
| An empty tab | `frontend/src/components/entries/detail/EntryDetailEmpty.vue` |
| Ways back: the steps, and how one is put on top | `frontend/src/utils/detailTabs/trail.ts`; which of them still lead somewhere, "← …" itself: `stores/detailTrailStore.ts`, `composables/studio/useDetailBack.ts` |
| What a tab remembers, links and "←" in the list of tabs | `frontend/src/composables/detailTabs/useTabMemory.ts` (part of the store) |
| Which tab inside the detail and which run come back | `composables/useDetailTabs.ts` (entries), `composables/detailTabs/useEntityView.ts` (plain entities) |
| The place scrolled to | `frontend/src/composables/detailTabs/useKeptScroll.ts` |
| After a reload: reading the kept tabs, checking them, keeping every change | `frontend/src/composables/detailTabs/useKeptTabs.ts` (part of the store); the kept form and its strict reading: `utils/detailTabs/storedTabs.ts` |
| At most five tabs; the width without tabs | `frontend/src/constants/detailTabs.ts` |

## Rules

- **The selection stays the one truth.** Where the detail shows a tab, `studio.selectedEntityId` is the
  entry of the active tab, after every step. The app opens entries as ever through `studio.selectEntry`;
  the store follows (a `sync` watcher). It writes the selection only when the user acts on the tabs
  (`add`, `activate`, `close`, `replace`, `openMany`) and marks that write as its own.
- **One entry, one tab.** `openEntry` is the one rule for every way of opening: an entry open in some tab
  is shown there, else it takes the place of what the active tab shows. That goes for a click, arrow keys,
  a link, and what the app opens itself (a duplicate, an automation from a blueprint). There is no "in a
  new tab" for callers of `selectEntry`.
- **At most five.** `add` and `openMany` answer false instead of opening the sixth; `openMany` opens all
  or none.
- **Closing** hands over to the right neighbour, at the end to the left one. The last tab stays, empty.
- **Phones have no tabs** (`NO_OPEN_TABS_MEDIA_QUERY`). While the tabs rest (`isLive` false: switched
  off in the settings, or a phone) the list neither follows nor writes the selection. A list of one takes its place
  (`resting`): what is open, with the way back from it, as before there were tabs. Awake again, the list
  takes over what is open, like a click on it, and its way back.

## The row

- It stands above the details wherever they show a tab (`isLive && isTabPlace`), also with only one. It is
  40 px high and always there, so nothing below jumps when a tab opens or closes.
- **Names come from the lists**, never from the tab, so a new name shows at once. An entry has its own icon in
  the colour of its kind, a plain entity the grey icon of its domain. One line with "…", the whole name in the
  tooltip, with the entity ID where another entity has the same name.
- **The dot** is the one of the list (`useUnsavedWork().unsavedIds`). "x" never asks: unsaved edits stay with
  their entry, and the dot in the list still shows them.
- **Narrow details:** the tabs shrink together, none is hidden and nothing scrolls sideways. A tab below 84 px
  shows only icon and "x" (container query on the tab), the active one keeps 96 px for a piece of its name. Five
  fit into 380 px, the least the details get beside the list.
- **"+" with five open** is a button that cannot act now ([layout → Consistency](../ui/layout.md#consistency)): a
  click says why. The reason stands beside "+" where 440 px are free, else below the row, over the details. It never
  takes width from the tabs, and goes with a click elsewhere or once a tab is closed.
- **Keyboard:** the tabs are one stop of the tab key. ← → go round and show the tab at once, Home and End go to
  the first and the last. "x" and "+" are buttons of their own; after "x" the focus is on the tab shown now.
  ↑ ↓ still go through the list, and the active tab follows.
- Folded details have no row; the slim strip names the active tab.

## Dragging onto the tabs

The app's own drag ([layout → Consistency](../ui/layout.md#consistency), `useDragSession`); one answer for all
places in `useTabDrop`, so the light and the words never disagree. Entries and plain entities are taken, disabled
entities too: everything the details can open.

| Dropped on | One | Several ticked |
| --- | --- | --- |
| "+" or the free space of the row | a new tab, shown at once | a new tab for each that is not open yet, empty tabs used first, the last one shown; all or none |
| a tab | takes the place of what it shows, and the tab is shown | refused: one entry fits into a tab |
| the window of an empty tab | opens in this tab | refused the same way |

- **Open already** means a jump to its tab from every place, with five open too.
- **An empty tab and several rows:** it does not count as taken, the first of them goes into it (five on a
  fresh row give five tabs). One row alone gets a tab of its own, the empty one stays.
- **Refused** with five open (the words of "+") and with fewer free tabs than new entries ("Nur noch 2 Tabs frei").
- Replacing asks nothing: unsaved edits stay with their entry. Text typed under "Eigenschaften" and not saved is
  no draft and goes away, both as with a click in the list.
- **Gone since the drag began** (deleted in HA meanwhile): only what is left counts (`useKnownEntries.knownOf`); with
  nothing left the place refuses ("Diesen Eintrag gibt es in Home Assistant nicht mehr.").
- A window that shows something is no place for the tabs; what lies in it (flow, scene, group) keeps its own.
- Devices, areas, blueprints and blocks are refused with their usual words (`refusalKeyOf`), folders and tiles of an
  own blueprint are no business of the row.
- An outline takes no width: no tab moves while something is dragged. A tab that closes during the drag takes nothing.
- Entries HA does not have in its registry (YAML without an `id`) are dragged like any other since 0.18: a tab takes
  them, folders and areas say in grey why not ([list](../ui/list.md)).

## Pages without tabs

`isTabPlace` is false while the detail shows a page of its own: a blueprint being filled in
(`fillStore.fill`) or made (`own.fresh`), a new group (`NEW_GROUP_ID`), and in the nodes "Durchsicht" and
"Blueprints" while no entry is open (a card, a blueprint, import and share). The tabs wait behind it as
they are. When the page ends and nothing was opened, the active tab shows its entry again; an entry opened
from the page opens like any other.

**The empty tab in front.** "+" on an entry opened from a card, or "x" with an empty tab as the next one, shows
the empty tab although the navigation still stands on "Durchsicht" or "Blueprints" (`isEmptyInFront`, set in one
place: `apply` in the store). It goes with the next entry, with a card or a blueprint chosen on the left (also
the same one again: every `selectEntry` that is not the store's own ends it), and with a tab that shows something.
Whoever shows a page of these nodes asks `isPageShown` in `StudioDetail`, not only the category; the list on the
left marks its card or blueprint by the same rule (`isPageShown` in `StudioList`).

## Gone and renamed

`useGoneEntries` closes every tab with a gone entry (`dropGone`), also in the background; what the messages say
and when is in [detail → When the open entry is gone](../ui/detail.md#when-the-open-entry-is-gone-0170).

- **What shows then:** the neighbour, as with "x"; with the last tab an empty one. One exception: the open entry
  was opened from a card or a blueprint and the navigation still stands there. Then that page shows again
  (`pageBehind` in `useTabPlace`, the one place that decides it).
- While the tabs rest the detail is empty as before there were tabs; the waiting tabs lose the entry too.
- **A new entity ID** (`move`, called by `useGoneEntries` for everything a list shows, whoever renamed, and by
  `useRenameId` where no list did, each next to `useEntryDrafts.move`): the tab goes on with it in its place, with its
  view, its place scrolled to and its way back. `move` does not select the new ID: whoever renames does. Call `move`
  first, else the new ID opens as a fresh entry. The store keeps the old ID → new ID (`movedIds`), because the detail
  notes its place under the old one after the change.
- **All at once** (Fund 132). `move` takes a list: with `light.a` → `light.old` and `light.new` → `light.a` in one
  answer of HA, one after the other would put both under one ID. The tabs of gone entries close before, and no way back
  leads to them any more: their ID may be another entry's.
- **The ID of a plain entity taken by an entry** (a group takes over the ID of its lamp): the entry list knows the
  group's new ID, only the entity list knows the lamp's. The lamp's tab gives way and comes back under its new ID when
  that list is here (`useDisplacedTabs`), behind the others unless it was the shown one.
- A list that could not be loaded closes nothing: only an answer without the entry does. While HA restarts the
  answer keeps entries from YAML without `id` ([detail](../ui/detail.md#when-the-open-entry-is-gone-0170)): their
  tabs stay.

## After a reload

`homeace.openTabs` in the browser's storage: `{ "v": 1, "ids": ["automation.a", null], "registryIds": ["0f3c…", null],
"active": 0 }`. IDs (the entity ID and HA's own one, `registryId` in [api.md](../api.md)) and the active place,
nothing else: no names, no views, no ways back, no edits. A restored tab is one just opened. It belongs
to the device (like the folded blocks), whoever is logged in: only IDs, and everybody in HomeAce is an admin of the
same HA.

- **The storage is outside input.** `readStoredTabs` builds a fresh object: a text over 10 000 characters is not
  parsed, `v` is exactly 1, at most five, only entity IDs up to 255 characters or null, each once. Something wrong
  inside falls out without a word; HA's own ID counts as unknown then (letters and digits, at most 64), and the entity
  ID alone tells. Not readable at all: one empty tab, the hint "Deine offenen Tabs konnten nicht
  wiederhergestellt werden." once, and the value is replaced.
- **A one-way street.** Read once, when the store is made; after that only written. Another window that writes it
  changes nothing here; after a reload the last writer counts.
- **Written once, after the tick.** VueUse's storage ref misses a second value in the tick it has just written in. A
  list and the tab that follows it change one after the other in one tick, so an earlier write would keep the old ID.
- **The lists decide what is gone, not the start.** A restored ID waits (`isWaitingFor`) until a list has it. It is
  gone when the entry list and, if it is no entry, the entity list are whole (`LIST_STATE.whole`): answered, and not
  while HA was starting. Then its tab closes with "Ein Tab ist zu, weil sein Eintrag nicht mehr da ist." (without a
  name, there is none). One that only has a new entity ID, given in HA while the page was closed, stays and goes on with
  it, and the toast names the new ID; another entry under the old ID is not taken for it (Fund 132): until both lists
  are here such a tab waits like one nobody knows. A failed list closes nothing.
- **Nothing is written before that check**, so a start without HA loses no tab. The price: a tab closed while HA is
  still starting is back after the next reload.
- **A waiting tab** is called "Wird geladen …"; the window below says that Home Assistant is still starting when it
  is. It can be closed, and everything else opens as ever, however long HA takes.
- **Reading again:** `useListRetry` (studio page) asks for lists that are not whole after 5 s, then ever later, at
  most every 60 s. The live message for `homeassistant_started` is quicker, but a page that lost its connection just
  then never gets it.
- While the tabs rest (phone) nothing is opened and no hint shows; the check runs all the same.

## What a tab remembers

Coming back to a tab shows its entry as it was left. An entry just opened starts as ever: on the tab inside
the detail that was picked last, without a run, the box left as it is.

| Remembered | How |
| --- | --- |
| The tab inside the detail | noted on every change (`remember`), taken when the entry opens (`takeMemory`) |
| The run on the flow | its ID; the runs are read again (`traces.showAgain`). It opens no folded block anew (`isShownAgain` in `useRunFolds`); a run HA dropped meanwhile leaves the plain flow |
| The place scrolled to | read when the entry is left, set again once the content is long enough (`useKeptScroll`); wheel, click or key ends the waiting |
| The way back | `trail` of the tab. Switching tabs ends none, new content or closing does |

**Ways back.** A step is an entry or entity a link started from, or the card or blueprint an entry was
opened from (`PageStep`). So "← Lange nicht gelaufen" stands only on the tab opened from that card, not on
every tab while the navigation stands on "Durchsicht"; outside of that node the step is skipped.

- A link to an entry of **another tab** goes to that tab and puts the step on top of its own way. "←" goes
  back to the tab the link was in, as it was left. If that entry is in no tab any more, it opens in this
  one, on the tab inside the detail the link was on.
- While the tabs rest, only links make steps; card and blueprint go by the navigation (`useDetailBack`).

What HA answered about the entries of the tabs is remembered too, so a tab stands there at once and is compared with HA
quietly: [detail-cache.md](detail-cache.md).

**Not remembered, on purpose:** open windows and menus, the caret, "Alles rückgängig" of a scene that saves
by itself, a running scene preview (switching tabs is leaving the scene, so it is restored), and text typed
in the cards under "Eigenschaften" that is not saved. Unsaved edits of flows, helpers, scenes and groups are
kept per entry, with or without a tab ([detail.md](../ui/detail.md#pitfalls)).

## Pitfalls

- What is shown and what is remembered belong together only once the entry has started (`startedId` in
  `useDetailTabs`): between the change of the entry and its watcher, `activeTab` is still the one of the
  entry before.
- `traces.load` forgets the shown run only when it is for another entry than the last call, so a second
  request before the first answer does not lose a run that waits for it.

- **Order when a page opens:** choose the node (`studio.selectCategory`) before `selectEntry(null)`. The
  other way round the store takes the null for "the user closed this entry" and empties the tab. Every
  writer does it in this order today.
- Coming back to the tab is a normal watcher, not `sync`: leaving a page takes several steps, and an entry
  opened in the same go must win.
- Only entity IDs get into a tab (`ENTITY_ID`), so a new page with an ID of its own is a page without tabs
  by itself.
