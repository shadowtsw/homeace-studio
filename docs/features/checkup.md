# Check-up

"What needs a look", without any setup. It is the special node "Check-up" in the navigation, plus a
banner above the tabs of an affected entry.

## Overview of cards

The list column shows cards, the detail column the content of the chosen one (owner 28.11.: all cards
work the same). One card per kind of finding, then "Kürzlich gelöscht"; the battery card joins with the
battery overview. All cards are always shown, in the same places; those without anything to do fade
(like empty folders). The number on "Durchsicht" in the navigation counts the findings, not the trash.

- Opening the check-up shows the first card with something to do (`defaultCard`); a picked card stays.
  On phones the cards come first, a card's content as the detail layer.
- A finding's "Öffnen" shows the entry in the detail column; its header says "‹ <card>" and leads back
  to the card (`backLabel` on `EntryDetail`; on phones the header arrow does the same).
- "Neu" marks cards new in the running minor version (`CHECKUP_CARD_NEW_IN`, `isNewIn`). "Name in der
  Datei weicht ab" came with the patch 0.17.3 and is marked `0.17`: it says "Neu" while 0.17.x runs and
  loses it with 0.18.

## Findings

`analyzeCheckup` (`backend/src/checkup/checkup-analysis.ts`, pure). Kinds in display order:

