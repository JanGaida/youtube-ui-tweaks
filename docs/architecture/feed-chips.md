# Architecture: Filter-Chips Features

> Homepage, history-page, watch-page and channel-page filter-chip bar override (colors, layout,
> chip size, placement). Colors, chip size and the layout CSS are emitted via the registry; the
> home `stack` layout adds one measured height pass because its visible bar wrapper is
> `position:fixed`. Overrides the background color of YouTube's filter
> chips and can replace the carousel with a wrapping, aligned list. The category
> ("Filter-Chips") contains four page-scoped features: the homepage filter-chip bar
> (`feed-chips`, page: home), the watch-history filter-chip bar (`history-chips`, page: history),
> the watch-page related-video sidebar chip bar (`watch-chips`, page: watch) and the
> channel-page filter/sort chip bar (`channel-chips`, page: channel). A
> scope switch (`chipSettings.mode`) either shows one card per surface (four independent
> slices) or one uniform card whose slice drives all four features. Diagrams depict
> relationships, structure, and boundaries — no implementation details.

## Component Structure

```mermaid
flowchart TB
  subgraph GUI["gui/"]
    Nav["navigation/categories.ts<br/>sections: chips-mode, chips-uniform,<br/>chips-home, chips-history, chips-watch, chips-channel"]
    Catalog["model/catalog.ts<br/>field metadata + swatchRole + section visibleWhen"]
    Swatch["model/chip-swatch.ts<br/>decorative option swatches"]
  end

  subgraph Store["stores/"]
    S["settings store"]
    V["validation store"]
  end

  subgraph Core["core/ (framework-free)"]
    CC["chip-colors.ts (shared presets + hex check)"]
    CL["chip-layout.ts (shared color + state selectors + stack + size css)"]
    CS["chip-settings.ts (scope resolution + shared validation)"]
    FC["feed-chips.ts feature (home)"]
    HC["history-chips.ts feature (history)"]
    WC["watch-chips.ts feature (watch)"]
    CH["channel-chips.ts feature (channel)"]
    CC -->|presets, resolve, text color| FC
    CC -->|presets, resolve, text color| HC
    CC -->|presets, resolve, text color| WC
    CC -->|presets, resolve, text color| CH
    CL -->|color, size, stack, alignment| FC
    CL -->|color, size, stack, alignment| HC
    CL -->|color, size, stack, alignment| WC
    CL -->|color, size, stack, alignment| CH
    CS -->|resolve slice + validate| FC
    CS -->|resolve slice + validate| HC
    CS -->|resolve slice + validate| WC
    CS -->|resolve slice + validate| CH
    FC -->|css| YTStyle["&lt;style&gt; (registry-driven)"]
    HC -->|css| YTStyle
    WC -->|css| YTStyle
    CH -->|css| YTStyle
    FC -->|"run/restore: measured height"| BarH["home chip bar<br/>--yt-tweaks-chip-bar-h + marker"]
    YTStyle -->|"height: var(--yt-tweaks-chip-bar-h, 56px)"| BarH
    FC -->|validate| V
    HC -->|validate| V
    WC -->|validate| V
    CH -->|validate| V
  end

  CC -->|same preset maps| Swatch
  Catalog -->|section + field metadata| Nav
  Catalog -->|swatchRole + options| Swatch

  S -->|settings via ctx| FC
  S -->|settings via ctx| HC
  S -->|settings via ctx| WC
  S -->|settings via ctx| CH
  S -->|revalidate| V
```

## Scope Resolution (separate vs. uniform)

```mermaid
flowchart LR
  Mode["chipSettings.mode"]
  Mode -->|separate| Own["feature's own slice<br/>feedChips / historyChips / watchChips / channelChips"]
  Mode -->|uniform| Shared["chipSettings.uniform<br/>(one slice for all four)"]
  Own --> Resolvers["resolveChipSlice(own, settings)"]
  Shared --> Resolvers
  Resolvers --> CSS["chipColorCss + layout/size"]
  Resolvers --> Validator["validateChipSlice<br/>error path = resolved prefix"]
```

