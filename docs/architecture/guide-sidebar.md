# Architecture: Guide Sidebar (surface, presentation, entries)

> Left sidebar control, category "guide-sidebar", one settings slice (`guide`) and one feature
> (`guide`). The feature runs on the next core (dirty-scope routing) and is reconcile-only.
> Two axes replace the old visibility enum: `guide.surface` decides **which** surface is shown
> (`standard`, `drawer-only`, `hidden`), `guide.presentation` decides **how** the
> open surface behaves (`docked`, `float`, `pinned`). `guide.launcher` owns the
> masthead hamburger; `guide.openOnStart` opens the drawer once per session. Diagrams depict
> relationships, structure and boundaries — no implementation details.

## Component Structure

```mermaid
flowchart TB
  subgraph GUI["gui/"]
    Tab["GuideSidebarTab.svelte"]
    Nav["categories.ts (+guide-sidebar)"]
    Cat["model/catalog.ts"]
  end

  subgraph Store["stores/"]
    S["settings store"]
  end

  subgraph Core["core/ (framework-free)"]
    Feat["features/guide.ts<br/>(FeatureV2: id guide)"]
    Res["guide/resolve.ts<br/>resolveGuide → GuidePlan"]
    Css["guide/css.ts<br/>single CSS owner"]
    Rec["guide/dom/reconcile.ts"]
    Ord["guide/dom/reorder.ts"]
    Keys["guide/entries/keys.ts"]
    Sel["guide/entries/selectors.ts"]
    Router["next/core.ts<br/>(dirty-scope router)"]
    Feat --> Res
    Feat --> Css
    Feat --> Rec
    Css --> Sel
    Sel --> Keys
    Rec --> Ord
    Rec --> Keys
    Router -->|"apply(scope, ctx)"| Feat
    Css -->|rules| NextStyle["&lt;style id=yt-tweaks-next-css&gt;"]
  end

  Tab -->|setByPath| S
  Cat --> Tab
  Nav --> Tab
  S -->|settings via ctx| Feat
```

Boot wiring: `observer.ts` starts the router (`startNextCore`) and forwards live-apply/page
changes (`applyNow`); `system-toggle.ts` disposes the domain on the kill-switch
(`resetNextCore`).

## Resolver + Invariants

```mermaid
flowchart LR
  Surface["guide.surface"] --> Plan["GuidePlan"]
  Presentation["guide.presentation"] --> Plan
  Launcher["guide.launcher"] --> Plan
  Width["guide.width"] --> Plan
  Plan -->|standard| Standard["no surface mutation"]
  Plan -->|hidden| Hidden["no mini-guide, no drawer, offset 0, launcher hidden"]
  Plan -->|drawer-only| Drawer["mini-guide suppressed"]
  Drawer -->|docked| Docked["offset 0 closed; native/preset offset open"]
  Drawer -->|float| Overlay["constant offset 0, z-index 2010, scrim, content stack capped,<br/>milky surface on the guide panel"]
  Drawer -->|pinned| Pinned["forced open, preset offset"]
```

Invariants (single implementation in `resolveGuide`, UI locks, imports clamp):

- `surface: standard` → YT owns the open/closed state; `presentation` is ignored.
- `surface: hidden` → no surface and no trigger (`launcher` is forced to `hidden`).
- drawer surfaces: `launcher: hidden` ⟺ `presentation: pinned` (a drawer without a trigger
  can only be permanently open).

## Offset and Width

- **One carrier pair.** `ytd-app { --ytd-mini-guide-width: 0 }` plus zeroed `#content` removes
  the mini-guide's reserved rail; `#page-manager` carries the single explicit offset
  (`padding-left`, `margin-left: 0`). `standard` emits neither rule and keeps YT's native slot.
- `docked` overrides the closed state with offset 0 and the open state with the effective width
  (`width` preset or native 240px). `pinned` uses that offset permanently.
- `float` keeps the offset at 0 permanently; the content never reflows, so the player
  needs no relayout.
