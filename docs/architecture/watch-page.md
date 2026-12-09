# Architecture: Watch-Page Feature

> Watch-page (`/watch`) layout tweaks for `ytd-watch-metadata`: action-bar left/right
> alignment and gap (CSS), hide like-dislike/download/thanks buttons (CSS), hide share/save buttons
> (locale-aware JS DOM pass), description click-to-fold (JS DOM pass), collapsed-description
> line count (CSS), the chat-replay teaser replaced by a native-toggle action button
> (JS DOM pass + CSS marker), and the expanded cinema-mode player height (CSS).
> The Join button moved to the ads-hide membership group. Watch-page only — `ytd-watch-metadata`
> exists solely on `/watch`. Diagrams depict relationships, structure, and boundaries — no
> implementation details.

## Component Structure

```mermaid
flowchart TB
  subgraph GUI["gui/"]
    Tab["WatchPageTab.svelte"]
    Nav["categories.ts (+watch-page)"]
    I18n["i18n.svelte.ts (+keys)"]
  end

  subgraph Store["stores/"]
    S["settings store"]
  end

  subgraph Core["core/ (framework-free)"]
    WP["watch-page.ts feature"]
    WP -->|css: actionsAlign / actionsGap / hideLikeDislike / download / thanks / descLines / teaser marker| YTStyle["&lt;style&gt; (registry-driven)"]
    WP -->|run: share/save JS-pass + descriptionClickFold + chatReplayButton| DOM["ytd-watch-metadata DOM"]
    WP -->|restore| DOM
  end

  Tab -->|setByPath| S
  S -->|settings via ctx| WP
  Nav --> Tab
  I18n --> Tab
```

## CSS vs JS DOM-Pass Split

```mermaid
flowchart LR
  subgraph CSS["Pure CSS (re-render-safe, !important)"]
    C1["hide like/dislike → segmented-like-dislike-button-view-model"]
    C2["hide download button → ytd-download-button-renderer"]
    C3["hide Super Thanks → :has(button[aria-label='Thanks'])"]
    C4["description lines → #snippet max-height"]
    C5["descriptionClickFold hover → #description background themed-color"]
    C6["chat replay teaser → #teaser-carousel marker display:none"]
    C7["action-bar alignment/gap → #top-row justify/flex + actionsGap"]
    C8["cinema expanded → theater box height + inner video 100%"]
  end

  subgraph JS["JS DOM-Pass (locale-aware, observer-backstopped)"]
    J1["hide share button → aria-label match + marker attr"]
    J2["hide save button → aria-label match + marker attr"]
    J3["descriptionClickFold → document-delegated capture click-listener + synthetic pointer gesture"]
    J4["chat replay teaser → icon action button + native onShowHideChat toggle"]
  end

  C1 --> YTDOM["ytd-watch-metadata"]
  J1 --> YTDOM
  J4 --> YTDOM
  C8 --> PlayerBox["theater player (#full-bleed-container)"]
```

**Why split**: Share/Save buttons have no stable non-localized class — `aria-label`
is the only reliable anchor and it is locale-dependent. A JS pass sets a marker
attribute (`data-yt-tweaks-watch-hidden`) on the matching `yt-button-view-model`;
a CSS attribute-selector rule hides it. The marker (not inline style) is re-render-safe —
see [ADR 0001](../adr/0001-marker-attribute-over-inline-style.md). Download is a
language-independent custom element (`ytd-download-button-renderer`) → pure CSS suffices.
Super Thanks is also language-independent — its `aria-label` stays `"Thanks"` even in the
German UI (verified live 2026-11-13) → pure CSS `:has()` on the label, no locale map needed.
Member/Like/Dislike target stable custom-element/ID selectors → pure CSS.

## Locale-Aware Button Matching