- The resolution is **read-time only**: `chip-settings.ts` returns either the feature's own
  slice or `chipSettings.uniform`. Nothing is copied, so switching modes never overwrites the
  other side's configuration.
- Every chip feature lists `chipSettings.mode` and `chipSettings.uniform` in `liveApplyKeys`, so
  a mode switch (and any shared-field edit) re-applies the CSS of all four features.
- Validation runs on the RESOLVED slice. All four features resolve to the same shared slice in
  uniform mode; `registry.ts` de-duplicates identical `path`/`message` pairs, so one invalid hex
  produces exactly one error at `chipSettings.uniform.<field>`.

## Color Resolution (Enum + Custom Hex)

```mermaid
flowchart LR
  Mode["activeColor / inactiveColor (enum)"]
  Mode -->|default| None["no override (YT-native)"]
  Mode -->|"red/blue/green/purple/orange"| RolePresets["preset map BY ROLE<br/>active: bright variant<br/>inactive: darker variant (~43 %)<br/>inactive red: dark red #7a1010"]
  Mode -->|custom| Hex["activeColorHex / inactiveColorHex"]
  Hex -->|validated by regex| Valid["#rgb | #rrggbb | #rrggbbaa"]
  Valid -->|invalid| Err["validation error → invalid class"]
  Valid -->|valid| CSS["CSS background-color"]
  RolePresets --> CSS
  RolePresets --> Text["CSS color (contrast-safe)"]
```

- The two roles resolve the SAME preset name to different shades: the active chip gets the
  bright variant (e.g. red `#cc0000`), the inactive chip the darker sibling (e.g. blue
  `#001f4e`) — a deliberate active/inactive brightness gradient instead of two equal colors.
  Red is no longer an exception: inactive red is `#7a1010`, and every colored preset emits a
  white text override (`white` uses dark text) so the label stays readable (neutral palette in
  [panel-theme.md](panel-theme.md)).
- All four features consume the same `chip-colors.ts` maps and resolver and the same
  `chipColorCss` builder in `chip-layout.ts`; the GUI swatches use those maps too, so a swatch can
  never drift from the applied chip color (swatch anatomy in
  [segmented-control.md](segmented-control.md)). The ten color fields declare
  `swatchRole` (eight per-surface + two uniform), and `src/lib/gui/model/chip-swatch.ts` renders
  `default` as gray/black stripes and `custom` as the live valid hex inside a white/gray ring
  (black fallback).

## CSS Application (State Selectors)

```mermaid
flowchart TB
  subgraph Surface["Chip surface (.ytChipShapeChip)"]
    ActClass["ytChipShapeActive<br/>class marker (primary)"]
    InactClass["ytChipShapeInactive<br/>class marker (primary)"]
    HostAttr["chip host attributes<br/>[selected] / .iron-selected / [aria-selected=true]"]
  end

  ActClass -->|always matched| ActiveRule["active rule<br/>background + contrast text"]
  HostAttr -->|fallback| ActiveRule
  InactClass -->|always matched| InactiveRule["inactive rule<br/>background + contrast text"]
  ActClass -->|excluded via :not| InactiveRule

  subgraph Pages["Page scope"]
    Home["home: page-wide (feature only runs there)"]
    History["history: chip-bar-view-model"]
    Watch["watch: yt-related-chip-cloud-renderer"]
    Channel["channel: page-wide (feature only runs there)"]
  end

  ActiveRule --> Home
  ActiveRule --> History
  ActiveRule --> Watch
  ActiveRule --> Channel
```

- Active chips are matched by the surface class `.ytChipShapeActive` **and** by the host markers
  `[selected]`, `.iron-selected`, `[aria-selected="true"]`. The class is the primary marker
  because YouTube sets it on the visible surface regardless of which host attribute the current
  build uses; the attributes remain as fallback.
- The inactive rule matches `.ytChipShapeInactive` and — for builds without the state classes —
  any non-selected chip, but always excludes `.ytChipShapeActive`. Without that exclusion a
  class-only active chip would be recolored by the later inactive rule (same specificity).
