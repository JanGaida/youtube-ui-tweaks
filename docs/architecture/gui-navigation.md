# Architecture: GUI Navigation

> Settings-panel navigation for the v12 shell — start page, category pages with sticky section
> chips, data/info surfaces, command palette, status bar. Replaces the sidebar/masonry model.
> Diagrams depict relationships, structure, and boundaries — no implementation details.

## Component Structure

```mermaid
flowchart LR
  subgraph App["gui/App.svelte"]
    Shell["Panel shell + state machine"]
    Trap["Focus trap / ESC ladder"]
  end

  subgraph ShellParts["gui/shell/"]
    Start["StartPage.svelte"]
    Cat["CategoryPage.svelte"]
    Status["StatusBar.svelte"]
    HStatus["HeaderStatus.svelte"]
    Palette["Palette.svelte"]
    Data["DataSurface.svelte"]
    Info["InfoSurface.svelte"]
    Toast["Toast.svelte"]
  end

  subgraph Model["gui/model/"]
    Catalog["catalog.ts"]
    Utils["catalog-utils.ts"]
    Types["field.types.ts"]
  end

  subgraph Render["gui/components/"]
    List["SectionList.svelte"]
    Renderer["FieldRenderer.svelte"]
    Section["Section.svelte"]
    AutoBtn["AutosaveButton.svelte"]
    AboutTab["tabs/AboutTab.svelte"]
    Stat["StatusCard.svelte"]
    Controls["SectionToggle / Segmented / Stepper / Slider / TextInput<br/>(drag rows: card + Segmented)"]
  end

  subgraph Nav["gui/navigation/"]
    Cats["categories.ts"]
    Spy["scrollSpy.svelte.ts"]
  end

  Shell --> Start
  Shell --> Cat
  Shell --> Status
  Shell --> HStatus
  Shell --> Palette
  Shell --> Data
  Shell -->|"DebugStats snapshot"| Info
  Shell --> Toast
  Status --> AutoBtn
  Cat --> List
  Cat --> Tabs["tabs/MenubarTab, GuideSidebarTab, SystemTab"]
  Info --> AboutTab
  AboutTab --> Stat
  List --> Renderer
  Renderer --> Controls
  List --> Section
  Shell --> Catalog
  Shell --> Utils
  Palette --> Catalog
  Cat --> Cats
  Cat --> Spy
  Shell --> Store["stores/settings.svelte.ts"]
  Shell --> AS["stores/autosave.svelte.ts"]
  AS --> Store
  Utils --> Store
```

## Navigation Flow

```mermaid
flowchart TB
  Start["Start page<br/>10 category cards"]
  Category["Category page<br/>header + chips + sections"]
  Data["Data surface<br/>import / export"]
  Info["Info surface<br/>about + changelog"]
  Palette["Command palette<br/>Ctrl/Cmd+K"]
  HeaderStatus["Header status<br/>ready · autosave · conflict"]

  Start -->|"openCategory"| Category
  Category -->|"back"| Start
  Category -->|"next category"| Category
  StatusBar["Status bar<br/>(always visible)"] -->|"surface=data"| Data
  StatusBar -->|"surface=info"| Info
  Data -->|"back"| Category
  Info -->|"back"| Category
  Palette -->|"jump(catId, secId, fieldPath?)"| Category
  Palette -->|"action: data/info"| Data
  Palette -->|"action: transfer"| Data
  StatusBar -->|"refresh"| Confirm["Inline confirmation<br/>(status bar)"]
  HeaderStatus -->|"undo"| Confirm
  App["App.svelte"] -->|"requestClose · flush blocked"| Discard["Discard confirmation<br/>(status bar)"]
```

- The About category was removed from navigation; the info surface renders the existing
  `AboutTab` content. `CategoryId` still includes `about` for the surface icon.
- Surfaces and the palette are not persisted; the view (`start`/`category`), active
  category and scroll position are persisted via `PanelUiState`.
- A persisted legacy `about` category or unknown id falls back to the start page.

## Data Surface — Backup and Import

```mermaid
flowchart TB
  Data["DataSurface.svelte<br/>catbar + two cards"]
  Export["Sichern card<br/>export-tray header · floppy action · meta rows"]
  Import["Importieren card<br/>import-tray header · local file/text switch"]
  Input["idle / error<br/>file row or textarea"]
  Preview["preview<br/>source · valid/ignored chips · reasons"]
  Success["success<br/>applied/ignored chips"]
  Store["store.exportJson / store.importJson"]
  Layers["applySystemLayers"]

  Data --> Export
  Data --> Import
  Import --> Input
  Input -->|"parse + validate"| Preview
  Preview -->|"cancel / Escape"| Input
  Preview -->|"confirm"| Store
  Store --> Layers
  Layers --> Success
  Success -->|"import again"| Input
```

- The surface keeps two stacked cards. **Sichern** uses the export-tray glyph in the
  card head, a floppy glyph on `Backup herunterladen`, and three meta rows (app version
  pill, derived settings count, `file_json` + JSON). Its success chip reads
  `Backup heruntergeladen` and never repeats the file name.
- **Importieren** uses the import-tray glyph and a normal description; there is no warning
  block and no amber header copy. The local **Datei / Text** switch uses native radios and
  the shared `.yt-tweaks-seg*` styling, but is not `Segmented.svelte` and writes no settings
  path. The prototype default is Text.
- File mode shows a file row plus the hidden file input; choosing a file parses immediately.
  Text mode shows a monospace textarea and a secondary `Vorschau prüfen` action. Invalid
  input marks the textarea with the danger border/ring and shows the error as a red chip in
  text mode (inline status in file mode); all error copy says `Inhalt`, never `Datei`.
- The preview shows the localized `Import-Vorschau` heading, a source line (file name or
  `Eingefügter Text`), valid/ignored chips, an optional reasons list and a left-aligned
  16 px action row: secondary `Abbrechen` with the close glyph and primary `Import anwenden`
  with the import glyph.
- Success keeps one action row: secondary `Erneut importieren` with the import glyph, a green
  applied chip with the check glyph and, when present, an amber ignored chip. Focus lands on
  the preview heading, the error status or the success status; Escape cancels the preview and
  returns focus to the active input.

## Info Surface — Details, Status and Changelog

```mermaid
flowchart TB
  Info["InfoSurface.svelte<br/>catbar + Material arrow_back"]
  About["tabs/AboutTab.svelte"]
  Details["General card<br/>header + Version · Author · Repository · License · Build · Build date"]
  Status["Status card<br/>header + KPI hero · signals · context"]
  Cards["Changelog card<br/>all releases folded by default"]
  Stats["App.svelte<br/>1 s live snapshot"]
  Parser["about-changelog.ts<br/>releases → typed groups → inline nodes"]
  Defines["__BUILD_SHA__ / __BUILD_DATE__<br/>(vite.config.ts)"]
  Clipboard["navigator.clipboard + Toast"]

  Info --> About
  About --> Details
  About --> Status
  About --> Cards
  Stats -->|"DebugStats"| About
  Cards -->|"decode + parse"| Parser
  Details -->|"build row"| Defines
  Details -->|"copy build hash"| Clipboard
```

- The data and info surfaces are the only screens that use the Material `arrow_back`
  glyph; category navigation and chip-scroll arrows keep the chevron.
