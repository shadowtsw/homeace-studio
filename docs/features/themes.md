# Themes

Themes give HomeAce Studio other colours: the same CSS variables of `styles/tokens.css`, other values.
Only HomeAce's own look, never HA dashboard themes. The settings window has the page "Aussehen" (second
section): the brightness for this device and the theme for the user. The layout of the window is in
[../ui/layout.md](../ui/layout.md#settings-window).

## Model

- **A theme has a light and a dark version** (`ThemeDefinition` in `utils/themes/builtInThemes.ts`). A
  version is seven colours (`ThemeColors`): background, surface, text, accent, and the colours of the
  flow sections `flowWhen`, `flowIf`, `flowThen` ("Wenn", "Und nur wenn", "Dann"). Everything else is
  derived (`deriveTokens` in `utils/themes/tokens.ts`). A theme may have one version only (Mitternacht is
  dark only); then the brightness switch is locked and says why.
- **Brightness** Hell / Dunkel / System only picks the version. It depends on the device (a wall tablet
  light, a phone dark), so it is `PREFERENCES.colorMode` with scope device. The **theme** is
  `PREFERENCES.theme`, scope user: it follows the HA user like the language.
- **Standard is today's HomeAce, value for value** (`STANDARD_TOKENS`), not derived: whoever picks no
  theme sees no change. `styles/tokens.css` holds the same values for the first paint, before the app
  runs; `utils/themes/__tests__/themes.spec.ts` keeps both equal. Change a Standard colour in both.
- **Flow sections have tokens of their own**: `--flow-when`, `--flow-if`, `--flow-then` (each with
  `-soft`). They keep their family (orange, teal, blue) in every theme, also where the accent is another
  colour (Wald: green accent, blue "Dann"). `FlowView.vue` and the version comparison use them.
- **Text on the filled flow labels** ("WENN", "UND NUR WENN", "DANN", the drop hint) has a token per
  flow colour: `--on-flow-when`, `--on-flow-if`, `--on-flow-then`, light or dark, whichever reads
  better on that colour. Not the accent's `--on-accent`: an own theme with light flow colours and a dark
  accent would put white on light. One colour for all three is not enough either: on a mid-grey surface
  one flow colour can be almost white and another almost black. In Standard all three equal
  `--on-accent`, so its labels look as before (only the drop hint in dark became dark text on orange).
- **Kinds of entries** in lists and filters: automation follows "Wenn", helper follows "Und nur wenn"
  (as before). Script (purple) and scene (pink) keep Standard's colour of the version; their soft
  backgrounds are mixed onto the theme's surface.
- **Blueprints** have a pair like a kind (0.17.3, owner 22.12.): `--kind-blueprint` /
  `--kind-blueprint-soft`, class `.kind-blueprint` (`styles/base.css`), a green of its own (Standard:
  light `#34691a` on `#e4f1da`, dark `#9ccf6b` on `#1f2e14`). **It works like script and scene**
  (owner 23.12.): the green is none of a theme's seven colours, so every derived theme takes
  Standard's of the version (`SHARED_COLORS`) and mixes its soft ground onto its own surface. The
  ready-made themes, own themes and "Wie mein HA" go the same way; a copy of Fjord looks like Fjord,
  and the chip is never the green of "in Ordnung" beside it. Text stands on the soft ground (the
  chip "Aus Blueprint: …"): it reaches 4.5 : 1 in every ready-made theme and with HA's own colours
  (5.2 to 8.3 : 1, test), and the pair has a floor of its own (below). On an odd surface (a mid
  grey) the soft ground would swallow the colour, so it stays the plain surface there. A file may
  set both as fine-tuned values. Where it is used: [../ui/detail.md](../ui/detail.md),
  [blueprints.md](blueprints.md).
- **Floor** (`MIN_CONTRAST` = 2 : 1): checked on the end result for text on background and surface, quiet
  text, accent, text on accent buttons, the flow, kind and state colours on the surface, the label text
  on each flow colour, the blueprint colour on its soft ground (`FLOOR_PAIRS`; a file that sets
  both to the same grey keeps the colour, its ground is dropped and named in the check report).
  Derived colours below it are moved in lightness (`ensureContrast`), so every theme stays
  readable, the settings window included. The ready-made themes reach at least 4.5 : 1 for text (test).
- **Hover of clickable rows** (`--hover`, owner 05.12.: „der hover marker ist etwas unscheinbar“): the
  theme's text as `rgba(…)`, see-through, so one value works on every ground. `hoverOf` picks the share
  in steps of 0.01 until the row stands out by `HOVER_CONTRAST` (1.3 : 1) on `--bg`, `--surface`,
  `--surface-2` and `--sunken` alike: dark versions get lighter rows, light ones darker. Before, the rows
  used `--sunken` or `--surface`, which in dark Standard stood out by about 1.06 : 1. Standard holds the
  derived values literally (light 14 %, dark 12 %). It is no fine-tuned token and is computed again after
  fine-tuned values, so it always fits the theme in the end; the test checks every ready-made version, HA-
  like colours and odd own ones. Which rows use it: [../ui/layout.md](../ui/layout.md#consistency).
- **Raised ground** (`--surface-raised`, owner 07.12., dummy version 74): the ground of a small window
  on top of a card, today the chip editor (`ChipEditorPopover.vue`), so it stands out from the flow
  below. Light versions keep the surface (white stays white); dark ones mix 8 % text into the surface
  (`raisedSurface`), less where text, quiet text or accent would fall below the floor (`FLOOR_PAIRS`).
  Standard holds the dummy's value (dark `#262d3a`). The window sets `--surface` to it inside, so its
  buttons and chips sit on the same ground, and adds an accent frame (1 px accent plus a 35 % ring).
  The test checks every ready-made version: text, hover rows and the step from the card.
- **Fine-tuned values** (prepared pro mode, no UI): single tokens per version on top of the derived ones
  (`fineTokens.light` / `.dark`). One that adds a pair below the floor is dropped (`withFineTokens`
  reports it). Found in the dummy: a white `--bg` made the dark version unreadable.
- **Applying**: `stores/themeStore.ts` sets every token of the chosen theme inline on `<html>` and its
  `color-scheme`, so every `var(--…)` follows at once. App.vue creates the store before the first picture.
  An unknown or broken stored theme (another device's newer one, a typo) shows Standard.
- **Escape hatch**: `…?theme=standard` (before the `#`) chooses Standard and keeps it as the user's theme,
  also over a value the backend brings later, until the user picks a theme. It works on the direct port
  and in a new tab; inside the HA panel the address is HA's, so the kept choice is what repairs the
  panel (owner 29.11., review B1-02), and the floor keeps every theme readable meanwhile. Own themes stay.

## Own themes

- "Meine Themes" on the page "Aussehen": themes the user imported (later also made in the editor).
  **Per HA user** in the overlay (`userThemes`, `GET/POST/DELETE /api/themes`, [../api.md](../api.md)),
  at most 20 (`MAX_OWN_THEMES`). Without a HA user (direct port, demo) only in this browser. The
  browser always keeps a copy (`PREFERENCES.ownThemes`), so they show at once on the next start; the
  backend's list replaces it (`stores/ownThemesStore.ts`). Whatever comes from storage or the backend
  is checked again (`readOwnThemes`).
- The chosen theme is the preference `theme` with the own theme's id (`own-` + twelve hex digits). A
  deleted or unknown id shows Standard; deleting the theme that is on switches to Standard.
- A name another own theme has gets " (2)" (`uniqueThemeName`); nothing is ever overwritten.

## Import

Never silent: a file or pasted text goes through the **gate**, the page "Theme importieren" (a step
below "Aussehen" in the history, `SETTINGS_SUB_PAGE.themeImport`) shows a preview of both versions with
the **check report**, and only "Übernehmen" keeps the theme and puts it on.

- **Gate** (`utils/themes/themeGate.ts`): the size is checked before anything is read (64 KB,
  `File.size`), then the text goes to a Web Worker of its own (`themeCheck.worker.ts`) with a 2 s
  limit; the worker is ended afterwards. If it cannot start, nothing is taken over (no check without
  the gate). The worker's answer is checked once more in the page (`readGateAnswer`): the theme again
  with `checkThemeValue`, the report only with known kinds and codes and short plain-text values.
- **Check** (`core/themes/checkTheme.ts`, the same in the backend): the marker `"homeace-theme": 1`
  (older versions are converted later, newer ones refused), only known fields (unknown ones are named
  and dropped, `__proto__` included), colours only `#rrggbb`, a missing colour from Standard, an
  invalid one replaced, names as plain text (no HTML, no invisible or direction characters, at most
  40), fine-tuned values only for known colour tokens. A new object is built from what passed; the
  original text never reaches the app. A missing dark version is derived (`deriveDarkColors`).
- **The token list is the allow-list** (`THEME_TOKENS`, `FINE_TOKENS` without scrim, shadow and
  hover): a new token is a new name a file from a forum may set, as `#rrggbb` only. The format does
  not change for it (`THEME_FILE_VERSION` stays 1, 0.17.3: `--kind-blueprint` and `-soft`): a file
  without the name stays valid as it is, and an older app names and drops a name it does not know
  yet (`fineTokenDropped`). `core/themes/__tests__/checkTheme.spec.ts` writes the allowed names out,
  so the list cannot grow as a side effect.
- **Report**: codes from the check plus what the floor will do (`floorFindings`): text it makes
  readable, fine-tuned values it drops. Texts in `settings.appearance.report.<code>`.
- Pasted text comes from a text field; the app never reads the clipboard by itself.

## Sharing

"Gut zu wissen → Themes teilen" explains it for users (also "Mehr dazu" under "Meine Themes").
"Exportieren" saves `<name>.homeace-theme.json`, "Kopieren" puts the same text on the clipboard (for a
forum code block). Where the clipboard is closed (HA over plain http, some apps) the page "Theme als
Text" shows it to copy by hand (`composables/useThemeSharing.ts`). The file is the format of
`core/themes/themeFormat.ts` (`themeFileText`). The download itself is `utils/downloadText.ts`, shared
with "Blueprint teilen", which differs on purpose where the clipboard is closed (see
[layout.md → Consistency](../ui/layout.md#consistency), "Sharing something of one's own").

**Only own themes are shared** (owner's decision 2026-11-27): everyone has the ready-made ones, and a
file holds only the seven colours per version, so a shared "Standard" would come back derived, not with
its exact values. For a ready-made theme the bar under the cards only says "Fertiges Theme"; a copy to
change comes with the editor ("Als Kopie bearbeiten"). "Wie mein HA" is not shared either; its colours
can become an own theme.

## Editor

A page below "Aussehen" (`SETTINGS_SUB_PAGE.themeEditor`, a step in the history like the import), with
the action bar (phone preview · Abbrechen · Speichern) fixed at the bottom.

- **Ways in**: "Neues Theme" (a draft from Standard; "Ausgehend von" picks another ready-made start),
  "Als Kopie bearbeiten" on a ready-made theme ("Wald (Kopie)"), "Bearbeiten" on an own one. Ready-made
  themes are never changed themselves. Saving adds a new theme or replaces the own one in place
  (`PUT /api/themes/:id`, checked again, keeps its id); names stay unique with " (2)".
- **Fields** (`ThemeEditorFields`, `ThemeColorField`): four base colours and the three flow colours per
  version, each with a colour picker and its code; a typed code counts only as a full `#rrggbb`.
  "Hell bearbeiten / Dunkel bearbeiten" picks the version; a copy of a dark-only theme has only dark.
- **"Dunkel automatisch ableiten"** (`deriveDarkColors`): on, the dark fields show the derived values
  and cannot be changed; off, the hand-made dark version starts from the derived one. The file format
  has no field for it: a theme opens with it on when its dark version is exactly the derived one. A new
  theme from Standard starts with it on, a copy of another ready-made theme keeps its crafted dark.
- **Contrast warnings** (`utils/themes/contrastChecks.ts`): text on background and on surfaces (reads
  well from 4.5 : 1), accent on surfaces (3 : 1), for the version being edited; below the floor
  "unlesbar, wird angepasst". "Vorschlag übernehmen" moves the lightness until it reads well (text
  against both backgrounds). Saving stays allowed; the toast says what the floor adjusts.
- **Previews** show only the draft (the page keeps its theme, so the window stays readable):
  `ThemePreview` (list row, flow sections, buttons, switches, hint) and the **phone preview**
  `ThemePhonePreview` (owner's variant B): beside the window from 1260 px
  (`PHONE_PREVIEW_SIDE_MEDIA_QUERY`, the window keeps 880 px and moves left), narrower it takes the normal
  preview's place, not offered in the list layout. Both are drawings in the app's look, not the live
  app: a frame with the real app would share this browser's storage and need a second live connection.
- **Draft** (`stores/themeEditorStore.ts`): kept until "Speichern" or "Verwerfen"; the back gesture or
  another tab leave it, "Aussehen" then offers "Weiter bearbeiten · Verwerfen". "Abbrechen" asks once
  when something changed ("Änderungen verwerfen?" · "Weiter bearbeiten"). Closing the settings window
  (✕, Escape, a click beside it, a tool or "Was ist neu") asks the same while the draft has changes,
  also from another tab; "Weiter bearbeiten" shows the editor again (`closeWindow` in
  `SettingsWindow.vue`, review B2-03). An unchanged draft is dropped without a question. A changed one
  counts as unsaved work (`useUnsavedForm`): closing the page and logging out ask first. Fine-tuned values of an imported theme
  stay as they are (no UI yet).

## "Wie mein HA"

A ready-made card after Kontrast: HomeAce in the colours HA shows right now (`utils/themes/haTheme.ts`).

- **Where from**: HA's page around the panel (same origin through ingress, `haWindow()` as for icon
  packs). Four CSS variables of HA: `--primary-background-color` (background), `--card-background-color`
  (then `--ha-card-background`, `--secondary-background-color`, else the background) for surfaces,
  `--primary-text-color`, `--primary-color` (accent). The flow colours keep Standard's of that version.
  The theme's name comes from `hass.themes.theme` on `<home-assistant>`; HA's own `default` has none.
- **Foreign data, checked twice**: every value goes through the browser's colour parser (a canvas
  `fillStyle`, never painted; what is no colour keeps a sentinel and counts as missing), comes back as
  numbers and becomes `#rrggbb`; a see-through colour is mixed onto HA's background. Then the same
  check as an import (`checkThemeValue`) and the floor. A raw value from HA never reaches a style.
- **One version, the one HA shows**: dark when the background's luminance is below 0.18. So the
  brightness switch is locked and says "Die Helligkeit folgt Home Assistant." (`followsHa`); when HA
  changes, HomeAce follows on the next start or when "Aussehen" opens (`refreshHaTheme`). Nothing of it
  is stored: only the choice `homeAssistant` is, like any theme id.
- **Not available** outside the panel (own port, demo, a new tab) or when HA's colours cannot be read:
  the card cannot be chosen ("nur in Home Assistant"), a stored choice shows Standard.
- **Reads poorly**: text on HA's background or surfaces below 4.5 : 1 shows "Dein HA-Theme ist hier
  schwer lesbar" under the bar with "Kontrast einstellen" (picks Kontrast). The floor still applies.
- **"Als eigenes Theme übernehmen"** opens the editor with HA's colours as a new theme ("Mein
  HA-Theme"), without "Ausgehend von": a light HA gets the derived dark version, a dark HA gives a
  dark-only theme. From then on it is an own theme like any other and no longer follows HA.

## Where what lives

| What | Where |
| --- | --- |
| File format, token list, Standard's colours, file text and name | `core/themes/themeFormat.ts` (copied into both sides, see [../recipes.md](../recipes.md#shared-code-in-core)) |
| Colour arithmetic (`#rrggbb` only, mix, WCAG contrast, lightness) | `core/themes/color.ts` |
| Check of a theme from outside, report codes | `core/themes/checkTheme.ts` |
| Dark version from a light one | `core/themes/deriveDark.ts` |
| Own themes: ids, unique names, reading stored lists | `core/themes/ownThemes.ts` |
| Derivation, floor, fine-tuned values | `frontend/src/utils/themes/tokens.ts`; the hover of rows (`hoverOf`) in `hover.ts` |
| Standard's exact values | `frontend/src/utils/themes/standardTokens.ts` |
| The ready-made themes, version of a theme, every token of a theme (`themeTokens`) | `frontend/src/utils/themes/builtInThemes.ts` |
| Gate (Web Worker, size, time limit), what the floor will do | `frontend/src/utils/themes/themeGate.ts`, `themeCheck.worker.ts`, `floorReport.ts` |
| Chosen theme, brightness, applying, escape hatch | `frontend/src/stores/themeStore.ts` |
| "Wie mein HA": reading HA's colours, colour parser | `frontend/src/utils/themes/haTheme.ts` |
| Own themes, import steps, copy page text, editor draft | `frontend/src/stores/ownThemesStore.ts`, `themeImportStore.ts`, `themeEditorStore.ts`, how a draft starts `utils/themes/themeDraft.ts` |
| Contrast warnings and suggestions of the editor | `frontend/src/utils/themes/contrastChecks.ts` |
| Page "Aussehen", cards, actions, import, copy and editor pages, previews, report | `frontend/src/components/settings/SettingsAppearanceTab.vue`, `components/settings/appearance/` |
| Names, notes, report and editor texts | `settings.appearance.*` in `frontend/src/locales/*.ts`, `composables/texts/useThemeTexts.ts` |
| Backend: list, create, replace (checked again), delete | `backend/src/themes/` |

## Rules and pitfalls

- Components use only tokens; a new colour in a component needs a token, and every theme sets it
  (`THEME_TOKENS`, `deriveTokens`, `STANDARD_TOKENS`, `tokens.css`).
- Values reach the page only through `style.setProperty` and only from checked data: colours are
  `#rrggbb` (`isHexColor`), nothing like `url(…)`. This holds for HA's colours too.
- A theme card draws its theme with the card's own inline tokens; only the small preview uses them.
- Field names avoid `then`: an object with a `then` field looks like a promise to `await` (oxlint
  `no-thenable`), hence `flowWhen` / `flowIf` / `flowThen`.

- The gate is shared with the templates of 0.16: keep `checkTheme.ts` free of anything theme-only that
  a template check could not reuse (size, parse, allowlist, plain text, report codes).