```mermaid
flowchart LR
  Locale["ctx.locale (de/en/...)"]
  Locale -->|"resolveLabels (fallback: en)"| Labels["ACTION_LABELS[locale]"]
  Labels --> Share["share: [Teilen] / [Share]"]
  Labels --> Save["save: [Zu Playlist hinzufügen, Speichern] / [Save to playlist, Save]"]

  Share --> Scan1["scan #top-level-buttons-computed > yt-button-view-model"]
  Save --> Scan2["scan #flexible-item-buttons > yt-button-view-model"]

  Scan1 --> Match1{"button[aria-label] in share set?"}
  Match1 -->|yes| Hide1["set data-yt-tweaks-watch-hidden (CSS hides)"]
  Scan2 --> Match2{"button[aria-label] in save set?"}
  Match2 -->|yes| Hide2["set data-yt-tweaks-watch-hidden (CSS hides)"]
```

## Action Bar Alignment and Gap

```mermaid
flowchart LR
  S["watchPage.actionsAlign"]
  G["watchPage.actionsGap<br/>0–48px, default 16px"]
  S -->|right, default| Native["no CSS<br/>YouTube-native right-aligned #top-row"]
  S -->|left| Rules["#top-row start-packed + actionsGap<br/>#owner stops growing<br/>#actions keeps its width"]
  G -->|left only| Rules
  Rules --> Layout["owner/channel block + actions<br/>packed left with the chosen distance"]
```

**Right is inert**: "right" is YouTube's native layout, so the feature emits no rule and future
YouTube spacing changes carry through. "left" overrides only the flex distribution of
`#top-row`: the row starts left, the owner block no longer grows and pushes the actions out,
and the action group keeps its intrinsic width. The native owner right margin and actions left
margin are cleared, so `watchPage.actionsGap` (0–48px, default 16px) is the actual distance
between the two groups; `0px` lets them touch for the single-bar look. The settings sanitizer
clamps the stored value before emission. The gap field is hidden in right mode. The rules
target the stable `#top-row`/`#owner`/`#actions` IDs and also cover
the ad-state menu (`#menu-during-ads` lives inside `#actions-inner`). Pure CSS, no DOM marker —
re-render-safe.

## Description Click-Fold

```mermaid
  flowchart TB
  HoverCollapsed[":hover on #description (collapsed)"] --> StrokeYT["YT native: #description background → --yt-saturated-raised-background"]
  HoverExpanded[":hover on #description (expanded)"] --> StrokeCSS["CSS: #description background → --yt-saturated-raised-background (mirrors YT rule)"]
  Click["click on document (capture, delegated)"]
  Click --> Exclude{"target.closest('a, button, tp-yt-paper-button, [role=button]')?"}
  Exclude -->|yes| Ignore["return (links/buttons excluded)"]
  Exclude -->|no| InDesc{"target.closest('ytd-watch-metadata #description')?"}
  InDesc -->|no| Ignore2["return (not a description box)"]
  InDesc -->|yes| Selected{"window.getSelection().isCollapsed?"}
  Selected -->|non-collapsed| Ignore3["return (click finalizes a text selection)"]
  Selected -->|collapsed| Multi{"MouseEvent.detail >= 2?"}
  Multi -->|yes| Ignore4["return (double/triple click = word/paragraph select)"]
  Multi -->|no| State{"#description-inline-expander[is-expanded]?"}
  State -->|present → expanded| Collapse["tap #collapse (pointerdown→pointerup→click)"]
  State -->|absent → collapsed| Expand["tap #expand (pointerdown→pointerup→click)"]
```

**Why synthetic pointer gesture**: `tp-yt-paper-button` uses Polymer's `on-tap`
gesture recognizer, which tracks `pointerdown`/`pointerup` — a bare `.click()` is
ignored. Dispatching all three events in sequence makes Polymer fire the toggle.

**Why document delegation**: A per-`#description` listener keyed off a marker
attribute was lost every time Polymer re-rendered `#description` (the marker and the
listener vanished together), leaving clicks dead in the expanded state until the
observer re-ran — an unreliable timing window. See
[ADR 0002](../adr/0002-document-delegation-over-element-listeners.md) for the full rationale.

**Hover highlight**: YT native only highlights the box when collapsed
(`ytd-watch-metadata[description-collapsed] #description:hover` sets the background to
`--yt-saturated-raised-background` — the per-video ambient/theme color, e.g. green or
red sampled from the thumbnail). The expanded box has no such rule, so we mirror it with
a `:not([description-collapsed]) #description:hover` variant reusing the same custom
property. The previous `yt-interaction .stroke/.fill opacity:1` approach showed the white
interaction overlay at full opacity and hid all text — replaced 2026-08-27.