- The About content no longer repeats the app title: the catbar owns the “Über …” heading.
- The General card carries a localized `Allgemein`/`General` header with a one-line
  description. All About card headers are text-only: no header glyphs, no changelog count
  label and no visible `live` label (the status card keeps its pulsing dot with tooltip and
  ARIA label). The changelog group glyphs stay inside the release body.
- Details rows keep the project's key/value anatomy. Repository links to
  `youtube-ui-tweaks`, License to the repository `LICENSE`, Build shows the 12-char
  commit hash with copy/open actions, and Build date shows the raw ISO commit timestamp.
- The card order is details → **status** → changelog. The status card is the old System
  diagnostics surface: `Aktive Features` is the KPI hero, `Texte gekürzt` and
  `Elemente versteckt` are secondary counters, four signal pills carry the on/off state of
  Tweaks, Anonymize, CSS and Observer, and three context tags show level, locale and page.
  All ten legacy values remain; the card is read-only, refreshed from the App snapshot
  every second and styled with neutral surfaces plus `--yt-tweaks-ok`/`--yt-tweaks-text-3`
  signal dots.
- The System category no longer contains the `status` section; its chip and its palette
  result disappear with it. System keeps tweaks, panel and logging.
- Every embedded release renders as a folded `<details>` card, newest first. The card
  matching `GM_info.script.version` is highlighted and carries the Current chip; the
  summary holds version, localized date, type counters and the chevron; the open body is
  separated by a divider. Typed groups color the summary dot, note bullet and group
  title; issue/commit references stay clickable.
- The changelog parser returns a structured node model, never HTML: no `{@html}`, only sanitized
  hrefs render as links, and an unsafe target degrades to plain text.
- Build provenance (`__BUILD_SHA__`, `__BUILD_DATE__`) is baked at config load: no runtime
  fetch, no additional `@grant`.
- `DebugStats` is a structured snapshot of live state, never derived from localized labels.

## Start Page Cards

```mermaid
flowchart TB
  Card["StartPage.svelte<br/>.yt-tweaks-cat-card"]
  Media[".yt-tweaks-cat-media<br/>16:9 · aria-hidden"]
  Preview["previews/CatPreview.svelte"]
  Reg["previews/index.ts<br/>PREVIEWS"]
  Scene["scene components<br/>viewBox 0 0 320 180"]
  Body[".yt-tweaks-cat-body<br/>icon (stacked) · name · description · tag · chevron"]

  Card -->|"top slot (stacked) / left slot (single column)"| Media
  Media -->|"cat id"| Preview
  Preview -->|"registry lookup"| Reg
  Reg -->|"resolves one scene"| Scene
  Card -->|"bottom slot / right slot (single column)"| Body
```

- Each of the 10 navigable categories owns exactly one schematic SVG scene; `about` is the
  info surface and has neither card nor scene. The registry covers exactly the navigable ids
  (unit-tested).
- Scenes are decorative: the media wrapper is `aria-hidden` and the scenes contain no text.
  A scene marks the category's **defining** change; the description covers the rest. The
  `custom` and `system` scenes are the exceptions: neither has a single affected page region, so
  both use symbolic motifs with no page context — `custom` a neutral module with a socket and a
  red custom module with a tab, plus and label lines; `system` a free-standing bank of three
  vertical faders with no container and no gear — the middle fader sits on the single red band,
  every track is filled from its knob to the bottom, and three small ticks per fader carry the
  scale. The meta line carries only
  the localized tag (`start.<cat>.tag`), which ellipsizes to the card width. The cards show no
  section count, and the category header carries no count pill either.
- Highlight rules: three red levels, all mixed from `--yt-tweaks-brand` —
  `.yt-tweaks-pv-hit` (18 %) for every marked field of every scene,
  `.yt-tweaks-pv-hit-light` (26 % brand) for the watch-page player and the ads removal field,
  and `.yt-tweaks-pv-hit-signal` (32 % of a brand 90 % / white 10 % mix) for the history clock
  disc and the active filter chip. The watch-page metadata and every other card keep the base
  level. No other alpha exists (the changelog's `--yt-tweaks-accent-soft` 0.12 is not a preview
  token). Content is drawn with the neutral layers on top — the tint is the marking, the white
  is what sits on it, so a level may read lighter under content; that is not a new level. The
  active filter chip's label is the one exception and uses the single ink (`-bar-strong`). A
  removed feed element keeps its tile anatomy with the neutral ban glyph (`-icon` ring +
  diagonal) on the field, except in the `ads-promotions` scene: an ad is not a video, so its
  promoted slot keeps the lighter red field and the centered ban glyph but not the video
  anatomy; everything unchanged is wrapped in `.yt-tweaks-pv-rest` at 35 %. The `feed-chips`
  scene draws six chips evenly across the row; the active chip carries the signal level and the
  single-ink label. Red is only ever a background: no
  element fills, no red strokes, no full-tone fills, no outlines or borders around regions. A
  mark must stay outside `.yt-tweaks-pv-rest` — the group dims to 35 %, so a red field inside it
  renders at half strength.
- Grid video item: every scene that shows a normal feed tile draws it through the shared
  `VideoItemShape` (`src/lib/gui/shell/previews/VideoItemShape.svelte` +
  `src/lib/gui/shell/previews/video-item-geometry.ts`), mirroring the native YouTube lockup
  skeleton: 16:9 thumbnail, avatar left of the text column, two title lines, one inline
  metadata row. All metrics are fractions of the item width (base 58 px), so the zoomed
  `video-item` scene and the small context grids render the same skeleton; variants vary bar
  lengths only. The lower lockup block (avatar + text) is inset from the item edge by
  `RATIO.lowerPad` (0.05 W), and the text column starts after `RATIO.textGap` (0.05 W), so
  the title and metadata keep visible left padding next to the channel icon even on the 58 px
  context tiles. A marked item is
  the red field behind the item box, never an outer card plate
  or a thumbnail overlay. The zoomed `video-item` mark additionally carries the native bottom
  margin below the item box (`markPad` → `RATIO.markPadBottom`), so the red field does not end
  flush with the metadata row; the context grids keep the exact item box. The `ads-promotions`
  promoted slot is not a feed tile (an ad is not a video) and keeps the lighter red field and
  the centered ban glyph instead of the shape, with no video anatomy. The watch-page rail stays
  a compact horizontal item (thumbnail left, text right, no avatar) and is not the grid shape.
- Glyph rules: stroke glyphs use one ink (`--yt-tweaks-pv-ink`, 0.92) and an optical weight of
  about 7.7 % of the glyph size — `.yt-tweaks-pv-icon` (1.4 px, 14–20 px glyphs, incl. the ad
  ban glyph) and `.yt-tweaks-pv-icon-lg` (4.6 px, the 60 px history clock). Filled symbols
  (custom plus,
  history arrowhead, watch-page play triangle) and the system fader knobs use
  `.yt-tweaks-pv-bar-strong` and the same ink; the plus follows the glyph weight and always
  stays filled, never an outline.
