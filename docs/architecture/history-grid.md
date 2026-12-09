# Architecture: Watch-History Page — Layout, Headings, Shorts Visibility and Right Column

> Turns the `/feed/history` row list into a card grid (`history.layout: "grid"`), leaves
> YouTube's native list untouched (`"list"`, default), decorates the page and day headings
> (`history.showTitleIcon`, `history.showDayDivider`, `history.dayDividerColor`), hides the dedicated Shorts shelves
> (`history.hideShorts`), and hides the right column while the content takes the freed width
> (`history.hideSecondary`). Pure CSS on the `history` page, driven by the `history` settings slice.
> Diagrams depict relationships, structure, and boundaries — no implementation details.

## Component Structure

```mermaid
flowchart TB
  subgraph gui["gui/"]
    Cat["navigation/categories.ts<br/>category history"]
    CatPage["shell/CategoryPage.svelte"]
    List["components/SectionList.svelte<br/>sections history-layout · history-headings<br/>· history-shorts · history-secondary"]
    Cat -->|"renders"| CatPage
    CatPage -->|"renders sections of"| List
    Cat -->|"card scene"| Pv["shell/previews/HistoryPv.svelte<br/>(clock + card-raster scene)"]
  end
  subgraph model["gui/model/"]
    Catalog["catalog.ts<br/>history.layout + history.columns<br/>+ history.showTitleIcon + history.showDayDivider<br/>+ history.dayDividerColor<br/>+ history.hideShorts + history.hideSecondary"]
  end
  subgraph core["core/"]
    Settings["settings.ts<br/>HistorySettings + HISTORY_COLUMNS_*"]
    Icons["mastheadIcons.ts<br/>HISTORY_ICON + iconDataUri"]
    Page["page.ts<br/>detectPage → history"]
    Reg["registry.ts<br/>dispatch pages[ctx.page]"]
    F["features/history-grid.ts<br/>historyCss<br/>(historyHeadingsCss + historyShortsCss<br/>+ historySecondaryCss + historyGridCss)"]
    Obs["observer.ts<br/>live apply + kill-switch"]
  end
  Dom["DOM<br/>ytd-browse[page-subtype=&quot;history&quot;]<br/>#page-header h1<br/>ytd-item-section-header-renderer #title<br/>(#header kept as native shell)<br/>ytd-two-column-browse-results-renderer<br/>#primary / #secondary<br/>ytd-item-section-renderer > #contents<br/>ytd-reel-shelf-renderer (Shorts)"]
  Catalog -->|"field paths"| List
  List -->|"store writes"| Settings
  Icons -->|"glyph data URI"| F
  Page -->|"page = history"| Reg
  Reg -->|"css(slice)"| F
  Settings -->|"slice history"| F
  F -->|"scoped rules"| Dom
  Obs -->|"re-emit on history.layout / columns / headings / divider color / hideShorts / hideSecondary"| F
```

## Layout Decision Flow

```mermaid
flowchart TB
  S["history.layout"] -->|"list"| None["emit no rules<br/>YouTube-native rows"]
  S -->|"grid"| Clamp["clampHistoryColumns(history.columns)<br/>1–8, integer"]
  Clamp --> Grid["day container → CSS grid<br/>repeat(N, minmax(0, 1fr))"]
  Grid --> Card["entry host → card<br/>thumbnail on top, title/meta below"]
  Card --> Cont["continuation rows + Shorts shelves span all columns"]
```

- Every rule is scoped under `ytd-browse[page-subtype="history"]`; the feature dispatches only on
  the `history` page, so no other list page (search, channel, playlists) is touched.
- The day section header (`ytd-item-section-renderer > #header`) sits outside `#contents`, so it
  keeps its full width without a span rule.
- Two entry structures are covered: the classic `ytd-video-renderer` row (`#dismissible`,
  `#thumbnail`, `#details`) and the lockup host `.ytLockupViewModelHost` (forced to
  `display:flex; flex-direction: column`, full-width image host).
