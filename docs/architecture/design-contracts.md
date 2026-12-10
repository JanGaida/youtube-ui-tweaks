# Architecture: Design Contracts

> Normative UI/design rules shared by more than one component. One rule per line plus the
> doc that owns the mechanics. Component-specific rules stay in the component doc.
> Diagrams depict relationships, structure, and boundaries — no implementation details.

## Decision Routes

This diagram answers where a new rule or decision belongs.

```mermaid
flowchart LR
  Change["Change or design request"] --> Q{"Architecture contract?<br/>binds 2+ modules or a<br/>build/release/test/schema contract,<br/>expensive to reverse"}
  Q -->|"no"| Rules["design-contracts.md<br/>or owner component doc"]
  Q -->|"yes"| ADR["docs/adr/NNNN-*.md<br/>explicit human approval"]
  ADR --> Owner["owner component doc<br/>links the ADR"]
  Rules --> Owner
```

## Gates

- A section toggle (`toggleKey`) exists only for a persisted boolean the feature actually
  consumes — never for symmetry, never for a state that is already an enum value.
  Owner: [field-model.md](field-model.md).
- Multi-state group gates (e.g. `ads.<group>.mode`) are enum segmented **fields**, not
  `toggleKey`; their all-modes hide the dependent rows through `FieldDef.visibleWhen` and never
  disable the body. Owner: [ads-hide.md](ads-hide.md), [field-model.md](field-model.md).
- `system` and `about` surfaces stay toggle-free. Owner: [field-model.md](field-model.md).
- Video-item cards use one real gate per zone (`zones.thumbnail`, `zones.badges`,
  `zones.metaRow`, `zones.stats`); typography is gated by `styling.enabled`. A missing zone
  path fails open. Owner: [feature-registry.md](feature-registry.md),
  [field-model.md](field-model.md).
- Masthead has exactly five persisted segment gates (`leftEnabled`, `searchEnabled`,
  `rightEnabled`, `buttonsEnabled`, `stylingEnabled`); `MASTHEAD_SEGMENT_GATES` is the
  single list. Owner: [masthead.md](masthead.md).
- Guide group cards and group-order rows expose the same persisted group gate
  (`guide.entries.groups.hidden.<id>`): header switch (`toggleInverted`) plus a
  Sichtbar/Verborgen segmented control — two views of one store path, no separate override
  state; gateless sections use `disabledBy` instead of a switch. Owner:
  [guide-sidebar.md](guide-sidebar.md), [field-model.md](field-model.md).

## Control anatomy

- Field booleans are `kind:"segmented"` + `bool:true`; there is no switch kind, and `bool`
  wins over `num`. Owner: [field-model.md](field-model.md).
- Hide-semantics fields use `VISIBILITY_OPTIONS`; positive state fields use
  `SHOW_OPTIONS`/`STATE_OPTIONS`; positive state first. Owner:
  [field-model.md](field-model.md).
- Value + unit dimensions are numeric steppers with the unit fixed per field; counts keep
  steppers without a unit; semantic presets stay segmented. Owner:
  [field-model.md](field-model.md), [stepper.md](stepper.md).
- Storage is canonical in rem; a `*Unit` leaf records notation only, `unitAlternatives`
  declares px with factor 10. Owner: [stepper.md](stepper.md).
- Line-height is derived, never exposed: title `round(size × 1.37, 0.05rem)`, meta `= size`.
  Owner: [grid-styling.md](grid-styling.md).
- Every non-drag Field row renders label → description → control; descriptions resolve via
  `getFieldDescKey`. Owner: [field-model.md](field-model.md).
- Select-like fields render through `Segmented.svelte` — no dropdown, no `Select.svelte`.
  Owner: [segmented-control.md](segmented-control.md).
- Segmented options are one non-wrapping row; the track scrolls and the arrows page by
  `max(120, 0.8 × clientWidth)`. Owner: [segmented-control.md](segmented-control.md).
- Option icons are decorative stroke glyphs before the label (`aria-hidden`); the visible label
  stays the option text. Owner: [segmented-control.md](segmented-control.md).
- Drag rows are single-line cards; mouse/pen drag from the grip/label zone, touch drags from
  the grip only (48 px hit area); the handle is a focusable button with ArrowUp/ArrowDown.
  Owner: [segmented-control.md](segmented-control.md), [panel-theme.md](panel-theme.md).
- A drag preview stays local until drop; commit only through `onReorder`; the full-row ghost
  follows the pointer; reflow uses FLIP with midpoint hysteresis. Owner:
  [segmented-control.md](segmented-control.md).
- Pan horizontal tracks only through `pan-scroll.ts`: mouse/pen drag 1:1 after a 4 px
  threshold; touch keeps the native horizontal gesture, and a vertical-dominant touch swipe
  on a track is forwarded to the panel content scroller (Chromium binds it to the nested
  track). Reorder with pointer events for every input. Owner:
  [gui-navigation.md](gui-navigation.md), [segmented-control.md](segmented-control.md).
- Coarse pointers get ≥ 44 px hit areas on isolated critical controls (grip 48 px, header
  chips, back/next, track arrows, utility rows, slider, stepper, switch, reset); dense
  section chips (32 px) and segmented pills (40 px) keep their YouTube-native size. Owner:
  [panel-theme.md](panel-theme.md), [gui-navigation.md](gui-navigation.md).

## Copy and terms

- One visible term per concept; internal names stay in code and docs. The canon below is
  normative: change a term here, never inside a string. Owner: [field-model.md](field-model.md).
- Canon: `Sidebar` (left navigation only, DE + EN), `Sekundärspalte` (watch-page right column),
  `Kopfzeile`/`Header` (masthead), `Video-Kachel`/`Video Card` (grid tile),
  `Filter-Chips`/`Chip-Leiste`, `Badge`, `Thumbnail`,
  `Unschärfe`/`Blur`, `Hamburger`, `Synchronisiert`, `Bestätigungshaken`, `Dauer-Anzeige`,
  `Sidebar-Anzeige`, `Overlay`, `Werbung`, `Mitgliedschaft`/`Membership`, `Regal`/`Regale`,
  `Nur für Mitglieder`, `Bewertung`, `Kauf & Verleih`/`Purchases & rentals`,
  `Vorschlag von`/`Suggested by`, plus YouTube's own German surface names (`Abos`, `Filme & Serien`,
  `Live`, `Suchleiste`, `Benachrichtigungen`). Banned: `Guide`, `Menu-Sidebar`, `Masthead`, `Topbar`,
  `Video-Eintrag`, `Videokachel`, `Video-Item`, `Abonnements`, `Filme & Shows`, `Anonymize`,
  `Author`, `Locale` (as a label), `3-Punkte-Button`. DE-only banned: `Dauer-Chip`, `Drawer`,
  `Promo`, `Shelf`/`Shelves`, `Auto-Sync`, `Like/Dislike`, `Member-Only`, `Big-Screen-Ads`,
  `Brand-Video-Promo`, `Toast`/`Scrolling-Toasts`/`scrollbar-toasts`/`Top-Toast`/`Bottom-Toast`,
  `Scroll-Chip`/`Scroll-Chips`/`Sprung-Hilfe`, `Pille`, `Grid`, `Metadatenzeile`, `Kartenhöhe`,
  `Video-Karte`, `Symbol`, `Float`, `Tab-View`, `Home-Button`, `Custom Features`, `Sektionen`,
  `Medium` (as a size label), `Hex-Code`, `GUI-Sprache`, `verbergen`/`verbirgt`/`versteckt`/
  `Verborgen` (label), `Wiedergabeverlauf` (surface), `full-bleed`, `Watch-Layout`,
  `Benachrichtigungs-Glocke`, `Hex-Farbe`, `Toleranzfenster`, `Chipgröße`, `Gutter` (all
  compounds), `YouTube-nativ`, `Split` (as an option label), `YouTube Rot`, `YouTube Grau`.