- Scene red checklist (apply before adding or editing a scene):
    1. Red comes only from `--yt-tweaks-brand`; no hex/rgba, no `#cc0000`, no
       `--yt-tweaks-accent-soft`.
    2. Three red levels: `.yt-tweaks-pv-hit` (18 %) for every marked field,
       `.yt-tweaks-pv-hit-light` (26 %) for the watch-page player and the ads removal field, and
       `.yt-tweaks-pv-hit-signal` (32 % of brand 90 % + white 10 %) for the history clock disc
       and the active filter chip.
    3. Red is background only; content sits in the neutral layers (the active chip label uses the
       single `-bar-strong` ink); no red fill, stroke, outline or text.
    4. Unchanged context stays in `.yt-tweaks-pv-rest`; no red field inside it. The group sits at
       35 %.
    5. Stroke glyphs share `--yt-tweaks-pv-ink` and the 7.7 % weight; filled symbols
       (`-bar-strong`) stay filled.
    6. No text, no inline `fill`/`stroke`/`style`, no raw colors; `aria-hidden` stays on the
       caller.
    7. One scene per navigable category; `about` has none.
    8. Verify with the previews unit suite and a same-width visual pass; content-driven
       lightening is expected and must not become a new token.
- `watch-page` scene: the player carries the lighter `-hit-light` tint, the metadata keeps the
  18 % base tint; the play triangle is a filled symbol on `-bar-strong`; the metadata has no
  action chips or divider and only a two-line description. The rail is four large items,
  vertically centered against the left column.
- `.yt-tweaks-cat-body` must keep `min-width: 0`: as a grid item its automatic minimum size
  otherwise keeps the min-content width of the nowrap description and pushes the chevron out
  of the card.
- Frame layout: stacked while the grid keeps two or more columns — 16:9 at every card width
  with `max-height: 220px`, so a wide card letterboxes instead of growing into a banner
  (3 columns ≈ 281 × 158). Below 568 px grid width (two 280 px tracks plus the 8 px gap) the
  `.yt-tweaks-cats` container query switches to side media: a `clamp(152px, 32cqw, 176px)`
  column, 85–99 px tall, a right divider instead of the bottom one, and a body centered
  because the frame stays taller than the ~74 px text block. The threshold mirrors the grid
  formula and must move with it.
- Scene safe area: `.yt-tweaks-cat-scene` wraps every scene and is absolutely inset 2 % of
  the media padding box, so no scene field touches the media edge; full-bleed fields keep a
  thin air gap while their corners are rounded by the 8 px card radius. The wrapper keeps the
  16:9 scene proportion; the media background forms the matte. No frame or border is added.
  The rule covers both the stacked and the side stage.
- Scene fit: start-page cards normalize the rendered scene to a common optical box. The
  `use:fitScene` action (`src/lib/gui/shell/previews/fit-scene.ts`) recomputes each scene SVG's `viewBox` after
  mount from the content `getBBox()`: content centered, tighter axis at most 96 % of the card
  media (the 2 % `.yt-tweaks-cat-scene` inset included), no crop. The source scenes keep
  `viewBox="0 0 320 180"`; this is geometry only, not a paint or scene-source change.
- In the side stage the scene already carries the category identity, so the 32 px body icon is
  suppressed (`display: none`) and the text column takes its space; the chevron stays as the
  click affordance. The rule lives in the same container query as the layout switch.

<!-- * Deviation from the plan: the tag started as a chip on the media and moved into the
     meta line — at card size it covered the marked region in five of eight scenes. -->

## Shell State Machine

```mermaid
stateDiagram-v2
  [*] --> Start
  Start --> Category: openCategory
  Category --> Start: back / ESC
  Category --> Data: status bar
  Category --> Info: status bar
  Data --> Category: back / ESC
  Info --> Category: back / ESC
  Start --> Palette: Ctrl/Cmd+K
  Category --> Palette: Ctrl/Cmd+K
  Palette --> Category: jump
  Palette --> Start: close
  Category --> Confirm: footer refresh / header undo
  Start --> Confirm: footer refresh / header undo
  Confirm --> Category: cancel / outside click
  Confirm --> Start: cancel / outside click
  Confirm --> Category: confirm · refresh / undo
  Confirm --> Start: confirm · refresh / undo
  Start --> CloseConfirm: close · flush blocked
  Category --> CloseConfirm: close · flush blocked
  CloseConfirm --> Start: keep editing / outside click
  CloseConfirm --> Category: keep editing / outside click
  CloseConfirm --> [*]: discard
  Start --> [*]: ESC / close
  Category --> [*]: ESC on start / close
```

- ESC priority: palette → inline confirmation → import preview → surface → category → panel.
  `TextInput.svelte` cancels the field edit and stops propagation;
  `DataSurface.svelte` cancels the import preview and stops propagation.
- Closing (X, backdrop, ESC) flushes the autosave first; when the gate blocks the write, the
  status bar switches to the discard confirmation instead of closing with unsaved state. See
  [autosave.md](autosave.md).
- Exactly one `role="dialog" aria-modal="true"` exists: the panel. The palette is a nested
  non-modal dialog; the panel content behind it is not focusable.
- Tab wraps inside the palette box while it is open. The focusable query excludes every
  `[tabindex="-1"]` control (the palette rows are roving options) and the filter keeps only
  `tabIndex >= 0`, so forward Tab from the last control returns to the search input instead of
  escaping the dialog.

## Panel Geometry — Drag and Resize

```mermaid
flowchart LR
  Header["pointerdown<br/>.yt-tweaks-header"] --> Gesture["gesture snapshot<br/>PanelBounds"]
  Handle["pointerdown<br/>.yt-tweaks-rh"] --> Gesture
  Gesture -->|"pointermove (rAF)"| Math["clampPanelPosition<br/>resizePanelBounds"]
  Math --> Bounds["bounds state"]
  Bounds -->|"CSS vars --pan-*"| Panel[".yt-tweaks-panel.is-floating"]
  Bounds -->|"pointerup"| Save["savePanelUi"]
  Save --> Ui[("ytTweaksPanelUi")]
  Ui -->|"panel open"| Restore["normalizePanelBounds"]
  Restore --> Bounds
```

- The panel is always rendered with explicit viewport coordinates (`is-floating`); the centered
  `inset: 0; margin: auto` rule remains a CSS-only fallback.
- The whole header is the move surface (buttons, links and inputs excluded). Pointer capture
  keeps the gesture alive outside the panel; `suppressClickUntil` swallows the click that
  follows a gesture so it cannot close the backdrop or cancel a confirmation. Touch and pen
  use the same pointer path; `touch-action: none` on the header and handles keeps the drag
  native-free. On coarse pointers the resize corners get a 44 px outward-only hit area and
  the edge strips expand outward, so neither the content scroll area nor the header actions
  are covered; the move surface and the handles keep their visible geometry.
- Eight handles (N/S/E/W/NE/NW/SE/SW) are focusable buttons: Arrow keys resize, Home/End
  contract/expand the controlled axes. The handles sit outside the 1 px border
  (`overflow: visible`); the header and status bar carry the corner radii.
- The bottom-right corner shows a decorative grip (three neutral 45° strokes in the status
  bar, `pointer-events: none`) so the resize affordance is discoverable; it brightens while
  the SE handle is hovered or keyboard-focused. The normal and the confirm status bar reserve
  18 px right padding so the version pill and confirmation buttons never overlap it. Focus is
  a neutral panel-wide treatment ([panel-theme.md](panel-theme.md)); red never marks focus.
