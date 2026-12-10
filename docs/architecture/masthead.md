# Architecture: Masthead (Topbar) Features

> Topbar (`ytd-masthead`) tweaks, category "Menubar": one category, two features sharing
> the `styling.masthead` settings slice and five per-segment gates. `masthead-css` is the pure-CSS
> feature (hide buttons, search styling, hover opacity); `masthead-buttons` is the DOM-pass
> feature (custom shortcut bars, empty-notification hiding). Both apply globally (`*`) —
> the masthead exists on every page. Diagrams depict relationships, structure, and
> boundaries — no implementation details.

## Component Structure

```mermaid
flowchart TB
  subgraph GUI["gui/"]
    Tab["MenubarTab.svelte (5 sections)"]
    Nav["categories.ts (+menubar)"]
  end

  subgraph Store["stores/"]
    S["settings store"]
  end

  subgraph Core["core/ (framework-free)"]
    CSSF["masthead-css.ts feature"]
    BTF["masthead-buttons.ts feature"]
    MH["masthead.ts (DOM pass helper)"]
    Icons["mastheadIcons.ts (SVG ?raw imports)"]
    BTF -->|run: hideMasthead| MH
    BTF -->|restore: restoreMasthead| MH
    MH -->|button defs| Icons
    MH -->|settings button → openSettings| Panel["app/panel.ts"]
    CSSF -->|css: hide + search + opacity rules| YTStyle["&lt;style&gt; (registry-driven)"]
    MH -->|inject bars, marker data-yt-tweaks-masthead| DOM["ytd-masthead #container DOM"]
  end

  Tab -->|setByPath| S
  S -->|settings via ctx| CSSF
  S -->|settings via ctx| BTF
  Nav --> Tab
```

## CSS vs DOM-Pass Split

```mermaid
flowchart LR
  subgraph PureCSS["masthead-css (re-render-safe !important)"]
    C1[hide Create → #buttons &gt; ytd-button-renderer:first-child]
    C2[hide mic → #voice-search-button]
    C3[hide search button + re-round input + clear-button padding → .ytSearchboxComponentSearchButton / #search-button-narrow]
    C5[hide notification always → ytd-notification-topbar-button-renderer]
    C6[search width → shrinkable #center flex vw; yt-searchbox / ytd-searchbox fill]
    C7[idle opacity → #container, hover/focus-within → 1]
    C8[rightBarAlign=buttons → #end min-width: 0]
    C9[logoMode → default / no-country / logo-only native-x / logo-only-muted neutral / custom-home / hide]
  end

  subgraph JSPass["masthead-buttons (idempotent hash)"]
    J1[custom button bars → #yt-tweaks-leftbar / #yt-tweaks-rightbar]
    J2[notification hide-when-empty → title-prefix detection]
    J3[replacement home button → #yt-tweaks-homebar, leftEnabled]
  end

  PureCSS --> YTDOM["ytd-masthead"]
  JSPass --> YTDOM
```

**Why the split**: everything targetable by a stable selector is pure CSS. The two DOM
cases need JS: custom buttons must be built from scratch (icons via Vite `?raw` SVG
imports, locale-aware labels), and empty-notification detection reads `document.title`
(prefix `(N) `) — far more reliable than scraping the badge DOM, which Polymer re-renders
asynchronously.

**Hamburger ownership**: the hamburger (`#guide-button`) belongs to the guide-sidebar
domain — `guide.launcher` is the only setting that hides it, and the hide rule lives in
`src/lib/core/guide/css.ts` (rendered through the next-core stylesheet). The former masthead
`hideHamburger` setting was migrated to
`guide.launcher` and removed from this slice (`settings.ts`), so there is no dead toggle
path in the menubar tab (see [guide-sidebar.md](guide-sidebar.md)). `logoMode` owns the
logo presentation: `default` (full wordmark with country code),
`no-country` (full wordmark, country code removed from the flow), `logo-only` (red play icon
without wordmark/country code; the anchor keeps its native padding/margin/height and only its
width shrinks, so the icon stays at the same x as `no-country`),
`logo-only-muted` (same geometry, but the icon field uses
`--yt-spec-text-primary` — the same visual weight as the custom masthead icons — and the play
triangle `--yt-spec-base-background` — static and theme-adaptive, so light theme renders a dark
logo with a light cutout and dark theme a near-white logo with a dark cutout; no grayscale
filter), `custom-home` (native `#logo` hidden; the DOM pass injects the Material
home button) and `hide` (the `#logo` link as a whole, no invisible tab stop). Both fields
render from `src/lib/gui/model/catalog.ts`.

