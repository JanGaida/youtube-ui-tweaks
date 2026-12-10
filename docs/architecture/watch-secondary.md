# Architecture: Watch Secondary Column

> Watch-page (and `/embed/<id>`) control for the right-hand recommendations column
> (`ytd-watch-flexy #secondary`): the layout arrangement (`dynamic` / `vertical` /
> `horizontal` / `tabs`). `dynamic` is YouTube-native (no width or item-limit override);
> `horizontal` pins the two-column layout with CSS, applies an absolute width with a real
> unit (`px`, `rem`, `vw`) and clears YouTube's newer split-scroll/fixed-panel state in a DOM
> pass; `vertical` reproduces YouTube's single-column composition (including its node
> relocation), keeps an active playlist beside the metadata block and applies the item
> limit; `tabs` replaces the stacked area below the video
> with a full-width tab host for comments, recommendations and optional extras and applies
> the item limit. Width `0` hides the column in `horizontal`; there is no upper limit. The
> same feature controls the main-area side gutters: `enforce` + `extraWidth`
> add to YouTube's `#columns` cap and shrink the native side gutter symmetrically; the
> theater player stays full-bleed because it sits outside `#columns`, and `/embed/<id>` gets
> the same inset on its `body`. Diagrams depict relationships, structure, and boundaries — no
> implementation details.

## Component Structure

```mermaid
flowchart TB
  subgraph GUI["gui/"]
    Cat["categories.ts (+watch-secondary)"]
    List["SectionList.svelte"]
    Renderer["FieldRenderer.svelte"]
    Seg["Segmented.svelte<br/>(layoutMode, enforce)"]
    Step["Stepper.svelte<br/>(storage-unit mode)"]
    Units["stepper-units.ts<br/>(unit cycle conversion)"]
  end

  subgraph Store["stores/"]
    S["settings.svelte.ts"]
  end

  subgraph Core["core/ (framework-free)"]
    Set["settings.ts<br/>(WATCH_SECONDARY_LAYOUT_MODES,<br/>WATCH_SECONDARY_EXTRAS_MODES,<br/>WATCH_SECONDARY_ITEM_*, WATCH_SECONDARY_UNITS,<br/>WATCH_SECONDARY_EXTRA_WIDTH_*)"]
    WS["features/watch-secondary.ts"]
    Pg["page.ts<br/>(PageType + embed detection)"]
  end

  subgraph DOM["YouTube watch page / embed"]
    WF["ytd-watch-flexy<br/>[is-two-columns_] / [is-single-column]"]
    Col["#columns"]
    Prim["#primary"]
    Sec["#secondary"]
    Below["#below"]
    Rel["#related"]
    Com["ytd-comments#comments"]
    Meta["ytd-watch-metadata"]
    Chat["#chat-container"]
    Play["ytd-playlist-panel-renderer"]
    Split["metadata/playlist grid<br/>data-yt-tweaks-secondary-split"]
    Host["injected tab host"]
    Pane["tab panes"]
    Rail["edge rails"]
    Emb["/embed/<id><br/>body + #player"]
    Style["#yt-tweaks-css"]
  end

  Cat -->|section catalog| List
  List --> Renderer
  Renderer -->|kind: select| Seg
  Renderer -->|"unitMode: storage"| Step
  Seg -->|"setByPath layoutMode + extrasMode + enforce"| S
  Step -->|"unit switch: convertUnitValue"| Units
  Step -->|"setByPath width/widthUnit + extraWidth/extraWidthUnit"| S
  S -->|"settings via ctx"| WS
  Set -->|"modes, units, item bounds, gutter bounds + defaults"| WS
  Pg -->|"pages.embed dispatch"| WS
  WS -->|"css: arrangement, width, tab host, gutters"| Style
  WS -->|"run: move #related before comments"| Below
  WS -->|"run vertical: move chat"| Below
  WS -->|"run vertical: move playlist beside metadata"| Split
  WS -->|"run tabs: move comments, #related, extras"| Host
  WS -->|"restore: put nodes back"| Rel
  Style -->|"flex direction / column widths"| Col
  Style -->|"min-width / flex reset / gutter"| Prim
  Style -->|"display + width/min/max / gutter"| Sec
  Style -->|"marker-scoped metadata/playlist grid"| Split
  Style -->|"max-width cap + gutter"| Col
  Style -->|"body padding-inline"| Emb
  Host --> Pane
  Pane --> Com
  Pane --> Rel
  Pane --> Chat
  Pane --> Play
  Host --> Rail
  Rel --> Below
  Split --> Meta
  Split --> Play
  Col --> WF
```

The feature is registered as `watch-secondary` and owns the `watchSecondary` settings
slice. The GUI section reuses the standard catalog renderer: the arrangement is a
segmented control (four options), the extras placement is a second two-option segmented
control that only renders in `tabs`, and the numeric controls are the shared
`Stepper.svelte`. The width stepper runs in storage-unit mode; its unit cell is a button
that cycles `px → rem → vw → px`; the existing rem/px display-only steppers keep their
two-unit toggle.

## Arrangement Model

YouTube renders the watch page in two states, switched by viewport width, and it switches
by **moving nodes**, not only by CSS (measured 2026-11-22; see _Verified layout facts_):

- `[is-two-columns_]` from ~1000 px: `#columns > #primary` and `#columns > #secondary`,
  the player inside `#primary`, the recommendation renderer inside
  `#secondary-inner > #related`.
- `[is-single-column]` below ~1000 px: YouTube moves the renderer out of `#secondary`
  into `#below` (which sits in `#primary-inner`), sets `#secondary` to `display: none`,
  and moves the player into the full-bleed container.
- A newer YouTube experiment keeps the two-column state but adds a **split-scroll/fixed-panel**
  mode: `#secondary` gains `#secondary-split-scroll-spacer`, the renderer exposes
  `splitScroll`/`fixed*` properties (sometimes reflected as `split-scroll`,
  `using-fixed-panel`, …), and the side rail reserves width through
  `--ytd-watch-flexy-fixed-side-menu-width` and `#columns::after`. The column can remain in
  the DOM yet render detached from the classic row; `horizontal` must undo that state.

The two-column pinning rules therefore gate on `:not([is-single-column])`; the stacking
rules also apply in that state, which is why `tabs` works there as well.