- Hard caps are implemented in `src/lib/gui/model/panel-geometry.ts`: minimum 320 × 360 px
  (collapsing on tiny viewports), maximum = viewport minus a 16 px frame. W/N resizing keeps the
  opposite edge fixed; dragging past a cap returns the cap unchanged (no overscroll).
- Fallback: an invalid stored size resolves to 1120 × 760 px, and a missing position centers
  the panel in the viewport.
- The header size chip walks `PANEL_WIDTH_PRESETS` (360/420/600/1120 px) via
  `cyclePanelWidth`; it returns `null` when the viewport caps every step to the current width,
  which disables the chip. `left`/`top` are kept and clamped, the height never changes.
- Geometry is persisted in `PanelUiState`, not in the settings JSON — no autosave, dirty
  tracking or cross-tab settings sync. Both `getPanelUi` and `savePanelUi` are exception-safe:
  a throwing/corrupt read resolves to `null` (centered fallback), and a failed write (quota)
  is logged and kept in memory, never rethrown into navigation or panel close.

## Scroll-Spy and Chip Offset

```mermaid
sequenceDiagram
  participant User
  participant Chip as chip bar
  participant App as App.svelte
  participant Content as content scroller
  participant Spy as createScrollSpy
  participant Sec as data-section element

  User->>Chip: click section
  Chip->>App: scrollToSection(id)
  App->>Spy: setActive(id) — lock
  App->>Content: scrollTo(top - stickyBar - 8)
  Content-->>Spy: scrollend (or user input)
  Spy->>Sec: scan last card above stickyBar + 8<br/>or last section when scrolled to the end
  Spy-->>App: onActive(id)
  App->>Chip: is-active / aria-current / tab stop
```

- The active section is the **last card** whose top edge is above the sticky catbar bottom
    - 8 px — the v12 rule. There is no IntersectionObserver band.
- **End-of-scroll rule:** when the content is genuinely scrollable and
  `scrollHeight − scrollTop − clientHeight ≤ 2`, the last section wins. Short trailing
  sections never cross the sticky-bar threshold on their own; content that fits the viewport
  is excluded so the first chip stays active.
- The sticky bar height is measured on every scan; `scrollToSection` uses the same offset and
  adds a 1.5 s `.is-flash` tint.
- A chip click or palette jump locks the spy until `scrollend`; wheel, touch, pointer and key
  input release it immediately. A 1500 ms fallback timer covers engines without the
  `scrollend` event.
- `activeSectionId` has exactly one owner: App. The spy reports changes through its
  `onActive` callback and keeps no state of its own.
- Section chips are YouTube-native: 32 px tall, 8 px radius, `0 12px` padding,
  14 px/500, `#272727` inactive with `#f1f1f1` text and a `#cc0000`/white active chip; the
  track gap is 12 px. There is no sliding pill and no chip/arrow color transition. The chip bar
  uses local `--yt-tweaks-chip-*` tokens; the rest of the panel keeps its neutral white-alpha
  state layers ([panel-theme.md](panel-theme.md)).
- The track reveals the active chip only when it leaves the 8 px padded viewport
  (`chipRevealTarget`); it never re-centers unconditionally. Category switches and resizes do
  not move the track on their own.
- Arrows step by `max(120, 66 % of the track width)`, are always rendered and hidden/disabled
  when not scrollable, and use 1 px end thresholds. Arrow/Home/End move the roving tab stop to
  the focused chip without changing the active section; a missing active section falls back to
  the first chip.
- The track also pans with the left mouse button (pen included) through the
  shared `src/lib/gui/shell/pan-scroll.ts` helper: 4 px threshold, 1:1 `scrollLeft`,
  `is-scrollable` / `is-dragging` cursors, and one swallowed click so a pan never activates a
  chip. Touch keeps the native horizontal swipe; a vertical-dominant touch swipe that starts
  on a chip is forwarded to the panel content scroller by the same helper (Chromium binds it
  to the nested track and never chains it), and the following click is swallowed. The track
  contains horizontal overscroll at its edges, so the end of the strip cannot trigger a
  browser back gesture. The arrow pair grows to 44 px on coarse pointers; the chips stay
  32 px.
- The `is-scrolled` catbar border is driven by the same component. Chips and the spy take their
  section list from `visibleSections`; `guide-sidebar` applies `guideSectionIds(settings)`
  (fixed cards → `guide.entries.groups.order` → show-more), so both follow the rendered group
  cards after a user reorder instead of the static `categories.ts` order.

## Header Status, Refresh and Undo

```mermaid
sequenceDiagram
  participant Head as HeaderStatus.svelte
  participant Bar as StatusBar.svelte
  participant Diff as settings-diff.ts
  participant AS as autosave
  participant Store as settings store
  participant App as App.svelte
  participant Sys as SystemTab.svelte

  Head->>Diff: countChanges(savedSettings, settings)
  Head->>AS: phase / pausedReason / lastAppliedAt
  Bar->>App: refresh (confirm while dirty)
  App->>AS: refreshFromStorage()
  Head->>App: undo (hidden while session current)
  App->>AS: restoreSession()
  Sys->>Store: setByPath(defaults) + toast undo
```

- The header status line (left, after the title) always shows a ready marker and exactly one
  autosave segment: pending (ring + leaf-level change count), paused (full ring + reason),
  applied (Material Symbols Outlined `save` glyph + 24-hour timestamp) or the boot "saved" label.
  The save glyph is grey before the first write of the session and green afterwards. A remote-write
  conflict appends a hint. The catalog shape counter is not rendered. The status `aria-label` must
  contain the visible label text (Label in Name); the `data-act` and `data-speed` hooks are stable
  selectors.
- The app title yields last: it keeps shrinking with an ellipsis while the save text keeps its
  width; below the 599 px container query only the ready marker disappears, and the title is
  dropped only at 359 px.
- Refresh is the first footer utility row; it asks only while the working state is dirty, and a
  failed read never reloads and pauses with `read`. Confirming — or the clean direct click —
  spins the autorenew glyph one 360° turn over 600 ms while the row keeps the neutral hover layer
  and reports `aria-busy`. The button is not natively disabled, re-entry is guarded, and
  reduced motion applies only through the global clamp. Refresh returns focus to
  `[data-act="refresh"]` and is absent while a footer confirmation is open.
- Header action chips are 30 px square with an 8 px radius. Undo uses the amber dirty token with
  the filled Material glyph and is hidden while the working state equals the session snapshot;
  confirming it restores the state at panel open and persists it. The size chip
  (`data-act="panel-size"`, Material `fit_screen`, icon-only) cycles the panel width through
  360 → 420 → 600 → 1120 px: it picks the next preset wider than the current width, wraps from
  1120 back to 360, skips presets whose clamped width equals the current width, and is
  `disabled` when every preset clamps to the same width (viewports below 392 px). It keeps
  `left`/`top` and clamps the position; the height never changes. `title` and `aria-label`
  carry the current effective width (`btn.panelSize`), with no toast. Undo and refresh both use
  the footer's inline confirmation (design adaptation of the reference's native confirm).
- The same inline surface hosts the close-discard confirmation when the flush is blocked. The
  footer speed control only cycles the speed (1 s → 2 s → 5 s); progress lives in the header
  status line. It renders as a labeled utility row with the bare speed name
  (`Schnell` / `Normal` / `Langsam`); the parenthesis notation (`(1s)` under `Schnell`) belongs
  to the System segmented control.