| Kind | Meaning |
| --- | --- |
| `standStill` | an automation or script HA cannot run because of its blueprint: file missing, file broken, a step of the blueprint itself not filled in, a required value missing, or HA refuses what it makes with the values (`BlueprintStandStillService`, 0.17, the last reasons apart since 0.17.2); since 0.17.3 also an automation HA shows as on that never starts, because a trigger of its blueprint reads a value it gives a helper (`fixedOnly`, Fund 80); no `stale` for it. Texts for card and banner: `composables/texts/useStillText.ts` (a switched-off one gets its own band, without "obwohl es an ist": `fixedOnlyOff`, Fund 103); the button "Wert eintragen" only when a value is missing or must be fixed |
| `behind` | an automation or script on an older version of an own blueprint (a frozen copy, `OwnVersionMarksService`, 0.17); allowed, no fault: the card offers to move it on |
| `gone` | a flow names an entity HA no longer has (its chips show in red, `markGoneChips`) |
| `unavailable` | a flow names an entity that is unavailable right now |
| `failed` | the newest run of an automation or script ended with an error |
| `unused` | a storage helper (or `schedule`) no automation or script uses, one disabled in HA included, and no formula of a template helper names (0.18.0, Fund 201, [dependencies.md](dependencies.md#template-helpers)) (`CHECKED_HELPER_DOMAINS`), created at least `UNUSED_GRACE_DAYS` (7) days ago. Disabled flows HomeAce could not read (a package, or HA did not hand the file out) cannot be counted: the overview carries them as `unread` and the card says "Nicht gelesen: …" below its rows (`UnreadFlowsHint`, the sentences of the tab "Abhängigkeiten"; 0.17.3), and so does the banner on the helper (0.18.0). A template helper whose formulas could not be read is in the same list |
| `stale` | an automation that has not run for `STALE_AFTER_DAYS` (30) days; one that never ran counts from its creation |
| `nameInFile` | the entry's own file still says an older name than the entry (renamed before 0.17.3) and HomeAce can write it (0.17.3, question 4b). Also for flows disabled in HA; not for packages or a flow with a large unquoted number. Counted on "Durchsicht", no banner (the name field under "Eigenschaften" offers "Angleichen"). The card shows "Alle angleichen (n)" above the rows and "Angleichen" per row: the rows are the preview, exactly they go, in parts of 25 (`useAlignNames`), and the server writes nothing that changed since. On a slow Home Assistant the server answers a part after about 20 s with the rows it did not start (`later`, `ALIGN_PART_MS`); they lead the next part, so the button counts in smaller steps and the page never waits its 60 s. After a run the card says what was aligned and what not, each row left says why (`useCheckupNames`, `CheckupNamesBar`, `CheckupNameNotes`): a row that was never sent says „Nicht versucht …“, only one that was sent and not answered „… keine Antwort bekommen“. After a part without an answer the number in „Abgebrochen, n angeglichen“ is counted from the card as the check-up reads it again (rows of the run that are gone), not from the answers: the server may have written a part the page no longer waited for. A row whose automation or script runs right now says „Läuft gerade: Angleichen bricht den Durchlauf ab“ before the click, a hint, never a lock (question 6; `composables/checkup/useRunningRows.ts`, one `POST …/flows/running` for the card every 5 s). The card's hint (`checkup.hints.nameInFile`, always there, so nothing moves) says before the click that Home Assistant rewrites the file and comments written into it by hand are lost, as with every save through HA (Session 152, question 7). The scan: `checkup/names-in-files.service.ts` (a read is remembered while HA says the same about the name, and forgotten when HomeAce writes the name or an "Angleichen" did not write it), the decision `entries/names/name-in-file.ts` (`nameInFileState` with the registry name: the field under "Eigenschaften" and the card decide by the same condition) |

HomeAce's own battery notification gets no `gone` or `unavailable` finding (`CheckupService`): it
names every battery device, so an unavailable or removed one is what it exists for; the battery card
shows those devices ([battery.md](battery.md)).

The creation time is the entity registry's `created_at` (`createdTimes`), which HA has since 2024.7.
Entities older than that carry the time of HA's update or 0; without it, an entry counts as old and
gets no grace.

`collectEntityRefs` finds plain entity IDs in `entity_id` fields (also targets and lists) and directly
called scripts (`action: script.x`). Values with templates or `!input` are skipped. Template and group
helpers are left out of `unused`, because they often only feed dashboards, which HomeAce Studio cannot
see.

## Where what lives

| What | File |
| --- | --- |
| Analysis | `backend/src/checkup/checkup-analysis.ts` |
| Findings per snapshot, ignore list | `backend/src/checkup/checkup.service.ts`, `checkup.controller.ts` (`GET /api/checkup`, `POST/DELETE /api/checkup/ignore`) |
| Shared data (entries, states, registry, every flow config, newest run per flow; 20 s cache, cleared by live changes). Flows disabled in HA are apart in `disabledConfigs` (0.17.3). The check-up reads them for one thing only: a helper a disabled flow names counts as used, like in the tab "Abhängigkeiten" (the same read of the snapshot; the card contradicted the tab before). Disabled entries themselves are still skipped, and "disabled" is the registry's `disabled_by`, never a state | `backend/src/snapshot/home-snapshot.service.ts` |
| Second line of a row (why it is there) | `composables/texts/useCheckupReason.ts` |
| Cards in the list column | `frontend/src/components/checkup/CheckupList.vue`, cards in `constants/checkup.ts`, choice in `utils/checkup/cards.ts` |
| A card's content in the detail column (findings with "Öffnen" and ignore, restore hidden; or the trash) | `frontend/src/components/checkup/CheckupCardView.vue`, `CheckupTrash.vue`; switched in `components/layout/StudioDetail.vue` |
| Banner in the detail (to the flow, to the history, turn off, delete, ignore) | `frontend/src/components/checkup/CheckupBanner.vue` |
| Store (`findings`, `trash`, `card`, `countOf`, `count` without quiet kinds, `findingsFor(entityId)` without kinds that have no banner; `QUIET_CHECKUP_KINDS` = `behind`, `BANNERLESS_CHECKUP_KINDS` = those and `nameInFile`) | `frontend/src/stores/checkupStore.ts`, `services/checkupService.ts` |

## Recently deleted

The card "Kürzlich gelöscht" shows deleted automations, scripts and scenes for 30 days, with when and
where they were deleted, how many versions they keep and the days left (warning colour from 7 days).
"Wiederherstellen" creates the entry in HA again and opens it (`components/checkup/CheckupTrash.vue`, the
list in `checkupStore.trash`, loaded with the findings; model and caveats in
[versions.md](versions.md#trash-kürzlich-gelöscht)).

## Rules

- Ignored findings are kept in `overlay.checkupIgnored` as `<kind>:<entityId>`.
- The check-up reloads after every real change, after an automation or script was switched or ran, and when its view
  opens.
- The card's content shows while neither an entry nor a plain entity is open (`StudioDetail.vue`). Both
  opened from a card, or by a link from there (a group's member, "Abhängigkeiten"), lead back with
  "← <link source>" step by step, then "← <card>".
- A new kind needs: `CHECKUP_KIND` (backend) and the frontend type, an icon in `CHECKUP_CARD_ICON`, a
  reason text in `useCheckupReason`, texts `checkup.kinds.*` / `checkup.hints.*` /
  `checkup.cards.*` / `checkup.rows.*` in all five locales, and banner actions if they make sense.