- `feed-chips` and `channel-chips` color **page-wide**: both features are dispatched only for
  their own page (`pages.home` / `pages.channel`), and the channel tab bar is `yt-tab-shape`,
  which never matches the chip selector. `channel-chips` previously prefixed the color rules
  with `yt-chip-cloud-renderer`; that prefix did not match the live channel DOM (nothing was
  styled — reported 2026-11-18). `watch-chips` keeps its
  `yt-related-chip-cloud-renderer` scope to never touch home chips that may coexist during SPA
  transitions.
- `history-chips` is **fixture-verified** (capture 2026-11-28): the history filter bar is the
  view-model `chip-bar-view-model` — NOT the home/watch chip-cloud renderers. The chip element is
  `chip-view-model`; the surface is still `.ytChipShapeChip`. Color and size rules are scoped to
  `chip-bar-view-model` (the same containment idea as watch) so item-section chip bars are never
  touched. The earlier page-wide `yt-chip-cloud-chip-renderer` guess matched nothing on the live
  page — every history option was silently dead (reported 2026-11-28).
- `channel-chips` is still **not fixture-verified**: the outer chip-bar wrapper and the layout
  `bar`/`row` selectors are unknown. That is why `hide` targets every documented bar wrapper and
  `stack` emits both documented structures (see below); the fixture capture prunes them. If the
  capture shows a different chip surface, the builder is adapted with the user — never guessed.
- `/feed/history` is a first-class `PageType` (`history`), detected by the URL before the DOM
  cues. Without that branch the page (no `ytd-rich-grid-renderer`) would be classified as
  `watch` whenever `ytd-watch-flexy` lingers from a previous watch visit, and the history chips
  would lose their CSS scope.

## Home Fixed Chip Bar Model (measured 2026-11-23 / 2026-11-29, viewport 1061 px)

```mermaid
flowchart TB
  Bar["ytd-feed-filter-chip-bar-renderer<br/>static flex, native 56 px"]
  Header["div#header<br/>in-flow; height = bar height"]
  Wrapper["#chips-wrapper<br/>sticky: position:fixed; top:56px; z-index:2019<br/>scroll: position:static"]
  Content["#chips-content → #scroll-container → #chips"]
  Glass["ytd-masthead #frosted-glass<br/>position:fixed; native 112 px"]
  Contents["#contents (grid) — starts below #header"]
  Run["feed-chips run pass<br/>wrapper rect → --yt-tweaks-chip-bar-h<br/>wrapper bottom / masthead → --yt-tweaks-glass-h"]
  Bar --> Header
  Header --> Contents
  Bar --> Wrapper
  Wrapper --> Content
  Run -.->|"inline height var (sticky stack)"| Bar
  Run -.->|"inline height var"| Glass
```

| layout + scroll             | bar                | `div#header` | `#contents` y | 1st card y                    |
| --------------------------- | ------------------ | ------------ | ------------- | ----------------------------- |
| `collapse` + `sticky`       | 56                 | 56           | 112           | 136                           |
| `collapse` + `scroll`       | 56 (in flow)       | 56           | 112           | 136                           |
| `stack` + `sticky` (2 rows) | measured (88)      | 88           | 144           | 168                           |
| `stack` + `scroll` (2 rows) | `height:auto` (88) | 88           | 144           | 168                           |
| `stack` (old `height:auto`) | 0                  | 0            | 56            | 80 — covered by the fixed bar |
| `hide`                      | `display:none`     | 0            | 56            | 80                            |

- The bar's in-flow height is the ONLY grid reservation: the visible wrapper is out of flow. The
  `fixed-overlay` stack variant therefore consumes the measured wrapper height from
  `--yt-tweaks-chip-bar-h` (fallback 56 px) and keeps the wrapper fixed → chips stay sticky below
  the masthead, the grid starts below the wrapped rows. See
  [design-contracts.md](design-contracts.md) (Chips).
