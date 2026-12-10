# Architecture: Scroll-Toasts (Custom Features)

> Two floating jump chips at the configured edge of every scrollable YouTube page. The top
> chip returns to the page top (player visible on watch); the bottom chip jumps to the
> document end. Position, size, edge offset, behaviour, timeout, hover range, chip anatomy,
> surface treatment, shadow intensity and shadow extent are settings.
> Diagrams depict relationships, structure, and boundaries — no implementation details.

## Component Structure

```mermaid
flowchart TB
  subgraph GUI["gui/"]
    Nav["navigation/categories.ts"]
    Cat["model/catalog.ts"]
    Card["shell/previews/CustomPv.svelte"]
  end

  subgraph Store["stores/"]
    S["settings.svelte"]
  end

  subgraph Core["core/"]
    Reg["registry.ts"]
    Obs["observer.ts"]
    Feat["features/scroll-toast.ts"]
    Colors["features/chip-colors.ts<br/>(shared Filter-Chips palette)"]
  end

  subgraph DOM["YouTube page + overlay"]
    Body["document.body<br/>[data-yt-tweaks-scroll-toast]"]
    Masthead["ytd-masthead"]
    CSS["#yt-tweaks-css"]
  end

  Nav -->|"category + section metadata"| Cat
  Cat -->|"fields incl. position/size/edge/elevation"| S
  Nav -->|"custom card"| Card
  S -->|"settings via PageCtx"| Reg
  Reg -->|"run / css / restore"| Feat
  Obs -->|"runAll pass"| Reg
  Colors -->|"presets + hex guard"| Feat
  Feat -->|"run: create/update overlay + data-position"| Body
  Feat -->|"css: size/edge rules + color"| CSS
  Feat -->|"css: tolerance ring + hit area (opt-in)"| CSS
  Feat -->|"measure masthead offset"| Masthead
  Feat -->|"measure chip box (hover band)"| Body
  Feat -->|"restore: remove overlay + listeners"| Body
```

The overlay is a single body child marked with `data-yt-tweaks-scroll-toast`. The feature
never mutates YouTube content nodes; it only measures the masthead height for the top offset
and its own chip box for the hover band. CSS is delivered through the aggregated tweak
stylesheet, so a kill-switch removal and a re-enable follow the normal registry path.

## Behaviour and Visibility

```mermaid
flowchart LR
  Gate{"scrollToast.enabled"}
  Gate -->|"off"| None["restore: no overlay"]
  Gate -->|"on"| Page{"scrollable page<br/>and not Shorts"}
  Page -->|"no"| None
  Page -->|"yes"| Mode{"behaviour"}

  Mode -->|"always"| Always["both enabled chips<br/>while their target is reachable"]
  Mode -->|"hover"| Hover["chip of the anchored zone<br/>under the pointer"]
  Mode -->|"scroll"| Scroll["direction chip after a scroll<br/>for the timeout window"]
  Mode -->|"combined"| Both["hover zone OR scroll window"]
  Both --> Hover
  Both --> Scroll

  Timeout{"scrollToast.timeout"}
  Scroll --> Timeout
  Timeout -->|"never"| Stay["stays until opposite scroll, edge,<br/>settings change or page change"]
  Timeout -->|"fast / normal / slow"| Fade["hides after 1.5 / 3 / 6 seconds"]
```

- Scrolling down selects the bottom chip; scrolling up selects the top chip. The other
  chip is not shown by the scroll trigger.
- A chip hides as soon as its target is reached: the top chip at `scrollY <= 2` (page
  top), the bottom chip at the document end. Visibility is re-evaluated on every scroll
  event — including sub-2 px deltas — and on `scrollend`, so the top chip disappears
  immediately at the top regardless of the `timeout` preset.
- The top chip stays available while any upward scroll is possible — it does not wait for a
  page-specific content section. This keeps it visible over the player on `/watch`.
- The settings panel is an overlay; the chips are hidden while `.yt-tweaks-panel` is
  mounted and their z-index sits below the panel backdrop.
- Touch/no-hover devices fall back to `always` for `hover` and to `scroll` for `combined`,
  so the feature never becomes permanently invisible.
- Coarse pointers get a paint-free `::after` hit ring (32 px chip → 44 px) and a visible
  `:active` press shade; it coexists with the opt-in tolerance ring (`::before`).

## Jump Targets

```mermaid
flowchart TB
  Top["top chip"] -->|"always"| PageTop["page top 0<br/>(player visible on /watch)"]
  Bottom["bottom chip"] -->|"always"| End["document end<br/>scrollHeight − innerHeight"]
  PageTop --> Clamp["clamp to [0, scrollHeight − innerHeight]"]
  End --> Clamp
```