- Infinite scroll appends into the same `#contents`, so the CSS grid absorbs new entries without
  a JS pass. Continuation renderers get `grid-column: 1 / -1`.
- Live apply: `history.layout`, `history.columns`, `history.showTitleIcon`,
  `history.showDayDivider`, `history.dayDividerColor`, `history.hideShorts` and
  `history.hideSecondary` are `liveApplyKeys`; the kill-switch removes the emitted rules and
  restores the native page.

## Heading Icon and Day Divider Flow

```mermaid
flowchart TB
  I["history.showTitleIcon"] -->|"false / absent"| KeepI["emit no icon rules"]
  I -->|"true"| Icon["page title h1::before mask box at 1em<br/>currentColor tint<br/>day headings untouched"]
  D["history.showDayDivider"] -->|"false / absent"| KeepD["emit no divider rules"]
  D -->|"true"| Shell["day #header grows to the row width<br/>flex 1 1 auto · align-self stretch"]
  Shell --> Row["day #title fills the shell<br/>flex row · flex 1 1 auto"]
  Row --> Lead["h2::before fixed lead segment<br/>flex 0 0 2em · 2px"]
  Row --> Trail["h2::after fills remaining width<br/>flex 1 1 auto · 2px"]
  C["history.dayDividerColor"] -->|"gray / absent"| Gray["native 10% layer token<br/>theme-adaptive"]
  C -->|"red"| Red["YouTube brand red #ff0000"]
  Gray --> Lead
  Gray --> Trail
  Red --> Lead
  Red --> Trail
  Lead --> Frame["frame the day text on the h2 line box:<br/>lead · text · trail"]
  Trail --> Frame
```

- The icon is the masthead history glyph (`HISTORY_ICON` via `iconDataUri`), so the page and
  the masthead can never drift to different artwork. It is emitted **only** for the page title
  (`#page-header h1`); day headings never receive the glyph, so `showTitleIcon` alone leaves the
  day h2 untouched.
- The divider frames the day h2: a fixed leading segment (`::before`, `flex: 0 0 2em`) before the
  text and a flexible trailing segment (`::after`, `flex: 1 1 auto`) to the right content edge.
  Both live on the h2, where `1em` resolves against the heading font size and `align-items: center`
  gives both the same line box. The divider is not centered against the outer `#header` shell;
  that was the source of the earlier vertical offset.
- The day `#header` shell grows to the renderer row (`flex: 1 1 auto`, `align-self: stretch`,
  `min-width: 0`) **without** changing its native direction/alignment. The h2 then fills the shell
  with the same growth trio, so its `::after` reaches the right edge even when YouTube renders the
  header content-sized.
- `dayDividerColor` is a fixed palette: native gray or `#ff0000`. Unknown values fall back to gray.
  It colors both divider segments.
- Title icon and divider are independent flags: either alone or both together. The page title
  never receives a divider; with both flags active the icon sits on the page title while the day
  title carries only the lead + trail divider.
- Both flags work in `layout: "list"` and `layout: "grid"`; the day header sits outside
  `#contents` and keeps its full width in the grid.

## Shorts Visibility Flow

```mermaid
flowchart TB
  H["history.hideShorts"] -->|"false / absent"| Keep["emit no rules<br/>native Shorts shelves stay"]
  H -->|"true"| Shelf["hide ytd-reel-shelf-renderer<br/>:has(a[href*=&quot;/shorts/&quot;])"]
  H -->|"true"| Item["hide standalone Shorts lockups<br/>ytm-shorts-lockup-view-model[-v2]<br/>(e.g. Shorts filter view)"]
```

- The Shorts shelf is a dedicated `ytd-reel-shelf-renderer` inside the day-section `#contents`
  (user-provided live DOM, 2026-11-28). It contains only Shorts, so the whole shelf is hidden.