**Search width and clear button**: `searchWidthPct` sizes the shrinkable `#center` flex slot
(`flex: 0 1 <pct>vw`), and the search host (`yt-searchbox`, legacy `ytd-searchbox`) fills it
(`flex: 1 1 auto`). A fixed, non-shrinking host basis overflowed YouTube's 732px `#center`
slot on wide viewports and pushed the search/clear buttons under `#end`. The value is clamped
to the catalog's 20..80 vw range at the CSS boundary (`normalizePct`), so a hand-edited import
cannot emit an unusable width; `0` keeps meaning "emit no rule". When
`hideSearchButton` removes the 64px search button, the input box gets 12px right padding
(YouTube's 4px only fits next to the button) so the clear "x" stays inside the re-rounded cap.

**Touch/no-hover**: the idle top-row opacity is a hover affordance and is neutralized by
`@media (hover: none)` — otherwise a touch-only device could never satisfy
`ytd-masthead:hover` and the header would stay dimmed forever. The injected custom buttons
(`.yt-tweaks-masthead-btn`) keep their 40 px visual box but get a `::after` hit ring (44 px)
and `touch-action: manipulation` on `(pointer: coarse)`; press feedback is `:active`, while
`:hover` is emitted only under `(hover: hover)`. The hover listeners were removed from
`src/lib/core/masthead.ts` — styling lives entirely in the aggregated feature stylesheet.

## Custom Button Bars

```mermaid
flowchart TB
  subgraph Container["ytd-masthead #container (flex, space-between)"]
    Start["#start (logo)"]
    Left["#yt-tweaks-leftbar<br/>(insertBefore #center)"]
    Center["#center (search)"]
    Right["#yt-tweaks-rightbar<br/>(insertBefore #end)"]
    End["#end (Create/Avatar)"]
  end

  Order["resolveButtonOrder(styling.masthead.buttonOrder)"] --> Left
  Order --> Right
  Pos["per-button position: none | left | right"] --> Left
  Pos --> Right
  Align["leftBarAlign / rightBarAlign<br/>(logo|center|search / search|center|buttons)"] -->|"margin auto trick"| Left
  Align -->|"margin auto trick"| Right
```

- **Buttons**: history, subscriptions, playlists, watchLater, likedVideos, myVideos,
  downloads, settings — each `none | left | right`. Labels are locale-aware (de/en) via
  `PageCtx.locale`; the locale is part of the idempotency hash so a content-language switch
  re-renders labels.
- **Navigation**: a custom button clicks YT's own guide link
  (`a.yt-simple-endpoint[href=...]`) — Polymer SPA navigation — with `window.location.href`
  as fallback. The settings button opens the tweaks panel (`openSettings`) instead.
- **Why separate bars, not `#start`/`#buttons`**: inserting into YT's flex slots collided
  with the Create button and Polymer re-render loops. The bars are light-DOM flex children
  of `#container`, positioned by insertion order + the margin-auto trick against
  `space-between`.
- **Idempotency**: hash over button positions + order + spacings + aligns + locale; bars
  are never removed, only `display:none` when empty — otherwise the existence check in
  the early return would re-inject in a loop.
- **Home replacement**: `logoMode="custom-home"` hides the native `#logo` and the DOM pass
  injects a Material home button into its own `#yt-tweaks-homebar` (before the left bar).
  It is gated by `leftEnabled` only — `buttonsEnabled` off must not leave the header without
  a home target. The own bar keeps the button at the native logo position regardless of
  `leftBarAlign`; `logoSpacing` remains the gap after the home button when the left bar is
  aligned to the logo.

## Segment Gates and Migration

Each menubar card carries exactly one `toggleKey`, and every gate is a real persisted boolean
the feature consumes — never one for visual symmetry. The five segment gates are `leftEnabled`,
`searchEnabled`, `rightEnabled`, `buttonsEnabled` and `stylingEnabled`, defined once as
`MASTHEAD_SEGMENT_GATES` in `src/lib/core/settings.ts`. Legacy
`styling.masthead.enabled === false` migrates to `false` on the five gates that are not yet
saved, then the legacy key is deleted; `true` or absent keeps the shipped `true` defaults.

The tab renders no hamburger control: `guide.launcher` is owned by the guide feature and is
controlled in the Menu-Sidebar category only. The appearance card groups its fields into four
subsections (left button bar, right button bar, button spacing, idle state) so each spacing
sits next to the alignment it depends on; the persisted values and gates are unchanged.

## Empty-Notification Hide

```mermaid
sequenceDiagram
  participant Run as hideMasthead (run)
  participant Title as document.title
  participant Bell as ytd-notification-topbar-button-renderer

  Note over Run: hideNotification == "empty" → register once
  Run->>Run: addEventListener yt-navigate-finish + popstate
  Run->>Title: regex ^\(\d+\)\s
  alt no (N) prefix → empty
    Run->>Bell: set data-yt-tweaks-notif-empty (CSS hides)
  else (N) prefix present
    Run->>Bell: remove attr (un-hide)
  end
  Note over Run, Bell: re-evaluated ONLY on SPA nav (path change) — a mid-page re-eval would hide the bell while the notification popup is open (title clears when the user reads)
```

## Scope Boundaries

```mermaid
flowchart TB
  subgraph Supported["Supported (global, all pages)"]
    A1[Hide Create / mic / search / hamburger / notification always - CSS]
    A2[Search width vw + idle hover-opacity of the top row - CSS]
    A3[Custom left/right shortcut bars with order + align + spacing - DOM]
    A4[Settings shortcut button opening the tweaks panel]
    A5[Notification hide-when-empty via title prefix]
    A6[Logo modes incl. no-country, position-preserving logo-only and neutral gray icon, replacement home button - CSS + DOM]
  end

  subgraph NotSupported["Deliberately not supported"]
    B1[Modifying YT's own #start/#buttons children - Polymer re-render loops]
    B2[Badge-DOM scraping for notification detection - async/unreliable]
    B3[Guide pane visibility - guide-sidebar features scope]
    B4[Custom SVG upload - icons are fixed assets under src/assets/masthead-icons]
    B5[Mid-page bell re-evaluation - breaks the open notification popup]
  end
```

## References

- Features: `src/lib/core/features/masthead-css.ts`, `src/lib/core/features/masthead-buttons.ts`
- Helper: `src/lib/core/masthead.ts` (DOM pass — not a feature, consumed by masthead-buttons)
- Icons: `src/lib/core/mastheadIcons.ts` (SVGs from `src/assets/masthead-icons/history.svg` etc.;
  the replacement home button uses `src/assets/masthead-icons/home.svg`, Material Icons "home")
- Settings: `src/lib/core/settings.ts` (`MastheadSettings`; `logoSpacing`/`buttonSpacing`/
  `rightSpacing` are numeric rem values)
- Panel hook: `src/lib/app/panel.ts` (`openSettings`)
- GUI: `src/lib/gui/tabs/MenubarTab.svelte` (v12 `Section`/`Field` grid; the left card renders
  only `logoMode`, the hamburger lives in the guide category; the appearance card groups its
  fields with four `subsec.masthead.*` headings — per-bar alignment + spacing, button spacing,
  idle opacity + animation; search width and the three rem spacings use `Stepper.svelte` on its
  own stacked row — the spacings expose the rem ↔ px notation toggle, search width keeps a
  decorative `vw` cell; notification, alignment, opacity, animation and boolean fields use
  `Segmented.svelte` (idle opacity and animation show their unit on the dimmed second pill line);
  custom buttons use `DraggableRow.svelte` inside a `DragList.svelte`
  boundary)
- Tests: `src/lib/core/__tests__/masthead-migration.test.ts` (settings migration),
  `src/lib/core/__tests__/masthead-css.test.ts` (per-gate isolation + logo modes + no-hover
  opacity), `src/lib/core/__tests__/masthead-buttons.test.ts` (touch CSS hook gating),
  `src/lib/core/__tests__/masthead-logo.test.ts` (replacement home bar against the masthead
  fixture; skips when the gitignored fixture is absent)
- Catalog: `src/lib/gui/model/catalog.ts` (masthead fields incl. `logoMode`)
- Design rules: [design-contracts.md](design-contracts.md)

Verified: 2026-12-10 — touch hardening: idle opacity is neutralized on `(hover: none)`,
custom buttons get a 44 px coarse hit ring, `:active` press feedback and CSS-only hover
(`masthead.ts` hover listeners removed; `masthead-buttons.test.ts` added); earlier 2026-12-07 — hamburger scope corrected: `styling.masthead.hideHamburger` no longer
exists (migrated to `guide.launcher` in `settings.ts`), the hide rule lives in
`src/lib/core/guide/css.ts`, and the C4 diagram node describing a masthead hamburger was removed; the
CSS split now lists only masthead-owned rules. Spacing/opacity leaves are clamped in
`sanitizeUnitFields` (catalog ranges). Also still valid as of 2026-11-29 — against
`src/lib/core/features/masthead-css.ts` (`logoMode` has six
modes: `default`, `no-country` (`#country-code` leaves the flow), `logo-only` (wordmark paths +
country code hidden, anchor padding/margin/height untouched, only the anchor width shrinks,
93px SVG clipped to a 30px host so the icon keeps the native x position),
`logo-only-muted` (same geometry plus
`path[fill="#FF0033"]` → `--yt-spec-text-primary` and `path[fill="white"]` →
`--yt-spec-base-background`) and `custom-home`/`hide` (native `#logo` hidden); search width
sizes the shrinkable `#center` slot with the host filling it; hide-search-button adds 12px
clear-button padding),
`src/lib/core/features/masthead-buttons.ts` (liveApplyKeys include `leftEnabled` + `logoMode`),
`src/lib/core/masthead.ts` (`effectiveBarStyle` formats numeric rem values; `#yt-tweaks-homebar`
holds the Material home replacement, gated by `leftEnabled`, own bar so `leftBarAlign` cannot
move it), `src/lib/core/mastheadIcons.ts` (`HOME_ICON`),
`src/lib/core/settings.ts` (`MastheadSettings` numeric spacing + six-value `logoMode`;
`hideLogo` migrated to `logoMode`),
`src/lib/gui/model/catalog.ts` (menubar metadata: search width + spacing steppers + six logo
modes), `src/lib/gui/tabs/MenubarTab.svelte`, `src/lib/gui/components/DragList.svelte`,
`src/lib/gui/components/DraggableRow.svelte`, `src/lib/gui/shell/dnd-ghost.ts` @ working tree (v12 shell: masthead fields cataloged
incl. boolean segments + six-value logo mode; five per-segment gates; rem spacings
are unit steppers with the rem ↔ px notation toggle (`logoSpacingUnit`/`buttonSpacingUnit`/
`rightSpacingUnit`, storage stays rem), search width keeps a decorative `vw` cell;
custom-button drag rows are single-line cards with the Material `drag_indicator`
handle and a 50 % control column, and their list top gap matches the 6 px gaps between
cards; the button list is a `DragList` boundary that shows its post-drop order
during a drag (40 % slot row + full-row ghost, with the clone's radio group name stripped)).
; 2026-11-18 — ADR consolidation (links repointed, rules moved to design-contracts.md)
; 2026-11-18 — Menubar copy/structure pass: hamburger control removed from the tab (guide-owned),
; appearance card split into four `subsec.masthead.*` groups, copy rules consolidated in
; design-contracts.md; gates, settings paths and rendering untouched
; 2026-11-22: idle opacity and animation option pills carry their unit (`(100%)`, `(0ms)`) on the
; dimmed second line; labels keep the name only
; 2026-11-29: search width is clamped to the catalog's 20..80 vw range at the CSS boundary
; (`normalizePct`); valid values emit the identical rule and `0` still means "emit no rule"
; 2026-12-01: drawer brand-header note updated — the guide feature hides the drawer header on
; drawer surfaces; masthead logo rules stay scoped to `ytd-masthead` (no code change here)

**Scope boundary — drawer brand copy**: the logo/wordmark/country-code rules are deliberately
scoped to `ytd-masthead`. YouTube's brand header inside the guide drawer (`tp-yt-app-drawer#guide
#header`) is NOT a masthead surface: the guide-sidebar feature hides it on drawer surfaces
(2026-12-01; the 2026-11-28 "keep it for standard parity" note is superseded — see
[guide-sidebar.md](guide-sidebar.md)). Any future logo-mode work must not reintroduce a
drawer-wide logo selector here.