**State detection**: uses `#description-inline-expander[is-expanded]` (present iff
expanded), confirmed reliable in the watch-page DOM — more robust than
`ytd-watch-metadata[description-collapsed]`.

**Text-selection guards** (2026-09-12, drag-select copy bug): a click that finalizes
a text selection also fired the toggle, so description text could never be
marked/copied. Two guards abort the toggle: (1) a non-collapsed
`window.getSelection()` — a drag-select still fires a click after mouseup;
(2) `MouseEvent.detail >= 2` — double/triple clicks select word/paragraph.
Selection state was chosen over tracking pointerdown position because it needs
no extra listeners and matches user intent (select-to-copy) directly.

**Idempotency**: a live `descFoldListener` ref makes re-install a no-op (observer re-runs).
**Restore**: removes the single `document` listener + clears the ref. The run pass is
reconciling too: when the feature or the click-fold toggle is off, `watchPageRun` calls
`removeDescriptionClickFold()`; the enabled path stays idempotent via the live listener ref.

## Chat Replay Teaser Toggle

```mermaid
flowchart LR
  Teaser["#teaser-carousel<br/>(chat-bubble path)"] -->|JS pass marks| Marker["data-yt-tweaks-chat-teaser"]
  Marker -->|CSS rule| Hidden["teaser panel display:none"]
  Action["#top-level-buttons-computed"] -->|insert directly after| Like["segmented-like-dislike-button-view-model"]
  Like --> Button["injected icon button<br/>(native Share-button shape)"]
  Button -->|click| Native["ytd-live-chat-frame#chat<br/>onShowHideChat()"]
  Native -->|yt-chat-collapsed-changed| Sync["aria-pressed + aria-label"]
```

**Why native ownership**: the button never stores or flips its own open state. It calls
`onShowHideChat()` — the exact method behind YouTube's native show/hide control — and
mirrors the frame's computed `collapsed` property into `aria-pressed` and the localized
label. A `yt-chat-collapsed-changed` listener keeps the button in sync when the user
toggles the chat through YouTube's own control.

**Replay detection**: `ytd-live-chat-frame#chat.data.liveChatRenderer.isReplay` is
YouTube's own replay signal; the teaser's chat-bubble SVG path is the language-independent
fallback while Polymer stamps the frame data. A
`conversationBarRenderer.availabilityMessage` always wins — an unavailable replay never
replaces the teaser.

**Icon construction**: the button's icon wrapper and ripple are DOM-built (Trusted-Types-safe)
with `createElement`/`createElementNS` through `src/lib/core/icons-dom.ts` — no `innerHTML`
string. The node tree, classes, inline styles, SVG attributes and the chat-bubble path match
the former native markup exactly.

**Lazy frame fallback**: while the chat frame is not stamped yet, the first button click
delegates to YouTube's own teaser command; the observer pass binds the button to the
frame's `onShowHideChat()` afterwards.

**Ordering guarantee**: the teaser is hidden only after the replacement button exists in
the current action bar. The marker lives on the whole `#teaser-carousel` (the setting
replaces the complete panel); the button is kept directly behind like/dislike, with the
first action slot as fallback.

**Active tree**: the pass resolves the rendered, non-hidden `ytd-watch-metadata` (then its
`ytd-watch-flexy`/`ytd-watch-grid` root) before reading the chat frame, teaser or action
bar — the global id match can otherwise bind the button and listener to a cached watch
page after SPA navigation.

**Restore**: removes the button, the teaser marker, and the collapse-state listener.

## Cinema Expanded Player Height

```mermaid
flowchart LR
  S["watchPage.cinemaExpanded"]
  Flag["ytTweaksCinemaLastActive (GM key)"]
  S -->|true| Flag
  Flag -->|last load was cinema| Pre["set native theater property early"]
  Flag -->|not cinema| Wait["wait for YouTube theater restore"]
  Pre --> Gate{"theater and not fullscreen?"}
  Wait --> Gate
  Gate -->|yes| Rule["#full-bleed-container height = 100vh - masthead<br/>+ inner video box/video = 100%, object-fit:contain"]
  Gate -->|no| Native["YouTube-native layout"]
  Rule --> Box["player fills the area below the masthead; content scrolls below"]
```