- Detection uses the `a[href*="/shorts/"]` href marker — language- and class-independent. A
  single-level `:has()` only: Firefox drops a rule containing `:has()` inside `:has()`.
- The standalone-item fallback also covers `yt-lockup-view-model` / `ytd-video-renderer` entries
  whose anchor points to `/shorts/`; regular `/watch?v=` rows are never matched.
- Works in both `history.layout` modes: hiding a shelf simply removes one child from the list or
  from the CSS grid. No DOM mutation, no restore pass.

## Right-Column Visibility Flow

```mermaid
flowchart TB
  H["history.hideSecondary"] -->|"false / absent"| Keep["emit no rules<br/>native rail stays"]
  H -->|"true"| Rail["hide #secondary<br/>ytd-two-column-browse-results-renderer"]
  H -->|"true"| Collapse["collapse host + #columns<br/>to block flow<br/>(drop the reserved rail track)"]
  H -->|"true"| Grow["widen #primary<br/>flex 1 1 auto · width 100%<br/>max-width none · grid-column 1 / -1"]
```

- The rail (`#secondary`) carries the history search, clear-all/pause/manage buttons and the
  activity links; hiding it removes the search entry point on this page by design.
- Hiding the rail alone does not free the space: the host or its `#columns` wrapper can reserve the
  rail as a fixed CSS-grid track (or keep a flex sibling width), leaving an empty column. Both
  wrappers therefore collapse to `display: block` once the setting is on, which removes the track
  and lets the content column own the full host width.
- The widening rules are unconditional once the setting is on — in the native list _and_ the card
  grid. The configured grid column count is untouched; the cards simply get wider.
- `grid-column: 1 / -1` is a defensive fallback for a host that ignores the block collapse; the
  `flex`/`width`/`max-width` resets lift the column's own native caps.
- Descendant selectors (no `>`) tolerate wrapper changes; the `ytd-browse[page-subtype="history"]`
  scope keeps the rules off every other browse surface.

## Selector Confidence

<!-- ? The history entry internals are NOT fixture-verified yet. -->

- The page anchor `ytd-browse[page-subtype="history"]` is pinned by the existing
  `history-chips` scene probes.
- The heading anchors are pinned by the user-provided live DOM (2026-11-29): the page title is
  `#page-header h1`; each day section renders `ytd-item-section-header-renderer > #header` with
  the `h2#title` text node. Both decorations target `#title`; `#header` is only the native shell.
  These selectors are not fixture-verified yet — the `history-list` capture does not probe the
  page header.
- The right rail `#secondary` is pinned by the user-provided live DOM (2026-11-28) as a child of
  the two-column host. The content column `#primary` and the wrapper that owns the split (host or
  an inner `#columns`) are NOT fixture-verified yet — see the `history-list` capture note below.
  The collapse rules name both wrappers, so they do not depend on that answer.
- The Shorts shelf structure `ytd-item-section-renderer > #contents > ytd-reel-shelf-renderer`
  and the `ytm-shorts-lockup-view-model-v2 > ytm-shorts-lockup-view-model > a[href^="/shorts/"]`
  entry are pinned by the user-provided live DOM (2026-11-28) and the `history-shorts` scene.
- The card selectors are documented candidates until the `history-list` scene is captured
  (`npm run fixtures:capture -- history-list`, logged-in session, never CI). If the capture shows
  a third structure (neither `ytd-video-renderer` internals nor `.ytLockupViewModelHost`), the
  builder must be adapted with the user — no DOM moves, no guessing.

## Scope Boundaries