- **Masthead backdrop (`#frosted-glass`).** Native height is 112 px (56 px masthead + one 56 px
  chip row, measured 2026-11-23) and it `position:fixed`s over page content. A two-row sticky bar
  spans 56…144, so the lower 32 px had no backdrop: grid cards scrolled through behind the second
  row (live report 2026-11-29; the measured bar var was correctly 88 px and the grid correctly
  started at 144 — only the glass was short). The run pass now writes the **wrapper's viewport
  bottom** into the inline custom property `--yt-tweaks-glass-h`; the emitted rule
  (`ytd-app ytd-masthead[frosted-glass-mode] #frosted-glass, ytd-app #frosted-glass`) consumes it,
  so every wrapped row is masked. In `scroll` mode the value is the measured **masthead height**
  instead, because the bar leaves the viewport and a taller glass would veil content. The value is
  a custom property, not an inline `height`, so the float-guide rule
  (`ytd-app:has(tp-yt-app-drawer#guide[opened]) #frosted-glass`, higher specificity) can still
  shrink the backdrop while the drawer is open.
- YouTube sizes the glass via its own attribute-scoped rule
  (`ytd-masthead[frosted-glass-mode="with-chipbar"] #frosted-glass`), which out-specifies a plain
  `ytd-masthead #frosted-glass !important` rule (1 attr beats 2 type selectors). Both glass rules
  therefore mirror the attribute (`ytd-app ytd-masthead[frosted-glass-mode] #frosted-glass`). `hide`
  additionally pins the measured masthead height as an **inline `!important`** in the run pass — no
  stylesheet can beat that. Verified against a simulated YT rule with attribute-scoped
  `!important` (Chromium, 2026-11-23).
- **Float drawer interaction:** with `surface=drawer-only` + `presentation=float` the content
  stacking cap keeps the fixed chip bar below the open drawer (`z-index: 2010`). The float surface
  is scoped to the guide panel (`ytd-guide-renderer`), so the chip bar stays visible outside the
  drawer — dimmed by the 25% scrim, never hidden. A background or `backdrop-filter` on the
  full-page drawer host is forbidden: it veils the whole page and makes the chips disappear.
  ! The 112 px masthead backdrop `ytd-masthead #frosted-glass` (masthead layer 2020) is ALSO
  above the isolation-capped chip bar and would hide it while the float drawer is open; the guide
  feature pins the glass to the masthead height for exactly that state. Verified by the guide CSS
  contract (`guide-css.test.ts`), live parity check pending.
- CSS `position:sticky` is not an alternative: `ytd-browse` has `overflow:hidden`, so a sticky
  descendant would not stick; resetting that overflow is a page-layout risk.

## Layout, Size and Alignment

```mermaid
flowchart LR
  Layout["layout<br/>home + history + watch + channel"]
  Layout -->|collapse| Native["YT-native carousel<br/>no layout rule"]
  Layout -->|"stack - flow"| Stack["stackLayoutCss<br/>height:auto, flex-wrap, arrows off"]
  Layout -->|"stack - fixed-overlay"| StackFixed["stackLayoutCss<br/>height:var(--yt-tweaks-chip-bar-h), wrapper fixed"]
  Layout -->|"stack - flow-unfixed"| StackUnfixed["stackLayoutCss<br/>height:auto, wrapper position:static (home scroll)"]
  Layout -->|hide| Hide["display:none on the bar + #header collapse (home)"]
  Stack --> AlignRow["#chips justify-content<br/>left (no rule) / center / right"]
  StackFixed --> AlignRow
  StackUnfixed --> AlignRow
  Align["align<br/>only visible for stack"] --> AlignRow
  Size["chipSize<br/>home + history + watch + channel"] -->|standard| NoSize["no size rule"]
  Size -->|small / large| SizeCss["chipSizeCss<br/>height + min-height + font-size"]
  Size -->|custom| CustomSize["chipSizeCustom<br/>height + min-height only<br/>20–56 px, clamped"]
```

