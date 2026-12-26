# Navigation column

The left column. It holds the special nodes at the top, a switch between **folders** (HA categories) and
**areas**, and the tree of the chosen mode. A selected node filters the [list](list.md).

## Where what lives

| What | File |
| --- | --- |
| Column frame: special nodes, mode switch, folder heading, folder tree, "Ohne Kategorie" | `components/categories/CategoryTree.vue`; the nodes "Alle", favorites, blueprints and check-up in `CategoryTreeShortcuts.vue`, one special node in `CategoryTreeSpecial.vue` |
| One folder (recursive): twisty, icon with color, count, hover actions, drop target, sorting by drag | `components/categories/CategoryTreeNode.vue` (the folder and its subfolders), its row in `CategoryTreeRow.vue`, its tools in `CategoryTreeNodeActions.vue` |
| Area view: list of areas, "Ohne Bereich", tidy-up card | `components/areas/AreaNav.vue`, `AreaNavNode.vue` |
| Hints above the folders (AI plans, tidy-up assistant) | `components/ai/AiPlanHint.vue`, `components/cleanup/CleanupHint.vue` (slot `#notices`) |
| Folder tree from category paths | `utils/categories/categoryTree.ts` (`buildCategoryTree`, `flattenCategoryPaths`) |
| Own folder order | `utils/categories/folderOrder.ts` (`applyFolderOrder`, `moveSibling`, `parentOf`) |
| Path helpers (same rules as the backend) | `utils/categories/categoryPath.ts` (`isSameOrBelow`, `replacePathPrefix`, `folderColor`, …) |
| Empty folders, colors and order (overlay) | `stores/foldersStore.ts`, `services/foldersService.ts` |
| Dropping list rows on a node | `composables/dragDrop/useEntryDropTarget.ts`, `composables/dragDrop/useDragSession.ts` |
| Dragging a folder to sort it among its siblings | `composables/dragDrop/useFolderDrag.ts` (`useFolderDrag`) |

## Selections

`studio.category` holds the selected node as a string:

| Value | Meaning |
| --- | --- |
| `"Haus/Terrasse"` | a folder; includes everything below it (`Haus` matches `Haus/Terrasse`, not `Hausflur`) |
| `CATEGORY_FILTER.all` / `.favorites` / `.uncategorized` | special nodes (`__all`, …) |
| `CATEGORY_FILTER.checkup` | not a filter: the list column shows `CheckupList` instead of `EntryList` |
| `CATEGORY_FILTER.blueprints` | not a filter: the list column shows `BlueprintList`, the detail the open blueprint ([blueprints](../features/blueprints.md)) |
| `areaFilter(areaId)` → `"__area:<id>"`, `areaFilter(null)` → `"__area:"` | an area, or "no area" |

Use `isSpecialCategory()` and `areaOfFilter()` from `utils/entries/entryFilter.ts` to tell them apart. Never
compare against the prefix by hand. Changing the selection or the scope tab clears the ticked rows
(`studioStore`).

## Folder tree

- The warning sign at "Blueprints" (broken blueprints, 0.17.3 Fund 58) is red (`--err`) like the other error signs.
  `CategoryTreeSpecial` makes every symbol in its slot faint (`:deep(.mdi)`), so `.category-tree__broken` needs the
  more specific selector in `CategoryTreeShortcuts.vue`. The green check of a clean check-up badge sat under the
  same rule and is now green (`--ok`) too. Only these two symbols in the slots are `.mdi` (all five nodes looked at).
- Built in `useStudioData.tree`: `buildCategoryTree(paths of the chosen filters, saved empty folders, paths
  of all scopes)`, then `applyFolderOrder`. Counts follow the filters (plain entities count while
  "Entitäten" is chosen), but folders of other scopes stay, so the tree keeps its shape when you switch.
  Folders that only hold plain entities are part of the shape too.
- A folder the chosen filter finds nothing in (count 0) is faded (`isEmptyInFilter`), the user's own
  empty folders too; it still opens and takes drops. Until 0.14.1 own folders stayed bright, so
  "Sensoren 0" bright next to "Heizung 0" faded looked like two different states. "Zahlen und blasse
  Ordner" in "Gut zu wissen" explains counts and faded folders to users.