| `watchSecondary.layoutMode` | Emitted arrangement rules                                                                                                                             | Width / item limit |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `dynamic` (default)         | none — YouTube-native; only the explicit `enforce`/`extraWidth` gutter rules                                                                          | neither            |
| `vertical`                  | `#columns` stacks; `#related` + `#chat-container` + playlist move into `#below`; metadata/playlist grid split; YouTube grid view; `#secondary` hidden | item limit only    |
| `horizontal`                | `#columns` stays a row; the column keeps its width; split-scroll/fixed-panel state cleared; `#related` returned to the column                         | width only         |
| `tabs`                      | `#columns` stacks; `#secondary` hidden; injected tab host below the video with comments / recommendations / optional extras panes                     | item limit only    |

`vertical` reproduces YouTube's **own** single-column composition, which is not a pure CSS
state: YouTube moves `#related` (chips + renderer) into `#below` directly before
`ytd-comments`, moves `#chat-container` into `#below`, and hides `#secondary` (measured
2026-11-22 at 900 px). Reordering across those parents is impossible in CSS, so the feature
runs the same move as a DOM pass — idempotent, observed (YouTube re-parents on resize and
data refresh) and restorable. Resulting order: player → description → recommendations →
comments.

An active playlist is handled on top of that native composition: the pass moves the
playlist out of the hidden column and places it beside the metadata block (description left,
playlist right, native sidebar width). Without a playlist the composition stays the plain
stack. The split is deliberately CSS-only on top of the recorded node move, so the restore
path is the existing one.

The recommendation **grid** is YouTube's own as well: the pass sets the two attributes
YouTube sets in its single-column state (`is-grid-view-enabled` plus
`lockup-container-type="2"` on the renderer and its item section), and YouTube's CSS lays
`#contents` out as a CSS grid via `secondary-grid-columns`. The column count therefore
follows the same rule YouTube uses (measured: 3 columns at 1584 px container width, 2 from
~668 px, 1 below) — no grid CSS is written by the feature.

- `vertical` resets `#primary`'s native `flex: 1 1 1e-9px` to `flex: 0 0 auto` (that basis
  would collapse it to zero height inside a column container), sets `width: auto` with
  `min-width: 0` / `max-width: none`, and drops the 16 px `padding-right`.
- `horizontal` keeps `#primary`'s native `flex: 1 1 ...` so it takes the remaining space
  next to the fixed-width column; only the native `min-width` floors are lifted so a wide
  setting cannot overflow.
- **Boundary:** below YouTube's own breakpoint (~1000 px) the two-column state cannot be
  forced in CSS — the nodes are gone. `horizontal` therefore means "classic two columns
  wherever YouTube renders two columns"; the native single-column layout wins below the
  breakpoint. `vertical` is a no-op there because the page already has that composition.
  `tabs` works in both states because it does not need a second column.
- `dynamic` never touches node positions, the width or the item limit; it only emits the
  explicit `enforce`/`extraWidth` gutter rules. `horizontal` only returns `#related` to
  `#secondary-inner` when YouTube left it elsewhere and clears the modern split-scroll state;
  `vertical` moves recommendations/chat and applies the item limit, and `tabs` moves
  comments/recommendations/extras into its host and applies the item limit.
- A stored `width: 0` (hide) applies only in `horizontal`. The width field is **hidden** in
  `dynamic`, `vertical` and `tabs` (no width is applied there), so no mode can silently hide
  the recommendations through the width. The item-count fields are hidden in `dynamic` and
  `horizontal` because the limit only exists in `vertical`/`tabs`.

### Playlist split

With a visible `ytd-playlist-panel-renderer`, `vertical` moves the panel into the metadata
container (`#below` when it owns the metadata, otherwise `#primary-inner`) directly after the
metadata block. Three attributes record the CSS state:

| Marker                                    | Element        | Purpose                             |
| ----------------------------------------- | -------------- | ----------------------------------- |
| `data-yt-tweaks-secondary-split`          | grid container | enables the two-column grid         |
| `data-yt-tweaks-secondary-split-meta`     | metadata block | left column (`minmax(0, 1fr)`)      |
| `data-yt-tweaks-secondary-split-playlist` | playlist panel | right column (native sidebar width) |

The grid column follows `--ytd-watch-flexy-sidebar-width` (320 px floor, 27.5 % viewport,
440 px at 1600 px), with the native horizontal page margin as gap. Every other direct child
of the container (chat, shelves, recommendations, comments) spans both columns. Rules are
scoped with `:not([is-single-column])`, so YouTube's native narrow composition stays in
charge. Hidden/empty playlist renderers are ignored, and the restore removes all three
markers together with the recorded node moves.

## Page gutters and extra width

```mermaid
flowchart TB
  Enforce{"watchSecondary.enforce"}
  Enforce -->|false| Native["no gutter rules — YouTube standard"]
  Enforce -->|true| Extra{"extraWidth > 0?"}
  Extra -->|no| Gutter["native 24px gutter<br/>no cap change"]
  Extra -->|yes| Cap["#columns max-width<br/>+ extraWidth"]
  Cap --> Shrink["G = max(0, native gutter - extraWidth / 2)"]
  Gutter --> Apply["flexy: #primary margin-left + #secondary padding-right<br/>grid: #primary margin-left + #secondary margin-right<br/>stacked/tabs: #primary margin-inline"]
  Shrink --> Apply
  Apply --> Watch["/watch: content below the player"]
  Apply --> Embed["/embed/<id>: body padding-inline<br/>(24px base)"]
  Watch --> Player["theater player lives in #full-bleed-container<br/>— never targeted"]
```

The gutter model sits on top of YouTube's own calculation rather than replacing it:

- `#columns` has `max-width: calc(1280px + 402px + 24px * 3)` = **1754px** and
  `margin: 0 auto`; the large side areas above 1754px are the centering slack.
- The native horizontal page margin is **24px**. On `ytd-watch-flexy` it is
  `--ytd-watch-flexy-horizontal-page-margin` (`#primary` `margin-left` and `#secondary`
  `padding-right`); `ytd-watch-grid` uses `--ytd-watch-grid-horizontal-page-margins`
  (`#primary`/`#secondary` margins).
- `extraWidth` is emitted in the stored unit and added to the cap. The gutter source becomes
  `max(0px, calc(<native margin> - <extraWidth> / 2))`, so the content grows symmetrically
  and the gutter never goes negative.
- `enforce: false` emits no gutter rules at all — YouTube's responsive layout stays in
  charge. `enforce: true` (default) emits the cap (when `extraWidth > 0`) and the gutter
  rules. With `extraWidth: 0` the watch page is visually unchanged; `/embed/<id>` gets the
  24px base inset.