- Footer content is left-aligned: the refresh, speed, data and info rows share
  `.yt-tweaks-util-row` (36 px minimum height, 16 px icon, neutral state layers) and the inline
  confirmation follows the text. Only the decorative bottom-right resize grip stays on the
  right; below the 599 px container query the row group wraps instead of clipping.
- The only reset affordance is the per-card reset in the three configurable System cards
  (`tweaks`, `panel`, `logging`): disabled at defaults, toast with undo. There is no global reset,
  no per-section reset outside System, and no reset action in the command palette.

## Command Palette

```mermaid
flowchart LR
  Input["Palette input<br/>combobox + aria-activedescendant"] --> Index["Section index from catalog.ts<br/>(category, section + description, field + description, options + description, keywords,<br/>settings keys: path/pluralPath/unitPath, toggleKey, extraPaths)"]
  Index --> Empty{"empty query?"}
  Empty -->|"yes"| Idle["Idle groups<br/>Vorschläge: 3 static page suggestions<br/>Zuletzt besucht · Meistgenutzt (max. 3 each)"]
  Empty -->|"no"| Score["Token AND-filter + score<br/>section key 20, field key 18, label 14, field 6, unique leaf 3, option/option-desc 2, desc 1"]
  Score --> Groups["Max. 40 sections<br/>grouped by category + actions group"]
  Groups -->|"Enter / click"| Jump["jump(catId, secId, fieldPath?)"]
  Idle -->|"page suggestion"| Cat["openCategory(catId)"]
  Idle -->|"recent / used row"| Jump
  Groups -->|"data / info / transfer action"| Surface["opened surface"]
  History[("ytTweaksPaletteHistory")] -.->|"getPaletteHistory · savePaletteHistory"| Idle
```

- Results are **sections**, grouped by category; the detail line shows the matched field,
  otherwise the section description or category. Actions are a separate group (data, info,
  import/export).
- Activation scrolls to the **matched field row** when the query hit field-level metadata:
  an exact settings key (`path`, `pluralPath` or `unitPath`, case-insensitive) or a
  catalog-wide unique final key segment targets that field; otherwise a field-label hit wins
  unless a token equals the section name, and with no section-name hit a
  field description/option/keyword hit also targets the field. A namespace token
  (`watchpage`) and a partial leaf (`hideMember`) keep the section anchor. Exact section
  keys (`toggleKey`, `extraPaths`) also keep the section anchor. Field rows are found
  through `data-field={path}` on the controls; drag-list rows resolve to their
  `.yt-tweaks-dnd-row`, and the custom `debug.report` button carries its own anchor. A
  missing anchor (hidden field, off section) falls back to the section. Key hits render
  `category · field label · key` in the detail line; section-key hits render
  `category · key`. The chip and visit history stay section-granular, and the scrolled-to
  row receives the 1.5 s navigation flash.
- The haystack indexes section descriptions, field descriptions (explicit `descKey` or the
  derived `fielddesc.<path>` key) and option descriptions (including locale/log-level sources).
  Option descriptions are search-only; the segmented control no longer renders them (see
  [field-model.md](field-model.md)).
- The empty query shows three groups, each capped at three rows. **Vorschläge** is
  static: `startpage`, `watch-page`, `video-item` with the start-card label, description and
  `CAT_ICONS` glyph; activating one opens the category page. **Zuletzt besucht** is the three
  newest section visits, **Meistgenutzt** the three highest visit counts that are not already
  recent — the groups are disjoint. There is no search over settings values.
- Section visits are recorded as `{ catId, secId, lastVisit, count }` in the separate GM value
  `ytTweaksPaletteHistory` by `App.scrollToSection` (chip clicks, palette jumps), capped at 20
  entries; `savePaletteHistory` never throws. The palette drops ids missing from the current
  catalog, so removed sections leave no dead rows.
- The palette input row is a neutral bordered field (1 px `--yt-tweaks-border`, focus
  `--yt-tweaks-border-strong`) and carries exactly one action button: clear while a query is
  present, close while it is empty. The footer shows the group label or result count and key
  hints.
- The keyboard cursor (`activeIndex`) is clamped to `[0, flat.length - 1]` in the effect and
  every navigation key; an empty result list resolves to `0`, so Enter never targets
  `undefined` and `aria-activedescendant` stays unset.
- Highlighting is rendered as a segment array (`<mark>`), never `{@html}`.
- The shortcut is `Ctrl/Cmd+K`; the header search trigger is an icon-only magnifier button
  whose `title` and `aria-keyshortcuts` carry the shortcut. The palette is a nested
  non-modal dialog; the header/content/status are inert while open.

## Removed Model

| Removed                              | Replaced by                               | Reason                                                                      |
| ------------------------------------ | ----------------------------------------- | --------------------------------------------------------------------------- |
| `CategorySidebar.svelte`             | start page cards + section chips          | flat navigation, no 200 px sidebar at 320 px                                |
| `section-masonry.ts`                 | single-column section list                | DOM order = reading order; no absolute cards                                |
| `Select.svelte` (custom dropdown)    | `Segmented.svelte`                        | all options visible; no fixed popout                                        |
| Iconbar (export/import/reset/github) | header status + footer data/info surfaces | actions are secondary, not primary navigation                               |
| 9th category `about`                 | info surface                              | same content, no extra navigation level                                     |
| System `status` section              | About status card                         | diagnostics belong next to version/build identity; System keeps only config |

Panel drag/resize and persisted position were removed in v12, then reinstated with geometry
in `PanelUiState` (see the Panel Geometry section); the centered modal remains the only
dialog.

## Scope Boundaries

```mermaid
flowchart TB
  subgraph Supported["Supported"]
    S1[Start page + 9 categories]
    S2[Sticky section chips + scroll-spy]
    S3[Data and info surfaces]
    S4[Command palette over catalog metadata]
    S5[Header status line: ready, pending count, pause reason, applied time; no shape counter]
    S6[Single modal panel, non-modal palette]
    S7[Refresh in the footer, session undo in the header, discard confirmation in the footer]
    S8[Header drag + 8 resize handles + size cycle chip, viewport caps]
    S9[System card reset with toast undo]
  end
  subgraph NotSupported["Deliberately not supported"]
    N2[Balanced masonry / multi-column cards]
    N3[Search across settings values or page text]
    N4[Multiple simultaneous dialogs]
    N5[Per-category independent settings pages]
    N6[Manual save button — persistence is automatic]
  end
```

## References

- Shell: `src/lib/gui/App.svelte`, `src/lib/gui/shell/StartPage.svelte`,
  `src/lib/gui/shell/CategoryPage.svelte`, `src/lib/gui/shell/StatusBar.svelte`,
  `src/lib/gui/shell/HeaderStatus.svelte`, `src/lib/gui/shell/Palette.svelte`,
  `src/lib/gui/shell/DataSurface.svelte`, `src/lib/gui/shell/InfoSurface.svelte`,
  `src/lib/gui/shell/Toast.svelte`
- About surface: `src/lib/gui/tabs/AboutTab.svelte`,
  `src/lib/gui/components/StatusCard.svelte`, `src/lib/gui/types.ts`,
  `src/lib/gui/about-changelog.ts`, `src/lib/gui/icons.ts`,
  `src/lib/gui/components/Icon.svelte`