- **Content stacking cap (non-watch).** While the drawer is open, `#page-manager` gets
  `isolation: isolate` on every drawer surface (docked, float, pinned) when the page is not
  `watch`. Non-watch pages own the sticky/frosted chip bar in the content layer; it only raises
  itself once stuck and could otherwise outrank the drawer and veil the first entry. The cap
  keeps every content-level stack below the drawer and the scrim without changing the
  masthead's layer or the drawer's z-index. Watch has no content-level chip bar, so the rule is
  not emitted there — the one deliberate watch/non-watch difference.
- **Drawer top below the masthead (all drawer surfaces).** The drawer's own brand header block
  (`tp-yt-app-drawer#guide #header:has(#guide-button)` = `#guide-button` +
  `ytd-topbar-logo-renderer`, the drawer's clone of the brand row) is hidden. The selector must
  target the **brand row** specifically: a bare `#guide #header` descendant match also hid every
  collapsible section header inside the drawer (e.g. "Mein YouTube",
  `ytd-guide-collapsible-section-entry-renderer > div#header`), which vanished on drawer surfaces
  while staying visible in `standard` (2026-12-09 report). The extension owns **exactly one**
  top offset on the scroll viewport: `#guide-content { margin-top: 55px; height: calc(100vh -
55px) }` (1px overlap under the masthead; a hard 56 boundary left a visible seam between the
  two surfaces). The live drawer does **not** reserve the masthead band on the current build —
  measured 2026-12-09 on `/` and `/watch` (drawer open): `#guide` is shifted `-120px` and
  `#contentContainer` compensates with `padding-top: 120px`, so the first entry sits at viewport
  0 behind the 56px masthead (net reserve 0). The scroller box carries the single owned band, so
  the first row **and the scrollbar** start at the masthead bottom and the scroll area ends at
  the viewport bottom. Never add a second offset.
  The literal `56` replaces `var(--ytd-masthead-height, 56px)` because that variable is defined
  on `/watch` but absent on `/`; guide layout must not be page-inconsistent. Do not zero the
  drawer's native `-120`/`120` pair: its carrier (computed `top` vs `transform`) is unverified,
  and normalizing only one half pushes the panel further behind the masthead.
- **Drawer layer (docked/pinned).** The drawer sits at `z-index: 2015` — below the masthead layer
  (2020), above page content — so the masthead paints the 0–56 band and scrolled guide content
  can never paint over it. Float keeps `z-index: 2010`.
- **Masthead backdrop pin (every drawer surface).** `ytd-masthead #frosted-glass` is 112 px
  (masthead 56 + native chip bar 56) and lives in the masthead layer (2020) — above the panel once
  the drawer sits below the masthead. While the drawer is open it would veil the panel top at
  56–112 (the first entry) and, on float, the isolation-capped chip bar. All drawer surfaces
  therefore pin it to the masthead height while `#guide[opened]`
  (`ytd-app:has(tp-yt-app-drawer#guide[opened]) #frosted-glass`) so the drawer top and the chips
  render like `standard`; closed stays native. The home stack extension
  (`--yt-tweaks-glass-h`, see [feed-chips.md](feed-chips.md)) deliberately uses a custom property
  and a stylesheet rule instead of an inline height, so this `:has()` rule keeps winning by
  specificity while the drawer is open.
- **Float surface (float).** The translucent background and `backdrop-filter` live on the guide
  panel (`ytd-guide-renderer`), not on the drawer host. The host fills the viewport, so styling it
  would veil the whole page (chips included) and blur the masthead area; the host and its wrappers
  stay transparent. The panel surface starts below the masthead and fills the drawer height, so
  page content, chips and the player outside the panel keep their native rendering (chips remain
  visible, dimmed by the 25% scrim).
- `hidden` hides both renderers and forces offset 0.
- **Width** (`compact` 200px / `large` 280px): `--app-drawer-width` on `ytd-app`, plus
  `width/min-width/max-width` on the drawer, its `#contentContainer` and `ytd-guide-renderer`.
  `default` (240px) emits no width rule. Width is a styling tweak and also applies with
  `surface: standard` (only the open drawer is offset; the collapsed rail keeps its native slot).
- ! The offset target is verified live (Step 0). `#content` padding and `#page-manager` margin
  are both zeroed on non-standard surfaces, because YT builds differ in which node reserves the
  rail. Never add padding and margin on the same node (double offset). A stale watch player
  after a toggle is handled by one debounced `resize` dispatch.

## Hiding Entries + Groups (CSS-first)

- Entries and groups are hidden by generated `:has()` rules, not by element markers:
  `ytd-guide-entry-renderer:has(a[href^="/feed/history"]) { display:none }`,
  `ytd-guide-section-renderer:has(<signature entry>) { display:none }`.
- Consequence: a Polymer re-render or SPA navigation cannot leave a stale hidden element
  behind, because no hidden state lives in JS.
- `myChannel` is context-scoped:
  `ytd-guide-section-renderer:has(a[href="/feed/you"]) ytd-guide-entry-renderer:has(a[href^="/@"])`.
- Empty sections: a section is hidden when **every known entry** of its group is hidden. Dynamic
  channel entries are not tracked, so a section that contains them stays visible — a documented
  boundary (CSS cannot test computed visibility).
- Shorts has no `href`; its rule anchors on `a[title="Shorts"]` and is therefore locale-dependent
  (de/en). This is the one remaining selector risk.

## Reorder + Expander (the only imperative parts)

- Groups (`#sections`) and entries (`#items`, `#section-items`, `#expanded`) are reordered with
  minimal `insertBefore` moves, and only after a signature check found an actual deviation.
  The original child order is snapshotted per container and restored by `disposeGuide()`.
- Expanders are selected structurally (`ytd-guide-entry-renderer#expander-item` = closed,
  `ytd-guide-entry-renderer#collapser-item` = open), never by localized title. A click is issued
  only when the state differs, the inner anchor has no `href` (navigation guard) and the
  extension has not already expanded this renderer (`data-yt-tweaks-guide-expanded`).

## Forced State + Scrim

- `pinned` sets `guide-persistent-and-visible` on `ytd-masthead` plus `opened`/`persistent` on
  `tp-yt-app-drawer#guide`; `hidden` removes them. `ytd-app[data-yt-tweaks-guide-forced]` records
  `open`, `open-existing`, `closed` or `closed-existing`, so leaving the mode undoes exactly what
  the extension changed: an extension-added open is removed, a natively open guide is restored
  after `hidden`. No snapshot, no FSM.
- `float` owns the scrim `[data-yt-tweaks-guide-scrim]` (appended to `ytd-app`,
  CSS-visible via `:has(#guide[opened])`). The drawer host still spans the viewport, so it sets
  `pointer-events: none` while open and the panel (`#contentContainer`) opts back in — without
  this the transparent host swallows every outside click before the scrim (live probe
  2026-12-01: `elementFromPoint` over the gray area returned `tp-yt-app-drawer#guide`). A scrim
  click delegates to the live masthead hamburger
  (`ytd-app > ytd-masthead #guide-button`, then `ytd-masthead #guide-button`); the drawer's own
  header button is never targeted. The attribute fallback only runs when the hamburger is
  missing.

## Drawer Top (the live masthead is the only brand row)

- Drawer surfaces hide YouTube's drawer brand header
  (`tp-yt-app-drawer#guide #header:has(#guide-button)`). That block is the drawer's own brand
  row — `#guide-button` plus `ytd-topbar-logo-renderer` (wordmark, country code) — and it is
  **not** a `ytd-masthead`, so masthead CSS can never restyle it (probe 2026-12-01:
  `#guide ytd-masthead` does not exist). The `:has(#guide-button)` guard is mandatory: the
  drawer also contains collapsible section headers with `id="header"` (e.g. "Mein YouTube"),
  and a bare descendant match hid them too (2026-12-09). Keeping the brand row duplicated the
  top row in docked and ghosted behind the masthead in float.
- The live drawer does **not** reserve the masthead band on the current build. Measured
  2026-12-09 with the drawer open, on `/` and `/watch`: `#guide` top `-120px`,
  `#contentContainer` `padding-top: 120px`, `#guide-content` top `0`, renderer top `0`, first
  row top `0` — the first entry starts behind the 56px masthead. The extension therefore owns
  exactly one offset on the content scroller:
  `#guide-content { margin-top: 55px; height: calc(100vh - 55px) }`. The 1px overlap under the
  masthead removes the visible seam at a hard 56 boundary. That puts the first row flush at the
  masthead bottom **and** confines the guide's scrollbar to the same band (the scroller
  previously ran the full viewport height, so its scrollbar continued under the masthead —
  2026-12-09 watch-page report). No `margin-top` on the renderer, no second band,
  no zeroing of YouTube's `-120/120` pair (the carrier of the `-120` is unverified; normalizing
  one half would move the panel further behind the masthead). Pinned by
  `e2e/tests/guide-drawer.spec.ts` for docked/float/pinned on both page variants.