- The theater player is deliberately outside the model: `#full-bleed-container` is not a
  target, so the player stays full-bleed. Only `#columns` (the content below it) changes.
- `/embed/<id>` has no `#columns`; the body itself owns the player box
  (`body { position:absolute; width:100%; height:100% }`, `#player { width:100%; height:100% }`).
  `box-sizing: border-box` + `padding-inline` therefore shrink the player symmetrically.
- `ytd-watch-grid` is supported with the same formulas; its single-column state is
  `:not([is-two-columns_])`. It remains best effort because the newer layout has additional
  split/binary states not covered by the base rules.

## Tab view

`tabs` turns the area below the video into one full-width tab host instead of finding a
side-by-side or stacked relationship. The host is anchored on the metadata: after the
metadata block, before the first media block that follows it. In YouTube's single-column
box that keeps metadata and media under one child, it goes directly before the first media
direct child; in the two-column state it goes before `#below`. Every insertion reference is a
direct child of the insertion parent, so a nested comment wrapper can never abort the run
with an invalid `insertBefore`. `#secondary` is hidden by the same stacking rules as
`vertical`.

```mermaid
flowchart TB
  Primary["#primary-inner"]
  Host["div.yt-tweaks-watch-tabs"]
  Viewport["div.yt-tweaks-watch-tabs-viewport"]
  Track["div.yt-tweaks-watch-tabs-track"]
  Panes["section.yt-tweaks-watch-tabs-pane"]
  Comments["ytd-comments#comments"]
  Recs["#related"]
  Extras["#chat-container<br/>ytd-playlist-panel-renderer"]
  Above["div.yt-tweaks-watch-extras"]
  Prev["button.yt-tweaks-watch-tabs-rail<br/>(prev)"]
  Next["button.yt-tweaks-watch-tabs-rail<br/>(next)"]
  Live["div.yt-tweaks-watch-tabs-live<br/>(aria-live, visually hidden)"]
  Below["#below"]

  Primary --> Above
  Primary --> Host
  Primary --> Below
  Host --> Viewport
  Viewport --> Track
  Track --> Panes
  Panes --> Comments
  Panes --> Recs
  Panes --> Extras
  Host --> Prev
  Host --> Next
  Host --> Live
  Above --> Extras
```

The order is fixed: comments → recommendations → extras. The extras tab exists only when
live chat and/or the playlist panel are present **and** `extrasMode` is `tab`. A new video
starts on comments; switching tabs is runtime state only (no settings field, no session
storage). If the active tab disappears, the pass clamps to the nearest remaining tab.

- **Height and scroll:** the host is `clamp(420px, 60vh, 960px)` high; each pane scrolls
  internally (`overscroll-behavior: contain`). The page itself scrolls to the host. The
  height is deliberately fixed so both panes have the same geometry; a page-level scroll
  would make the track height depend on the active pane.
- **Rails instead of a tab bar:** two full-height buttons (`clamp(40px, 4vw, 64px)`) sit on
  the left/right edges. Only the direction that exists is shown (no wrap-around). A padded
  viewport keeps the pane scrollbars and content clear of both rails. The chevron SVG is
  DOM-built through `src/lib/core/icons-dom.ts` (`createElementNS`, no `innerHTML`;
  Trusted-Types-safe) with the same 20px viewBox and stroke attributes as before. The rail
  carries a permanently visible chevron chip plus a subtle edge gradient; its critical geometry,
  stacking and `pointer-events` are declared with host-scoped specificity and `!important`
  so a generic YouTube button reset cannot hide or displace it. If the button is still
  stripped, a click in the reserved edge strip on the host itself switches via `clientX`
  and the rail width. There is no visible tab name, no dots and no status bar; a hover
  tooltip and the rail's accessible name carry only the direction and target. On coarse
  pointers the reserved strip grows to `clamp(44px, 5vw, 64px)` and the rails get
  `touch-action: manipulation`; the visual chevron chip is unchanged.
- **Active watch tree:** the pass resolves the rendered, non-hidden `ytd-watch-flexy` and
  scopes comments, `#related`, chat, playlist and the host to it. YouTube keeps old watch
  trees in the DOM after SPA navigation; a global query could otherwise mount the host into
  a cached tree while the visible page remains native. A host that lands outside the active
  tree is moved to that tree (or dropped); the `#columns` observer follows the active tree.
- **Animation:** the track is a flex row of full-width panes; the host sets
  `--yt-tweaks-tabs-count` and `--yt-tweaks-tabs-index`, and the track translates by one
  pane per step with a 260 ms `cubic-bezier(0.2, 0, 0, 1)` transition. Inactive panes keep
  their DOM and scroll position; they are `inert` + `aria-hidden`. `prefers-reduced-motion`
  removes the transition.
- **Accessibility:** the rails are real buttons with direction-and-target labels; the host
  is a labelled group, panes are labelled regions. Arrow keys switch only while focus is on
  the host or a rail, never inside a comment editor. A visually hidden live region announces
  the new tab after a user switch.
- **Extras placement:** `watchSecondary.extrasMode` is consumed only in `tabs`.
  `above` (default) moves live chat and the playlist panel into a full-width
  `div.yt-tweaks-watch-extras` directly above the host; `tab` moves both into the third pane.
  The setting is hidden outside `tabs`.
- **One tab:** if only comments (or only recommendations) resolve, the host renders that
  pane and both rails stay hidden; it must not promise a second tab. A one-time debug log
  records the keys plus the comment/related/extras booleans. `#related` falls back to a
  `ytd-watch-next-secondary-results-renderer` when the wrapper is absent.
- **DOM ownership and restore:** comments, `#related`, chat and the playlist renderer are
  moved, not cloned. Each node's original parent and next sibling are recorded before the
  move. Restore moves every node back, removes **every** host/extras container (including a
  stale cached tree) and clears the runtime tab state. YouTube re-parenting on resize/data
  refresh is observed on the active tree's `#columns`; runs are idempotent.
- **Lazy loading inside a pane:** comments are the risky case because YouTube's
  `iron-scroll-threshold` commonly watches the window. When the active comments pane nears
  its end, the pass clicks the top-level continuation button (never a reply continuation)
  with a 500 ms throttle. Recommendations use the existing injected show-more button, so
  they need no extra trigger. This trigger is the deliberate fallback for the internal
  scroller; a page-level scroll remains the fallback if the live check disproves it.