- Model: `src/lib/gui/model/field.types.ts`, `src/lib/gui/model/catalog.ts`,
  `src/lib/gui/model/catalog-utils.ts`, `src/lib/gui/model/section-order.ts`,
  `src/lib/gui/model/panel-geometry.ts`
- Chip bar: `src/lib/gui/shell/chip-reveal.ts`, `src/lib/gui/shell/motion.ts`
- Renderer: `src/lib/gui/components/SectionList.svelte`,
  `src/lib/gui/components/FieldRenderer.svelte`, `src/lib/gui/components/Section.svelte`,
  `src/lib/gui/components/SectionToggle.svelte`,
  `src/lib/gui/components/Slider.svelte`, `src/lib/gui/components/DragList.svelte`,
  `src/lib/gui/components/dnd-list-context.ts`,
  `src/lib/gui/components/DraggableRow.svelte`, `src/lib/gui/shell/dnd-ghost.ts`,
  `src/lib/gui/components/Segmented.svelte`, `src/lib/gui/components/Stepper.svelte`,
  `src/lib/gui/components/TextInput.svelte`, `src/lib/gui/components/AutosaveButton.svelte`,
  `src/lib/gui/components/AutosaveIndicator.svelte`
- Panel gestures: `src/lib/gui/shell/pan-scroll.ts`,
  `src/lib/gui/shell/dnd-session.svelte.ts`, `src/lib/gui/shell/dnd-drop.ts`,
  `src/lib/gui/shell/dnd-ghost.ts`
- Autosave: `src/lib/stores/autosave.svelte.ts`, `src/lib/gui/model/autosave-speed.ts`,
  `src/lib/core/settings-diff.ts`
- Navigation: `src/lib/gui/navigation/categories.ts`, `src/lib/gui/navigation/scrollSpy.svelte.ts`,
  `src/lib/gui/shell/palette-history.ts`, `src/lib/gui/shell/palette-search.ts`,
  `src/lib/core/settings.ts`
- Start page scenes: `src/lib/gui/shell/previews/index.ts`,
  `src/lib/gui/shell/previews/CatPreview.svelte`,
  `src/lib/gui/shell/previews/VideoItemShape.svelte`,
  `src/lib/gui/shell/previews/video-item-geometry.ts`,
  `src/lib/gui/shell/previews/fit-scene.ts`
- Shell styles: `src/lib/gui/shell/shell.css`, `src/lib/gui/panel.css`
- Lifecycle/scroll trap: `src/lib/app/panel.ts`
- Tests: `src/lib/gui/model/__tests__/catalog.test.ts`,
  `src/lib/gui/model/__tests__/section-order.test.ts`,
  `src/lib/gui/model/__tests__/panel-geometry.test.ts`,
  `src/lib/gui/shell/__tests__/chip-reveal.test.ts`,
  `src/lib/gui/shell/__tests__/palette-search.test.ts`,
  `src/lib/gui/shell/__tests__/pan-scroll.test.ts`,
  `src/lib/gui/shell/__tests__/dnd-drop.test.ts`,
  `src/lib/gui/shell/__tests__/dnd-ghost.test.ts`,
  `src/lib/stores/__tests__/autosave.test.ts`, `e2e/tests/shell-navigation.spec.ts`,
  `e2e/tests/panel-interaction.spec.ts`, `e2e/tests/panel-geometry.spec.ts`,
  `e2e/tests/panel-navigation.spec.ts`, `e2e/tests/drag-rows.spec.ts`,
  `e2e/tests/field-descriptions.spec.ts`, `e2e/tests/start-cards-preview.spec.ts`,
  `e2e/tests/touch.spec.ts`, `src/lib/gui/shell/previews/__tests__/previews.test.ts`,
  `src/lib/gui/shell/previews/__tests__/video-item-geometry.test.ts`,
  `src/lib/gui/shell/previews/__tests__/fit-scene.test.ts`
- Decisions: [ADR 0016 — debounced autosave with session snapshot](../adr/0016-debounced-autosave-with-session-snapshot.md)
- Design rules: [design-contracts.md](design-contracts.md)