- `--ytd-masthead-height` is defined on `/watch` but absent on `/`; the guide uses the literal
  `56` for the offset, the float `min-height` (`calc(100vh - 56px)`), the scrim `top` and the
  `#frosted-glass` pin, so the geometry cannot diverge by page.
- Only the extension's own masthead bars are hidden inside the drawer (`#yt-tweaks-leftbar`,
  `#yt-tweaks-rightbar`, `#yt-tweaks-homebar`), so their buttons cannot appear twice when YT
  clones the masthead into the drawer.
- Group headers and guide sections are untouched; no blanket drawer header is hidden.
- This supersedes the 2026-11-28 "keep the native brand header for standard parity" decision
  (which reversed an earlier hide rule) and the 2026-12-09 assumption that YouTube reserves the
  band. The `standard` surface keeps YT's native drawer untouched.

## GUI + Migration

- `GuideSidebarTab.svelte` exposes open-on-start, surface, presentation and launcher; the
  presentation control locks while the surface is `standard`/`hidden`, and choosing `pinned`
  writes `launcher: hidden` (and vice versa). The launcher control stays **enabled while
  `pinned`**: choosing `native` writes `presentation: docked` in the same click, so hiding the
  hamburger is reversible in one step instead of requiring a presentation/surface detour
  (2026-12-09 report). The pinned coupling applies only on `drawer-only`; on `standard`/`hidden`
  the presentation axis is inert and is never written, so the launcher cannot get locked behind
  two disabled controls. `guide.miniGuide.iconOnly` is only enabled for `standard`.