- **Grid and item limit:** the recommendations pane uses YouTube's grid attributes
  (`is-grid-view-enabled`, `lockup-container-type="2"`) and the item limit continues to run.
  The tab view hides the native continuation inside the recommendations pane in both layout
  states and keeps the single injected, native-styled show-more button.

## Item limit & show more

Goal: show `itemCount` recommendation slots and let the user reveal more explicitly — the
recommendation list must not auto-load when the page is scrolled to its end.

Mechanism (verified live 2026-11-22):

- YouTube limits the visible slots via `displayed-items-count` on the recommendations
  `ytd-item-section-renderer` and stops auto-loading while the limit is active. Measured:
  `9` → 8 video items (a Shorts shelf consumes one slot), `12` → 11, `18` and above → all
  loaded items. Scrolling to the end with a limit set did **not** grow the list.
- `limit-results` is set on the renderer to mirror YouTube's limited state, but it does **not**
  produce YouTube's "Show more" button: the continuation type (spinner vs. button) comes from
  YouTube's data, not from attributes. Therefore the native continuation is hidden and the
  feature injects exactly one `.yt-tweaks-secondary-more` button after the item section. Its
  full-width, bordered, CTA-colored style mirrors YouTube's own continuation control, so the
  single visible button matches the native look. On coarse pointers the button keeps that
  look but grows to a 44 px finger height (`min-height`); `:active` provides press feedback.
- Native continuations are hidden by a tag/position-agnostic sweep, not just one selector:
    - CSS hides both continuation component generations (`ytd-`/`yt-`), `#continuations`
      containers under or after `#related`, and every marked node.
    - The DOM pass marks every continuation node under `#related`, everything after the item
      list (`#contents`), next to the section inside `#items`, in the renderer-level
      `#continuations`, siblings of the renderer, and siblings between `#related` and the
      comments element; a localized-label fallback catches unknown markup.
    - Comments controls are never marked, and a real video grid item is never hidden as a whole
      (only a stray show-more button inside it). The marker is re-applied on every DOM pass.
- Clicking the button raises `displayed-items-count` by one batch (`itemCount`). When every
  loaded slot is visible, the click triggers YouTube's hidden continuation button, which loads
  the next page without auto-scroll. The pass then polls for up to 3 s (250 ms interval) for the
  actual growth; if nothing new arrives, the button retires for that video.
- A marker (`data-yt-tweaks-item-limit`) plus a per-video revealed count keep the pass from
  lowering a count the user raised via the button. YouTube replacing the item section after a
  native page load no longer resets the visible count — the new section receives the revealed
  count. A resize re-applies the effective count (target when nothing was revealed, otherwise
  the revealed count). The revealed count and the exhausted flag reset on video change or on
  an item-limit setting change.
- The hidden native continuation nodes/containers carry
  `data-yt-tweaks-secondary-native-more`. In YouTube's own single-column state (below its
  breakpoint) the feature removes the markers and the injected button, leaving YouTube's
  native UI untouched.

The `itemCountMode: "dynamic"` setting scales the count with the viewport through the same
exported formula as the startpage grid: `round(itemCount × innerWidth / itemBaseWidth)`,
clamped to `1..itemCount` (windows wider than the reference keep the configured count). A
debounced `resize` listener applies it.

In `vertical`/`tabs`, `itemCount: 9` + `static` means the column shows 9 slots plus the
button instead of endless scrolling. There is no "off" value in the 1–10 range. `dynamic`
never applies the limit, so YouTube's native continuation stays in charge there.

| Setting                        | Meaning                                                                                       |
| ------------------------------ | --------------------------------------------------------------------------------------------- |
| `watchSecondary.layoutMode`    | `dynamic` (default), `vertical`, `horizontal`, `tabs`                                         |
| `watchSecondary.extrasMode`    | `above` (default) or `tab`; only meaningful in `tabs`                                         |
| `watchSecondary.width`         | Absolute width number for `horizontal` (`0` hides, no upper limit)                            |
| `watchSecondary.widthUnit`     | `px` (fixed), `rem` (root-font-relative), `vw` (viewport)                                     |
| `watchSecondary.itemCount`     | Visible recommendation slots before the show-more button (1–10, default 9; `vertical`/`tabs`) |
| `watchSecondary.itemCountMode` | `static` (default) keeps the count; `dynamic` scales it with the viewport                     |
| `watchSecondary.itemBaseWidth` | Reference width in px for `dynamic` (default 1920)                                            |
| `watchSecondary.enabled`       | Section gate; disabled leaves YouTube's native layout untouched                               |

Field visibility is complementary by design: the **width** fields render only in
`horizontal`; the **item-count** fields render only in `vertical` and `tabs`; the **extras**
field renders only in `tabs`. The reference width additionally requires
`itemCountMode === "dynamic"` (`allOf` rule). `dynamic` shows none of these controls because
it applies none of the overrides.

The width pair is emitted as `${width}${unit}` only in `horizontal`:

- `402px` → fixed 402 px.
- `40.2rem` → 402 px at YouTube's 10 px root, but scales with the root font.
- `20.9375vw` → 402 px at 1920 px viewport, but scales with the viewport.
- `0` → `#secondary { display: none }` and no width variable.

Switching the unit converts the number so the rendered width stays the same at that
moment. px↔rem uses the 10 px root factor; px↔vw uses `window.innerWidth`. Conversions
keep six decimals internally; the panel shows four, so a px → rem → vw → px round trip
does not accumulate display rounding drift, and a plain blur does not overwrite the precise
stored value. After a switch, the value is stored in the new unit and follows that unit's
semantics — a `vw` width becomes responsive.

The shipped default is `layoutMode: "dynamic"`, which is YouTube-native. The stored `402px`
is the default for `horizontal`, not a value `dynamic` applies: `402` is a historical native
default, not the current one — YouTube now sizes the sidebar to 27.5 % of the viewport with a
320 px floor (440 px at 1600 px). There is intentionally no "follow YouTube" width sentinel:
`0` is the hide value, so `horizontal` needs an explicit width and `dynamic` applies none.

## CSS Generation