- **`stack`** replaces the carousel with a dense wrapping list: the chip list becomes a wrapping
  flex row, the scroll container stops clipping and the arrows are hidden. The chips themselves
  are unchanged. Box models (see the section above):
    - **`flow`** (watch/channel): in-flow content → `height:auto` grows the bar and pushes the grid.
    - **`fixed-overlay`** (home `sticky`): the fixed wrapper contributes no flow height → the bar
      height is the measured `--yt-tweaks-chip-bar-h` (fallback 56 px) and `#chips` gets
      `width/min-width/max-width` ceilings (YouTube pins an inline width/transform on the carousel).
      The run pass also writes the wrapper bottom into `--yt-tweaks-glass-h` (backdrop).
    - **`flow-unfixed`** (home `scroll`): `height:auto` grows the bar and the wrapper returns to
      `position:static`, so the whole bar scrolls away with the page; the same width ceilings and
      chip shrink apply. No measured bar height is needed (or written).
    - **history (view-model)**: `history-chips` emits its own two rules — `height:auto` on
      `chip-bar-view-model` and `flex-wrap:wrap; overflow:visible; width:100%; height:auto;
row-gap:4px` on `.ytChipBarViewModelChipBarScrollContainer` (the scroll container doubles as
      the chip list; there are no `#chips` / `#scroll-container` / arrow ids). The chips keep
      their native `margin-right:8`, so only a vertical row gap is added.
- **`align`** is only rendered for `stack` and maps to `justify-content` on the wrapped list
  (`#chips` for home/watch/channel, `.ytChipBarViewModelChipBarScrollContainer` for history;
  `left` = flex default, `center`, `flex-end`). It aligns every wrapped line.
