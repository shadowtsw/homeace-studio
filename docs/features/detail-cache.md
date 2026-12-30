# What the details remember

An entry or entity opened before stands there at once with what Home Assistant said about it last, and HA is asked
all the same (0.18). What stands there from before is never saved to HA until HA has answered.

The memory lives **only in the page**: never in `localStorage`, `sessionStorage` or IndexedDB. A reload, logging out
(in every window), another user and another language empty it.

## Where what lives

| What | Where |
| --- | --- |
| The memory itself, pure: remembering, old or fresh, order of requests, limits | `frontend/src/utils/detailCache/detailCache.ts` (`createDetailCache`), `records.ts` (age, who has to go), `staleMarks.ts` (what changed when), `fingerprint.ts` (same answer or not) |
| Numbers and the kinds of answer (`flow`, `dependencies`, `runs`, `versions`, `properties`) | `frontend/src/constants/detailCache.ts` |
| Which entry is open per kind, and whether what stands there waits for HA | `frontend/src/stores/detailCacheStore.ts` |
| The piece every store of a detail uses | `frontend/src/stores/remembered.ts` (`createRemembered`) |
| Its users | `composables/flow/useOpenFlow.ts` (part of `editorStore`), `dependenciesStore`, `tracesStore`, `versionsStore`, `entityDetailStore` |
| What a live message makes old | `frontend/src/utils/live/liveMessage.ts` (`staleAfter`), called first in `useLiveUpdates.take` |
| Emptying, protecting tabs and unsaved edits | `frontend/src/composables/studio/useDetailCacheCare.ts` |
| Renamed, handed on, gone | `useGoneEntries` → `detailCacheStore.follow` |
| The 60 minutes, coming back to the window | `frontend/src/composables/studio/useDetailReturn.ts` |
| Lock and hint | `composables/detailCache/useReconciling.ts`, `components/common/EarlierLine.vue`, `components/entities/EntityFormButtons.vue` |

## Flow of one opening

1. The store calls `remembered.open(id)`: the remembered answer goes on the page, or null (then it loads as before).
2. `remembered.ask(id)` gives the request a number, then HA is asked: **always**, also when nothing says it is old.
   There are not fewer requests than without the memory, and not more.
3. `remembered.keep(request, answer)`: the same data → the same object stays, and nothing is drawn again (an open menu,
   the focus and the scroll place stay). Other data → the new answer is shown.
4. HA does not answer (`isPassing`): the state from before stays, the page says so, and `useLoadAgain` asks again: with
   the next list, and once a minute (`loadIfFailed`, only what failed; Fund 146). HA says that the entry is gone: the state goes, the page behaves as without the memory.

## Old or fresh

Requests and changes share one row of numbers. An answer is fresh when the live stream was open and nothing about the
entry changed after it was **asked for**; an answer that was on its way during a change is old.

| What happens | What gets old |
| --- | --- |
| `changed` with IDs | everything of these entries, and the dependencies of all |
| `changed` with IDs, only switched | the runs of these entries |
| `changed` without IDs, unreadable, unknown type | everything |
| `run` | the runs of that entry |
| `groups` | the dependencies of all |
| `states` | nothing |
| Stream closed, HA starting (`LIST_STATE.starting`), lists outdated, window back on view, an ID was another entry's | everything |
| A blueprint saved, deleted or replaced by HomeAce | everything |
| A version brought back | everything of that entry; its flow is forgotten, it would show what was just replaced |

"Old" decides **only about the hint**. The lock does not look at it: a change nobody told us about (a lost message) would
otherwise be saved over. A file changed by hand is no such change: HA hands out what it has loaded, so the file counts
from "Neu laden" on, here as everywhere in HomeAce.

A remembered answer that counted as fresh and turns out different writes a warning to the console ("Remembered as up to
date, but Home Assistant has it otherwise"). It is a counter for us: a way of HA to change something is missing in the
table above.

## Lock and hint

- **Lock:** as long as HA has not answered about what is on the page, saving it is blocked with a reason (the app's way
  for a button that cannot act now, `useBlockedReason`). Flow footer; "Identität", "Ort", "Anzeige", "Sichtbarkeit" and
  aliases of an entity; "Zurückholen bestätigen" of a version. It mostly lasts under a tenth of a second.
  A click meanwhile saves nothing, not later either; its reason stays readable for 2 s (`briefBlockOf`, Fund 145).
- It hangs only on that answer, never on the state of a device.
- **Not locked:** star and note (HomeAce's own data; `applyOwn` does not count as HA's answer), and the forms that load
  their settings themselves with a base (scene, helper, blueprint values: they are not remembered).
- **Hint:** "Stand von vorhin. Wird mit Home Assistant abgeglichen …" stands at the bottom only when the state is known
  to be old **and** HA takes longer than 0.4 s (`EARLIER_NOTE_DELAY_MS`); otherwise it would flicker at every switch.
  "Home Assistant ist gerade nicht erreichbar. Du siehst den Stand von vorhin." comes at once. With unsaved edits the
  save footer says it instead of the line.
- Unsaved edits stay when HA's answer is different; the footer says so (`save.remoteChanged`), and the server checks
  `base` anyway. Never before the answer: edits and a state from before may differ by what HomeAce wrote itself
  meanwhile (a new entity ID).
- The cards "Identität" and "Ort" of an entry and of an entity keep what is typed in them too, and say the same sentence beside their buttons once HA has
  something else in an edited field (`isOvertakenInHa` of their forms, `utils/entries/overtaken.ts`, Fund 144): after
  the first answer as well as for a live change. Not for labels, ticks are applied to the ones of now. The sentence, the
  reason of the lock and the card's hint share one place that is held open, so nothing moves.

## Limits

12 entries (`DETAIL_CACHE_MAX_ENTRIES`; **0 switches the memory off**), 60 minutes without use, 1 million characters per
answer, 16 million together. The one unused for longest goes first, entries in open tabs late, entries with unsaved
edits last, and these never get too old.

Any key, click or input in the window is a use of the open entry. After more than an hour the entry on the page stays,
counts as old and is asked again once; nothing happens while something is dragged. Every 5 minutes (while on view) what
is too old is thrown away; that asks HA nothing.

## Recipe: a new kind of answer

1. Add it to `DETAIL_KIND`.
2. In its store: `createRemembered({ kind, load })`; `open` when the entry changes, `ask` before **every** request, `keep`
   with the answer, `put` with HA's answer to a save, `fail` in the error path. Never change a remembered object in place.
3. Ask which live messages change it and complete `staleAfter` and the table above.
4. Can something of it be saved? Lock it with `useReconciling({ entityId, kinds })` and `useBlockedReason`.
5. Tests: `stores/__tests__/detailCache.spec.ts` runs the same cases over every store.

## Pitfalls

- An entry is known by HA's own ID **and** its entity ID: whoever gets an entity ID handed on never shows the content of
  the one before. After a new entity ID nothing is remembered: the answers carry the old one.
- An answer asked for before the entry was forgotten must not bring it back (`forgettings`).
- `applyOwn` instead of `apply` for anything that is not HA's answer, or it would unlock saving.
- Coming back to a window after more than an hour can ask for the flow twice: the catch-up of the live updates and the
  hour. Harmless, the answers come in order.

Click cases (internals): `Werkzeuge/flow-probe/191-zwischenspeicher.mjs`, `191b-zwischenspeicher-ha.mjs`; times:
`Werkzeuge/tempo/tabs-messen.mjs`.