**Scope**: only while the page is in YouTube's theater/cinema mode. The rules are scoped with
`:is(ytd-watch-flexy, ytd-watch-grid)[theater]:not([fullscreen])`, so the default layout and real
fullscreen (`F`) stay untouched. Outside theater the stored boolean is inert. Width is left at
the native full-bleed `100%` — forcing `100vw` could add a horizontal scrollbar when the vertical
scrollbar is present. Growing the outer `#full-bleed-container` alone leaves the `<video>` small:
YouTube's player JS sizes the inner `.html5-video-container` and `video.html5-main-video` to the
old 16:9 pixel area. The feature therefore also forces both to `width/height: 100%` (`left/top: 0`,
`transform: none`) with `object-fit: contain`, so the video re-fits the taller box; side bars are
expected when the box is wider than 16:9.

**Pre-apply (no late jump)**: YouTube restores theater mode ~0.5–1 s after load, so the CSS alone
pops in late. `syncCinemaState` (the watch DOM pass) remembers the last cinema state in the GM key
`ytTweaksCinemaLastActive` and, when it was cinema, sets the native `theater` property on the
watch root as soon as it exists — idempotent (no toggle race), so the full-bleed layout and the
height rule apply on first paint instead of after YouTube's delayed restore. The flag is set when
theater is observed ON and cleared only on an observed ON→OFF (the user left cinema); the initial
OFF phase before YouTube restores theater does not clear it. If the property is not writable on a
layout variant, the assignment is a harmless no-op and YouTube's own restore still applies.

**Why CSS + a tiny DOM pass**: the height rules are static CSS (re-render-safe, removed with the
setting). The only JS is the per-run pre-apply + flag bookkeeping in the existing watch DOM pass —
no separate observer, no inline styles, no own show/hide state. Verified live (2026-12-09) that the
inner-box override re-fits the video and keeps the controls usable.

## Scope Boundaries

```mermaid
flowchart TB
  subgraph Supported["Supported (watch-page)"]
    A10["Action-bar left/right alignment and gap - CSS"]
    A2["Hide like/dislike - CSS"]
    A3["Hide share - JS pass, locale aria-label map"]
    A4["Hide save - JS pass, locale aria-label map"]
    A5["Hide download - CSS"]
    A8["Hide Super Thanks - CSS :has() on aria-label 'Thanks' (not localized)"]
    A6["Description click-toggle - DOM pass"]
    A7["Description line count - CSS max-height"]
    A9["Chat-replay teaser → icon action button - native onShowHideChat toggle"]
    A11["Cinema expanded - theater player height = 100vh - masthead - CSS"]
  end

  subgraph NotSupported["Deliberately not supported"]
    B1[Move action buttons into submenu - Polymer-fragile]
    B2[Like/dislike separated - segmented wrapper falls apart]
    B3[Animated hover-grow description - over-engineering]
    B4[Hide merch shelf - belongs to ads-promotions]
    B5[Hide Thanks in comments/overflow - not the watch action button]
    B6[Force theater/cinema mode on or off - user control]
  end
```

## References

- Feature: `src/lib/core/features/watch-page.ts`
- Settings: `src/lib/core/settings.ts` (`WatchPageSettings.actionsAlign`, default `"right"`;
  `actionsGap`, default `16`; `chatReplayButton`, default `false`; `cinemaExpanded`, default
  `false`)
- GUI: `src/lib/gui/model/catalog.ts`
- Tests: `src/lib/core/__tests__/watch-page.test.ts` (action-bar alignment and gap, replay
  toggle, teaser-only lazy frame, restore)
- Decisions: [ADR 0001](../adr/0001-marker-attribute-over-inline-style.md), [ADR 0002](../adr/0002-document-delegation-over-element-listeners.md)
- Design rules: [design-contracts.md](design-contracts.md)