- Additional DE canon: `Sprung-Chip`/`Sprung-Chips` (scroll-jump element), `Raster`/
  `Karten-Raster` (layout), `Metazeile` (metadata row; data = `Metadaten`), `Icon` (pictogram),
  `Chip` (pill), `Schwebend` (float presentation), `Gestapelt` (vertical secondary layout),
  `Tab-Ansicht`, `Zweizeilig` (split meta layout), `Start-Button` (custom home button),
  `Bereich` (chip scope; the bar itself = `Chip-Leiste`), `Chip-Höhe` (chip height setting),
  `Toleranzbereich` (scroll-toast tolerance), `Seitenabstand` (visible copy for layout gutters),
  `Hex-Wert` (hex setting), `Funktionen` (features), `Kurve` (dim curve; `Verlauf` stays reserved
  for the watch history — not `Wiedergabeverlauf`), `Info` (about surface; no `Über` as a nav
  label), `YouTube-Standard` (attributive), `Alles zurücksetzen` (global reset; card reset =
  `Zurücksetzen`).
- A term outside the canon follows the word YouTube DE shows in its UI; otherwise the technical
  register (established anglicisms are allowed).
- Surface names: `Button-Leiste links/rechts` names the custom button bars; `Eigene Buttons`
  names the shortcuts; the hover/idle state is `Ruhezustand`. Owner: [masthead.md](masthead.md).
- Field labels are noun phrases: no verbs, no arrow glyphs, no abbreviations (`YT` → `YouTube`).
  Option labels name the result first and the value second; value/unit addenda sit on the pill's
  dimmed second line (`Stark gedimmt` over `(25%)`). Owner: [field-model.md](field-model.md).
- Every gated card description states what the card controls. It never explains the header switch
  or the card reset — the switch is self-evident from its position and `An`/`Aus` state. A field
  description is one sentence, verb first, effect before mechanism; a precondition follows a
  semicolon instead of a parenthetical; it never restates its label. Owner:
  [field-model.md](field-model.md).
- Hints and messages state what happened, why, and what to do next; no exclamation marks.
  Owner: [field-model.md](field-model.md).
- Numbers with units are written `<number><unit>` in both locales: `80%`, `1px`, `0,5s`/`0.5s`,
  `100ms`, `20–56px`. No thousands separator (`10000ms`); the decimal separator follows the
  locale. A unit without a number stays a word ("Breite in Pixel"). Owner:
  [stepper.md](stepper.md).
- Quotation marks in copy are locale-specific: `„…“` (DE) and `“…”` (EN). Owner:
  [field-model.md](field-model.md).
- DE and EN are complete and parallel: same keys, same placeholders. Enforced by
  `src/lib/gui/__tests__/i18n-text.test.ts`.

## Color and surfaces

- Panel surfaces: base `#0f0f0f`, header/status bar `#181818`, card/card head `#1c1c1c`,
  elevated/input/palette/toast `#212121`. Owner: [panel-theme.md](panel-theme.md).
- Borders and state layers are white-alpha; no solid grey borders, no red-tinted
  hover/selection. Owner: [panel-theme.md](panel-theme.md).
- Red is an accent only: `#ff0000` strokes, `#cc0000` fills with white text, danger
  `#ff5b5b`; links and toast action `#3ea6ff`; dark panel only, no accent picker. Owner:
  [panel-theme.md](panel-theme.md).
- Section-toggle ON uses the `primaryContainer` pair through tokens only: track `#93000a`,
  handle `#ffb4ab`, label `#ffdad6`; ON hover uses the shared white-alpha state layer. Do
  not revert to the Material switch default. Owner: [panel-theme.md](panel-theme.md).
- Focus is neutral panel-wide (`#f1f1f1`); red is never a focus indicator. Owner:
  [panel-theme.md](panel-theme.md).
- Footer action chips are 30 px square with an 8 px radius; undo uses the amber dirty token
  and the filled Material glyph and is hidden while clean. Owner:
  [gui-navigation.md](gui-navigation.md).
- Header search is an icon-only round magnifier button: no visible label, no field border;
  the shortcut lives in `title` plus `aria-keyshortcuts`. Owner:
  [gui-navigation.md](gui-navigation.md).

## Panel isolation

- All panel tokens live on `.yt-tweaks-panel` as `--yt-tweaks-*`; never `:root`, `html`,
  `body` or unscoped rules; never affect YouTube page CSS. Owner:
  [panel-theme.md](panel-theme.md).
- The panel is a `container-type: inline-size` container with 599 px, 419 px and 359 px
  breakpoints; the 359 px step drops the header title only after the save text had priority.
  Owner: [gui-navigation.md](gui-navigation.md).
- The header size chip is icon-only (Material `fit_screen`) and cycles the panel width through
  the breakpoint floors 360/420/600/1120 px; it keeps `left`/`top`, skips presets the viewport
  clamps onto the current width, and is disabled when no step can change the width. Owner:
  [gui-navigation.md](gui-navigation.md).
- Panel geometry lives only in `PanelUiState` (`ytTweaksPanelUi`), never in settings JSON,
  autosave or cross-tab sync. Min 320 × 360 px, max viewport minus a 16 px frame per side;
  invalid size falls back to 1120 × 760, a missing position centers. Owner:
  [gui-navigation.md](gui-navigation.md).

## Chips

- `chip-colors.ts` is the single source of chip presets, hex validation and the text-color
  rule; features and GUI swatches carry no local copies. Owner: [feed-chips.md](feed-chips.md).
- Section chips: 32 px tall, 8 px radius, `0 12px` padding, no border, 14 px/500, 12 px gap;
  inactive `#272727`/`#f1f1f1`, active `#cc0000`/white, hover `#3f3f3f`. Owner:
  [gui-navigation.md](gui-navigation.md), [panel-theme.md](panel-theme.md).
- The inactive red preset is `#7a1010` with white text; every colored preset emits a
  contrast-safe text color. Owner: [feed-chips.md](feed-chips.md).
- `chipSettings.mode` is `separate|uniform`; resolve at read time via `resolveChipSlice`
  (never copy) so switching is lossless. `chipSize:"custom"` reveals `chipSizeCustom`
  (20–56 px, default 32). Owner: [feed-chips.md](feed-chips.md).