- Group visibility is **one persisted boolean** (`guide.entries.groups.hidden.<id>`) exposed
  through two views of the same store path: the group card's header switch (inverted:
  ON = visible) — a real persisted gate, never for symmetry (see
  [field-model.md](field-model.md)) — and the group-order row's Sichtbar/Verborgen segmented
  control. No separate override state: toggling either view updates the other. Hiding a group
  hides it on YouTube, dims and inerts the group card body, and leaves the master
  `guide.enabled` switch untouched; entry order and per-entry visibility stay stored, so
  unhiding restores the initial configuration. An all-hidden group map is repaired on load
  (`migrateLegacySettings`) so the guide can never silently become empty.
- `guide.showIcon` does not exist: entry icons are always shown (a setting with no reliable
  effect was removed). The footer remains a separate switch.
- Legacy mapping (`migrateLegacySettings`): `visibility default|hide-override|hide-forced|
float-in` → `standard | drawer-only+float | hidden | drawer-only+float`; `autoOpen` →
  `openOnStart`; `miniText` → `miniGuide.iconOnly`; `hideHamburger` → `launcher`;
  `menuSidebarMode` maps directly. Retired modes are normalized on load, import and remote
  adopt: `custom-shell` → `drawer-only`, `popup` → `float`, `guide.shell` is deleted. Legacy
  keys are removed.

## Scope Boundaries

```mermaid
flowchart TB
  subgraph Supported["Supported (global)"]
    A1["surfaces: standard / drawer-only / hidden"]
    A2["presentations: docked / float / pinned"]
    A3["launcher: native or hidden (invariant-locked)"]
    A4["width presets compact 200px / large 280px (ADR 0006)"]
    A5["open on start, once per session"]
    A6["entry/group hiding via generated CSS"]
    A7["group + entry order via signature-checked DOM moves"]
    A8["show-more via structural expander state"]
    A9["overlay scrim + click-to-close + content stacking cap + host pointer-events pass-through"]
    A10["milky float surface scoped to the guide panel (never the host)"]
    A11["first entry starts at the masthead bottom (one owned 56px renderer band); the live masthead is the only brand row"]
  end

  subgraph NotSupported["Deliberately not supported"]
    B1["reparenting or cloning ytd-guide-renderer"]
    B2["custom guide content / own data source"]
    B3["free-form width slider (preset enum, ADR 0006)"]
    B4["margin-left as content offset (stale watch player)"]
    B5["display:none on the drawer outside surface=hidden"]
    B6["snapshot/FSM of YT guide state"]
    B7["configurable scrim color or float opacity"]
    B8["tracking dynamic channel entries for empty-section hiding"]
    B9["clicking navigational expanders (href present)"]
    B10["styling or replacing the hidden drawer brand header"]
  end
```