Verified: 2026-12-07 — comment corrected: the action-label fallback is `en`, not `de` (code
unchanged). Still valid as of 2026-12-01 — `watchPage.actionsAlign` (`"left" | "right"`, default `"right"`) and
`watchPage.actionsGap` (0–48px, default `16`, left-only) emit three pure-CSS rules for `left`
(`#top-row` flex-start + `actionsGap` column-gap, `#owner` `flex: 0 1 auto` + `margin-right: 0`,
`#actions` `flex: 0 0 auto` + `margin-left: 0`) and no rule for `right`; both keys are listed in
`liveApplyKeys`; the gap is clamped in `sanitizeUnitFields` and covered by the alignment,
gap-clamping and settings-sanitize tests. Locale fallback: `resolveLabels` and
`resolveChatLabels` use `en` for unknown languages, matching the GUI's `detectGuiLocale()`
fallback (only a `de` base language selects German). Earlier:
2026-11-29 — S3: the chat-replay icon content is DOM-built in
`createChatButtonContent()`/`createChatTouchFeedback()` via `src/lib/core/icons-dom.ts`
(`createElementNS`, no `innerHTML`), with identical classes, inline styles and SVG path; the
gate test `src/lib/core/__tests__/no-innerhtml.test.ts` guards production sources. Earlier:
2026-11-29 — S1 restore contract: `removeDescriptionClickFold()` is shared by
`restoreWatchPage()` and the reconciling off path of `watchPageRun` (feature/toggle off detaches
the document listener without a reload). Earlier: 2026-11-28 — against `src/lib/core/features/watch-page.ts` (ACTION_LABELS de/en, resolveLabels en fallback, `data-yt-tweaks-watch-hidden` marker, description click-fold guards, `thanksButton` pure-CSS `:has(button[aria-label="Thanks"])` rule — live de-DE DOM 2026-11-13 showed the label is not localized; `chatReplayButton` marker `data-yt-tweaks-chat-teaser`, native `ytd-live-chat-frame#chat.onShowHideChat()`, `yt-chat-collapsed-changed` sync), `src/lib/core/settings.ts` (`WatchPageSettings.thanksButton`, `chatReplayButton` default false), `src/lib/gui/model/catalog.ts` (8 controls), `src/lib/gui/i18n-translations.ts` (`field.thanksButton`, `field.chatReplayButton`, `fielddesc.watchPage.chatReplayButton` de/en) @ working tree (2026-11-28: chat-replay teaser → action button added; 2026-11-22: the Join button moved to the ads-hide membership group — `watchPage.hideMemberButton` removed from settings, catalog, CSS and `liveApplyKeys`; prior: 2026-10-25 ADR 0007 defaults — enabled true, hideMemberButton true, share/save/download "verstecken"; 2026-10-24 meta-split re-check: watch-page untouched; 2026-11-18 — ADR consolidation (links repointed, rules moved to design-contracts.md))
2026-12-09 — Cinema expanded: `watchPage.cinemaExpanded` (default `false`) emits four
theater-scoped rules (`:is(ytd-watch-flexy, ytd-watch-grid)[theater]:not([fullscreen])`) forcing
`#full-bleed-container` to `calc(100vh - var(--ytd-masthead-height, 56px))` plus 100 % heights and
`object-fit: contain` for the player/video; covered by `src/lib/core/__tests__/watch-page.test.ts`.
Live theater-DOM check (2026-12-09) confirmed the outer box plus inner `.html5-video-container` /
`video.html5-main-video` override re-fits the video. Pre-apply (`syncCinemaState`, GM key
`ytTweaksCinemaLastActive`) sets the native `theater` property early when the last session was
cinema; `e2e/tests/watch-cinema-expanded.spec.ts` covers the CSS + pre-apply end-to-end.

## Page Scope

```mermaid
flowchart LR
  Page["PageCtx.page"]
  Page -->|watch| Active["feature active (css + run + restore)"]
  Page -->|home / subscriptions / channel / search / shorts| Inactive["feature inactive (no behavior)"]
```

Watch-page only — no `"*"` fallback. The `ytd-watch-metadata` selectors target a
custom element that exists solely on `/watch`; emitting CSS or running the DOM pass
on other pages would be a no-op but wasteful, so the feature is scoped to `watch`.