```mermaid
flowchart TB
  subgraph In["Supported"]
    S1["Day-section grid + card reflow for the classic row"]
    S2["Lockup host fallback (vertical direction, full-width image)"]
    S3["Fixed column count 1–8, live-applied"]
    S4["Continuation rows span the grid"]
    S5["Hide Shorts reel shelves + standalone Shorts lockups (both layouts)"]
    S6["Hide the right rail and widen the content column (both layouts)"]
    S7["History icon before the page title and every day heading (1em, text color)"]
    S8["Day divider from each day heading to the right edge, sharing the icon's h2 line box"]
    S9["Divider color: native theme-adaptive gray or YouTube brand red #ff0000"]
  end
  subgraph Out["Deliberately not supported"]
    N1["Replacing the hidden rail with a compact search elsewhere — the search leaves with it"]
    N2["History filter chips — owned by history-chips (feed-chips.md)"]
    N3["Other list pages (search, playlists, channel) — out of scope"]
    N4["Dynamic/fluid column formula — fixed stepper only"]
    N5["DOM re-ordering or node moves — CSS only"]
    N6["Home-only layout features on history (grid-styling, meta-split, dim-watched)"]
    N7["Collapsing a day section whose only content was a Shorts shelf — header stays"]
    N8["Non-Shorts reel shelves — the href marker scopes the hide"]
    N9["Per-heading icon size/color settings — fixed 1em / currentColor"]
    N10["A divider on the page title or between video cards"]
    N11["Arbitrary divider colors or an opacity/hex picker — fixed gray/red palette only"]
  end
```

- `text-shorten` stays registered for `history`, so shortened view counts/dates survive the page
  split from `home`.
- The start-page scene for this category (`HistoryPv.svelte`) is a symbolic clock anchor beside
  the card raster: a 60 px ring with a counter-clockwise arrow and hands on the scene's single
  red disc, plus six neutral cards in a 3 × 2 raster, drawn with the shared `VideoItemShape`
  (16:9 thumbnail, avatar left of the text column, two title lines, one metadata row). The
  raster shows the card layout that
  `history.layout: grid` produces; the clock separates the category from the home grid, whose
  silhouette is otherwise the same. Text-free, after state only. The
  Shorts shelf is deliberately not drawn — its visibility is a separate section, and a second
  marked change would break the one-red-field rule. The red field sits on the clock disc, not on
  the raster; recorded as a durable rule in design-contracts.md.

## References

- Feature: `src/lib/core/features/history-grid.ts`
- Settings: `src/lib/core/settings.ts` (`HistorySettings`, `HISTORY_COLUMNS_MIN/MAX/DEFAULT`,
  `HistoryDividerColor`, `history.showTitleIcon`, `history.showDayDivider`,
  `history.dayDividerColor`, `history.hideShorts`, `history.hideSecondary`)
- Heading glyph: `src/lib/core/mastheadIcons.ts` (`HISTORY_ICON`, `iconDataUri`)
- Page detection: `src/lib/core/page.ts`
- Catalog: `src/lib/gui/model/catalog.ts` (sections `history-layout`, `history-headings`,
  `history-shorts`, `history-secondary`), `src/lib/gui/navigation/categories.ts`
- Category card scene: `src/lib/gui/shell/previews/HistoryPv.svelte`,
  `src/lib/gui/shell/previews/VideoItemShape.svelte`,
  `src/lib/gui/shell/previews/video-item-geometry.ts`
- Fixture scenes: `src/lib/dev/fixtures/scenes.json` (`history-list`, `history-shorts`)
- Tests: `src/lib/core/__tests__/history-grid.test.ts`,
  `src/lib/core/__tests__/history-grid.fixture.test.ts`,
  `src/lib/core/__tests__/history-shorts.fixture.test.ts` (both skip without a capture)
- Related docs: [feed-chips.md](feed-chips.md) (history chips), [gui-navigation.md](gui-navigation.md),
  [startpage-grid.md](startpage-grid.md) (home grid), [text-shorten.md](text-shorten.md)