## References

- Feature: `src/lib/core/features/guide.ts` (registered with `registerNextFeature`)
- Domain: `src/lib/core/guide/resolve.ts`, `src/lib/core/guide/css.ts`,
  `src/lib/core/guide/dom/reconcile.ts`, `src/lib/core/guide/dom/reorder.ts`,
  `src/lib/core/guide/entries/keys.ts`, `src/lib/core/guide/entries/selectors.ts`
- Foundation: `src/lib/core/next/types.ts`, `src/lib/core/next/core.ts`
- Wiring: `src/lib/core/observer.ts`, `src/lib/core/system-toggle.ts`
- Settings: `src/lib/core/settings.ts` (`GuideSettings`, `GuideSurface`, `GuidePresentation`,
  `GuideLauncher`, `GuideWidthPreset`, migration)
- GUI: `src/lib/gui/tabs/GuideSidebarTab.svelte`, `src/lib/gui/tabs/MenubarTab.svelte`
  (launcher field), `src/lib/gui/model/catalog.ts`, `src/lib/gui/i18n-translations.ts`
- Helpers: `src/lib/core/features/guide-groups.ts` (group definitions + labels)
- Tests: `src/lib/core/__tests__/guide-resolve.test.ts`,
  `src/lib/core/__tests__/guide-css.test.ts`, `src/lib/core/__tests__/guide-dom.test.ts`,
  `src/lib/core/__tests__/guide-migration.test.ts`,
  `src/lib/core/__tests__/next-core.test.ts`
- Decisions: [ADR 0065](../adr/0065-dirty-scope-routing-and-reconcile-only-features.md)
- Design rules: [design-contracts.md](design-contracts.md)

Verified: 2026-12-07 — the `#guide-button` / expander / collapser selector literals are now
shared constants in `src/lib/core/guide/entries/keys.ts`, consumed by both
`src/lib/core/guide/css.ts` and `src/lib/core/guide/dom/reconcile.ts` (WART-2). 2026-12-09: the
drawer top offset is native (the content wrapper reserves the masthead band); the renderer
`margin-top` was removed so the first entry no longer sits 56px too low, and
`e2e/tests/guide-drawer.spec.ts` pins the first-entry position for docked/float/pinned. Still valid as of 2026-12-01 (drawer below the masthead +
float outside-click) — against
`src/lib/core/features/guide.ts`, `src/lib/core/guide/resolve.ts`,
`src/lib/core/guide/css.ts`, `src/lib/core/guide/dom/reconcile.ts`,
`src/lib/core/guide/dom/reorder.ts`, `src/lib/core/guide/entries/keys.ts`,
`src/lib/core/guide/entries/selectors.ts`, `src/lib/core/next/core.ts`,
`src/lib/core/observer.ts`, `src/lib/core/system-toggle.ts`, `src/lib/core/settings.ts`,
`src/lib/gui/tabs/GuideSidebarTab.svelte`, `src/lib/gui/model/catalog.ts` @ working tree.
(`src/lib/core/__tests__/guide-css.test.ts`, `src/lib/core/__tests__/guide-dom.test.ts`,
`e2e/tests/guide-drawer.spec.ts`.)
2026-12-01: live probe — the drawer header is `#guide #header` (`#guide-button` +
`ytd-topbar-logo-renderer`), there is no `ytd-masthead` clone in the drawer; panel content starts
at viewport top (header 0–56, renderer 56); drawer z 2030 docked / 2010 float; the float
`elementFromPoint` over the gray area returned the drawer host (the scrim never received the
click). Drawer surfaces now hide the header, start the renderer at the masthead bottom, put
docked/pinned at z 2015, pin `#frosted-glass` while open, and make the float host pass pointer
events to the scrim.
(2026-11-22: the group-order row renders the same Sichtbar/Verborgen segmented control as the
entry rows, bound to the group card's `guide.entries.groups.hidden.<id>` path — two views of
one persisted boolean, no separate override state; hiding still leaves `guide.enabled` active.
2026-11-18 fixes: one offset carrier pair — `--ytd-mini-guide-width: 0` + zeroed `#content`
and `#page-manager`, explicit width offset on `#page-manager`; width rebuilt with
`#contentContainer` + `max-width`; `guide.showIcon` removed; group header switches restored
as real gates. Later: `custom-shell` and `popup` retired, `float` is the only overlay
presentation, `#page-manager` stacking is capped while the float drawer is open.)
; 2026-11-18 — ADR consolidation (links repointed, rules moved to design-contracts.md)
; 2026-11-22: the width preset pills show their px value on the dimmed second line
; (compact 200, default 240, large 280); the option order stays compact → default → large
; 2026-11-28: float surface moved from the full-page drawer host to `ytd-guide-renderer`
; (host transparent, no backdrop-filter) so the milky background no longer veils page, chips or
; masthead; chips stay visible (dimmed by the scrim) while the drawer is open.
; 2026-11-28 (later): the 112 px masthead backdrop (`#frosted-glass`, masthead layer 2020) sat
; above the float drawer (2010) and above the isolation-capped chip bar, veiling the drawer top
; row and the chips; float now pins the glass to the masthead height while the drawer is open
; (`ytd-app:has(#guide[opened]) #frosted-glass`), closed stays native.
; 2026-12-01: the 2026-11-28 "keep the native drawer brand header" decision is superseded —
; drawer surfaces hide `#guide #header` and start the panel below the masthead; the glass pin
; applies to every drawer surface, and float passes host pointer events to the scrim.