```mermaid
flowchart LR
  Enabled["enabled"] --> Gate{"enabled?"}
  Gate -->|no| Native["no rules — YT-native"]
  Gate -->|yes|   Mode{"layoutMode"}
  Mode -->|dynamic| Dynamic["no column rules<br/>only explicit gutters"]
  Mode -->|vertical| Stack["#columns column<br/>#secondary hidden<br/>DOM pass: #related + #chat-container<br/>into #below before the comments<br/>playlist beside metadata + split markers<br/>+ item-limit rules"]
  Mode -->|tabs| Tabs["#columns column<br/>#secondary hidden<br/>tab-host + item-limit rules<br/>DOM pass: host + panes"]
  Mode -->|horizontal| Zero{"width == 0?"}
  Zero -->|yes| Hide["#secondary display: none"]
  Zero -->|no| Valid{"finite width >= 0?"}
  Valid -->|no| Native
  Valid -->|yes| Emit["sidebar variable<br/>+ #secondary width/min/max"]
  Emit --> Row["#columns row + #secondary block<br/>#primary min-width 0<br/>modern split-scroll reset (marker-scoped)"]
```

The two-column pinning rules are scoped with `:not([is-single-column])`. The stacking and
tab-host rules are not: they are either already true in that state or scoped to the injected
host classes. The width rules target `#secondary` and
`--ytd-watch-flexy-sidebar-width`, which exist in both states (`#secondary` stays in the
DOM, just hidden).

The variable keeps YouTube's own layout calculations aligned with the chosen width. The
explicit element rule guarantees the rendered width even if a native `#secondary` rule
would clamp the variable. The gutter rules build on the same native variables: the
`#columns` cap grows by `extraWidth`, and the native margin/padding sources shrink by half
of it (`max(0px, …)`). All rules use `!important` and are re-render-safe because they live
in the registry-managed stylesheet (`#yt-tweaks-css`), not in inline styles.

Live changes are handled by the registry's `liveApplyKeys`
(`watchSecondary.enabled`, `watchSecondary.layoutMode`, `watchSecondary.width`,
`watchSecondary.widthUnit`, `watchSecondary.itemCount`, `watchSecondary.itemCountMode`,
`watchSecondary.itemBaseWidth`, `watchSecondary.extrasMode`, `watchSecondary.enforce`,
`watchSecondary.extraWidth`, `watchSecondary.extraWidthUnit`): the registry calls the DOM
restore, regenerates the stylesheet and re-runs the passes after the debounced live-apply.
Disabling the section or the global kill-switch removes the rules and restores the moved
nodes, returning YouTube's native layout and width. The feature declares the `watch` and
`embed` page behaviors; `/embed/<id>` only consumes the CSS behavior (no DOM pass and no
restore), so navigating elsewhere drops the rules on the next CSS pass.

`dynamic` and `enabled: false` are reconciling: `watchSecondaryRun` calls
`restoreWatchSecondaryDom()` before returning, so switching back from `vertical`/`tabs`/
`horizontal` (or a live-apply while another page is active) undoes relocations, the tab host,
grid/item-limit markers and modern-layout overrides without a reload.

### Vertical DOM pass

```mermaid
flowchart LR
  Run["run(ctx)"] --> Mode{"layoutMode == vertical<br/>and enabled?"}
  Mode -->|no| Nothing["no-op"]
  Mode -->|yes| Single{"[is-single-column]?"}
  Single -->|yes| Clear["remove split markers<br/>(YouTube owns the composition)"]
  Single -->|no| Move["#related before ytd-comments<br/>#chat-container into #below"]
  Move --> Play["visible playlist beside metadata<br/>+ split markers"]
  Play --> Grid["YouTube grid attributes<br/>(is-grid-view-enabled, lockup-container-type=2)"]
  Grid --> Watch["MutationObserver on #columns<br/>(moved nodes + grid attributes)"]
  Watch -->|YouTube reverts| Move
  Restore["restore()"] --> Undo["moved nodes back to their<br/>recorded parent + sibling<br/>+ split markers removed"]
```

The pass records each node's original parent and next sibling and every overridden attribute
value, so the restore is exact and safe even if YouTube changed unrelated children in the
meantime (a stale sibling falls back to appending). Nodes restore in move order, not reverse:
the playlist is recorded after the chat node and shares its original next sibling
(`#related`), so forward order keeps the original sibling sequence. Runs are idempotent: a
second pass on an already-applied tree mutates nothing. While the page is in YouTube's
single-column state the restore deliberately leaves the nodes where YouTube put them —
moving them back into the then-hidden `#secondary` would hide the recommendations. The
single-column pass also clears stale split markers so a later resize cannot apply the grid
before the next pass.

### Horizontal DOM pass

```mermaid
flowchart LR
  Run["run(ctx)"] --> Mode{"layoutMode == horizontal<br/>and enabled?"}
  Mode -->|no| Nothing["no-op"]
  Mode -->|yes| Single{"[is-single-column]?"}
  Single -->|yes| Undo["revert modern-state changes<br/>native single column wins"]
  Single -->|no| Move["#related -> #secondary-inner<br/>when YouTube left it elsewhere"]
  Move --> Modern{"split-scroll/fixed-panel?"}
  Modern -->|no| Observe["MutationObserver on the watch renderer"]
  Modern -->|yes| Clear["marker + clear splitScroll/fixed* props<br/>remove reflected attrs<br/>unhide comments / close engagement panels<br/>hide spacer + side-rail width via CSS"]
  Clear --> Resize["debounced resize"]
  Resize --> Observe
  Restore["restore()"] --> UndoAll["properties/attributes/comments/panels/marker<br/>+ recorded node positions"]
```

The pass detects the modern layout through `#secondary-split-scroll-spacer` or any of the
reflected attributes/properties (`split-scroll`, `using-fixed-panel`, `fixed-default-panels`,
`show-fixed-side-menu`, `side-rail-dismissible-panels`, `fixed-panel-watch-next`,
`side-rail-with-border`, `splitScroll`, `fixedDefaultPanels`, `fixedPanelWatchNext`,
`sideRailDismissiblePanels`, `fixedSideMenu`). It sets the marker
`data-yt-tweaks-secondary="horizontal"` so only the destructive position/height resets apply.
The CSS hides the spacer, zeroes `--ytd-watch-flexy-fixed-side-menu-width`, removes the
`#columns::after` width, hides `.ytSideRailViewModelHost`, and resets `#secondary` /
`#secondary-inner` to normal flow. The restore requests one layout refresh through
`observer.requestLayoutRefresh()` (dirty mark + throttled pass) instead of dispatching a
synthetic `window.resize`, so unrelated resize listeners are not re-triggered (PER-6).
Every override is snapshotted for the restore; the
observer re-applies after YouTube re-renders, and a resize into the single-column state
reverts the changes instead of fighting YouTube's native composition. No global
`yt.config_.EXPERIMENT_FLAGS` are patched.