- All four chip bars expose `align` (stack only; `left` default) and the
  `small|standard|large` size presets; `standard` keeps YouTube's own size (no rule).
  Owner: [feed-chips.md](feed-chips.md).
- The home chip bar's grid reservation comes only from its in-flow height (the visible
  `#chips-wrapper` is `position:fixed`). Home `stack` mirrors the measured wrapper height into
  `--yt-tweaks-chip-bar-h` (fallback 56 px, ADR 0001 measured-length exception) and keeps the
  chips sticky; home `hide` also collapses `ytd-rich-grid-renderer #header` and pins the fixed
  masthead backdrop `ytd-masthead #frosted-glass` (native 112 px = masthead + chip bar) to the
  masthead height — attribute-aware selector plus an inline `!important` pin, because YouTube's
  `frosted-glass-mode` rule out-specifies a plain stylesheet rule. Owner:
  [feed-chips.md](feed-chips.md).
- `chipSettings.homeScroll` is `sticky|scroll` (default `sticky`), home-only and independent of
  `chipSettings.mode`. `sticky` keeps the native fixed wrapper; `scroll` unfixes it
  (`position:static` for collapse, `flow-unfixed` for stack) so the bar scrolls away and the
  masthead backdrop is capped at the masthead height. With `sticky` + `stack`, the run pass
  writes the wrapper's viewport bottom into `--yt-tweaks-glass-h` so the fixed backdrop masks
  every wrapped row (native 112 px only covers one row; the 2026-11-29 report had 32 px of grid
  visible behind row two). The value is a custom property, not an inline height, so the
  float-guide `:has()` rule can still win by specificity. Owner: [feed-chips.md](feed-chips.md).
- `watchSecondary.layoutMode` is `dynamic|vertical|horizontal|tabs`; `dynamic` is
  YouTube-native and emits no column rules (width/item limit are not applied; only the
  explicit gutter settings), the width applies only in `horizontal` (hidden in `dynamic`,
  `vertical` and `tabs`), the item limit applies only in `vertical`/`tabs` (fields hidden in
  `dynamic`/`horizontal`), and `vertical` reproduces YouTube's own single-column composition
  by moving `#related` and `#chat-container` into `#below` and setting YouTube's grid-view
  attributes (restored on mode change/disable). `tabs` stacks the page and moves comments,
  recommendations and optional extras into one injected pane host. `horizontal` pins the row
  and additionally clears YouTube's newer split-scroll/fixed-panel state (marker
  `data-yt-tweaks-secondary="horizontal"`) and returns `#related` to `#secondary-inner`;
  `dynamic` never moves nodes. Every arrangement rule is scoped to `:not([is-single-column])`
  — below YouTube's own breakpoint the page is single-column and its nodes are moved, so two
  columns cannot be forced there.
- The item-count fields (`itemCount` 1–10, `itemCountMode`, `itemBaseWidth`) render only in
  `vertical`/`tabs` and drive YouTube's own `displayed-items-count` on the recommendations
  section (that is what suppresses auto-load). Exactly one show-more button is
  injected in YouTube's native continuation style (full width, bordered, 18 px radius, CTA
  text); native continuations are hidden by a tag/position-agnostic sweep (`ytd-`/`yt-` tags,
  `#continuations`, positions after `#contents`/`#items`/the renderer/`#related`,
  localized-label fallback) with a per-element marker, never comments controls. A per-video
  revealed count plus the section marker keep a user-revealed count across
  YouTube's item-section re-renders; the count and marker reset on video or item-setting
  change. Compound field
  visibility uses `allOf` (AND) — `anyOf` stays the OR form. Owner:
  [watch-secondary.md](watch-secondary.md).
