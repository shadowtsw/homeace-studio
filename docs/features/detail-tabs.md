# Open tabs in the detail column

Several entries stay open at once in the [detail column](../ui/detail.md), like tabs in a browser: the
user switches between them and comes back to where they were.

**State of the work (0.18):** the state is there, tested and switched off (`isEnabled` in
`detailTabsStore` is false). The row with the tabs is not built yet, so the app shows one open entry as
before.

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
- **Phones have no tabs** (`NO_OPEN_TABS_MEDIA_QUERY`). While the tabs rest (`isLive` false: switched off
  or a phone) the store neither follows nor writes the selection. Awake again, it takes over what is open,
  like a click on it.

## Pages without tabs

`isTabPlace` is false while the detail shows a page of its own: a blueprint being filled in
(`fillStore.fill`) or made (`own.fresh`), a new group (`NEW_GROUP_ID`), and in the nodes "Durchsicht" and
"Blueprints" while no entry is open (a card, a blueprint, import and share). The tabs wait behind it as
they are. When the page ends and nothing was opened, the active tab shows its entry again; an entry opened
from the page opens like any other.

## Pitfalls

- **Order when a page opens:** choose the node (`studio.selectCategory`) before `selectEntry(null)`. The
  other way round the store takes the null for "the user closed this entry" and empties the tab. Every
  writer does it in this order today.
- Coming back to the tab is a normal watcher, not `sync`: leaving a page takes several steps, and an entry
  opened in the same go must win.
- Only entity IDs get into a tab (`ENTITY_ID`), so a new page with an ID of its own is a page without tabs
  by itself.
- `move` (new entity ID) does not select the new ID: whoever renames does (`useRenameId`,
  `useFailedRenames`). Call `move` first, else the new ID opens as a fresh entry. Neither `move` nor
  `dropGone` is called by the app yet.