## Verified layout facts

Measured with Playwright/Firefox against a live `/watch` page (2026-11-22):

| Viewport | State                | `#columns`            | `#primary`               | `#secondary`      |
| -------- | -------------------- | --------------------- | ------------------------ | ----------------- |
| 1600     | `[is-two-columns_]`  | flex row, min 1221 px | width 1112, pad-right 16 | 440 (27.5 % vw)   |
| 1400     | `[is-two-columns_]`  | flex row, min 1221 px | width 967                | 385 (27.5 % vw)   |
| 1300     | `[is-two-columns_]`  | flex row, min 1008 px | width 894.5              | 357.5 (27.5 % vw) |
| 1100     | `[is-two-columns_]`  | flex row, min 1008 px | width 732                | 320 (floor)       |
| 1000     | `[is-two-columns_]`  | flex row, min 1008 px | width 640 (floor)        | 320 (floor)       |
| 900      | `[is-single-column]` | flex row, min 0       | width 868                | `display: none`   |

- Modern split-scroll state (user-session measurement, 2026-11-22): at **1312 px** the renderer
  had `is-two-columns_`, `#columns` was `display: flex; flex-direction: row` (1312 px),
  `#primary` 903 px, `#secondary` 385 px, `#related` inside `#secondary-inner` (361 × 2793),
  and `#secondary-split-scroll-spacer` was present. No side-rail host was in the DOM.
- Narrow state (same session): at **~910 px** the renderer was already single-column;
  `#secondary` measured 0 × 0, `#related` sat 862 px wide in `#primary` at `y=259`, and the
  comments started at `y=1742`. The horizontal pass deliberately leaves that composition alone.
- The split-scroll spacer is the only reliable signal when YouTube does not reflect its
  internal `splitScroll`/`fixed*` properties as attributes; the feature therefore checks the
  spacer first and treats the properties/attributes as additional signals.

- `#primary` keeps `flex: 1 1 1e-9px`; the 16 px gap is its `padding-right`
  (`#secondary` also carries a 16 px `padding-right`).
- `#player-container` fills `#primary`'s content width (1112 px at 1600) and derives its
  height from the 16:9 aspect ratio — the player follows the column width without a
  re-measure, so stacking needs no JS.
- Only the `flexy` state has `#primary #player-container`; the single-column state moves
  the player into the full-bleed container.
- The error state (`yt-playability-error-supported-renderers#error-screen`) does not change
  the column structure.
- The live CSS rules (measured 2026-11-22) define the content cap as:

    ```css
    ytd-watch-flexy #columns {
        max-width: calc(
            var(--ytd-watch-flexy-max-player-width-wide-screen) + var(--ytd-watch-flexy-sidebar-width) +
                var(--ytd-watch-flexy-horizontal-page-margin) * 3
        );
        margin: 0 auto;
    }
    ```

    = **1754px**, and the horizontal page margin as **24px**
    (`--ytd-watch-flexy-horizontal-page-margin`, `--ytd-watch-grid-horizontal-page-margins`).
    The live table above was captured on a build whose `#primary` measured 16px `padding-right`;
    the feature reads the variables, so it follows whichever value YouTube ships.

- The large side areas above 1754px are centering slack, not padding. Below 1754px the
  content fills the viewport and only the 24px base gutter remains.
- Theater mode: the player moves into `#full-bleed-container` (`width: 100%`), outside
  `#columns`; the content below keeps the 1754px cap + 24px gutter. The feature never
  targets the full-bleed container.
- `/embed/<id>`: the server HTML sets a 100% body with zero margin/padding (`body` is
  `position: absolute`; `#player` is 100% × 100%). `box-sizing: border-box` plus
  `padding-inline` on `body` shrinks the player symmetrically.

## Scope Boundaries

```mermaid
flowchart TB
  subgraph Supported["Supported"]
    A1[Dynamic is YouTube-native; vertical/horizontal pin a native state]
    A2[Vertical reproduces YouTube's own single-column composition]
    A3[Absolute width in px, rem or vw in horizontal]
    A4[0 hides the secondary column in horizontal]
    A5[Any finite width above 0 - no upper limit]
    A6[Unit cycle with value conversion]
    A7[Width field hidden in dynamic, vertical and tabs]
    A8[Live apply without reload]
    A9[Kill-switch restore]
    A10[Watch page + /embed/ body inset]
    A11[Item limit in vertical/tabs via YouTube's displayed-items-count - stops auto-load]
    A12[One injected show-more button in YouTube's native continuation style - reveals the next batch and loads more on demand]
    A13[Optional reference-width scaling of the item count - static or dynamic]
    A14[Item-count fields hidden in dynamic and horizontal]
    A15[Tab view in both layout states - comments, recommendations, optional extras]
    A16[Extras above the host or bundled in one extras tab]
    A17[Edge rails, arrow keys and a reduced-motion-safe slide]
    A18[Internal pane scrolling with a comments continuation nudge]
    A19[Enforced side gutters above and below the native 1754px cap]
    A20[Extra width in px, rem or vw - added to the native cap, gutter shrinks symmetrically]
    A21[Theater player stays full-bleed - only the content below it changes]
    A22[Embedded player body inset with the same gutter formula]
    A23[ytd-watch-grid support with the same cap/gutter formulas - best effort]
    A24[Horizontal clears YouTube's split-scroll/fixed-panel state and returns #related to #secondary-inner]
    A25[Horizontal restores every property, attribute, comment flag, panel visibility and node position]
    A26[Vertical keeps a visible playlist beside the metadata block with the native sidebar width]
  end

  subgraph NotSupported["Deliberately not supported"]
    B1[Two columns below YouTube's own breakpoint - the nodes are moved away]
    B2[Reordering other blocks - only the recommendation, comment, chat and playlist nodes move]
    B3[A forced flexy attribute - that state belongs to YouTube's JS]
    B4[Negative widths or negative extra widths - invalid, no CSS]
    B5[A native/auto width sentinel - 0 is hide, not follow YouTube]
    B6[Other CSS units - em, %, ch]
    B7[Per-video or per-viewport settings - one setting for the watch page]
    B8[Guide-sidebar width - owned by guide-styling]
    B9[Chat or playlist panel width - separate YouTube surfaces]
    B10[Padding the theater player itself - it is full-bleed and outside #columns]
    B11[An exact "N video items" cap - YouTube counts slots, so a Shorts shelf consumes one]
    B12[YouTube's own show-more button - the continuation type is data-driven, so the feature renders its own single control in the native look]
    B13[A visible tab bar, tab names, dots or a status indicator]
    B14[Wrap-around between tabs - the rails disappear at both ends]
    B15[Swipe or drag gestures - only click/keys]
    B16[Persisting the active tab in settings or the URL]
    B17[Individually named chat and playlist tabs - they share one extras tab]
    B18[Different gutter values per layout mode - one setting for all modes]
    B19[ytd-watch-grid split/binary states beyond the base cap + gutter rules]
    B20[Playlist layouts other than the vertical description/playlist split - horizontal and tabs keep their own playlist handling]
    B21[Global yt.config_.EXPERIMENT_FLAGS patching - per-element state + observer only]
  end
```