Verified: 2026-12-05 — against the working tree: `src/lib/core/features/history-grid.ts`
(`historyHeadingsCss` + `historyGridCss` + `historyShortsCss` + `historySecondaryCss` +
`historyCss` composition, heading selectors, clamps), `src/lib/core/settings.ts`
(`HistorySettings`, defaults `list`/4/`showTitleIcon:false`/`showDayDivider:false`/
`dayDividerColor:"gray"`/`hideShorts:false`/`hideSecondary:false`), `src/lib/core/mastheadIcons.ts`
(`HISTORY_ICON`, `iconDataUri`), `src/lib/core/__tests__/history-grid.test.ts` (heading rules, h2 line-box alignment, color
palette, scoping, list/grid composition, grid spans), `src/lib/core/page.ts` (`history` page type),
`src/lib/core/features/index.ts` (registration), `src/lib/core/features/text-shorten.ts`
(history behavior), `src/lib/gui/model/catalog.ts` (`history-layout`, `history-headings` with
`showTitleIcon`/`showDayDivider`/`dayDividerColor`, `history-shorts`, `history-secondary`),
`src/lib/gui/navigation/categories.ts`,
`src/lib/gui/icons.ts`, `src/lib/gui/shell/previews/HistoryPv.svelte` (clock + card-raster
scene: 60 px ring with counter-clockwise arrow and hands on the single signal-red disc (r 42),
neutral 3 × 2 raster drawn with the shared `VideoItemShape`, no text),
`src/lib/gui/shell/shell.css`
(`yt-tweaks-pv-icon-lg`), `src/lib/dev/fixtures/
scenes.json` (`history-shorts`). The heading icon is the shared masthead history glyph at
`1em`/`currentColor` and is emitted only for the page title h1; day headings never receive it.
The day divider is a 2px frame on the h2 itself: a fixed `::before` lead segment
(`flex: 0 0 2em`) plus a flexible `::after` trail, both sharing the h2 line box. The `#header`
shell and the h2 both grow with `flex: 1 1 auto`,
`align-self: stretch`, `min-width: 0`; the shell keeps its native direction/alignment, so the line
reaches the right edge even when YouTube renders the header content-sized (`e2e/tests/
history-headings.spec.ts` reproduces that case with a synthetic `/feed/history` page and reads a
screenshot of the real panel toggles + seeded boot for both prod and dev artifacts). Divider
colors are the fixed native 10% layer token (default) or `#ff0000`; unknown values fall back to
gray and there is no arbitrary color picker. Heading anchors (`#page-header h1`,
`ytd-item-section-header-renderer #title`) are pinned by the user-provided live DOM (2026-11-29),
not a fixture. `history-list`
capture pending — the card selectors are documented candidates; the Shorts shelf structure and
the right rail are pinned by the user-provided live DOM, the `#primary` content column and the
wrapper owning the two-column split are not. The documented direct `#contents` child
`ytd-reel-shelf-renderer` spans all grid columns while `hideShorts` is off (the default), so the
visible shelf does not shrink into one card cell; a `ytd-rich-section-renderer` sibling is
deliberately NOT added without a history fixture (2026-11-29). `hideSecondary` emits the rail hide plus a block
collapse of the host and its `#columns` wrapper and a full-width reset on `#primary`; the builder
is unit-tested for the collapse, while live confirmation of the widened content column and the
exact `#primary` parent chain are still pending the `history-list` capture. 2026-11-29:
`historyGridCss` also spans the documented Shorts reel shelf (`#contents` direct child) across all
columns, so the default-visible shelf is not reduced to one narrow card cell; unit test added.
2026-12-01: the category card scene draws its 3 × 2 raster with the shared `VideoItemShape`
(16:9 thumbnail, title bar, channel row), so every start-page scene shows the same grid video
item; the clock disc and the one-red-field rule are unchanged.
2026-12-04: the shared item now mirrors the native lockup skeleton (avatar left of the text
column, two title lines, one metadata row, no duration badge); the 3 × 2 raster and the clock
anchor are unchanged.
2026-12-05: the clock disc moves to the signal-red level and grows to r 42; the 3 × 2 raster
remains unmarked. The clock glyph and the shared `VideoItemShape` geometry stay unchanged.