- `watchPage.chatReplayButton` (default off) replaces the complete chat-replay teaser panel
  (`#teaser-carousel` containing YouTube's chat-bubble path) with an icon-only action button
  directly behind `segmented-like-dislike-button-view-model`. The button never owns open
  state: it calls `ytd-live-chat-frame#chat.onShowHideChat()` and mirrors the native
  `collapsed` state into `aria-pressed`/label; the teaser is hidden only while the button is
  in place, and an unavailable replay (`conversationBarRenderer.availabilityMessage`) is
  never replaced. Owner: [watch-page.md](watch-page.md).

## Status and storage

- One header status line with exactly one autosave segment plus a conflict hint; refresh is
  the first footer utility row. The idle autosave glyph is the Material Symbols Outlined `save`,
  grey until the first write of the session and green afterwards; the applied time is a
  24-hour `HH:MM` clock. Owner: [autosave.md](autosave.md),
  [gui-navigation.md](gui-navigation.md).
- Exactly one reset surface: per-card reset in the three System cards, disabled at defaults,
  with toast undo. Owner: [autosave.md](autosave.md).
- Two dirty semantics: working vs `savedSnapshot` (persistence) and working vs the session
  snapshot (undo); invariant: panel closed ⇒ memory equals stored. Owner:
  [autosave.md](autosave.md).
- The footer speed row shows the bare `Schnell|Normal|Langsam`; the System option pills carry the
  delay on their dimmed second line. Owner: [gui-navigation.md](gui-navigation.md),
  [autosave.md](autosave.md).
- Refresh spins one 360° turn over 600 ms with `aria-busy`, is not natively disabled, and
  returns focus to `[data-act="refresh"]`; reduced motion only via the global clamp. Owner:
  [gui-navigation.md](gui-navigation.md).

## Guide

- Model the guide as independent axes `surface` (`standard|drawer-only|hidden`),
  `presentation` (`docked|float|pinned`), `launcher` (`native|hidden`) and `openOnStart`;
  `resolveGuide()` yields one `GuidePlan`. Owner: [guide-sidebar.md](guide-sidebar.md).
- `standard` ignores presentation; `hidden` forces `launcher: hidden`; drawer surfaces have
  `launcher: hidden` iff `presentation: pinned`. No FSM or snapshot. The GUI keeps the launcher
  reversible: while `pinned` the launcher control stays enabled and selecting `native` writes
  `presentation: docked`; the pin coupling is only written on `drawer-only`, never on
  `standard`/`hidden` (2026-12-09). Owner: [guide-sidebar.md](guide-sidebar.md).
- Non-standard surfaces zero the native mini-guide width and content padding; the single
  offset is `#page-manager` `padding-left`. Width has one owner: `--app-drawer-width`.
  Owner: [guide-sidebar.md](guide-sidebar.md).
- Float keeps the content offset at 0 (no reflow); drawer `z-index` 2010, scrim 2009, never
  above the masthead (2020). `isolation: isolate` on `#page-manager` while the drawer is open
  runs on every drawer surface for non-watch pages (the sticky chip bar lives there); `watch`
  emits no cap. The milky
  background + blur live on the non-scrolling port `#guide-content`, never on the full-page
  drawer host and never on the scrolling renderer (a surface there moves with vertical
  drag/overscroll and exposes the page behind it, 2026-12-10); the live scroll container is
  `#guide-inner-content`, where `overscroll-behavior: contain` stops chaining. Content, chips and
  masthead outside the panel stay un-veiled. The full-viewport drawer
  host passes pointer events while open (`pointer-events: none`, panel `auto`) so the scrim — not
  the transparent host — receives outside clicks. Owner: [guide-sidebar.md](guide-sidebar.md).
- Every drawer surface hides the drawer's own brand header
  (`#guide #header:has(#guide-button)`): the live `ytd-masthead` is the only top row. The
  selector must target the brand row, not every `#header` descendant — the drawer also contains
  collapsible section headers with `id="header"` (e.g. "Mein YouTube"), which must stay visible
  (2026-12-09). The extension owns exactly ONE band on the drawer host
  (`#guide { top: 55px; height: calc(100vh - 55px) }` + `#contentContainer { padding-top: 0;
padding-bottom: 0 }`, with `#guide-content { height: calc(100vh - 55px) }`; a 1px overlap
  under the masthead that removes the seam at a hard 56 boundary). The native reserve is
  layout-dependent (measured 2026-12-10, drawer open, de-DE): wide desktop `#guide` top `56px` +
  container padding `0 0 120px`; compact `#guide` top `-120px` + padding `120px 0 120px`;
  `#guide-spacer` is 0 in both. The bottom 120px pairs with the native host `bottom: -120px`; if
  only the host is normalized it shortens the panel by 120px (2026-12-10 report). Normalize the
  host top and both vertical paddings together — one side alone pushes the panel behind the
  masthead or shortens it. The first row and the scrollbar start at the masthead bottom, and the
  scroll area ends at the viewport bottom; the live scroll container is
  `#guide-inner-content`. Never add a second band. The literal 56 replaces
  `var(--ytd-masthead-height)`, which is absent on `/`.
  Docked/pinned sit at drawer `z-index` 2015 (below the masthead layer), and while
  `#guide[opened]` the 112 px masthead backdrop `#frosted-glass` is pinned to the masthead height
  so it cannot veil the first entry (or, on float, the isolation-capped chip bar). Hide only
  cloned `#yt-tweaks-*bar` elements inside the drawer. Owner:
  [guide-sidebar.md](guide-sidebar.md).

## Masthead and badges

- `logoMode` is the single enum: `default|no-country|logo-only|logo-only-muted|custom-home|hide`;
  `custom-home` injects the Material home button into `#yt-tweaks-homebar`. Owner:
  [masthead.md](masthead.md).
- `logo-only-muted` reuses the `logo-only` geometry: 93 px SVG clipped to a 30 px host with
  native padding, margin and height. Owner: [masthead.md](masthead.md).
- Badge modes are `standard|hidden|integrated`; `standard` is the only off state. Owner:
  [auto-sync-badge.md](auto-sync-badge.md), [hype-badge.md](hype-badge.md).
- Every chip icon is fixed at `1em` (`DURATION_CHIP_ICON_SIZE_EM`), forced on the clone root
  and the inner px box; chip `gap:4px`; never override the chip `display`. Owner:
  [auto-sync-badge.md](auto-sync-badge.md), [hype-badge.md](hype-badge.md).
- Hype rows are identified only by verified glyph path prefixes; an unknown glyph is a no-op.
  Streamed detection is locale-word based; `text.ts` owns the date text and `streamed.ts`
  only icon DOM/CSS. Owner: [hype-badge.md](hype-badge.md), [streamed.md](streamed.md).
- Hover reveal for dimmed watched items is always on; `dimWatched.hoverReveal` must not
  exist. Owner: [dim-watched.md](dim-watched.md).

## Scroll-toast overlay

- The custom scroll chips are a body-level overlay, not panel UI and not YouTube content:
  the container is fixed, `pointer-events: none`, and only visible buttons and their
  configured click-tolerance ring re-enable pointer events. Nothing may intercept page
  clicks outside that envelope. Owner: [scroll-toast.md](scroll-toast.md).
- The click-tolerance ring is opt-in (`off` default), applies only to visible chips via a
  paint-free pseudo-element that inherits the button's `pointer-events`, and never widens the
  hover band. Nothing is drawn at the tolerance boundary: the only visible edge is the chip
  itself, which highlights on approach and pulses on a ring press. The ring is the only
  sanctioned interception of page clicks outside a chip. Owner:
  [scroll-toast.md](scroll-toast.md).
- Scroll chips are borderless (`border: 0`). The shipped surface is the opaque elevated
  `#272727` (never a translucent near-black that blends into the dark-theme page); the
  `surface` preset (`off` / `minimal` / `normal` / `strong`) owns the fill and the optional
  `currentColor` inset contour, while `shadow` intensity × `shadowSize` extent own the outer
  elevation. Defaults (`minimal` in all three) reproduce the shipped look; `surface:off`
  removes the fill and suppresses the `color` override, and an inoperative shadow renders only
  as a silhouette. Owner: [scroll-toast.md](scroll-toast.md).
- Hover zones are pointer-coordinate math; never an invisible hit-area element. One X band
  follows `scrollToast.position` (left / center / right); its width is
  `max(160px, measured chip width + 2 × edgeOffset)` and its height is
  `max(edgeOffset + measured chip height, configured vh fraction)`. `pointermove` is bound
  in the capture phase so the player cannot swallow the reveal over the video. Owner:
  [scroll-toast.md](scroll-toast.md).
- The top chip sits below the measured masthead plus `scrollToast.edgeOffset`; the overlay
  z-index (`2147483000`) stays below the panel backdrop (`2147483646`) and hides while the
  settings panel is mounted. Owner: [scroll-toast.md](scroll-toast.md).
- Top jump = page top (player visible). Bottom jump = document end
  (`scrollHeight − innerHeight`). The top chip is available whenever `scrollY > 2` (no
  content-section anchor), so it stays visible over the player on `/watch`. On infinite
  feeds the bottom jump targets the currently loaded end; no jump-mode and no overlap
  setting exists. Owner: [scroll-toast.md](scroll-toast.md).
- Chip geometry derives from one height: presets 26/32/40 px or `sizeCustom` in
  px/rem/vw. Font (0.40625), glyph (0.5625), inline padding (0.375), gap (0.1875) and
  radius (0.5) derive via `calc()` under `box-sizing: border-box`; the icon anatomy is a
  1.25× circle with a 0.625× glyph, so `medium` equals the shipped 32 px pill / 40 px
  circle. No `%` size unit. Owner: [scroll-toast.md](scroll-toast.md).
- Chip anatomy: `icon+text` (default) = pill with icon + label, `text` = pill with label
  only, `icon` = round icon-only button; legacy persisted `chip` normalizes to
  `icon+text`. Surfaces use the shared Filter-Chips palette (`color` + `colorHex`, default =
  native dark translucent) with contrast-safe text and a `color-mix` hover shade. Reduced
  motion disables the reveal transition and the smooth jump. Owner:
  [scroll-toast.md](scroll-toast.md).

## Start, grid and typography

- Each navigable category owns one schematic SVG scene with a source
  `viewBox="0 0 320 180"`; `about` has none; no bitmaps. Start-page cards fit the rendered
  content into a common optical box (centered, tighter axis at most 96 % of the card media,
  no crop) via a runtime viewBox, while the 2 % `.yt-tweaks-cat-scene` inset stays and the
  source scenes keep their viewBox. Owner: [gui-navigation.md](gui-navigation.md),
  [panel-theme.md](panel-theme.md).
- Scene red is three closed levels, all mixed from `--yt-tweaks-brand`: `.yt-tweaks-pv-hit`
  (18 %) for every marked field of every scene, `.yt-tweaks-pv-hit-light` (26 % brand) for the
  watch-page player and the ads removal field, and `.yt-tweaks-pv-hit-signal` (32 % of a brand
  90 % / white 10 % mix) for the history clock disc and the active filter chip; the watch-page
  metadata keeps the base. No other alpha exists, and the changelog's 12 %
  `--yt-tweaks-accent-soft` is not a preview token. Content sits on the closed neutral ladder
  `.yt-tweaks-pv-surface` 9 %, `-surface-2` 17 %, `-bar-soft` 24 %, `-bar` 36 %, above the tint;
  unchanged context stays in `.yt-tweaks-pv-rest` at 35 % and `-bar-strong` keeps the single
  preview ink (the active filter chip's label uses it). Stroke glyphs share one preview ink and
  an optical weight of about 7.7 % of the glyph size (`-icon` 1.4 px, incl. the ad ban glyph;
  `-icon-lg` 4.6 px on the 60 px history clock); filled symbols (including the watch-page play
  triangle) stay filled. Owner: [gui-navigation.md](gui-navigation.md),
  [panel-theme.md](panel-theme.md).
- A scene marks the category's defining change. Categories without one visible affected page
  region may use a purely symbolic scene: `custom` (whose only content is a floating overlay)
  shows two interlocking module pieces, `system` shows three free-standing vertical faders with
  no container and no gear — the middle fader sits on the single red band, each track is filled
  from its knob to the bottom, and three small ticks per fader carry the scale. The
  one-red-field rule still applies. Owner: [gui-navigation.md](gui-navigation.md),
  [scroll-toast.md](scroll-toast.md).
- The `history` category shows the visible card raster and a symbolic clock anchor in one scene:
  a 60 px ring with a counter-clockwise arrow and hands on the single signal-red disc beside six
  neutral cards in a 3 × 2 raster. The raster carries the layout change; the disc carries the
  signal-red field because the raster's silhouette alone would repeat the home grid. This is the
  one scene where the signal field marks the category anchor instead of the changed region.
  Owner: [history-grid.md](history-grid.md).
- Every category scene renders inside `.yt-tweaks-cat-scene`, absolutely inset 2 % of the
  card media's padding box. The inset is proportional on both axes, so the 16:9 scene never
  letterboxes inside the wrapper and full-bleed fields (guide, masthead, home slab) keep a
  thin air gap; their corners are rounded by the card radius. No frame, border or extra
  token. Owner:
  [gui-navigation.md](gui-navigation.md).
- Every normal feed tile in a scene is drawn through the shared `VideoItemShape`, mirroring
  the native YouTube lockup skeleton: 16:9 thumbnail, avatar left of the text column, two
  title lines, one inline metadata row. All metrics derive from the item width (base 58 px),
  so the zoomed `video-item` scene and the small context grids show the same skeleton;
  variants vary bar lengths only. A marked item is the red field behind the whole item box —
  never an outer card plate or a thumbnail overlay; the zoomed `video-item` mark adds the
  native bottom margin below the item box (`markPad`) so the tint does not end flush with the
  metadata row, while the context grids keep the exact item box. The `ads-promotions`
  promoted slot is the exception: an ad is not a video, so it keeps the lighter red field
  (`.yt-tweaks-pv-hit-light`) at the item-box footprint and the centered neutral ban glyph
  (`-icon` ring + diagonal) but not the video skeleton; the seven surrounding cards still use
  the shared tile. The watch-page rail keeps
  its compact horizontal item (thumbnail left, text right, no avatar). Owner:
  [gui-navigation.md](gui-navigation.md).
- Single-column start cards place the scene beside the text: media
  `clamp(152px, 32cqw, 176px)` at a container width of at most 567.98 px. In that stage the
  32 px category icon in the card body is suppressed; the chevron stays. Owner:
  [gui-navigation.md](gui-navigation.md).
- Grid columns are dynamic: `N(W) = clamp(round(baseN * W / baseWidth), 1, baseN)`;
  `startpage.baseWidth` is a setting (default 1920). Owner:
  [startpage-grid.md](startpage-grid.md).
- Centered titles and meta measure the real insets per item and pad only the smaller side via
  `--yt-tweaks-inset-left/-right`; no preset math and no `ResizeObserver`. Owner:
  [grid-styling.md](grid-styling.md).
- `mixed` meta rows break only when the single-line width exceeds the content box; measure
  with `yt-tweaks-measure`, then remove it. Owner: [grid-styling.md](grid-styling.md).
- Date units use optional `*Plural` siblings (singular only at count 1); plural gaps are
  per-context (`dateGap`, `viewsGap`); exact px gaps come from `unit-gap.ts`, never inline
  style. Owner: [text-shorten.md](text-shorten.md).
- Numeric typography ranges: title 0.8–2.5 rem, meta 0.7–2.0 rem, spacing 0–3 rem, step
  0.05 rem; unit gap `none|whitespace|custom` with `viewsGapPx`/`dateGapPx` (1–32 px,
  default 4). Owner: [grid-styling.md](grid-styling.md), [text-shorten.md](text-shorten.md),
  [stepper.md](stepper.md).
- Video thumbnails are a percentage ratio box, not `aspect-ratio`: live capture (2026-11-23)
  records `.ytThumbnailViewModelHost` as `height: 0`, `padding-top: 288.567px` at
  `width: 513.033px` (= 56.25 %), `overflow: hidden`, `aspect-ratio: auto`, with the `<img>`
  filled by `object-fit: cover`. Its height therefore lives entirely in `padding-top`; any rule
  that sets `height`, `min-height` or `padding-top` on that box crops the picture. The card host
  `.ytLockupViewModelHost` is already a flex column (`display: flex`, `flex-direction: column`,
  natural height). Owner: [grid-styling.md](grid-styling.md), [testing.md](testing.md);
  pinned by `grid-thumbnail-geometry.fixture.test.ts` + `grid-thumbnail-ratio.spec.ts`.
- The grid renderer is a **flex column** on the live DOM (`display: flex`,
  `flex-direction: column`, `align-items: center`) with `#contents`/row wrappers between it and
  `ytd-rich-item-renderer`. Equal-height rules therefore use DESCENDANT selectors and never touch
  the renderer's `align-items` — native `center` provides the side gutters. Live capture
  2026-11-23; pinned by `grid-thumbnail-ratio.spec.ts`. Owner: [grid-styling.md](grid-styling.md).
- The 3-dot menu settings are shared by every modern lockup. Grid pages emit the full set;
  watch/search/history emit **menu CSS only** (title/meta/avatar and the measured passes stay
  grid-only). Owner: [grid-styling.md](grid-styling.md).
- 3-dot axes are independent. The menu wrapper is native-ABSOLUTE
  (`.ytLockupMetadataViewModelMenuButton`: host `position:relative`, wrapper `top:-6px;
right:-10px`); position overrides are absolute top/bottom offsets with a host-qualified
  `!important` selector, never `align-self`. Space reservation is TextContainer `padding-right`
  (top `buttonPx − 8` → 28px default, bottom `buttonPx + 2` → 38px) with the native
  `HasMenuButton → Title padding-right:24px` zeroed; it is independent of visibility and never
  implemented with wrapper visibility (the wrapper is out of flow and reserves zero space).
  Visibility uses opacity/pointer-events: `visible` forces opacity 1 (the native
  `ShowMenuButtonOnHover` class loses), `hidden` is `display:none`, `hover` reveals on card
  hover/`:focus-within` with a `@media (hover: none)` fallback. Horizontal arrangement rotates the
  icon 90°; the `default` size emits no rule (native 36px). Owner: [grid-styling.md](grid-styling.md).

## Shell and settings schema

- Navigation uses a start page (ten category cards) plus category pages with sticky
  section chips; About is the info surface, not a category page. Owner:
  [gui-navigation.md](gui-navigation.md).
- The watch-history page (`/feed/history`) is its own `history` page type. `grid-styling`
  dispatches there (and on watch/search) for **menu-button CSS only**; its title/meta/avatar CSS
  and measured DOM passes stay grid-only. `meta-split` and `dim-watched` do not dispatch there;
  `text-shorten` does. The card grid, the heading icon/day divider (icon and line share the day h2 line box;
  divider palette limited to native gray or `#ff0000`), the Shorts-shelf visibility and the
  right-column hide (rail removed, content widened) are owned by `history-grid`, the filter
  chips by `history-chips`. Owner: [history-grid.md](history-grid.md).
- `src/lib/gui/model/catalog.ts` plus `field.types.ts` are the single source for start page, chips,
  palette and dependencies; every `DEFAULT_SETTINGS` leaf must be cataloged
  (test-enforced). Owner: [field-model.md](field-model.md).
- Exactly one `role="dialog"`/`aria-modal` panel; the palette is a nested non-modal dialog
  with the single focus trap. Owner: [gui-navigation.md](gui-navigation.md).
- A settings control never pairs `enabled` with a value; off is an enum value. Migrations run
  before the merge and are shared by load, import and remote adopt: `migrateLegacySettings()`
  (styling-key rewrites) plus `migrateStoredPayload()` (payload-based enum/type rewrites, e.g.
  `titleMaxLines` number→string). Owner: [field-model.md](field-model.md).
- Every numeric settings leaf that reaches a stylesheet is clamped at the boundary
  (`sanitizeUnitFields()` for the catalog ranges, feature normalizers for computed values);
  a stored leaf whose JS type differs from its default falls back to the default. The
  anonymize blur is clamped the same way (2–50 px) before interpolation. Owner:
  [feature-registry.md](feature-registry.md).
- Behavior-only features may omit `settingsPath`. Owner:
  [feature-registry.md](feature-registry.md).
- Palette visit history lives in the separate GM value `ytTweaksPaletteHistory` (cap 20),
  never in settings JSON or autosave. Owner: [gui-navigation.md](gui-navigation.md).
- Channel-row navigation uses only existing DOM anchors; no synthesized handle URLs and no
  search fallback; collab rows open the native avatar-stack menu. Owner:
  [meta-channel-link.md](meta-channel-link.md).

## Data surface

- The import mode (`file` / `text`) is local UI state, never a settings path; the surface
  replicates the segmented markup but does not use `Segmented.svelte`, because that control
  persists to the store. Owner: [gui-navigation.md](gui-navigation.md).
- Import stays preview-first: parse, validate, merge defaults and explain ignored leaves
  before `store.importJson` + `applySystemLayers`. Error copy is source-neutral (`Inhalt`),
  because it covers files and pasted text. Owner: [gui-navigation.md](gui-navigation.md).
- The import header keeps normal copy; the destructive cue is the red primary confirm
  button, not a warning block or amber header text. Owner:
  [gui-navigation.md](gui-navigation.md).
- The export scope count is derived from the real serialized settings tree, never
  hardcoded. Owner: [gui-navigation.md](gui-navigation.md).
- Export/import success and error chips use the existing `ok`/`dirty`/`danger` tokens with
  the shared pill geometry; no new colors or tones. Owner:
  [gui-navigation.md](gui-navigation.md).

## Info surface (About)

- The changelog parser returns a structured node model (never HTML or `{@html}`); only
  sanitized hrefs render; unsafe targets degrade to plain text. Owner:
  [gui-navigation.md](gui-navigation.md).
- Status card order is details → status → changelog; `DebugStats` is a structured snapshot,
  never derived from localized labels; the value text always carries the state, color never
  alone. Owner: [gui-navigation.md](gui-navigation.md).
- Build provenance (`__BUILD_SHA__`, `__BUILD_DATE__`) is baked at config load with no
  runtime fetch and no new `@grant`. Owner: [gui-navigation.md](gui-navigation.md).

## References

- Owner docs: the `docs/architecture/` component docs linked per rule.
- ADR policy: [docs/adr/README.md](../adr/README.md)
- Docs index: [INDEX.md](INDEX.md)
- Gate: `scripts/check-docs.mjs`

Verified: 2026-12-10 — data surface contract added (local import mode, preview-first,
source-neutral error copy, red primary confirm, derived export count, ok/dirty/danger chips)
against `src/lib/gui/shell/DataSurface.svelte`, `src/lib/gui/shell/shell.css`,
`src/lib/gui/i18n-translations.ts` and `e2e/tests/shell-navigation.spec.ts`; earlier
2026-12-10 — the guide drawer band is host-owned
(`#guide { top: 55px; height: calc(100vh - 55px) }`, `#contentContainer { padding-top: 0;
padding-bottom: 0 }`, `#guide-content { height: calc(100vh - 55px) }`) because the native reserve
is layout-dependent
(wide host top `56px` + bottom padding `120px`, compact `-120px` + `120px 0 120px`; measured on
`/` and `/watch`). The float milky surface + blur moved from the scrolling renderer to the
non-scrolling port `#guide-content`, with containment on the real scroller
`#guide-inner-content`, so vertical drag/overscroll cannot expose the page (2026-12-10 reports).
The 2026-12-09 scroller margin is removed and its net-reserve-0 assumption is superseded.
2026-12-10 — page-side touch contract added (masthead no-hover opacity, coarse hit rings for
masthead buttons/scroll chips, 44 px show-more height, wider tab rails); earlier 2026-12-07 —
payload migrations are shared via `migrateStoredPayload()` on load/import/adopt; CSS-feeding
numeric leaves (incl. the anonymize blur) are clamped at the boundary and leaf type conflicts
fall back to the default. 2026-12-09 (superseded 2026-12-10): the guide's top offset was one
extension-owned band on the content scroller; the literal 56 replaces the page-inconsistent
`--ytd-masthead-height`, and the content stacking cap runs on every drawer surface for
non-watch pages (`guideCss(settings, page)`); pinned by `e2e/tests/guide-drawer.spec.ts`
(layout × page combinations). 2026-12-09 (later): the drawer
brand-header hide rule is narrowed to `#header:has(#guide-button)` so collapsible section headers
(e.g. "Mein YouTube") stay visible on drawer surfaces; the launcher control stays enabled while
`pinned` (`native` exits to `docked`), and the pin coupling is only written on `drawer-only`
(pinned by `e2e/tests/guide-section-toggles.spec.ts`). Still valid as of 2026-12-05 —
guide drawer starts the panel below the masthead, hides the drawer's own
brand header, lowers docked/pinned to z 2015, pins `#frosted-glass` on every drawer surface while
open, and makes the float host pass outside clicks to the scrim (owner:
[guide-sidebar.md](guide-sidebar.md)); scene red is three closed levels — base 18 %, light 26 %
for the watch-page player and the ads removal field, signal 32 % (brand 90 % + white 10 %) for
the history clock disc and the active filter chip — with unchanged context at 35 %
(`src/lib/gui/shell/shell.css`); the history clock disc is r 42 on the signal level with the
3×2 raster unmarked and feed-chips drops the seventh chip, spaces the six remaining chips evenly
and gives the active chip a `-bar-strong` label; the neutral preview ladder stays at
9 / 17 / 24 / 36 % so the unchanged context stays readable on the
card matte at card size (the `-bar-strong` ink unchanged); proportional glyph ink (7.7 %, one
preview ink)
unchanged, with the zoomed `video-item` mark now carrying the native bottom margin
(`markPad` → `RATIO.markPadBottom`/`markHeight`) while context grids keep the exact item box;
every category scene now sits inside `.yt-tweaks-cat-scene` at a 5 % inset of the media
padding box, with no frame or extra token (`src/lib/gui/shell/StartPage.svelte`,
`src/lib/gui/shell/shell.css`);
against `src/lib/gui/i18n-translations.ts` (canon, notation, text
patterns), `src/lib/gui/__tests__/i18n-text.test.ts` (gate), `src/lib/gui/model/catalog.ts`
(dependency rules), `src/lib/gui/model/catalog-utils.ts` (validation codes),
`src/lib/gui/shell/DataSurface.svelte` (localized import reasons), `src/lib/gui/panel.css`,
`src/lib/gui/icons.ts`, `src/lib/gui/components/AutosaveIndicator.svelte` (header title/status
priority + save glyph), `src/lib/core/features/scroll-toast.ts` (chip surface/elevation +
tolerance envelope contract), `src/lib/core/settings.ts` (tolerance + elevation constants)
@ working tree
(2026-11-22: card descriptions no longer explain the header switch or the card reset; all 23
`sec.*.desc` switch sentences removed in DE and EN, the unused `fielddesc.guide.enabled` key
deleted, and the new `no-switch-copy` text-gate rule added. Later that day: the guide group
gate rule now names both views — the group card's header switch and the group-order row's
Sichtbar/Verborgen segmented control share the same store path. 2026-11-21: editorial full review of
all six settings categories; canon extended with Synchronisiert, Bestätigungshaken, Dauer-Anzeige,
Sidebar-Anzeige, Overlay, Werbung, Regal, Nur für Mitglieder, Bewertung and the German changelog
types; dead-control locks and the `descriptionLines` collapsed scope added; 2026-11-22: option
icons are decorative stroke glyphs before the label (`dimWatched.stepIntensity` uses
`CURVE_ICONS`), and earlier consolidation
from ADRs 0013-0073 kept unchanged, owner docs unchanged. 2026-11-22: option value/unit
addenda render on the pill's dimmed second line (masthead idle opacity/animation, meta line
layout, view decimals, guide width, System autosave delay); the footer speed row keeps the bare
speed name; 2026-11-22: the header title yields before the save text and drops only at 359 px,
while the autosave glyph is the Material Symbols Outlined `save` — grey before the first write
of the session and green afterwards; 2026-11-22: multi-state ads group gates are enum `mode`
fields with `visibleWhen`-hidden item rows and no header toggle, see [ads-hide.md](ads-hide.md);
2026-11-22: the ads category gained a fourth `membership` section (Mitgliedschaft/Membership) that
owns "Nur für Mitglieder" and the Join button independently of the promo group and the watch-page
master switch; 2026-11-22: the header size chip cycles the panel width through the 360/420/600/1120 px
breakpoint floors with Material `fit_screen` and skips/disables clamped steps);
2026-11-28: the scroll-toast overlay gained `position` (left/center/right), a single-height
size model (26/32/40 px presets or custom px/rem/vw with `calc()`-derived anatomy),
`edgeOffset` and `jumpOverlapPct`; the hover band follows the position and is sized from the
measured chip (see [scroll-toast.md](scroll-toast.md)). 2026-11-28: the scroll-toast overlay
gained an opt-in click-tolerance ring (`off`/`small`/`medium`/`large`/`custom` 0–64 px) that
enlarges the hit area of visible chips only; the "no interception outside a chip" rule now
reads "outside the chip's configured envelope". 2026-11-28: the tolerance ring is paint-free —
the only visible edge is the pill, which highlights on approach and pulses on a ring press —
and the chip surface moved to the opaque elevated `#272727` (the translucent `#0f0f0f` blended
into the dark-theme page); the chip carries a three-layer drop shadow (1 px contour, tight
drop, ambient) so it stays legible over bright thumbnails — visual detail, no contract change;
see [scroll-toast.md](scroll-toast.md). 2026-11-28: the scroll-toast chip lost its 1px light
border and the 1px shadow contour (both were border-like edges); the chip is defined only by
the opaque surface and a wide spread gradient shadow (0-offset blur layers with spread,
0–16px) that lifts it from bright backgrounds; hover changes only the surface; see
[scroll-toast.md](scroll-toast.md). 2026-11-28: the scroll-toast chip gained `surface`
(off/minimal/normal/strong), `shadow` (off/minimal/normal/strong) and `shadowSize`
(minimal/normal/strong); `minimal` in all three reproduces the shipped opaque surface + 16 px
gradient shadow, `surface:off` suppresses the color rules and keeps the bare chip legible with
text/drop shadows, and the conditional catalog rows hide `color`/`colorHex` at surface off and
`shadowSize` at shadow off; see [scroll-toast.md](scroll-toast.md). 2026-11-28: the bottom
scroll-toast chip targets the document end (symmetric to the fixed page-top jump) and the
`jumpOverlapPct` paging-overlap setting was removed; on infinite feeds the target is the
currently loaded end; see [scroll-toast.md](scroll-toast.md). 2026-11-28: the guide float surface
moved from the full-page drawer host to the guide panel (`ytd-guide-renderer`; host transparent,
no backdrop-filter), so the milky background no longer veils page, chips or masthead; the native
drawer brand header is kept for standard parity (the former hide rule is reversed); see
[guide-sidebar.md](guide-sidebar.md). 2026-11-28 (later): the 112 px `#frosted-glass` (masthead
layer 2020) still veiled the float drawer top and the isolation-capped chip bar; float now pins
the glass to the masthead height while the drawer is open (closed stays native); see
[guide-sidebar.md](guide-sidebar.md). 2026-11-29: `history-grid` also owns the optional heading
icon (shared masthead glyph, `1em`/`currentColor`, page title only — day headings never receive
it) and the per-day divider that frames the day h2 (2px; a fixed `::before` lead segment plus a
flexible `::after` trail in the same line box). The divider palette is fixed to native gray or
`#ff0000`; the page title never receives the divider; see [history-grid.md](history-grid.md).
The matching catalog section is `history-headings` (`history.showTitleIcon`,
`history.showDayDivider`, `history.dayDividerColor`), the first two active/inactive state fields.
2026-12-01: the DE copy canon was extended (`Sprung-Chip`, `Raster`, `Metazeile`, `Icon`, `Chip`,
`Schwebend`, `Gestapelt`, `Tab-Ansicht`, `Start-Button`, `Bereich`, `Hex-Wert`, `Funktionen`,
`Kurve`, `Info`, `YouTube-Standard`, `Alles zurücksetzen`) together with the matching DE-only
bans; the i18n gate enforces them. 2026-12-01 (i18n review): `Sekundärspalte` is the watch-page
right column (`Sidebar` stays the left guide only), the watch history is named `Verlauf` (not
`Wiedergabeverlauf`), the hidden state is `Ausgeblendet`, and `Chip-Höhe`, `Toleranzbereich`,
`Seitenabstand`, `Zweizeilig` were added; `Wiedergabeverlauf`, `Verborgen` (label),
`full-bleed`, `Watch-Layout`, `Benachrichtigungs-Glocke`, `Hex-Farbe`, `Toleranzfenster`,
`Chipgröße`, `Gutter`, `YouTube-nativ` and `Split` (option label) are DE-only banned.
2026-12-01: the grid video item is one shared `VideoItemShape` (16:9 thumbnail, one title bar,
one channel row, metrics scaled from a 58 px base); the zoomed `video-item` scene and the
context grids render the same item, a marked item is the red field behind the item box (no outer
card plate), and the watch-page rail keeps its compact horizontal item. See
[gui-navigation.md](gui-navigation.md).
2026-12-04: the shared item now mirrors the native lockup skeleton — 16:9 thumbnail, avatar left
of the text column, two thin title lines, one inline metadata row, bar-length variants 0–3 —
with no duration badge and no outer plate; the item box is 0.809 W tall. The zoomed `video-item`
scene is the same skeleton at 146 px. See [gui-navigation.md](gui-navigation.md).
2026-12-04: the zoomed `video-item` mark adds the native 12 px bottom margin below the item box
(`markPad` → `RATIO.markPadBottom`/`markHeight`) so the red field does not end flush with the
metadata row; the context grids keep the exact item box. See
[gui-navigation.md](gui-navigation.md).
2026-12-04: the ads-promotions promoted slot keeps the lighter red field at the item-box
footprint and the centered neutral ban glyph, but no video anatomy; the seven surrounding
cards keep the shared `VideoItemShape`. See [gui-navigation.md](gui-navigation.md).
2026-12-04: the lower lockup block (avatar + text) is inset from the item edge by
`RATIO.lowerPad` (0.05 W), and the avatar-to-text gap is an explicit `RATIO.textGap` (0.05 W),
widened from the native 12 px margin so the title and metadata keep a visible left padding
next to the channel icon on the 58 px context tiles. See [gui-navigation.md](gui-navigation.md).
2026-12-04: start-page cards normalize the rendered scene content to a common optical box via
a runtime viewBox (`src/lib/gui/shell/previews/fit-scene.ts`): content centered, tighter axis max 88 % of the
card media (the 5 % `.yt-tweaks-cat-scene` inset included), no crop; the source scenes keep
`viewBox="0 0 320 180"`. Pinned by `src/lib/gui/shell/previews/__tests__/fit-scene.test.ts` and
`e2e/tests/start-cards-preview.spec.ts`. See [gui-navigation.md](gui-navigation.md).
2026-12-04 (Var 2 — Matte-Verkleinerung): the card scene now covers 96 % of the media (was 88 %)
via a 2 % `.yt-tweaks-cat-scene` inset (was 5 %) and `SCENE_TARGET_COVERAGE` /
`SCENE_INSET_FALLBACK` 0.96 in `src/lib/gui/shell/previews/fit-scene.ts`; pixel-identical to
var2 of the internal (untracked) preview-media-matte prototype. Pinned by the 2 %/96 % assertions in
`fit-scene.test.ts` and `e2e/tests/start-cards-preview.spec.ts`.
2026-12-05: the category-scene palette adopts Var 2 — base 18 %, light 26 %, signal 32 %
(brand 90 % + white 10 %) for the history clock disc and the active filter chip; unchanged
context moves to 50 %; the history clock disc grows to r 42 and the raster stays unmarked;
feed-chips drops the seventh chip, spaces the remaining six evenly and puts the active chip on
the signal level with a `-bar-strong` label. Pinned by `previews.test.ts` and the start-card e2e
suite. See [gui-navigation.md](gui-navigation.md).
2026-12-05 (Var 2 — Kontext-Dämpfung): unchanged context moves from 50 % to 35 %
(`.yt-tweaks-pv-rest`), red levels unchanged; matches var2 of
the internal (untracked) preview-signal-contrast prototype. Pinned by
`src/lib/gui/shell/previews/__tests__/previews.test.ts`. See [gui-navigation.md](gui-navigation.md).
2026-12-09: the EN panel category labels use Title Case (`Video Card`, `Watch History`) so the
README panel table and the in-panel names match; the DE canon is unchanged.
2026-12-10: touch hardening — the segmented and chip tracks keep the native horizontal swipe
but forward a vertical-dominant touch swipe to the panel content scroller (Chromium never
chains it) and contain horizontal overscroll at their edges; isolated critical controls grow
to ≥ 44 px hit areas on coarse pointers while
section chips (32 px) and segmented pills (40 px) stay YouTube-native; the grip hit area is
48 px; the stepper repeats through pointer capture and suppresses the delayed compatibility
click. Pinned by `e2e/tests/touch.spec.ts` (Chromium Pixel touch) and
`src/lib/gui/shell/__tests__/pan-scroll.test.ts`. See [gui-navigation.md](gui-navigation.md),
[segmented-control.md](segmented-control.md), [stepper.md](stepper.md).
2026-12-10 (page-side): injected YouTube-page controls follow the same touch contract —
hover-only state must degrade on `(hover: none)`, and every injected control reaches a daumen-
taugliches hit area without changing its visual box: masthead custom buttons 40 px box + 2 px
coarse ring, scroll chips 32 px + 6 px ring, the watch show-more button 44 px coarse height,
tab rails `clamp(44px, 5vw, 64px)`. Press feedback is `:active`; hover is emitted only for
pointer devices. The masthead idle opacity is neutralized on `(hover: none)` so a touch-only
device is never stuck dimmed. Pinned by `e2e/tests/touch.spec.ts`, `masthead-css.test.ts`,
`masthead-buttons.test.ts`, `scroll-toast.test.ts`, `watch-secondary.test.ts`.