Very wide values can squeeze or break the primary column, and `vw` values change with the
viewport; both are explicit user choices in `horizontal`. Hiding the column sets only
`#secondary` to `display: none`; the primary column is not resized by this feature, and the
`0` width is persisted like any other value. The hide applies in the two-column state only;
below YouTube's breakpoint `horizontal` leaves the native single-column layout alone.

`dynamic` deliberately applies no column rules: it is the "YouTube standard" mode. The
stored width and item count survive for the modes that use them (`horizontal` and
`vertical`/`tabs`), but switching to `dynamic` neither hides nor shrinks the column and does
not replace YouTube's recommendation continuation. Only the explicit gutter settings
(`enforce`/`extraWidth`) still apply.

`extraWidth` is deliberately an addition to the native cap, not a replacement: YouTube can
change its 1280px player width, 402px sidebar, or 24px page margin, and the feature follows
the variables. An `extraWidth` larger than twice the native gutter clamps the gutter at 0;
that is the intended "use the full width" state, not an error.

`vertical` at a wide window intentionally shows the native single-column composition:
player and metadata full width, comments next, then the recommendation list full width,
with no extra `max-width` invented by the feature.

`horizontal` deliberately does not patch YouTube's global experiment flags. It neutralizes
the visible per-element state and re-applies through the same observer as the other DOM
passes; this keeps the change scoped to the active watch page and reversible on mode change
or section disable. It also does not force two columns below YouTube's breakpoint — the
native single-column composition wins there and the pass reverts its modern-state changes.

`tabs` deliberately does not use a tab bar. The trade-off is discoverability: with two tabs
the rail is the only affordance; with an extras tab it can take two next-clicks to reach it.
The hidden live region and the rail labels are the accessible equivalent, not a visual
indicator. The internal pane scroller is also deliberate; it keeps both panes at the same
height, while the comments continuation nudge compensates for YouTube's window-based lazy
loading. If that nudge proves unreliable in the live check, the documented fallback is a
page-level scroll instead of an internal one.

## Fixture

The arrangement rules depend on the real column structure, so a captured fixture pins it.
The scene `watch-flexy` in `src/lib/dev/fixtures/scenes.json` captures `ytd-watch-flexy`
plus the computed styles of `#columns`, `#primary`, `#secondary`, `#secondary-inner`,
`#player-container`, `#below` and `ytd-comments` (`stylesOnly` targets; see
[testing.md](testing.md)), with a `narrow` variant. Both are manual captures — the batch
cannot navigate to a specific video.

Status: the narrow state (900 px) is captured and pinned by
`watch-secondary.fixture.test.ts` (it proves the node relocation and builds the tab host in
the native single-column state). The wide state has no
fixture yet: at 1600 px the player subtree inside `#primary` does not survive the
`outerHTML` → HTML-parser round trip (the parsed nesting differs from the live tree),
which breaks the fixture harness. The live structure is verified by the table above
instead. Open tooling item: exclude the player subtree (or script/style subtrees) from the
capture before serializing.

The modern split-scroll state is pinned by a synthetic `MODERN_TWO_COLUMN_HTML` fixture in
`watch-secondary.dom.test.ts` (spacer, reflected attributes, custom properties, hidden
comments, expanded engagement panels). The live capture above remains the source for the
classic wide/narrow structure; a captured modern fixture can replace the synthetic one once
the capture scene includes the spacer and the new attributes.

## References

- Feature: `src/lib/core/features/watch-secondary.ts`
- Settings: `src/lib/core/settings.ts`
- Page detection: `src/lib/core/page.ts`
- GUI catalog: `src/lib/gui/model/catalog.ts`
- GUI navigation: `src/lib/gui/navigation/categories.ts`
- Controls: `src/lib/gui/components/Segmented.svelte`, `src/lib/gui/components/Stepper.svelte`
- Unit conversion: `src/lib/gui/model/stepper-units.ts`
- Fixture scene: `src/lib/dev/fixtures/scenes.json` (`watch-flexy`, `watch-flexy--narrow`,
  `watch-flexy-playlist`)
- Capture tooling: `src/lib/dev/capture.ts`
- Tests: `src/lib/core/__tests__/watch-secondary.test.ts`,
  `src/lib/core/__tests__/watch-secondary.dom.test.ts`,
  `src/lib/core/__tests__/watch-secondary.fixture.test.ts`,
  `src/lib/core/__tests__/page.test.ts`,
  `src/lib/gui/model/__tests__/stepper-units.test.ts`,
  `e2e/tests/watch-secondary.spec.ts`,
  `e2e/tests/watch-secondary-tab-view.spec.ts`,
  `e2e/tests/watch-secondary-playlist-split.spec.ts`
- Design rules: [design-contracts.md](design-contracts.md)
- Related docs: [watch-page.md](watch-page.md), [field-model.md](field-model.md),
  [stepper.md](stepper.md), [testing.md](testing.md)