| Chip   | Target                                                                       |
| ------ | ---------------------------------------------------------------------------- |
| top    | page top `0`; visible whenever `scrollY > 2`                                 |
| bottom | document end `scrollHeight − innerHeight`; visible while the page can scroll |

Both targets are fixed; there is no jump-mode setting and no overlap setting. On infinite
feeds (home/subscriptions) the bottom jump targets the currently loaded end — the loader may
append more content and the chip becomes actionable again, but nothing jumps a second time.
The top jump never scrolls down, because it is only shown once the page is scrolled down at
all.

## Hover Zone Geometry

- One X band, anchored by `position`:
  `right` = `[innerWidth − w, innerWidth]`, `left` = `[0, w]`,
  `center` = `innerWidth/2 ± w/2`. Its width is
  `w = max(SCROLL_TOAST_HOVER_ZONE_WIDTH_PX, measured chip width + 2 × edgeOffset)` so a
  wide pill or a large custom size never ends up outside its own zone.
- Height = `max(edgeOffset + measured chip height, SCROLL_TOAST_HOVER_FRACTIONS[range] ×
innerHeight)`. Range presets: `small` = 1/10, `normal` = 1/8 (default), `wide` = 1/6,
  `large` = 1/4.
- The top band starts below `ytd-masthead` (its measured height); the bottom band ends at
  the viewport bottom. The derived floor keeps a chip inside its own zone on very short
  viewports and with large chips. `pointermove` uses a cached masthead height — invalidated
  on `resize` and `yt-navigate-finish` — so pointer events never force a layout read.