- **`chipSize` presets** write `height`/`min-height`/`font-size` to the inner
  `.ytChipShapeChip`; `standard` emits no rule (YouTube's own size).
- **`chipSize: "custom"`** writes only `height` + `min-height` from `chipSizeCustom` (px) — the
  font size stays YouTube-native (deliberate: no derived formula). The stepper range is
  20–56 px, step 1, default 32; `sanitizeUnitFields` clamps stored/imported values and
  `chipSizeCss` clamps again before emitting CSS.
- **Stack bar/row selectors:** home `ytd-feed-filter-chip-bar-renderer` + `#chips-content`
  (verified live 2026-11-23), watch `yt-related-chip-cloud-renderer yt-chip-cloud-renderer` +
  `#container` (verified), history `chip-bar-view-model` +
  `.ytChipBarViewModelChipBarScrollContainer` (fixture-verified 2026-11-28), channel emits BOTH
  documented pairs (`ytd-feed-filter-chip-bar-renderer` + `#chips-content` and
  `yt-chip-cloud-renderer` + `#container`) until the `channel-chips` fixture capture pins the real
  structure.
- **`hide` targets:** home `ytd-feed-filter-chip-bar-renderer` **plus** the explicit
  `ytd-rich-grid-renderer #header:has(> …)` collapse (the header is the box that reserves the bar
  height) **plus** the masthead backdrop: attribute-aware selector
  (`ytd-app ytd-masthead[frosted-glass-mode] #frosted-glass`) and an inline `!important` height pin
  from the run pass (height = measured masthead height, 2026-11-23), watch
  `yt-related-chip-cloud-renderer`, history `chip-bar-view-model` (its `#header` /
  `#header-container` ancestors are content-sized with no padding/margin, so the bar hide collapses
  them), channel both documented wrappers
  (`ytd-feed-filter-chip-bar-renderer, yt-chip-cloud-renderer`). The channel tab bar is never
  touched.
- **`chipSettings.homeScroll`** (`sticky` default, `scroll`): home-only scroll behaviour of the
  chip bar, independent of `chipSettings.mode`. `sticky` keeps YouTube's fixed wrapper; `scroll`
  unfixes it (collapse: `position:static` on `#chips-wrapper`; stack: `flow-unfixed`) so the bar
  leaves the viewport, and the masthead backdrop shrinks to the masthead height. Only the
  `feed-chips` feature reads this leaf; watch/history/channel never see it.
- **Risk:** the measured height lives in an inline custom property; a Polymer re-render can
  clobber it, then the 56 px fallback applies until the next observer pass re-measures (same
  accepted pattern as `title-inset`'s `--yt-tweaks-inset-*`). A multi-line sticky bar covers
  content while scrolling by design; the extended `#frosted-glass` masks it, and `homeScroll:
scroll` is the opt-out.

## GUI Cards (Scope Mode)

- `chips-mode` renders the `chipSettings.mode` segmented control and is always visible.
- `chips-home-scroll` renders `chipSettings.homeScroll` (`Fixiert`/`Mitscrollend`) and is visible
  in both scope modes while the effective home slice is enabled (nested `anyOf`/`allOf`:
  separate → `feedChips.enabled`, uniform → `chipSettings.uniform.enabled`).
- `chips-uniform` is one card with its own enable switch (`chipSettings.uniform.enabled`) and
  the full chip field set; it only renders while `chipSettings.mode === "uniform"`.
- `chips-home`, `chips-history`, `chips-watch`, `chips-channel` only render while the mode is
  `"separate"`.
- Section-level `visibleWhen` (`field-model.md`) hides the cards from the category chip index,
  the scroll spy, the start-page count and the palette, so no navigation surface points at a
  card that is not rendered.

## Scope Boundaries

```mermaid
flowchart TB
  subgraph Supported["Supported"]
    A1[Home active chip color - enum preset]
    A2[Home active chip color - custom hex]
    A3[Home inactive chip color - enum preset incl. dark red]
    A4[Home inactive chip color - custom hex]
    H1[History active chip color - enum preset]
    H2[History active chip color - custom hex]
    H3[History inactive chip color - enum preset incl. dark red]
    H4[History inactive chip color - custom hex]
    W1[Watch active chip color - enum preset]
    W2[Watch active chip color - custom hex]
    W3[Watch inactive chip color - enum preset incl. dark red]
    W4[Watch inactive chip color - custom hex]
    C1[Channel active chip color - enum preset]
    C2[Channel active chip color - custom hex]
    C3[Channel inactive chip color - enum preset incl. dark red]
    C4[Channel inactive chip color - custom hex]
    L1[Watch layout - collapse - YT-native carousel]
    L2[Watch layout - stack - wrapping flex list - verified]
    L3[Layout hide - watch + home + history + channel chip bars - bar removed entirely; home also collapses #header]
    L4[Home layout - stack - wrapping sticky list - measured height sync - verified]
    L5[Alignment left / center / right - stack only - all four bars]
    L6[Chip size small / standard / large - all four bars]
    L7[Home layout - collapse - YT-native carousel]
    L8[Channel layout - collapse / stack / hide - channel filter bar only]
    L9[Channel tabs and other channel-page chrome - NEVER touched]
    L10[History layout - collapse / stack / hide - history filter bar only]
    L11[History page detection - explicit /feed/history branch before the DOM cues]
    U1[Uniform scope - one shared slice drives all four features]
    U2[Separate scope - four independent slices stay persisted]
    S1[Custom chip height in px - height only, font native]
    S2[Mode switch is lossless - no copying between slices]
    S3[Home stack keeps the measured height as an inline custom property - ADR 0001 measured-length exception]
    S4[Home scroll behavior - fixiert / mitscrollend - only the home bar]
    S5[Home sticky stack extends #frosted-glass to the wrapper bottom - custom-property pin]
  end

  subgraph Removed["Removed (earlier iteration — discarded)"]
    B1[Pin/Move icons - DOM mutation]
    B2[Chip reorder - DOM move]
    B3[Custom chips - clone dead, not feasible]
    B4[Cross-session replay - session-bound token]
  end
```

## References

- Features: `src/lib/core/features/feed-chips.ts`, `src/lib/core/features/history-chips.ts`,
  `src/lib/core/features/watch-chips.ts`, `src/lib/core/features/channel-chips.ts`
- Shared chip colors: `src/lib/core/features/chip-colors.ts` (presets, resolver, hex check)
- Shared helpers: `src/lib/core/features/chip-layout.ts` (color/state selectors, chip size,
  stack layout, alignment) and `src/lib/core/features/chip-settings.ts` (scope resolution +
  shared validation) — both are helpers, not features
- Settings: `src/lib/core/settings.ts` (`ChipLayout`, `ChipSize` incl. `custom`, `ChipAlign`,
  `ChipSettingsMode`, `ChipSettings`, `CHIP_SIZE_CUSTOM_*`, the four chip slices and
  `chipSettings.uniform`)
- GUI: `src/lib/gui/model/catalog.ts`, `src/lib/gui/model/chip-swatch.ts`,
  `src/lib/gui/model/catalog-utils.ts` (`visibleSections`)
- Catalog: `src/lib/gui/model/catalog.ts` (feed + history + watch + channel chip sections plus
  `chips-mode` and `chips-uniform`)
- Fixture: `home-chips` scene in `src/lib/dev/fixtures/scenes.json` (captureable; the fixture file
  is gitignored). Fixture test: `src/lib/core/__tests__/feed-chips.fixture.test.ts` (skips until
  the capture exists; pins the bar → `#chips-wrapper` → `#chips-content` → `#scroll-container` →
  `#chips` chain and the measured height write)
- Fixture: `channel-chips` scene in `src/lib/dev/fixtures/scenes.json` (manual capture; the
  fixture file is gitignored). Fixture test: `src/lib/core/__tests__/channel-chips.fixture.test.ts`
  (skips until the capture exists; colors the captured state classes and fails if the surface is
  not `.ytChipShapeChip`)
- Fixture: `history-chips` scene in `src/lib/dev/fixtures/scenes.json` (captureable, requires a
  logged-in session; the fixture file is gitignored; captured 2026-11-28). Fixture test:
  `src/lib/core/__tests__/history-chips.fixture.test.ts` (skips without a capture; pins the
  `chip-bar-view-model` → `.ytChipBarViewModelChipBarScrollContainer` → `chip-view-model` →
  `.ytChipShapeChip` chain and asserts the old chip-cloud selectors match nothing)
- Tests: `src/lib/core/__tests__/feed-chips.test.ts`, `src/lib/core/__tests__/history-chips.test.ts`,
  `src/lib/core/__tests__/watch-chips.test.ts`, `src/lib/core/__tests__/channel-chips.test.ts`,
  `src/lib/core/__tests__/chip-layout.test.ts`,
  `src/lib/core/__tests__/feed-chips-height.dom.test.ts`,
  `src/lib/gui/model/__tests__/catalog.test.ts`
- Design rules: [design-contracts.md](design-contracts.md)

Verified: 2026-11-28 — added the history surface: `src/lib/core/page.ts` (`PageType` incl.
`history`; explicit `/feed/history` branch before the DOM cues so a lingering `ytd-watch-flexy`
cannot reclassify the page), `src/lib/core/features/history-chips.ts` (fourth feature, page
`history`, page-wide colors, `stack` emits both documented structures, `hide` targets both
documented bars, no measured pass yet), `src/lib/core/settings.ts` (`HistoryChipsSettings`,
`historyChips` defaults = feed-chips pattern, migration + custom-height clamp lists),
`src/lib/core/features/index.ts`, `src/lib/gui/model/catalog.ts` (`chips-history`, separate
only), `src/lib/gui/navigation/categories.ts`, DE/EN i18n, `src/lib/dev/fixtures/scenes.json`
(`history-chips`, requires login), tests `history-chips.test.ts`,
`history-chips.fixture.test.ts` (skips without capture), updated catalog/page/dev-catalog tests.
Earlier verification 2026-11-23 — against `src/lib/core/features/feed-chips.ts` (`runHomeChips` /
`restoreHomeChips`: `stack` mirrors the `#chips-wrapper` height into `--yt-tweaks-chip-bar-h` +
`data-yt-tweaks-chip-bar-h`; `hide` clears that property and pins
`ytd-masthead #frosted-glass` to the measured masthead height as an inline `!important` +
`data-yt-tweaks-glass-h`; self-heal on inactive layouts; hide also emits bar `display:none`,
`ytd-rich-grid-renderer #header:has(> ytd-feed-filter-chip-bar-renderer)` collapse and the
attribute-aware fallback
`ytd-app ytd-masthead[frosted-glass-mode] #frosted-glass { height:var(--ytd-masthead-height-accounting-for-hidden, 56px) !important }`)
and `src/lib/core/features/chip-layout.ts` (`stackLayoutCss` variants `flow` = 6 rules / unchanged,
`fixed-overlay` = 7 rules incl. wrapper `height:auto`, `#chips` width/min-width/max-width and
`flex:0 0 auto`; `CHIP_BAR_HEIGHT_PROP`, `CHIP_BAR_NATIVE_HEIGHT_PX = 56`);
live measurements 2026-11-23 (viewport 1061 px): standard bar/header `#header` h=56, `#contents`
y=112, first card y=136; home wrapper `position:fixed`, `top:56px` → stack without the height
property collapses the bar to 0 (grid y=56, card y=80, under the fixed bar); `hide` → header 0,
grid y=56, card y=80, **plus** `#frosted-glass` fixed h=112 (`position:fixed`, no inline style,
attribute `frosted-glass-mode="with-chipbar"`) that kept painting over cards 80–112 — YouTube's
attribute-scoped rule out-specifies a plain `!important` selector (1 attr beats 2 type selectors),
confirmed in Chromium against a simulated YT rule; fixed via the attribute-aware selector **and**
the inline pin (glass h=56, top element at y=90 = card). Tests:
`src/lib/core/__tests__/feed-chips-height.dom.test.ts` (10 height-sync + 6 hide/glass cases) +
`src/lib/core/__tests__/feed-chips.fixture.test.ts` (skips without the `home-chips` capture);
gates: `check` 0 errors, full vitest 1285 passed / 10 skipped, `docs:check` 0 errors
@ working tree 2026-11-23; 2026-11-22 — chip-size presets collapsed to
`small|standard|large|custom` (native/normal → standard); 2026-11-18 — ADR consolidation
(links repointed, rules moved to design-contracts.md). Gates 2026-11-28: `npm run test` 1366
passed / 10 skipped; `npm run test:e2e` 159 passed; `npm run check` 0 errors; `format:check`
clean; `docs:check` 0 errors; `fixtures:check` ok (`history-chips` capture pending).
; 2026-11-28 — float-drawer interaction documented: the milky float surface lives on the guide
panel (`ytd-guide-renderer`), not on the full-page drawer host, so the fixed chip bar stays
visible (dimmed by the 25% scrim) while the float drawer is open instead of being veiled.
; 2026-11-28 (later) — the 112 px masthead backdrop (`#frosted-glass`) was still above the
isolation-capped chip bar and hid it in float; the guide feature pins the glass to the masthead
height while the float drawer is open (closed stays native).
; 2026-11-28 (history capture) — `history-chips` fixture-verified via
`npm run fixtures:capture -- history-chips --start "https://www.youtube.com/feed/history"`: the
live history bar is `chip-bar-view-model` → `.ytChipBarViewModelChipBarScrollContainer` →
`chip-view-model` → `.ytChipShapeChip`; the page-wide `yt-chip-cloud-chip-renderer` guess matched
0 elements (root cause of the "nothing works" report). `history-chips.ts` now scopes color/size to
`chip-bar-view-model`, wraps the scroll container for `stack` (2 rules, `row-gap:4px`) and hides
only `chip-bar-view-model`; `scenes.json` shrinks to the verified bar + style probes
(`waitFor: chip-bar-view-model`). Gates: full vitest 1389 passed / 11 skipped, `check` 0 errors,
`format:check` clean, `fixtures:check` ok, `docs:check` 0 errors.
; 2026-11-29 — live report (layout `stack`, size `large`, align `center`): the second wrapped row
was not masked while scrolling. Dump at `scrollY=216`, `vw=1061`: `--yt-tweaks-chip-bar-h` = 88 px,
wrapper/header 88 px, `#contents` y=144 — reservation correct; native `#frosted-glass` 112 px left
32 px of grid visible behind row two. Fix: `stack` sticky writes the wrapper's viewport bottom into
`--yt-tweaks-glass-h` (custom property, not inline height, so the float-guide rule keeps winning),
`scroll` caps it at the masthead height. New `chipSettings.homeScroll` (`sticky|scroll`, default
`sticky`), new card `chips-home-scroll`, `flow-unfixed` stack variant for home scroll, wrapper
`position:static` for collapse + scroll. Verified against `feed-chips-height.dom.test.ts`,
`feed-chips.test.ts`, `chip-layout.test.ts`, `catalog.test.ts` and `settings.test.ts`.
Gates: `npm test` 1436 passed / 17 skipped; `npm run check` 0 errors; `format:check` clean;
`docs:check` 0 errors.
