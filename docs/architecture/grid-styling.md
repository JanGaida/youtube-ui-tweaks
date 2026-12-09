# grid-styling — Architecture

Video-item metadata styling (title/meta typography presets, avatar, menu-button) for grid
pages (home, subscriptions, channel). Diagrams depict relationships, structure, and
boundaries — no implementation details.

## Component Structure

```mermaid
classDiagram
    direction TB
    class GridStylingFeature {
        id = "grid-styling"
        settingsPath = "styling"
        pages: home, subscriptions, channel (full) + watch, search, history (menu only)
        liveApplyKeys
        validate(slice)
    }
    class StylingSettings {
        enabled
        titleSize: number rem (line-height derived)
        metaSize: number rem (line-height derived)
        metaSpacing: number rem
        titleMaxLines, titleAlign, metaAlign
        metaLayout: mixed|split
        metaStatsGap: tight|normal|relaxed
        avatar: enabled, hide, size, margin (rem)
        menuButton: enabled, visibility, size, arrangement, position, reserveSpace
        forceEqualHeight
    }
    class TitleMetaCss {
        titleLineHeightRem / metaLineHeightRem / formatRem
        titleMetaCss(s) CSS[]
    }
    class AvatarCss {
        avatarCss(s) CSS[]
    }
    class MenuButtonCss {
        menuButtonCss(s) CSS[]
    }
    class TitleInsetPass {
        computeTitleInsets(left, right)
        runTitleInset(settings)
        restoreTitleInset()
    }
    class YouTubeDOM {
        .ytLockupViewModelHost (flex column)
        .ytLockupMetadataViewModelHost
        .ytLockupMetadataViewModelTextContainer (text column)
        .ytLockupMetadataViewModelMenuButton (wrapper, native ABSOLUTE)
        button.ytSpecButtonShapeNextIconButton (native 36px, padding 6px, icon 24px)
        yt-touch-feedback-shape (hover circle)
    }

    GridStylingFeature --> StylingSettings : consumes slice
    GridStylingFeature --> TitleMetaCss : aggregates
    GridStylingFeature --> AvatarCss : aggregates
    GridStylingFeature --> MenuButtonCss : aggregates
    GridStylingFeature --> TitleInsetPass : runs (DOM pass)
    TitleMetaCss ..> YouTubeDOM : emits CSS targeting
    AvatarCss ..> YouTubeDOM : emits CSS targeting
    MenuButtonCss ..> YouTubeDOM : emits CSS targeting
    TitleInsetPass ..> YouTubeDOM : reads text-column rects,<br/>sets --yt-tweaks-inset-*
```

## Typography Ranges (Numeric rem)

```mermaid
flowchart TB
    subgraph Ranges["Numeric rem steppers (step 0.05 rem)"]
        T["titleSize: 0.8-2.5 rem<br/>line-height derived ×1.37"]
        M["metaSize: 0.7-2.0 rem<br/>line-height derived ×1.0"]
        S["metaSpacing: 0-3 rem<br/>padding-top"]
    end
    T -->|"font-size + derived line-height"| RULE[".ytLockupMetadataViewModelTitle rule"]
    M -->|"font-size + derived line-height"| METARULE[".ytContentMetadataViewModelMetadataText rule"]
    S -->|"padding-top"| PAD[".ytLockupMetadataViewModelMetadata rule"]
    T -->|"lineHeight × maxLines"| MINH["forceEqualHeight min-height calc"]
```

### Decision: numeric rem typography with derived line-height

- **Current model:** `titleSize`, `metaSize` and `metaSpacing` are numeric rem steppers with
  0.05 rem steps. Ranges: title 0.8-2.5 rem, meta 0.7-2.0 rem, spacing 0-3 rem. Line height is
  never a setting — `titleLineHeightRem` derives ×1.37 (rounded to 0.05 rem) and
  `metaLineHeightRem` ×1.0, so `lineHeight ≥ fontSize` holds structurally. Margins are gone
  entirely (no rules emitted).
- **Legacy presets (V2, superseded):** enum presets (`XS`-`XL` font-size/line-height pairs and
  three spacing steps) replaced the V0 free-form inputs because unrestricted pairs could break
  `-webkit-line-clamp` (line-height × maxLines reservation) and the `forceEqualHeight`
  `min-height` calc; asymmetric margins made centered titles look off (ADR 0006). The numeric
  model keeps that invariant by deriving the line height instead of storing it.