Pending live verification: the offset carrier on the current YT build (`#content` vs
`#page-manager`, measured by the probe in the rebuild plan), whether the
`#items`/`#section-items`/`#expanded` containers are flex or block, and a structural Shorts
marker. The drawer header/geometry and float hit-testing are confirmed by the 2026-12-01 probe.
The expander IDs are confirmed from `src/lib/core/features/guide-groups.ts` (IDs on
`ytd-guide-entry-renderer`, not on the anchor); a freshly captured `guide-full` fixture must
still confirm them.

2026-12-09 (bug fixes, verified against the working tree and pinned by the synthetic E2E shell):
the drawer brand-header rule is narrowed to `#header:has(#guide-button)`, so collapsible section
headers (e.g. "Mein YouTube") stay visible on every drawer surface
(`src/lib/core/guide/css.ts`, `src/lib/core/__tests__/guide-css.test.ts`,
`e2e/tests/guide-drawer.spec.ts`); the launcher control stays enabled while `pinned`, `native`
exits `pinned` to `docked`, and the pinned coupling only applies on `drawer-only` — on
`standard`/`hidden` the presentation axis is never written (`src/lib/gui/tabs/GuideSidebarTab.svelte`,
`src/lib/gui/model/catalog.ts`, `e2e/tests/guide-section-toggles.spec.ts`).

2026-12-09 (later, top-offset contract): live probe with the drawer open on `/` and `/watch`
showed a net reserve of 0 (drawer `-120px`, `#contentContainer` `padding-top: 120px`) and
`--ytd-masthead-height` absent on `/`. The guide now emits one owned offset on the content
scroller (`#guide-content { margin-top: 55px; height: calc(100vh - 55px) }`, 1px overlap under
the masthead) on drawer surfaces, so the first row and the scrollbar start at the masthead
bottom without a seam; it uses the literal
56 for the float `min-height`, scrim and glass pin, and takes the page into the emitter
(`guideCss(settings, page)`): the content stacking cap runs on every drawer surface for
non-watch pages, where the sticky chip bar lives. Verified against `src/lib/core/guide/css.ts`,
`src/lib/core/features/guide.ts`, `src/lib/core/next/core.ts`,
`src/lib/core/__tests__/guide-css.test.ts`, `e2e/tests/guide-drawer.spec.ts` @ working tree.