- Node flags (`CategoryNode`): `isFolderOnly` (no entry directly here; HA has no such category),
  `isSavedFolder` (user's empty folder from the overlay), `isCategory` (HA has this category in some scope).
- Only a saved, empty folder without children and without an HA category can be deleted (`canDeleteFolder` in `utils/categories/categoryTree.ts`).
  Folders with entries disappear with their last entry.
- Expanded nodes are local UI state of `CategoryTree` (`expandedPaths`). Selecting a node from elsewhere
  (a new folder, the list) opens the tree down to it.
- Every row of the navigation is 30 px high with 2 px of air (38 px on touch, `pointer: coarse`), one pitch of 32 px (40 px on touch) for every row (owner 24.12.: folder rows as long as before 0.17.3, the fixed rows and areas, 34 px before, 2 px shorter; on touch they grew from 32 to 38 px like the folder rows): folder rows get the air by `margin-top` (they are in block lists, 0.17.3), "Ohne Kategorie", the fixed rows on top and the areas by the 2 px `gap` of their grid (`CategoryTreeRow`, `CategoryTreeSpecial`, `AreaNavNode`). Smaller parts stay: the twisty (22 px, 32 px on touch), the tool buttons, the rename field (26 px).
- Hover actions on a node: new subfolder, color, rename (dialog), delete, and "⋮" for the context menu. On touch (`hover: none`) a folder row shows only the count and "⋮" so the name stays readable; the four tools are lines of the "⋮" menu
  ([layout.md](layout.md#context-menu)), which offers the same plus "Aus Blueprint …" (the blueprints as
  its next step, filled in into this folder, [../features/blueprints.md](../features/blueprints.md)) and a
  note why a folder cannot be removed.
  A right click or a long press opens it too. Double-clicking the name renames it inline
  (`InlineNameInput`, `actions.inlineRenamingPath`).
- Colors are inherited: `folderColor()` takes the nearest colored parent.

## Drag and drop

All drags are the app's own pointer drags (`composables/dragDrop/useDragSession.ts`, `pressToDrag`),
told apart by `DRAG_KIND`. A press of the mouse or a pen becomes a drag only after **10 px**
(`DRAG_START_PX`, 0.17.0, Demo-Fund 4: with 5 px a shaky click slipped a folder into another
unnoticed); less stays a click and opens the row. No hold time, so a wanted drag starts at once.
Touch does not drag rows (a long press opens the context menu). The schedule's time line uses the same
number for mouse and pen and keeps 4 px for a finger; the column splitter (`PaneSplitter`) follows at
once, because pressing it means nothing else.

- **Plain entity → node** (`DRAG_KIND.entity`): puts the entity into that folder, or takes it out on
  "Ohne Kategorie" (`actions.moveEntity`, `POST /api/entities/:id/move`). Areas do not take plain
  entities: `useEntryDropTarget` only accepts them where a second handler is given.
- **List row → node** (`DRAG_KIND.entry`): moves the entry into that folder, or onto "Ohne Kategorie"
  (`path` null). If the row is ticked together with others, all ticked rows move (`dropEntry` in
  StudioNav). In the area view, dropping sets the entry's own area (`dropOnArea`).
- **Folder → sibling folder** (`DRAG_KIND.folder`, `useFolderDrag`): sorts folders, only among
  siblings. StudioNav `reorderFolder` saves the whole sibling list (`actions.saveOrder`). "A–Z" in the
  heading resets the order (it only shows while an own order exists).

Every drop on a folder, "Ohne Kategorie", an area or "Ohne Bereich" offers "Rückgängig" in its message
(0.17.0, Demo-Fund 4), the folder sorting too. Undo puts each row back where it lay itself (ticked rows
from different folders each into their own; `utils/categories/moveBack.ts` groups them), only what
really moved; then "Rückgängig gemacht" or what could not go back. The same holds for "Verschieben" and
"Bereich setzen" from a menu or the bulk bar, because they run the same actions (`useEntryMoves`,
`useEntityBulkMove`, `useAreaActions.setOwnArea`). The list of all drop places and their undo:
[layout.md → Undo after a drop](layout.md#consistency).
- **Blueprint → folder** (`DRAG_KIND.blueprint`, 0.17-Fund 4): a usable row of `BlueprintList` onto a
  folder opens the filling in with that folder in the card "Ort" (`blueprint` option of
  `useEntryDropTarget`, `useFillFrom`). Areas and "Ohne Kategorie" refuse it in grey; a blueprint key
  never reaches `dropEntry`.
- **Tile of an own blueprint → node** (`DRAG_KIND.place`, 0.17.3): never taken. Folders, "Ohne
  Kategorie", areas and "Ohne Bereich" step back from the start of the drag and say in grey "Eine
  Kachel geht nur in eine Gruppe ihrer Blueprint" (`answer` in `useEntryDropTarget`; see
  [blueprints.md](../features/blueprints.md), "A tile dragged over the navigation").

## Area view

- `settings.navMode` (`folders` | `areas`) is kept in the browser. Switching to areas selects the first
  area. Switching back turns an area selection into "all" (`setNavMode`).
- `useStudioData.areaNav` lists every HA area, also empty ones (they are drop targets). Areas with entries
  in the scope come first, then the rest by name; an area with 0 shows its name grey. An entry counts in each area it belongs to: its own area,
  or derived ones, see [../features/areas.md](../features/areas.md).
- An area node has edit, delete and "⋮" on hover (on touch every area row with actions, chosen or not, shows only the count and "⋮" like a folder row; edit and delete are in the menu); its context menu ([layout.md](layout.md#context-menu))
  offers editing and deleting. "Ohne Bereich" has nothing to offer, its menu shows the placeholder.
- The tidy-up card ("Ordnung in einem Klick") shows while entries without a folder have an area
  (`looseAreaCount`). It opens `AreaTidyDialog`.

## Pitfalls

- A folder path is also the HA category name. Renaming a folder renames HA categories in every scope,
  see [../features/folders.md](../features/folders.md).
- **Dialogs that name a taken name hold the list from the moment they opened** (0.17.3): the rename dialog
  (`RenameCategoryDialog`, "Ordner gibt es schon"), "Neuer Ordner" (`NewFolderDialog`) and the area dialog
  (`AreaDialog`, "Name gibt es schon") check against the folder paths or areas they saw when they opened, not against
  their own result: while the save runs the new name is already in the live list and would flash the hint. "Entity-ID
  ändern" (`RenameEntityDialog`) has to load its ID list after opening, so it keeps the verdict from the click while
  `isBusy` is on instead. A name taken by another device while the dialog is open is caught by the server (409).
- `CategoryTreeNode` re-emits every event of its row (`CategoryTreeRow`) and of its subfolders. A new event has to
  be added at every level (`CategoryTreeRow` → `CategoryTreeNode` → `CategoryTree` → StudioNav).