Verified: 2026-12-10 — data surface port re-verified against
`src/lib/gui/shell/DataSurface.svelte`, `src/lib/gui/shell/shell.css`, `src/lib/gui/panel.css`,
`src/lib/gui/icons.ts`, `src/lib/gui/i18n-translations.ts` and
`e2e/tests/shell-navigation.spec.ts` (two cards, export-tray/floppy split, local file/text
switch, preview success/error chips, 16 px action gaps, neutral content error copy); earlier
2026-12-10 — touch hardening re-verified against `src/lib/gui/App.svelte`,
`src/lib/gui/shell/pan-scroll.ts`, `src/lib/gui/panel.css`, `src/lib/gui/shell/shell.css` and
`e2e/tests/touch.spec.ts` (grip-only touch reorder with a 48 px hit area, native horizontal
swipes with a vertical touch fallback on the chip/segmented tracks, 44 px coarse targets,
header/corner touch drag and resize); earlier 2026-12-05 — three scene red levels (base 18 %, light 26 % for the watch-page player
and the ads removal field, signal 32 % of brand 90 % + white 10 % for the history clock disc and
the active filter chip), the watch-page metadata and every other card on the base, with
proportional glyph ink (7.7 %, one `--yt-tweaks-pv-ink`) re-verified against
`src/lib/gui/shell/shell.css` (`.yt-tweaks-pv-hit`, `.yt-tweaks-pv-hit-light` and
`.yt-tweaks-pv-hit-signal`, `-soft` block removed); unchanged context at 35 %; the
`HistoryPv.svelte` clock disc is r 42 on the signal level with the 3×2 raster unmarked; the
`FeedChipsPv.svelte` row drops the seventh chip, spaces the six remaining chips evenly and uses
the signal level plus a `-bar-strong` label on the active chip; the zoomed `video-item` mark adds
the native bottom margin (`markPad` → `RATIO.markPadBottom`/`markHeight` in
`video-item-geometry.ts`), so the red field does not end flush with the metadata row; the
ads-promotions scene (3 × 2 grid, lighter red ad field with the centered neutral ban glyph) and
the watch-page rail re-verified; the start-card scene renders inside `.yt-tweaks-cat-scene` with
a 2 % inset on both media axes (`StartPage.svelte`, `shell.css`,
`e2e/tests/start-cards-preview.spec.ts`);
against `src/lib/gui/App.svelte`,
`src/lib/gui/shell/StartPage.svelte`, `src/lib/gui/shell/CategoryPage.svelte`,
`src/lib/gui/shell/StatusBar.svelte`, `src/lib/gui/shell/HeaderStatus.svelte`,
`src/lib/gui/shell/Palette.svelte`, `src/lib/gui/shell/palette-history.ts`,
`src/lib/gui/shell/palette-search.ts`, `src/lib/gui/panel.css`, `src/lib/gui/icons.ts`,
`src/lib/core/settings.ts`,
`src/lib/gui/shell/DataSurface.svelte`, `src/lib/gui/shell/InfoSurface.svelte`,
`src/lib/gui/shell/Toast.svelte`, `src/lib/gui/model/catalog.ts`,
`src/lib/gui/model/catalog-utils.ts`, `src/lib/gui/model/field.types.ts`,
`src/lib/gui/components/SectionList.svelte`, `src/lib/gui/components/FieldRenderer.svelte`,
`src/lib/gui/components/Section.svelte`, `src/lib/gui/components/SectionToggle.svelte`,
`src/lib/gui/components/DragList.svelte`, `src/lib/gui/components/dnd-list-context.ts`,
`src/lib/gui/components/Slider.svelte`,
`src/lib/gui/components/Segmented.svelte`, `src/lib/gui/components/TextInput.svelte`,
`src/lib/gui/components/AutosaveButton.svelte`,
`src/lib/gui/components/AutosaveIndicator.svelte`, `src/lib/stores/autosave.svelte.ts`,
`src/lib/core/settings-diff.ts`, `src/lib/gui/tabs/SystemTab.svelte`,
`src/lib/gui/navigation/categories.ts`, `src/lib/gui/navigation/scrollSpy.svelte.ts`,
`src/lib/gui/model/panel-geometry.ts`, `src/lib/gui/model/__tests__/panel-geometry.test.ts`,
`src/lib/gui/shell/chip-reveal.ts`, `src/lib/gui/shell/__tests__/chip-reveal.test.ts`,
`src/lib/gui/shell/motion.ts`, `e2e/tests/panel-geometry.spec.ts`, `src/lib/app/panel.ts`,
`src/lib/gui/shell/previews/index.ts`, `src/lib/gui/shell/previews/CatPreview.svelte`,
`src/lib/gui/shell/previews/CustomPv.svelte`, `src/lib/gui/shell/previews/SystemPv.svelte`,
`src/lib/gui/shell/previews/WatchPagePv.svelte`,
`e2e/tests/start-cards-preview.spec.ts`, `src/lib/gui/tabs/AboutTab.svelte`,
`src/lib/gui/components/StatusCard.svelte`, `src/lib/gui/types.ts`,
`src/lib/gui/about-changelog.ts`, `src/lib/gui/icons.ts`,
`src/lib/gui/components/Icon.svelte`, `src/lib/gui/shell/shell.css`, `src/lib/gui/panel.css`,
`src/lib/gui/i18n-translations.ts`, `e2e/tests/shell-navigation.spec.ts`,
`vite.config.ts`, `src/vite-env.d.ts`
@ working tree (v12 1:1 shell; each start-page card carries a 16:9 schematic scene with a
localized change tag in the meta line and three red levels (18 % base, 26 % light, 32 % signal;
the signal is the history clock disc and the active filter chip, the light is the watch-page
player and the ads removal field; neutral content on top, the active chip label on the single
`-bar-strong` ink, the neutral ban glyph on the lighter red ad field for the ads removal; the
watch-page scene lifts the player to the `-hit-light` step while the metadata keeps the 18 %
level, and a filled play triangle on `-bar-strong`) —
stacked above the text at ≥ 568 px grid width and left of
it below (single-column container query); all select-like fields segmented; static booleans are
`bool` segments in the stacked field layout, and the guide drag rows are cards whose controls
are the same visibility segments; rows reorder through the shared
pointer path (mouse/pen anywhere in the grip+label zone, touch from the grip only with a 48 px
coarse hit area), and the
list is a `DragList` boundary that renders its post-drop order during the drag with a 40 % slot
row and a full-row ghost whose radio group name is stripped;
five per-segment masthead gates drive the menubar cards; px panel geometry in
`PanelUiState` with header drag + eight resize handles and hard viewport caps (invalid size →
1120 × 760, missing position centers); the visible
bottom-right grip is asserted by the panel-geometry suite; equal-height segmented controls are
asserted by the panel-interaction suite; four equal-height, identically colored footer utility rows
with a left 12 px inset and labeled refresh/autosave rows are asserted there too;
the refresh row spins its autorenew glyph once with the hover layer for 600 ms, and the footer
speed row shows the bare speed name while the System option pills keep the parenthesized delay
on a dimmed second line;
the visible bottom-right grip (neutral 45° strokes, brighter on SE hover/focus);
`container-type: inline-size`; deterministic scroll-spy with a `scrollend`-bound lock, an
end-of-scroll rule and a single state owner; section chips are YouTube-native (32 px, 8 px
radius, `0 12px` padding, 14 px/500, red active chip) with reveal-only track
scrolling, left-button panning (mouse/pen; touch keeps the native horizontal swipe and the
helper forwards a vertical-dominant swipe to the content scroller) via
`src/lib/gui/shell/pan-scroll.ts`, `max(120, 66 %)` arrow steps and a roving tab stop — no sliding
pill; panel state surfaces are neutral white-alpha layers with a neutral panel-wide focus
treatment and red reserved for action accents, and the navigation flash is `#272727` with a red
2 px marker; no Select
dropdown; the palette indexes section, field and option descriptions plus settings keys, its search field is a
neutral grey border with a single clear/close button, and the idle state shows three static page
suggestions plus persisted, disjoint recently-visited and most-used section groups (max. 3 each);
every non-drag field row carries a description; section gates render as a 64×24 px rectangular Material
switch (8 px track radius, 6 px thumb radius) with the An/Aus text on the track, dark
primaryContainer track ON with a light primary handle and onPrimaryContainer label /
neutral track OFF, no separate off badge; header search is an icon-only chip
trigger, the next-category control stacks a muted label over the target name beside a 32 px
chevron that mirrors the back button, the refresh and autosave controls live in
the footer status line as left-aligned labeled utility rows; the header
status cluster shows ready/autosave state on the left and the amber session-undo chip is hidden
while the session is clean; no dirty dots, no
per-section/global reset; the only reset is the System card reset with toast undo; data-surface
import re-applies the system layers; the info surface shows all embedded releases folded by
default with a current chip and linked issue/commit references, plus repository/license/build
hash/build date details; the info stack orders details → live status card → changelog, the
status card renders a KPI hero, four on/off signal pills and three context tags from the
App snapshot, the System category no longer exposes a status section/chip, and an e2e
assertion covers no horizontal overflow at the minimum panel width; 2026-11-18 — ADR
consolidation (links repointed, rules moved to design-contracts.md); 2026-11-22: palette
activation scrolls to the matched field row via `data-field` anchors on the controls (drag
rows resolve to `.yt-tweaks-dnd-row`; missing anchor falls back to the section), while the
chip and visit history stay section-granular; 2026-11-22: the System autosave option pills
show the delay as a dimmed second line, while the footer speed row keeps the bare name;
2026-11-22: the header title keeps its ellipsis priority (shrink weight 100) so the save text
never gives up width first — the ready marker hides below 599 px and the title only below 359 px;
the applied status uses the Material Symbols Outlined `save` glyph with a locale-independent
24-hour clock, grey until the first write of the session and green afterwards; 2026-11-22: the
header size chip cycles 360/420/600/1120 px with Material `fit_screen`, skips presets the
viewport clamps onto the current width, disables itself when no step can change the width, and
persists the clamped width in `PanelUiState`; 2026-11-22: the palette resolves an exact
settings key (`path`/`pluralPath`/`unitPath`) or a catalog-wide unique final key segment to
the field row, keeps namespace tokens and section keys (`toggleKey`/`extraPaths`) at the
section anchor, and renders key hits as `category · field label · key` (section keys as
`category · key`); the panel-geometry suite asserts the cycle, the
position clamp, the clamped-skip and the disabled state; 2026-11-28: the `custom` card scene is a
symbolic two-piece module — neutral socket on the left, red custom module with tab, plus and
label lines on the right, no page context — and the `system` card scene is a free-standing bank
of three vertical faders with no container and no gear: the middle fader sits on the single red
band, each track is filled from its knob to the bottom, and three small ticks per fader carry the
scale; categories without one
visible affected region may use a symbolic scene while the one-red-field rule still applies;
2026-11-28: the watch-page
scene keeps a neutral player above one red metadata field (title, channel row, reduced action
pills, description box below the pills) and runs six dimmed recommendation rows continuously
down the right rail — no dead space under the sidebar); 2026-11-28: the start page carries ten
cards — the new `history` category (Wiedergabeverlauf) sits after `startpage` with a card-grid
scene (`HistoryPv.svelte`: dimmed chip bar + day header above one red 4 × 2 grid) and four
sections (`history-layout` list/grid plus column stepper, `history-headings` title icon/day
divider, `history-shorts`, `history-secondary`); the previews e2e suite (`start-cards-preview`)
counts ten cards, scenes and tags, and the previews unit suite scans every scene source for text
elements to keep scenes text-free; 2026-11-29: the history category gained `history-headings`
(title icon + day divider + fixed gray/red divider color) as its second section, between layout
and Shorts; 2026-11-29: the history card scene is now a symbolic clock anchor — a 60 px ring
with counter-clockwise arrow and hands on the single red disc beside a neutral 2 × 2 card
raster — replacing the dimmed chip bar + day header above the red 4 × 2 grid; the new neutral
`yt-tweaks-pv-icon-lg` stroke (4.6 / 0.92) carries the clock and is part of the previews
paint vocabulary); 2026-11-29: the palette focus trap excludes `[tabindex="-1"]` controls and
requires `tabIndex >= 0`, so Tab wraps to the search input; `guide-sidebar` chips and scroll-spy
follow `guideSectionIds(settings)` and the rendered group-card order, including reorders;
2026-11-29: panel-UI reads/writes are exception-safe (corrupt/throwing storage → centered
fallback, quota failures warn and stay in memory) and the palette keyboard cursor is clamped to
`[0, last]` even for an empty result list; 2026-12-01: the watch-page scene drops the 10 % level
— player and metadata use the single 16 % `.yt-tweaks-pv-hit` level, `yt-tweaks-pv-hit-soft` is
retired from `shell.css`, and the player's play triangle is a filled symbol on
`.yt-tweaks-pv-bar-strong` (0.92 ink). 2026-12-01 amendment: the watch-page player now uses the
lighter `.yt-tweaks-pv-hit-light` step; the metadata keeps the 16 % `.yt-tweaks-pv-hit` level.
2026-12-01 amendment: every grid video item in the start-page scenes is the shared
`VideoItemShape` (16:9 thumbnail, one title bar, one channel row), scaled from a 58 px base by
`video-item-geometry.ts`; the zoomed `video-item` scene is the same item, no scene draws an
outer card plate, and the marked item keeps the red field behind the item box. The History
raster is 3 × 2, Guide 3 × 2, Ads and Filter Chips 4 × 2; the watch-page rail keeps its
compact horizontal item. Pinned by `previews.test.ts` (shape usage + paint scan) and
`video-item-geometry.test.ts` (16:9 + linear scaling).
2026-12-04 amendment: the shared item now mirrors the native lockup skeleton — 16:9 thumbnail,
avatar left of the text column, two thin title lines, one inline metadata row, bar-length
variants 0–3, no duration badge and no outer plate; `video-item-geometry.test.ts` pins the
0.809 W item height, the avatar-left column and the two-line stack.
2026-12-04 amendment: the zoomed `video-item` mark carries the native 12 px bottom margin below
the item box (`RATIO.markPadBottom`, `markHeight`), so the red field breathes under the metadata
row; only `VideoItemPv` opts in via `markPad`, while the context grids keep the exact item box.
Pinned by `video-item-geometry.test.ts` and `previews.test.ts`.
2026-12-04 amendment: the ads-promotions promoted slot keeps the lighter red field and the
centered ban glyph but no video anatomy; the seven surrounding cards keep the shared
`VideoItemShape`. Pinned by `previews.test.ts` (only `VideoItemPv` may pass `marked`).
2026-12-04 amendment: the lower lockup block (avatar + text) is inset from the item edge by
`RATIO.lowerPad` (0.05 W), and the avatar-to-text gap is an explicit `RATIO.textGap` (0.05 W),
widened from the native 12 px margin so the title and metadata keep a visible left padding
next to the channel icon on the 58 px context tiles; the text column is derived from the
avatar metrics (`lowerPad + 2 × avatarR + textGap`). Pinned by `video-item-geometry.test.ts`
and verified via `npm run screenshots` (`assets/screenshots/settings-start.png`).
2026-12-04 amendment: every start-page category scene is fitted to the common optical box by
`use:fitScene` (`src/lib/gui/shell/previews/fit-scene.ts`): the runtime viewBox centers the content `getBBox()`
and caps its tighter axis at 88 % of the card media (the 5 % `.yt-tweaks-cat-scene` inset
included), with no crop; the source scenes keep `viewBox="0 0 320 180"`. Pinned by
`src/lib/gui/shell/previews/__tests__/fit-scene.test.ts` and the "scenes are fitted to the common optical box"
case in `e2e/tests/start-cards-preview.spec.ts`.
2026-12-04 amendment (Var 2 — Matte-Verkleinerung): `.yt-tweaks-cat-scene` inset 5 % → 2 %, so the
scene content covers 96 % of the card media instead of 88 % (`SCENE_TARGET_COVERAGE` /
`SCENE_INSET_FALLBACK` 0.96 in `fit-scene.ts`; the target 0.96 / 0.96 = 1.0 stays below the
no-crop clamp). Pixel-identical to var2 of the internal (untracked) preview-media-matte prototype;
pinned by `fit-scene.test.ts` and the safe-area/fit cases in `start-cards-preview.spec.ts`.
2026-12-05 amendment (Var 2 — Warm): the category-scene palette has three closed red levels —
base 18 %, light 26 % for the watch-page player and the ads removal field, signal 32 %
(brand 90 % + white 10 %) for the history clock disc and the active filter chip; unchanged
context moves from 35 % to 50 %. `HistoryPv.svelte` keeps the signal red on the clock disc
(r 42) and leaves the 3 × 2 raster unmarked; the clock glyph and the shared item geometry are
unchanged. `FeedChipsPv.svelte` drops the seventh chip, spaces
the six remaining chips evenly and gives the active chip the signal level plus a `-bar-strong`
label. Pinned by `previews.test.ts` and the start-card e2e suite.
2026-12-05 amendment (Var 2 — Kontext-Dämpfung): unchanged context moves from 50 % to 35 %
(`.yt-tweaks-pv-rest`); the three red levels and the neutral ladder are unchanged. Matches
var2 of the internal (untracked) preview-signal-contrast prototype. Pinned by
`src/lib/gui/shell/previews/__tests__/previews.test.ts`.