- **Clamp count owns the height (bug #2, 2026-11-18):** the anchor rule combines
  `-webkit-line-clamp: N` with `display: -webkit-box`, `-webkit-box-orient: vertical`,
  `overflow: hidden`, `max-height: none` and `height: auto`. The earlier
  `max-height: calc(lineHeight × N)` was a SECOND height authority: when it resolved against a
  different line-box height than the clamp counts, the cut landed on an earlier line — the reported
  "random character reduced / ellipsis mid-title". `max-height` must still be emitted as `none`
  (not dropped): YouTube's native anchor `max-height` would otherwise return and clip early. "99"
  (all lines) releases the clamp entirely (`-webkit-line-clamp: unset; max-height: none;
overflow: visible; display: block`).
  `titleMaxLines` is a STRING enum — the GUI Segmented control must NOT pass the `num` coercion
  prop (a coerced `Number("99")` would store the wrong settings type). The CSS builder normalizes
  the stored label to a number at the boundary (`normalizeMaxLines`), so `"99"` still selects the
  all-lines branch and valid labels render identical CSS.
- **CSS boundary (2026-11-29):** `titleAlign`, `metaAlign` and `titleMaxLines` are interpolated
  into declarations only after `css-safety.ts` whitelists/clamps them (title: start/center/end/
  justify; meta: left/center/right/block; clamp count 1..99). Junk from a hand-edited import
  falls back to the shipped default instead of emitting an invalid rule; every panel value passes
  through unchanged.
- **Single clamp owner (bug #1, 2026-11-16):** the live DOM wraps the title in
  `h3.ytLockupMetadataViewModelHeadingReset` and the title text in
  `span.ytAttributedStringHost`. YouTube's native clamp/clip sits ABOVE the anchor
  (LegacyTypography ≈ 2 lines) and may clamp the inner span too, so long titles received the
  ellipsis one line early — content-dependent, the reported "can happen". The CSS releases the
  clamp trio on the h3 AND on every descendant of the heading except the anchor
  (`:not(.ytLockupMetadataViewModelTitle)`), so a new intermediate wrapper YouTube adds cannot
  reintroduce a clamp. `.ytLockupMetadataViewModelTitle` (the `<a>`) stays the ONLY clamp owner and
  is the only element of the chain with a horizontal inset of zero — both are prerequisites for the
  ellipsis landing on the last line.
- **`display` is part of the release (measured in the E2E, 2026-11-18):** YouTube's native clamp
  carrier is a **block-level** `-webkit-box`. A block-level child makes the anchor's own clamp
  inert — the anchor then lays out every line and the visible truncation falls back to the inner
  level, which is what produced the mid-title ellipsis. The release therefore sets
  `display: inline` on the heading descendants (and on the attributed-string span). Verified
  against Firefox 153: with an inline carrier the anchor clamps at N lines
  (`clientHeight = N × line-height`, `scrollHeight` larger), and a title that fits is never
  truncated.
- **Standard clamp trio + `text-overflow` are part of the release (reopened bug #2, 2026-11-18):**
  resetting only the `-webkit-line-clamp` pair is not enough — in engines where `line-clamp` /
  `continue` / `block-ellipsis` are NOT aliases of the -webkit-* pair, a native `line-clamp: N`
  with `continue: auto` stays authoritative and produces a **character-level** cut with the rest
  flowing below (`…| Boost…` + `Pack Heroes`), and a native `text-overflow: ellipsis` draws the
  same "…" at a line boundary. Every released level now gets
  `line-clamp: unset; block-ellipsis: auto; continue: discard; text-overflow: clip` on top of the
  -webkit-* reset, and the ANCHOR gets the explicit standard form of our own clamp
  (`line-clamp: N; continue: discard`). Engines without the standard properties ignore these
  declarations. A local probe (Firefox 153 + Chromium, exact reported title, both engines) showed
  the artifact is not producible by our own chain — it comes from native properties on levels we
  had not reset.
- **Ancestor release (2026-11-18):** a native clamp can also sit on a wrapper BETWEEN
  `.ytLockupMetadataViewModelTextContainer` and the `h3` (a level we do not name). The same reset
  is therefore emitted for every title ANCESTOR inside the text column. The set is written by
  `markClampRelease()` as `data-yt-tweaks-clamp-release` on each ancestor (anchor and text
  container excluded — the anchor carries our clamp); the CSS matches only that marker. A
  `:is(:has(.ytLockupMetadataViewModelTitle))` catch-all was removed on 2026-11-18: `:has()`
  invalidates every card subtree on each hover-class flip and showed up as style-recalc waves
  while hovering the grid (see `src/lib/core/layout-version.ts`).
- **Migration:** legacy preset names map to their rem numbers, legacy `*LineHeight` keys are
  discarded (line height is derived), and a `"Npx"` value that arrived through the unit gap
  becomes `custom` + px. Every stored value is clamped to its range on read; unparseable
  units fall back to the default.

## Equal Height (forceEqualHeight)

### Decision: descendant chain, renderer alignment untouched

- Live DOM (capture 2026-11-23): `ytd-rich-grid-renderer` is `display: flex`,
  `flex-direction: column`, `align-items: center`, and the items sit inside `#contents`/row
  wrappers — `ytd-rich-grid-renderer > ytd-rich-item-renderer` never matched, so the whole
  equal-height block used to be dead CSS. Every rule therefore uses the descendant form.
- Chain: item (`align-self: stretch`) → `#content` (`height: 100%`) → `.ytLockupViewModelWrapper`
  (`height: 100%`) → `.ytLockupViewModelHost` (flex column) + title `min-height`
  (`lineHeight × titleMaxLines`). The menu button's vertical placement is owned by
  `styling.menuButton.position` (absolute top/bottom offsets), not by this block; the spare space
  stays below the metadata.
- The renderer's `align-items` stays untouched: native `center` provides the side gutters; an
  earlier `stretch` override made every card edge-to-edge (visible in the 2026-11-23 report).
- The thumbnail box cannot be affected: it is `height: 0` + `padding-top: 56.25%` with
  `overflow: hidden` (see design-contracts.md), so no rule may set `height`/`min-height`/
  `padding-top` on `.ytThumbnailViewModelHost`.

## Menu Button: Visibility, Size, Arrangement, Position, Reserve

```mermaid
flowchart TB
    subgraph Native["Native lockup layout (kevlar_base, 2026-12-07)"]
        H[".ytLockupMetadataViewModelHost<br/>display:flex; position:relative; flex-direction:row"]
        TC[".ytLockupMetadataViewModelTextContainer<br/>flex column, min-width:0, flex-grow:1"]
        M[".ytLockupMetadataViewModelMenuButton<br/>position:absolute; top:-6px; right:-10px"]
        T[".ytLockupMetadataViewModelTitle<br/>native padding-right:24px (HasMenuButton)"]
        H --> TC
        H --> M
        TC --> T
    end

    subgraph BoxModel["Userscript button box-model (SizeM)"]
        B["button 36×36px<br/>padding 0, border-radius 50%"]
        I["icon 24×24px<br/>(ratio 1:1.5)"]
        F["yt-touch-feedback-shape<br/>inset 0, round"]
        B --> I
        B --> F
    end

    subgraph Axes["Independent axes"]
        V["visibility: visible | hidden | hover<br/>(opacity + pointer-events; hidden = display:none)"]
        A["arrangement: vertical | horizontal<br/>(horizontal = icon rotate 90°)"]
        Y["position: top | bottom<br/>(absolute offsets on the wrapper)"]
        S["reserveSpace: on | off<br/>(TextContainer padding-right, all visibility states)"]
    end

    M --> Y
    TC --> S
    S -->|"zeroes the double reserve"| T
```

### Decision: why only the `<button>` is scaled

- **V0 (old):** forced width/height on icon, icon wrapper, button, button view-model, and
  feedback layer. The native padding (6px, fixed MainstagePadding — does not scale) remained →
  the icon overflowed the hover circle; the fixed native radius no longer matched the size →
  oval/stadium shapes. Additionally, `.ytLockupMetadataViewModelMenuButton { margin: 0px !important }`
  overrode the native wrapper margin → the button jumped into the corner (the wrapper is
  absolutely positioned by `top/right`; a margin override only shifted it).
- **V1 (new):** only the `<button>` receives the click size, with `padding: 0` and
  `border-radius: 50%` → the hover circle stays round and congruent with the click surface at
  every size. The icon scales proportionally (native ratio 1:1.5, `calc(px / 1.5)`). The
  feedback layer is positioned absolutely over the button (`inset: 0`, `border-radius: 50%`).
  The wrapper margin is never overridden; the native absolute offsets remain the anchor.
- **`default` size (2026-12-07):** emits no size rule at all; YouTube's native 36px button /
  24px icon stays untouched. The old default `large` (32px) is kept for existing saves.

### Axes and invariants

- **Position** (`top | bottom`): the wrapper is native-absolute, so `align-self` is inert and was
  removed. The host is forced `position:relative !important`; the wrapper gets
  `position:absolute !important; left:auto !important; transform:none !important` plus
  `top:-6px; right:-10px; bottom:auto` for top or `top:auto; bottom:0; right:0` for bottom.
  Host-qualified selectors + `!important` beat the native `MoveLockupOverflowMenuToBottomRight`
  modifier (host `position:static`, wrapper pinned bottom-right). The native wrapper margin stays
  untouched.
- **Reserve** (`reserveSpace`): independent of visibility. ON emits
  `TextContainer { padding-right }` and `Title { padding-right: 0 }` so the native
  `HasMenuButton → 24px` title gutter is not doubled. Formula: top `max(0, buttonPx − 8)`
  (default 36 → 28px = native 24px gutter + 4px), bottom `buttonPx + 2` (default 36 → 38px);
  unknown size → 36. Never implement reserve with wrapper visibility — the absolute wrapper is
  out of flow and reserves zero space.
- **Visibility** (`visible | hidden | hover`): `visible` forces `opacity:1; pointer-events:auto`
  and overrides the native `ShowMenuButtonOnHover` class. `hidden` uses `display:none`. `hover`
  rests at `opacity:0; pointer-events:none` with an opacity transition and reveals on
  `:is(.ytLockupViewModelHost, yt-lockup-view-model, ytd-rich-item-renderer):is(:hover,
:focus-within)` plus `MenuButton:focus-within`, so keyboard focus keeps access. Devices without
  hover get a `@media (hover: none)` fallback. `visibility:hidden` is never used for reserve.
- **Arrangement** (`vertical | horizontal`): horizontal rotates the icon box by 90°
  (`transform: rotate(90deg)`); the button/feedback box does not change.
- **Scope:** watch/search/history dispatch `menuOnlyCss` (the menu axes only). Title/meta/
  avatar CSS and the DOM passes stay on home/subscriptions/channel.

### Changed: `styling.menuButton.hide` → `visibility`

The old boolean is migrated in `migrateStoredPayload()` (load, import, remote adopt):
`true → "hidden"`, `false → "visible"`; an existing `visibility` wins and `hide` is deleted.
The migration is idempotent.

### Removed: `styling.menuButton.margin`

The GUI field "Button-Margin" was removed (interface, defaults, GUI, liveApplyKeys). The
migration deletes the orphaned key from storage once (`delete`, no mapping).

### Removed: `styling.titleMargin*` + free-form font/line-height inputs (V2)

Same removal rationale as menuButton.margin, generalized by
[ADR 0006](../adr/0006-preset-enums-over-freeform-css-inputs.md): free-form CSS values that
participate in layout invariants become numeric ranges with derived invariants, or are dropped
as settings.

## Meta Line Layout (metaLayout, adaptive 2026-11-18)

```mermaid
flowchart TB
    subgraph Feature["features/meta-split.ts<br/>(registered AFTER text-shorten)"]
        RUN["splitRun(ctx)<br/>→ runMetaSplit(settings)"]
        RESTORE["restoreMetaSplit()"]
        RE["window resize (debounced)<br/>document.fonts.ready"]
    end
    subgraph Core["core/meta-split.ts"]
        MODE{"metaLayout"}
        MEASURE["mixed: add MEASURE_CLASS<br/>nowrap + max-content<br/>batched rect reads"]
        DECIDE{"content &gt; available + 0.5px?"}
        WRITE["ensureRowSplit / clearRow<br/>break + ROW_MARKER"]
        ROWSEL[".ytLockupMetadataViewModelMetadata<br/>.ytContentMetadataViewModelMetadataRow"]
        ANCHOR["anchor: LeadingIcon<br/>fallback: data-yt-tweaks-views"]
    end
    subgraph CSS["grid-styling.ts (marker-scoped companion CSS)"]
        ROWOVR["ROW[data-yt-tweaks-metasplit]<br/>display:block + text-align"]
        BRK[".yt-tweaks-rowbreak<br/>display:block, height:0"]
        GAP["[data-yt-tweaks-views]<br/>margin-inline-end: STATS_GAP_MAP"]
        HID["[data-yt-tweaks-views] + Delimiter<br/>display:none"]
        CHJ["collab channel-name Delimiter<br/>margin 0 + one space<br/>(mixed AND split)"]
        MEAS["ROW.yt-tweaks-measure<br/>width:max-content, nowrap<br/>break hidden (mixed only)"]
    end
    subgraph YouTubeDOM["Lockup metadata row"]
        LINE1["line 1: channel names + verified icon"]
        LINE2["line 2: views + date (dedicated)"]
    end
    RUN --> MODE
    MODE -->|mixed| MEASURE
    MODE -->|split| WRITE
    MEASURE --> DECIDE
    DECIDE -->|"fits → clearRow"| WRITE
    DECIDE -->|"overflow → ensureRowSplit"| WRITE
    RE -->|"re-run pass"| RUN
    WRITE -->|"insertBefore(span)"| ROWSEL
    WRITE --> ANCHOR
    ROWOVR --> LINE1
    BRK -->|"splits inline flow"| LINE1
    BRK --> LINE2
    CHJ -->|"name↔name join"| LINE1
    GAP --> LINE2
    HID --> LINE2
    MEAS -->|"read width"| ROWSEL
```

### Decision: measure the row, don't trust native wrapping

- YouTube renders names + views + date in ONE inline metadata row. A long channel name
  either wraps views+date raggedly (Fall 1) or — depending on the live CSS — pushes the date
  out of the card. Native wrapping is not a layout contract this script can rely on.
- **`mixed` (default) is adaptive single-line**: the pass measures the row's full single-line
  content width and inserts the break ONLY when it exceeds the available content box
  (row rect width minus the centered `padding-inline` insets). Short rows stay exactly one
  line (no break, no marker); overflowing rows get the same dedicated line 2 as `split`.
- **`split` is unchanged**: every eligible row is split, independent of width.
- **Measurement:** a temporary `yt-tweaks-measure` class makes the row
  `width:max-content`, `white-space:nowrap` (must beat YouTube's native `pre-wrap` spans) and
  hides an existing break. Adding the class to all rows, reading all widths, then removing it
  costs ONE layout pass. A block-level break would make `max-content` the MAX of both lines,
  hence the hide rule. The threshold carries a 0.5px tolerance.
- **Marker-scoped CSS:** only rows the pass actually split carry
  `data-yt-tweaks-metasplit`. Break box, views gap, delimiter displacement and the
  `display:block`/`text-align` row override are all scoped to that marker, so one-line mixed
  rows keep YouTube's native stats spacing (this also removes the old global
  `[data-yt-tweaks-views]` margin side effect).
- **No node moves:** a split row gets ONE inserted `<span class="yt-tweaks-rowbreak">` before
  the views unit (anchor: structural leading icon, fallback `[data-yt-tweaks-views]` — bug #11
  marker rationale: structural selectors lie, the text pass is the only reliable classifier).
  Restore removes all breaks AND markers, re-runs re-insert (ADR 0001 pattern).
- **Registration order matters**: `meta-split` runs AFTER `text-shorten` so the marker
  fallback is set within the SAME registry pass (boot runs `runAll()` once, THEN starts
  the observer — a first-pass marker dependency on a later pass never resolves).
  Asserted by a unit test over the registration order.
- **Idempotency / observer safety:** mutations happen only when a row's decision changes.
  The measurement class is an attribute mutation, which the observer (`childList` only)
  ignores — a stable pass mutates nothing, so the pass cannot loop on its own outputs.
- **Measure gate (2026-11-18):** the pass is gated on the layout version
  (`src/lib/core/layout-version.ts`) for observer/registry calls — it re-measures only when
  grid-relevant DOM changed (or after a 1500 ms safety interval for attribute-only changes).
  In centered layouts (the default) `available` reads the host's inline
  `--yt-tweaks-inset-left/right` instead of `getComputedStyle(row)`, so the per-row style
  recalculation is gone; non-centered layouts keep YouTube's native row padding and still use
  the computed style. Direct/test calls and the resize/`fonts.ready` hooks bypass the gate.
- **Re-evaluation:** a debounced `window resize` listener plus a one-shot
  `document.fonts.ready` hook re-run the pass; text widths change without DOM mutations.
  Both hooks are lazy, module-wide and inert after restore (`active` flag); the page guard
  keeps them from touching watch/search recommendation rows after an SPA navigation.
- Rows whose anchor is the FIRST child (nothing on line 1), badge wrap rows, and anchor-less
  rows are skipped. Unrendered rows (measured width 0) keep their last decision; the next
  observer pass re-decides after they render.
- `metaAlign:"block"` (flex space-between) has no per-line meaning in a split row →
  documented fallback to `text-align: left`; left/center/right apply per line (both
  lines follow metaAlign — user decision 2026-10-24). One-line mixed rows keep the flex
  space-between semantics.
- `metaStatsGap` (STATS_GAP_MAP: tight 8 / normal 16 / relaxed 24px) replaces the
  delimiter roulette in EVERY split row — adaptive or always. The delimiter between views
  and date is displaced, the margin carries the constant gap.
- **Collab channel-name delimiter (layout-independent, user decision 2026-11-18)**: YouTube
  gives EVERY `.ytContentMetadataViewModelDelimiter` margin 4px/4px — an EMPTY multi-channel
  delimiter (0px wide) therefore rendered a ~8px double-space before `und <Kanal>`, in BOTH
  layouts (mixed AND split). `grid-styling.ts` neutralizes the margins and injects one real
  space char (`:empty::before { content: " " }`) — scoped to delimiters whose NEXT sibling is
  a channel-name text (`:has(+ .MetadataText:not(.MetadataTextLastPart):not([data-yt-tweaks-views]):not([data-yt-tweaks-date]))`).
  The views↔date delimiter is a different semantic separator and keeps its native spacing in
  a one-line row; in a split row it stays displaced (`metaStatsGap` margin carries the gap).
- **Split-row blanket neutralization (measured live 2026-10-24)**: a split row neutralizes
  margins on ALL row delimiters (the stats delimiter and the EMPTY delimiter that ends line 1
  before the break — an 8px trailing margin there could shift centered text). Trailing spaces
  before the break hang at line end (no center-alignment shift). Verified computed in the
  split AND mixed E2E join tests.
- `views.decimals` off (`-1`) → no views marker → the structural leading-icon anchor still splits;
  only the constant gap degrades to YT's native delimiter spacing (graceful).

## Centered Alignment (measured inset, 2026-11-18)

```mermaid
flowchart TB
    HOST["yt-lockup-metadata-view-model<br/>.ytLockupMetadataViewModelHost"] --> AV[".ytLockupMetadataViewModelAvatar<br/>visible or display:none"]
    HOST --> TC[".ytLockupMetadataViewModelTextContainer<br/>measured text column"]
    HOST --> MENU[".ytLockupMetadataViewModelMenuButton<br/>preset / native / hidden / overlaid"]
    TC --> TITLE[".ytLockupMetadataViewModelTitle<br/>clamp owner — padding-inline: 0"]
    TC --> ROW[".ytContentMetadataViewModelMetadataRow"]
    PASS["runTitleInset<br/>(core/title-inset.ts)"]
    PASS -->|"reads hostRect + columnRect<br/>L = column − host.left, R = host.right − column"| HOST
    PASS -->|"padding = max(0, R − L) / max(0, L − R)<br/>on the host"| PROPS["--yt-tweaks-inset-left/right"]
    PROPS -->|"padding-inline"| H3[".ytLockupMetadataViewModelHeadingReset"]
    PROPS -->|"padding-inline"| ROW
    CSS["titleMetaCss (centered gate)"]
    CSS -->|"padding-inline: 0<br/>(kills YouTube's 24px right padding)"| TITLE
    CSS -->|"var() padding + box-sizing: border-box"| H3
    CSS -->|"var() padding + box-sizing: border-box"| ROW
```

### Decision: measure, don't assume

- **Cause (B1):** the text column's left side is narrowed by the avatar and its right side is flush
  with the host; YouTube additionally pads the title anchor on the right
  (`.ytLockupMetadataViewModelHasMenuButton .ytLockupMetadataViewModelTitle { padding-right: 24px }`).
  The menu wrapper is ABSOLUTE (kevlar_base, verified 2026-12-07): it is an overlay, not an in-flow
  column inset. `text-align: center` centers inside the narrowed column, so the visual axis shifts
  by half the difference. The 2026-11-16 compensation assumed the right side was exactly the pinned
  menu preset (the menu was then modelled as an in-flow column — wrong) and gated itself on
  `avatar.hide`; with the then-defaults (`menuButton.size: "large"` → 32px) the content box was
  `[32px, W − 32px − 24px]` → axis 12px left of center. (The current default is `default` → native
  36px; this historical analysis is kept as written.)
- **Fix:** `runTitleInset` measures `L`/`R` of `.ytLockupMetadataViewModelTextContainer` per grid
  item (the column rect captures avatar width + avatar margin + flex gaps in one shot; the absolute
  menu overlay is not part of it) and publishes two inline custom properties on the host. The
  **smaller** side is padded up to the larger one — `padding-left = max(0, R − L)`,
  `padding-right = max(0, L − R)` — so both effective insets become equal and the text box is
  centered on the card axis. Symmetric padding on an already asymmetric box would NOT center it.
- **Clamp owner stays clean:** the anchor and the inner attributed-string span get
  `padding-inline: 0`, the measured inset lives on the `h3` wrapper. A horizontal inset on the clamp
  owner is a documented clamp/ellipsis quirk surface and would re-create bug #2.
- **Gate:** `styling.enabled` + (`titleAlign: center` OR `metaAlign: center`). Avatar and menu
  visibility are explicitly NOT part of the gate — side widths are measured, so a visible avatar, a
  hidden button and a repositioned button all center correctly. Non-centered layouts keep YouTube's
  native padding untouched (it protects left/end-aligned titles from running under the button).
- **Cost:** the text box loses `2 × max(L, R)` of width (only the larger side is mirrored), long
  titles wrap later than under the old 2× column reserve. Layout cost is two rect reads per item
  per MEASURED pass; the pass is gated on `src/lib/core/layout-version.ts` (grid-relevant mutation, SPA
  navigation, resize, or the 1500 ms safety interval) instead of running on every observer tick.
  Writes happen only when a value changes (two-phase pass, no read/write thrash).
- **No ResizeObserver:** the measured values depend on avatar/button geometry, never on card width —
  presence/size changes arrive as DOM mutations (version bump) or are picked up by the safety
  interval; the observer also bumps the version on `window resize` and `yt-navigate-finish`.
- **Trade-off accepted:** a pre-measure frame (property absent → `padding-inline: 0`) briefly centers
  on the text column; grid items are inserted after `DOMContentLoaded` and styled on the next pass.

## Scope Boundaries

```mermaid
flowchart TB
  subgraph Supported["Supported (grid-styling + meta-split)"]
    S1[Title/meta numeric rem size + derived line-height + numeric spacing + align + maxLines - CSS]
    S2[Avatar hide + size preset + numeric rem margin - CSS]
    S3[Menu visibility + size (default/16-40px) + arrangement + position + reserve - CSS]
    S4[Force equal height - CSS]
    S5[Meta line adaptive mixed / always split + stats gap presets - measured DOM pass + CSS]
    S6[Menu axes on watch/search/history - menu-only CSS, no typography/avatar/DOM passes]
  end
  subgraph NotSupported["Deliberately not supported"]
    N1[Independent line-height input - derived from the numeric font size]
    N2[Title margins - removed in V2 (asymmetry broke center-align)]
    N3[Menu button margin override - removed in V1; position uses absolute offsets only]
    N4[Meta split on watch/search pages - meta-split stays grid-only]
    N5[CSS-only centering - side widths cannot be derived from presets, they are measured]
    N6[Preset-based centering reserve - only the larger measured side is mirrored]
    N7[Classic ytd-compact-video-renderer / Shorts menus - modern lockup class only]
  end
```

## References

- Feature: `src/lib/core/features/grid-styling.ts` (CSS + measured-inset `run`/`restore`),
  `src/lib/core/features/meta-split.ts` (DOM-pass feature, shared `styling` slice)
- Pass + restore: `src/lib/core/title-inset.ts` (`computeTitleInsets`, `runTitleInset`,
  `restoreTitleInset`), `src/lib/core/meta-split.ts` (`runMetaSplit`,
  `shouldSplitContent`, `restoreMetaSplit`, `ROW_MARKER`, `MEASURE_CLASS`)
- Measure gate: `src/lib/core/layout-version.ts` (`markLayoutDirty`, `getLayoutVersion`,
  `createMeasureGate`)
- Observer wiring: `src/lib/core/observer.ts` (grid-relevant batch detection, resize/SPA bumps)
- Settings: `src/lib/core/settings.ts` (`StylingSettings`, `DEFAULT_SETTINGS.styling`, migration)
- GUI: `src/lib/gui/model/catalog.ts` (sections `typography` + `meta-row`), `src/lib/gui/i18n-translations.ts`
  (`opt.metaLayout*` / `optdesc.metaLayout*` / `fielddesc.styling.metaLayout`; menu fields:
  `field.menuVisibility` / `field.menuArrangement` / `field.menuPosition` /
  `field.menuReserveSpace` and their `fielddesc.styling.menuButton.*` descriptions)
- Tests: `src/lib/core/__tests__/grid-styling.test.ts`,
  `src/lib/core/__tests__/grid-styling-clamp-release.test.ts` (marker pass on
  unknown wrapper / stale markers), `src/lib/core/__tests__/layout-version.test.ts`
  (measure gate), `src/lib/core/__tests__/title-inset.test.ts` (inset math, pass, restore, gate),
  `src/lib/core/__tests__/meta-split.test.ts` (split + measured mixed pass, restore,
  badge interplay, registration order),
  `src/lib/core/__tests__/video-item-migration.test.ts`,
  `src/lib/core/__tests__/masthead-migration.test.ts`
- E2E: `e2e/tests/meta-split.spec.ts` (split geometry, adaptive widths, resize re-evaluation),
  `e2e/tests/grid-title-clamp-centering.spec.ts`, `e2e/tests/menu-button.spec.ts` (size,
  arrangement, position, reserve, hover/focus reveal and the watch-surface regression)
- Decision records: [ADR 0006 — preset enums over free-form CSS inputs](../adr/0006-preset-enums-over-freeform-css-inputs.md)
- Design rules: [design-contracts.md](design-contracts.md)
- DOM fixtures: `src/lib/core/__fixtures__/home-grid-item.fixture.html` (re-captured
  2026-11-17, current one-row structure — guards the anchor-first/badge skip invariants),
  `src/lib/core/__fixtures__/lockup-meta-split.fixture.html` (SYNTHETIC, built from the
  user-reported LIVE DOM 2026-10-24 — current one-row structure, Fall 1/2/3),
  `src/lib/core/__fixtures__/lockup-title-clamp-menu.fixture.html` (SYNTHETIC 2026-11-16, extended
  2026-11-18 with the reported live 24px title padding, a native inner-span clamp, a 10px root
  font-size like the captured grid, a second short-title card and a third card carrying the exact
  reopened-bug-#2 title that must render completely; consumed by
  `e2e/tests/grid-title-clamp-centering.spec.ts` and the home half of
  `e2e/tests/menu-button.spec.ts`), `src/lib/core/__fixtures__/watch-recommendations.fixture.html`
  (captured watch page; consumed by the menu-only regression in `e2e/tests/menu-button.spec.ts`)

Verified: 2026-11-29 — against `src/lib/core/features/grid-styling.ts` (typography: numeric rem
font-size from the stepper, line-height derived (`titleLineHeightRem` ×1.37 rounded to 0.05rem,
`metaLineHeightRem` ×1.0, `formatRem`) — invariants stay structural; clamp count owns the height:
anchor carries BOTH clamp forms (`-webkit-line-clamp` + `line-clamp`) with `block-ellipsis: auto`,
`continue: discard`, `text-overflow: clip`, `max-height: none`, `height: auto`; h3, every heading
descendant except the anchor and every title ANCESTOR inside the text column are released with
`line-clamp: unset` + the standard trio + `text-overflow: clip`, descendants additionally
`display: inline` — a block-level clamp carrier makes the anchor clamp inert, anchor padding-free,
"99" → block flow; centered alignment: `padding-inline: 0` on the text column/anchor/span +
`var(--yt-tweaks-inset-left/right)` padding on the h3 and meta row, no column-gap/wrapper-width pin,
gate = enabled + centered only), `src/lib/core/title-inset.ts`
(measured `L`/`R` of the text column, smaller side padded up to the larger, two-phase pass,
write-on-change, restore clears properties + marker), `src/lib/core/features/meta-split.ts` +
`src/lib/core/meta-split.ts` (adaptive `mixed`: batched nowrap/max-content measurement via
`yt-tweaks-measure`, break + `data-yt-tweaks-metasplit` only on overflow, decision changes
only, 0.5px tolerance, resize + `document.fonts.ready` re-run; `split`: always; anchor
leading-icon → views-marker fallback, anchorIsFirst/badge/unrendered skips, restore clears
breaks + markers), `src/lib/core/settings.ts` (`metaLayout: mixed|split` — mixed = adaptive
single line, split = always two lines; `DEFAULT_SETTINGS.styling.metaLayout = "mixed"`;
`metaStatsGap` applies to every split row; `avatar.margin` numeric rem + legacy migration;
curated defaults per ADR 0007), `src/lib/gui/model/catalog.ts` (metaLayout +
metaStatsGap fields; avatar margin stepper with the rem/px notation toggle),
`src/lib/gui/i18n-translations.ts` (Dynamisch/Split labels + descriptions),
`src/lib/core/__tests__/grid-styling.test.ts` + `src/lib/core/__tests__/title-inset.test.ts`
(clamp-ownership + measured-inset + marker-scoped companion CSS + layout-independent
collab-delimiter assertions), `e2e/tests/meta-split.spec.ts` (split break geometry,
deterministic narrow/wide adaptive cards, resize re-evaluation, one-space join in split AND
mixed) @ working tree (adaptive meta line 2026-11-18; marker-scoped split CSS
keeps one-line mixed rows native; clamp + centering update 2026-11-18; collab
channel-name delimiter join made layout-independent 2026-11-18 — scoped `COLLAB_DELIMITED`
selector (`:has(+ …)`); avatar margin remains a numeric rem — the panel can
display it as px without changing the stored value (see [panel-theme.md](panel-theme.md)); performance gates 2026-11-18:
ancestor release via `data-yt-tweaks-clamp-release` markers written by `markClampRelease()`
(`:has()` catch-all removed), `runTitleInset`/`runMetaSplit` run incremental-only behind
`src/lib/core/layout-version.ts` (grid-relevant childList mutation, `yt-navigate-finish`,
`window resize`, or the 1500 ms safety interval), meta-split subtracts the host's inline
`--yt-tweaks-inset-*` instead of `getComputedStyle(row)`;
`src/lib/core/__tests__/layout-version.test.ts` + `src/lib/core/__tests__/grid-styling-clamp-release.test.ts`
cover the gate and the marker pass; re-verified 2026-11-18 for the video-item zone hierarchy
(see [field-model.md](field-model.md)): `gridStylingCss(slice, metaRowOn)` drops `avatarCss`/`menuButtonCss` when
`zones.metaRow` is off while `titleMetaCss` keeps following `styling.enabled` — the feature
carries no `areaKey`, `zones.metaRow` is in `liveApplyKeys`; 2026-11-18 — ADR consolidation
(links repointed, rules moved to design-contracts.md); 2026-11-29: align/clamp values are
normalized at the CSS boundary by `src/lib/core/css-safety.ts` (`normalizeAlign`,
`normalizeMaxLines`) with unit tests, so valid panel values render identical CSS and junk falls
back to the shipped default).

Verified: 2026-12-07 — against the live kevlar_base lockup layout (host `position:relative` flex
row; wrapper `position:absolute; top:-6px; right:-10px`; `HasMenuButton → Title
padding-right:24px`; `MoveLockupOverflowMenuToBottomRight` bottom-right modifier;
`ShowMenuButtonOnHover` opacity 0), `src/lib/core/settings.ts` (`MenuButtonSettings`:
`visibility: visible|hidden|hover`, `size: default|16/20/24/32/40`, `arrangement:
vertical|horizontal`, `position: top|bottom`, `reserveSpace`; `hide → visibility` migration in
`migrateStoredPayload`), `src/lib/core/features/grid-styling.ts` (`menuButtonCss`: host
`position:relative`; wrapper absolute top/bottom offsets with `transform:none`; `visible` =
opacity 1 + pointer-events auto (beats the native show-on-hover class); `hidden` = `display:none`;
`hover` = opacity 0 + pointer-events none + reveal via `:is(.ytLockupViewModelHost,
yt-lockup-view-model, ytd-rich-item-renderer):is(:hover, :focus-within)` and
`MenuButton:focus-within`, with a `hover: none` fallback; reserve = TextContainer `padding-right`
28/38px formula + Title `padding-right:0`, emitted in every visibility state; `default` emits no
size rule; horizontal = icon `rotate(90deg)`; `forceEqualHeight` no longer emits the menu
`margin-top`; `watch`/`search`/`history` dispatch `menuOnlyCss`),
`src/lib/core/title-inset.ts` (column measurement; the absolute menu overlay is not a flow inset),
`src/lib/gui/model/catalog.ts` (menu size/visibility/arrangement/position/reserve fields; reserve
editable in every visibility state), `src/lib/gui/i18n-translations.ts` (DE/EN labels +
descriptions), unit coverage in `grid-styling.test.ts` / `zones.test.ts` /
`masthead-migration.test.ts` / `catalog.test.ts` and E2E coverage in
`e2e/tests/menu-button.spec.ts` against the synthetic + captured fixtures with
`e2e/helpers/native-lockup-css.ts` (native 36px, 40px preset, 90° rotation, absolute top/bottom
geometry, 28/38/32px reserve, visible/hidden/hover, native modifier cards, watch regression).