- The pointer is evaluated from `pointermove` coordinates in the capture phase, so the
  player cannot swallow the reveal while the pointer is over the video. The band itself adds
  no invisible hit-area element: the rest of the page keeps receiving its normal clicks. The
  only deliberate exception is the opt-in click tolerance ring (see [Click
  Tolerance](#click-tolerance)), which is a pseudo-element on a _visible_ button.
- Overlapping bands on short viewports resolve to the nearer band center.
- Trade-off: `center` puts the band through the middle of the page, so on `/watch` hovering
  the player reveals the chips (only in `hover`/`combined`). `left` overlaps the guide's
  hover area.

## Click Tolerance

- The tolerance ring is an **opt-in click envelope** around a _visible_ chip, not a reveal
  zone: a near-miss click that would otherwise reach the video thumbnail underneath jumps
  instead. It never widens the hover band and never applies to hidden chips.
- Enum `off` (default) / `small` / `medium` / `large` / `custom`; presets 0/8/16/24 px,
  `custom` reads `toleranceCustom` (0–64 px, default 16). `off` emits no ring rule at all, so
  the shipped click behavior is unchanged.
- Geometry: a **paint-free** `::before` pseudo-element on the button with
  `inset: calc(-1 * var(--st-tol))`, `border-radius: inherit` (pill/circle) and no layout
  effect — the pill keeps its exact position and size. It carries no border, background or
  shadow of its own, so the tolerance boundary itself draws nothing. It sits on all four sides; the
  viewport edge clips the outward part, so the effective enlargement is inward and along the
  edge.
- Hit area: the pseudo inherits the button's `pointer-events`, so only a visible chip
  (`pointer-events: auto`) has a ring; hidden chips keep zero hit area. There is still no
  separate invisible overlay element.
- Visual: the chip has no border. While the pointer is inside the tolerance area (`:hover` on
  the button, which includes the pseudo area) the pill's surface brightens; the even 16px
  gradient shadow is identical in every state, so the chip does not jump. A press inside the
  ring but outside the pill runs a short brightness pulse on the pill (`data-tol-hit`). The
  pulse is suppressed under `prefers-reduced-motion`.
- Trade-off: in `always`/`scroll` the ring deliberately intercepts clicks that formerly
  reached YouTube UI near the corner (thumbnails, player surface, recommendations). With
  `edgeOffset < tolerance` the top ring can overlap the masthead strip by a few pixels.

## Surface and Elevation

- `scrollToast.surface` (`off` / `minimal` / `normal` / `strong`, default `minimal`) owns the
  chip fill. `minimal` is the shipped opaque surface (`#272727`) with the shared `color`
  palette as override. `normal` / `strong` add a 1 px `currentColor` inset contour
  (`color-mix(in srgb, currentColor 22%` / `38%, transparent)`, plus a 16% top highlight at
  `strong`). `off` removes the fill, suppresses the `color` rules and adds a text-shape
  shadow (label `text-shadow`, SVG `drop-shadow`) so the bare icon/label stays legible.
- `scrollToast.shadow` (`off` / `minimal` / `normal` / `strong`, default `minimal`) sets the
  outer shadow alpha; `scrollToast.shadowSize` (`minimal` / `normal` / `strong`, default
  `minimal`) sets blur/spread. `minimal`/`minimal` is exactly the shipped
  `0 0 8px 4px rgba(0, 0, 0, 0.45), 0 0 16px 8px rgba(0, 0, 0, 0.28)`.
- `box-shadow` = outer layers (none when `shadow` is `off`) + inset contour (none for
  `surface` `off`/`minimal`); both empty → `none`. The overlay carries `data-surface` so the
  stylesheet can suppress the fill and the base hover shade.
- `color` / `colorHex` rows are hidden while `surface` is `off`; the stored color is kept and
  applies again when the surface returns. `shadowSize` is hidden while `shadow` is `off`.
- Trade-off: `surface: off` plus an active shadow draws only the shadow silhouette of the
  box — a deliberate "ghost chip" combination, not a defect.

## Overlay DOM and Styling

- Container: fixed, `inset: 0`, a flex column with `pointer-events: none`, z-index
  `2147483000` below the panel backdrop (`2147483646`). `data-position` maps to
  `align-items` (`flex-start` / `center` / `flex-end`); the bottom chip is pushed down with
  `margin-top: auto`, so the reveal animation stays a pure `translateY`. Only visible
  buttons (and their tolerance ring) re-enable pointer events.
- Padding uses `edgeOffset` on all three edges; the top padding adds the measured masthead
  height. `--st-size` and `--st-edge` carry the size/offset into the aggregated stylesheet;
  `--st-tol` carries the resolved click tolerance (0 px by default).
- Buttons: real `<button type="button">` elements with localized `aria-label`s, sized by one
  height. The chip has **no border** (`border: 0`); the surface fill and the outer shadow
  come from the `surface` / `shadow` / `shadowSize` presets (default: opaque `#272727` plus
  the shipped `0 0 8px 4px rgba(0, 0, 0, 0.45), 0 0 16px 8px rgba(0, 0, 0, 0.28)` layers),
  and `normal` / `strong` surfaces add a `currentColor` inset contour. The shadow is
  identical on hover. Presets
  `small`/`medium`/`large` = 26/32/40 px; `custom` reads `sizeCustom` in
  `px`/`rem`/`vw`. Font (0.40625), glyph (0.5625), gap (0.1875) and radius (0.5) derive via
  `calc()`; the inline padding is `0.375` plus the 1 px the removed border used to add, so the
  borderless pill keeps its outer width. `box-sizing: border-box` makes the height the outer box.
  `medium` reproduces the shipped 32 px chip exactly. Anatomies: `icon+text` (default) =
  pill with chevron + label, `text` = pill with label only, `icon` = 1.25× circle with a
  0.625× glyph. Legacy persisted `chip` normalizes to `icon+text`. Hidden buttons keep
  their tab stop and reveal on `:focus-visible`.
- Colors: one `color` preset + `colorHex` (custom) reusing the shared Filter-Chips palette
  (`chip-colors.ts`). `default` is the **opaque** elevated surface `#272727` (YouTube's chip
  surface) — the earlier translucent `#0f0f0f` surface blended into the dark-theme page.
  Because the palette defines `dark: #272727`, the `dark` preset now matches `default`; presets
  emit a background + contrast-safe text color, and the hover shade is derived with `color-mix`.
- Style attributes drive the variants (`data-style`), the surface treatment (`data-surface`),
  visibility (`data-visible`) and the measured top offset (a CSS custom property). The feature
  writes no inline layout styles to YouTube nodes.
- Render order is read-before-write: masthead height (cached) and the rendered chip box are
  read before the overlay writes its data attributes / top offset, so a scroll or hover frame
  does not force a synchronous reflow of its own pending writes. Only a chip-variant or
  enabled-state transition performs one post-write measurement (the new box is needed
  immediately for the hover band).
- Reveals use a short slide/fade and are disabled under `prefers-reduced-motion`;
  programmatic jumps use instant scrolling when reduced motion is requested.

## Scope Boundaries

```mermaid
flowchart TB
  subgraph Supported["Supported"]
    A1[home, subscriptions, channel, watch, search]
    A2[Top and bottom chips independently enabled]
    A3[always / hover / scroll / combined reveal]
    A4[Small, normal, wide, large hover-band heights at the anchored edge]
    A5[Never, fast, normal, slow auto-hide]
    A6[Top jump fixed to page top; bottom jump fixed to the document end]
    A7[icon+text, text and icon anatomies]
    A8[Shared Filter-Chips color palette + custom hex]
    A9[Touch fallback and keyboard focus reveal]
    A10[Position left / center / right for chips and hover band]
    A11[Chip height 26/32/40 px or custom px/rem/vw; edge offset 0-48 px]
    A12[Click tolerance 0/8/16/24 px or custom 0-64 px around visible chips]
    A13[Surface off/minimal/normal/strong, shadow intensity and shadow extent]
  end

  subgraph Deliberately["Deliberately not supported"]
    B1[Native scrollbar replacement or draggable thumb - CSS/JS cannot own the browser scrollbar]
    B2[Shorts and pages without window scrolling - no stable viewport scroll container]
    B3[Per-page overrides or per-direction styles - one global setting set]
    B4[Percentages as size unit - no defined reference box for a fixed overlay]
    B5[Guaranteed final end on infinite feeds - the jump targets the currently loaded end]
    B6[More than two chips or gesture/shortcut triggers]
    B7[Panel-internal usage - the panel has its own toast/undo system]
    B8[Tolerance on hidden chips or as a hover-reveal widening - click envelope only]
  end
```

## References

- Feature: `src/lib/core/features/scroll-toast.ts`
- Shared color palette: `src/lib/core/features/chip-colors.ts`
- Settings: `src/lib/core/settings.ts`
- GUI catalog: `src/lib/gui/model/catalog.ts`
- Category card: `src/lib/gui/navigation/categories.ts`, `src/lib/gui/shell/previews/CustomPv.svelte`
- Registry: `src/lib/core/registry.ts`, `src/lib/core/observer.ts`
- Design rules: [design-contracts.md](design-contracts.md)
- Tests: `src/lib/core/__tests__/scroll-toast.test.ts`, `e2e/tests/scroll-toast.spec.ts`,
  `e2e/tests/touch.spec.ts` (chip tap + coarse hit ring)
- Related docs: [feature-registry.md](feature-registry.md), [gui-navigation.md](gui-navigation.md),
  [field-model.md](field-model.md)

Verified: 2026-12-10 — touch hardening: a coarse-pointer `::after` hit ring grows the chip to
44 px and `:active` gives press feedback (also in the color override); both coexist with the
tolerance `::before` ring. Earlier: 2026-12-01 — `onScroll` always schedules a coalesced `render` (the `>= 2 px` gate
now only selects the direction chip) and `onScrollEnd` re-renders on every scroll end, so the
top chip hides immediately at `scrollY <= 2` independent of the timeout preset; e2e regression
in `e2e/tests/scroll-toast.spec.ts`.
Earlier: 2026-11-29 — S6: `render` reads masthead/chip geometry before writing and re-measures
once only on a variant/enable transition; `getMastheadHeight` caches the masthead rect and is
invalidated by `onResize` / `onNavigateFinish` / a page change; `onPointerMove` reads the cache.
Earlier: 2026-11-28 — against `src/lib/core/features/scroll-toast.ts` (position/`data-position`,
flex overlay, `--st-size`/`--st-edge`/`--st-tol`, measured hover band, `resolveTopTarget` =
page top / `resolveBottomTarget` = document end, borderless chip surface (`border: 0`),
`data-surface`, `resolveShadowLayers` (intensity × extent, `minimal`/`minimal` = shipped
shadow), `resolveSurfaceInset` (`currentColor` inset contour), `surface:off` fill/color/
legibility guards, `resolveTolerancePx` + paint-free pseudo-element hit ring, surface
highlight on approach and `brightness` pulse on `data-tol-hit`),
`src/lib/core/settings.ts` (`scrollToast` slice incl. `surface`, `shadow`, `shadowSize`,
`position`, `size`, `sizeCustom`, `sizeCustomUnit`, `edgeOffset`, `tolerance`,
`toleranceCustom`; `SCROLL_TOAST_SHADOW_ALPHA` / `_GEOMETRY`; sanitize guards; no
`jumpOverlapPct` leaf), `src/lib/gui/model/catalog.ts` (surface/shadow enums newest;
conditional color and shadow-size rows; no bottom-jump overlap row),
`src/lib/gui/i18n-translations.ts`, `src/lib/gui/navigation/categories.ts`,
`src/lib/gui/shell/previews/CustomPv.svelte` (symbolic two-piece module scene; no page context),
`src/lib/core/__tests__/scroll-toast.test.ts`, `e2e/tests/scroll-toast.spec.ts`
@ working tree. Earlier: 2026-11-23 — initial overlay, behaviours, colors.