Verified: 2026-12-10 — touch hardening: the injected show-more button gets a 44 px coarse
height plus `:active`, and the tab-view rails widen to `clamp(44px, 5vw, 64px)` with
`touch-action: manipulation`. Earlier: 2026-12-07 — vertical playlist split: `applyPlaylistSplit()` moves a visible
`ytd-playlist-panel-renderer` beside the metadata block (`#below` or the `#primary-inner`
fallback), marks container/metadata/playlist with
`data-yt-tweaks-secondary-split`, `data-yt-tweaks-secondary-split-meta` and
`data-yt-tweaks-secondary-split-playlist`, and emits marker-scoped grid rules using
`--ytd-watch-flexy-sidebar-width`; hidden/empty renderers are ignored, stale markers are
cleared in the single-column state, and the restore removes all markers together with the
recorded node moves (forward restore order keeps chat → playlist → related). Pinned by
`watch-secondary.dom.test.ts`, `watch-secondary.test.ts`, the new
`watch-flexy-playlist` fixture test and `watch-secondary-playlist-split.spec.ts`. Earlier:
2026-12-07 — the restore requests `observer.requestLayoutRefresh()` instead of a
synthetic `window.resize` (PER-6), the resize listener is detached on restore (KON-3), and the
layout observer scans records without per-record array allocations (PER-5). Still valid as of
2026-11-29 — S3: `createTabRail()` builds the chevron with `createSvgIcon()` from
`src/lib/core/icons-dom.ts` (`createElementNS`, no `innerHTML`), preserving viewBox, size and
stroke attributes; the gate test `src/lib/core/__tests__/no-innerhtml.test.ts` guards
production sources. Earlier: 2026-11-29 — S1 restore contract: the `dynamic`/disabled path of
`watchSecondaryRun` calls `restoreWatchSecondaryDom()` before returning, so a mode switch or a
cross-page live-apply undoes previously applied DOM state without a reload. Earlier: 2026-11-22 — against `src/lib/core/features/watch-secondary.ts` (`dynamic` as
YouTube-native: no column rules, no item-limit DOM pass, no width override, only the explicit
gutter rules; `horizontal` as CSS row pinning plus a DOM pass that clears
YouTube's split-scroll/fixed-panel state (`#secondary-split-scroll-spacer`, reflected
attributes, `splitScroll`/`fixed*` properties, hidden comments, engagement panels), returns
`#related` to `#secondary-inner`, hides the side-rail width via marker-scoped CSS, dispatches
a debounced resize and restores every snapshot on mode change/disable; below the breakpoint
the pass reverts its changes and leaves YouTube's single-column composition alone; `vertical`
as CSS stacking plus a DOM pass that moves `#related` before `ytd-comments`, moves
`#chat-container` into `#below`, and sets YouTube's grid attributes (`is-grid-view-enabled`,
`lockup-container-type=2`), observed via MutationObserver and restored exactly; `tabs` as
CSS stacking plus an injected `.yt-tweaks-watch-tabs` host with comments / recommendations /
optional extras panes, metadata-anchored reference-safe insertion, active-`ytd-watch-flexy`
scoping with stale-host removal, hardened visible rails plus a host edge-strip click fallback,
runtime tab state, `inert` inactive panes, a hidden live region, a one-tab debug log, a
comments continuation nudge, and exact node restore; the width applies only in `horizontal`
(ignored in `dynamic`, `vertical` and `tabs`) and `0` hides only there; the item limit exists
only in `vertical`/`tabs` via
`displayed-items-count` + `limit-results`, one `.yt-tweaks-secondary-more` button in
YouTube's native continuation style, tag/position-agnostic hiding of native continuations
(`ytd-`/`yt-` tags, `#continuations`, post-`#contents`/`#items`/renderer/`#related` positions,
localized-label fallback, comments excluded), per-video revealed-count persistence across
item-section re-renders, growth polling after a native load, `resolveDynamicColumns` resize
sync), `src/lib/core/settings.ts`
(`WATCH_SECONDARY_LAYOUT_MODES`, `WATCH_SECONDARY_EXTRAS_MODES`,
`WATCH_SECONDARY_ITEM_*`, `WatchSecondarySettings.layoutMode|extrasMode|itemCount|`
`itemCountMode|itemBaseWidth`, defaults, sanitization + validation),
`src/lib/gui/model/catalog.ts` (four-option segmented mode field, width hidden except in
`horizontal`, item-count fields gated on `oneOf: vertical|tabs`, extras field only in `tabs`,
reference width via the `allOf` rule), `src/lib/gui/model/catalog-utils.ts` (`allOf`
AND-composition),
`src/lib/gui/i18n-translations.ts` (de/en keys), `src/lib/dev/capture.ts` +
`src/lib/dev/fixtures/` (`stylesOnly` targets, extended computed-style props), live `/watch`
measurements @ 1600/1400/1300/1200/1100/1000/900 px, and the built userscript driven live
(vertical order player → description → recommendations → comments, grid view, width field
hidden, resize-stable, restore on `dynamic`; item limit 9 → 8 visible slots, no auto-load
after scrolling to the end, show-more reveals 8 → 19 items in `vertical`);
tab-view unit/fixture/e2e suites at the working tree (`watch-secondary.dom.test.ts` host,
rails, extras, single-column, shared metadata/media box, metadata outside `#below`,
multi-tree active selection, one-tab state, edge-strip fallback, video reset and restore;
`watch-secondary.fixture.test.ts` builds the host from the captured narrow state;
`watch-secondary-tab-view.spec.ts` geometry, rail hit-testing under hostile button CSS and
the host edge-strip fallback; `watch-secondary.spec.ts` panel visibility and persistence);
2026-11-17 — width model (absolute width, px/rem/vw, `0` hides, no upper clamp,
storage-unit cycle); 2026-11-18 — ADR consolidation; 2026-11-22 — watch page-gutter model:
`watchSecondary.enforce` + `extraWidth`/`extraWidthUnit`, `#columns` cap
(`1280px + 402px + 24px * 3` = 1754px, `margin: 0 auto`, read from YouTube's variables),
native 24px gutter sources (`#primary` margin-left / `#secondary` padding-right on flexy;
margins on `ytd-watch-grid`), `G = max(0px, calc(native gutter - extraWidth / 2))`, theater
player untouched (`#full-bleed-container` outside `#columns`), `/embed/<id>` body inset
(`box-sizing: border-box` + `padding-inline`, 24px base), `"embed"` `PageType` in
`src/lib/core/page.ts`, and validation/tests for the new fields; 2026-11-22 — horizontal
modern-layout reset: `watch-secondary.test.ts` CSS rules, `watch-secondary.dom.test.ts`
state clear/restore/relocation/idempotency/single-column, and the observed 1312 px split-scroll
DOM (spacer + `#secondary` 385 px) / ~910 px single-column state; 2026-11-22 — `dynamic`
redefined as YouTube-native: no width rules, no item-limit DOM pass, width field only in
`horizontal`, item-count fields only in `vertical`/`tabs`, item-limit DOM tests moved to
`vertical`, and the panel e2e selects `horizontal`/`vertical` before asserting the width or
count controls.
