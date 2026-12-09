# Architecture: Ads & Promotions Hiding

> Four-group ads/promo hiding architecture. Each group has a three-state `mode` (`show` / `hide` /
> `granular`) that gates both the UI (item rows render only in `granular`) and the feature (CSS
> rules + DOM pass resolve every flag through `adsHides`). The `membership` group is independent of
> the promo group and of the watch-page master switch. Diagrams depict relationships, structure,
> and boundaries — no implementation details.

## Component Structure: Settings Groups

```mermaid
classDiagram
  class AdsSettings {
    +AdsPromoSettings promo
    +AdsMembershipSettings membership
    +AdsShelvesSettings shelves
    +AdsSurveySettings survey
  }
  class AdsPromoSettings {
    +AdsGroupMode mode
    +boolean hidePremiumBanner
    +boolean hideBrandVideoPromo
    +boolean hideBigScreenAds
    +boolean hideFilmOffers
    +boolean hideSuggestedBy
    +boolean hideVideoProducts
  }
  class AdsMembershipSettings {
    +AdsGroupMode mode
    +boolean hideMemberOnly
    +boolean hideMemberButton
  }
  class AdsShelvesSettings {
    +AdsGroupMode mode
    +boolean hideDiscoverSection
    +boolean hideShortsShelf
    +boolean hideGameShelves
    +boolean hideDynamicGameShelves
    +boolean hidePlayablesShelf
    +boolean hideContinueWatchingShelf
    +boolean hideMixShelves
  }
  class AdsSurveySettings {
    +AdsGroupMode mode
    +boolean hideInlineSurvey
    +boolean hideRecommendationSurvey
  }
  class AdsGroupMode {
    <<enumeration>>
    show
    hide
    granular
  }
  AdsSettings --> AdsPromoSettings : promo
  AdsSettings --> AdsMembershipSettings : membership
  AdsSettings --> AdsShelvesSettings : shelves
  AdsSettings --> AdsSurveySettings : survey
  AdsPromoSettings --> AdsGroupMode : mode
  AdsMembershipSettings --> AdsGroupMode : mode
  AdsShelvesSettings --> AdsGroupMode : mode
  AdsSurveySettings --> AdsGroupMode : mode
```

## Group-Gate → CSS/Run Flow

```mermaid
flowchart TD
  subgraph Settings["AdsSettings (nested)"]
    Promo["promo.mode + hideX"]
    Membership["membership.mode +<br/>hideMemberOnly / hideMemberButton"]
    Shelves["shelves.mode + hideX"]
    Survey["survey.mode +<br/>hideInlineSurvey / hideRecommendationSurvey"]
  end

  subgraph Feature["ads-hide feature (registry)"]
    Gate["adsHides(mode, hideX)"]
    CSS["adsCss: pure CSS rules<br/>(premium banner + sidebar card,<br/>membership, shelves, products overlay)"]
    Run["adsRun: DOM pass (shorts shelf,<br/>member-only shelf text fallback)"]
  end

  subgraph DOM["DOM / Page"]
    Rules["#yt-tweaks-css"]
    Hidden["data-yt-tweaks-hidden"]
  end

  Promo -->|mode + flag| Gate
  Membership -->|mode + flag| Gate
  Shelves -->|mode + flag| Gate
  Survey -->|mode + flag| Gate

  Gate -->|effective true| CSS
  Gate -->|effective true, home/subs| Run
  Gate -->|effective false| Skip["no rule / no DOM pass"]

  CSS --> Rules
  Run --> Hidden
```

## Premium Ads (Banner + Watch-Sidebar Card)

The `hidePremiumBanner` flag (`ads.promo.mode` gate) covers two Premium acquisition surfaces:

- **Banner surfaces** — `ytd-banner-promo-renderer`, `ytd-mealbar-promo-renderer`,
  `ytd-statement-banner-renderer` and the membership-offer dialog, plus the outer
  `ytd-rich-section-renderer` wrapper so no grid gap remains.
- **Watch sidebar** — the "Jetzt auf YouTube Premium upgraden" / "1 Monat testen" suggestion
  card. Sidebar items are bare `yt-lockup-view-model` elements inside
  `ytd-watch-next-secondary-results-renderer`; the lockup is the outermost hideable node:

    `ytd-watch-next-secondary-results-renderer yt-lockup-view-model:has(a[href*="/premium"])`

The card also carries the **generic** `ytBadgeShapePromoted` badge ("Von YouTube empfohlen").
The rule deliberately anchors on the `/premium` link instead: the badge marks every
YouTube-promoted lockup (music, movies, …) and is owned by `hideBigScreenAds`; matching it here
would make the Premium switch hide unrelated promos. The `/premium` anchor is content-locale
independent and fails safe — no Premium link, no match, nothing hidden. The label/description
were renamed to "Premium-Werbung" / "Premium ads" because the switch no longer controls only a
banner; the settings key stays `hidePremiumBanner` (no migration).

## Film Purchase/Rental Offer Module

The `hideFilmOffers` flag (`ads.promo.mode` gate) hides the film/series purchase & rental offer
module on the watch page (`ytd-tvfilm-offer-module-renderer`: "Auf YouTube ansehen" heading plus
the `Kaufen` / provider CTAs). The module is a direct child of the watch sidebar
(`ytd-watch-next-secondary-results-renderer`) inside the `#offer-module` wrapper div. One pure CSS
rule (`display: none !important`) hides the wrapper and the module:

    ytd-watch-next-secondary-results-renderer #offer-module:has(ytd-tvfilm-offer-module-renderer),
    ytd-tvfilm-offer-module-renderer { display: none !important; }

The wrapper is guarded by `:has(ytd-tvfilm-offer-module-renderer)` so a reused `#offer-module`
holding other offer renderers is never hidden (fails safe: no tvfilm renderer → no wrapper hide).
The bare renderer selector is the backstop for placements outside the sidebar (watch-secondary tab
and relocation modes). The `ytd-offer-module-renderer` legacy merch module and
`ytd-ticket-shelf-renderer` are deliberately **not** part of this flag. Drift mode: a renamed
element under-hides with no collateral; the module is content-locale independent (element match,
no text match).

## Partner Attribution Row ("Vorschlag von …")

The `hideSuggestedBy` flag (`ads.promo.mode` gate) hides the partner attribution row below the watch
description ("Vorschlag von <Anbieter>" / "Suggested by <provider>", e.g. Paramount). The row is a
`ytd-metadata-row-renderer` inside
`ytd-watch-metadata ytd-metadata-row-container-renderer #always-shown`; its content links an
internal video (`a[href^="/watch?v="]`), which is the language-independent anchor (no text match).

    ytd-watch-metadata ytd-metadata-row-container-renderer #always-shown ytd-metadata-row-renderer:has(a[href^="/watch?v="]),
    ytd-watch-metadata ytd-metadata-row-container-renderer #always-shown:has(> ytd-metadata-row-renderer:only-child a[href^="/watch?v="]) { display: none !important; }

The second selector collapses `#always-shown` only when the attribution row is its only child — no
leftover gap and no sibling over-hide. Other always-shown rows (products/music) link elsewhere and
stay untouched. Drift mode: a changed link format under-hides, never over-hides; the watch
description and the collapsible metadata block (`#collapsible`: license, music, category) are never
touched.

! Firefox rejects `:has()` nested inside `:has()` and drops the whole rule (verified live
2026-11-28: the row stayed visible while `Element.matches()` threw "not a valid selector"). Keep
any container guard on `:only-child`/`:not()` instead; the row selector is the functional half.

## Products In Video Overlay (Player)

The `hideVideoProducts` flag (`ads.promo.mode` gate) hides the in-player shopping timely shelf
("N Produkte im Video", e.g. "2 Produkte im Video" plus the "Ansehen" and actions buttons). The
banner is the `.ytp-timely-shelf-overlay` wrapper inside the `#movie_player` overlays container
(`.ytp-overlays-container` > `.ytp-overlay-bottom-left`); the inner
`yt-shopping-timely-shelf-content-view-model` carries the visible-state class. One pure CSS rule
hides the complete overlay:

    .ytp-timely-shelf-overlay { display: none !important; }

The player subtree is deliberately skipped by the observer (player-only mutation batches), so this
surface MUST stay pure CSS — no DOM pass, no marker; CSS is also re-render-safe. The rule is emitted
through `pages["*"]`, so it applies wherever the player renders (watch page and miniplayer), not
just `/watch`. Scope is conservative: only the shelf wrapper. The featured-product pill
(`.ytp-featured-product` in `.ytp-suggested-action`), the shopping cards button
(`ytp-cards-button-icon-shopping`) and the timely-actions content stay untouched. Drift mode: a
renamed wrapper under-hides (the banner reappears) with no collateral. Live evidence: user-reported
player DOM (2026-12-09), light DOM (no shadow root).

## Membership Hiding (Member-Only Grid/Sidebar + Join Button)

Member-only videos ("Nur für Kanalmitglieder" / "Members only") are hidden via pure CSS `:has()`
on the badge class `ytBadgeShapeCommerce` — the badge `badge-shape` inside the lockup metadata
carries it in the live lockup structure (user-reported DOM, 2026-10-24). Both rules are gated by
`ads.membership.mode` + `hideMemberOnly`, independently of `ads.promo.mode`:

- **Grid surfaces**: `ytd-rich-item-renderer:has(...)` — hides the whole outer grid item so no
  empty grid cell remains (the startpage row-count override stays intact).
- **Watch sidebar**: `ytd-watch-next-secondary-results-renderer yt-lockup-view-model:has(...)` —
  sidebar items are bare `yt-lockup-view-model` elements (no rich-item wrapper), so the lockup
  itself is the outermost hideable node; scoped to the sidebar container.
- **Join button**: `ytd-watch-metadata #owner #sponsor-button` — gated by
  `ads.membership.mode` + `hideMemberButton`. It is no longer part of the watch-page feature and
  is independent of `watchPage.enabled`.

The class match is **content-locale-independent** (works for every UI language). It replaces the
former DOM pass that probed `badge-style-type-members-only` — a dead class (fixture probe-count 0
since 2026-08-23) the pass never matched, mirroring the `ytBadgeShapePromoted` precedent used by
`hideBigScreenAds`. Fails safe: no Commerce badge → no match → nothing hidden. Drift mode is
over-hide if YouTube ever reuses the Commerce badge class for non-member badges — live-verify
after rollout.

The DOM pass retains only the member-only **shelf** text-match fallback (`adsText` in
`locale.ts`, scans rich-sections/brand shelves) and the Shorts-shelf title pass. Both are gated by
their own group: membership for the shelf fallback, shelves for Shorts.

Hide/restore contract (2026-11-29): `hideElement` writes inline `display:none` **and** the
`data-yt-tweaks-hidden` marker. The observer pass skips an element only while BOTH are still
present — a Polymer re-render that resets the inline style while the marker survives therefore
re-hides the element on the next pass. `restoreAds` clears both.

## Mix Shelves Detection

"Mix" shelves ("Empfohlene Künstler-Mixe" / "Recommended artist mixes") have no dedicated element
or attribute. Their only structural, language-independent marker is the mix/radio link on the
shelf items (`/watch?v=…&list=RDEM…&start_radio=1`). One pure CSS `:has()` rule on the outer
`ytd-rich-section-renderer` hides the whole shelf (no grid gap, re-render-safe):

- `ytd-rich-section-renderer:has(ytd-rich-shelf-renderer a[href*="&start_radio=1"])`

The marker is **content-locale-independent** (no title text match). Trade-off: every shelf that
contains at least one mix tile matches — including "Mixes für dich" — the same class of accepted
over-hide as the `&t=` continue-watching marker. Drift mode: no mix link → no match → nothing
hidden (fails safe); if YouTube renames the link parameter, the rule under-hides and needs a
selector update.

## Recommendation Survey (Lockup Attachment)

The newer feed survey ("Wie hilfreich ist diese Empfehlung?" / "How helpful is this
recommendation?") is **not** a rich-section like the legacy inline star-rating survey. Live DOM
(2026-11-17) places it inside the grid card:

`ytd-rich-item-renderer` → `#content` → `yt-lockup-view-model` →
`lockup-attachments-view-model` → `div.ytLockupAttachmentsViewModelAttachment` →
`yt-slimline-survey-view-model`

One pure-CSS rule with three selectors (`ads.survey.hideRecommendationSurvey`):

- `yt-slimline-survey-view-model` — hides the survey host itself (smallest safe hide point).
- `.ytLockupAttachmentsViewModelAttachment:has(yt-slimline-survey-view-model)` — removes the
  attachment block so no wrapper remains.
- `lockup-attachments-view-model:has(> .ytLockupAttachmentsViewModelAttachment:only-child):has(yt-slimline-survey-view-model)`
  — collapses the attachment host's outer spacing, but only while the survey attachment is its
  sole element child (other attachments stay intact).

**Deliberately no `ytd-rich-item-renderer` hide** (that would remove the video card) and **no
`ytd-rich-section-renderer:has(yt-slimline-survey-view-model)` rule** (a shelf that happens to
contain a surveyed card would disappear entirely — over-hide). The rule is content-locale
independent (element + class match), scoped by the survey presence, and re-render-safe (ADR 0001).
The legacy `ytd-inline-survey-renderer` rich-section rule and its toggle stay independent.

## Group Mode and Row Visibility (No Header Switch)

```mermaid
sequenceDiagram
  participant User
  participant Mode as Segmented (ads.<group>.mode)
  participant Store as settings store
  participant Catalog as catalog-utils
  participant Renderer as FieldRenderer.svelte
  participant Feature as ads-hide (adsHides)

  User->>Mode: select show / hide / granular
  Mode->>Store: store.setByPath("ads.<group>.mode")
  Store-->>Feature: live apply (mode key)
  Feature->>Feature: restore + re-run (show: none, hide: all)
  Store-->>Catalog: reactive settings
  Catalog-->>Renderer: visibleWhen mode === "granular"?
  Note over Renderer: granular → item rows visible<br/>show/hide → only the mode row
```

The mode row is the first field of each card; the card header has no toggle. `adsHides(mode, flag)`
in `settings.ts` is the only effective-flag resolver: `hide` forces every item on, `show` forces
every item off, `granular` returns the stored flag. The stored flags are never overwritten
(**virtual overwrite**), so switching back to `granular` restores the previous per-item selection.

The per-item rows declare `visibleWhen: { path: "ads.<group>.mode", equals: "granular" }`; they are
not rendered in `show`/`hide` and there is no disabled/inert state. The mode itself is a segmented
enum, not a `toggleKey` ([design-contracts.md](design-contracts.md): a section toggle is
boolean-only). Body toggles (premium ads, brand-video promo, big-screen, member-only, Join
button, shelves, survey) remain `bool` segmented controls (`Sichtbar`/`Verborgen`).

**Single-feature boundary**: the `ads-hide` feature stays a **single registered feature**
(`settingsPath: "ads"`) — group gating is internal to `adsCss`/`adsRun`, not four separate
features. Migration: `migrateLegacySettings` maps the v1 flat `ads.{hideX}` shape into nested groups
with `mode: "granular"` (no group gate existed) and the interim per-group `enabled` gate onto
`mode` (`false` → `show`; `true` → `hide` when every effective flag is true, `show` when every flag
is false, else `granular`). The membership split moves `ads.promo.hideMemberOnly` and
`watchPage.hideMemberButton` onto `ads.membership` with effective values (promo gate/flag or legacy
`enabled`; `watchPage.enabled` + `hideMemberButton`), then removes both legacy keys. A valid saved
`mode` wins; unknown values are deleted so the default `hide` applies. Runs for load, import, remote
adopt and preview.

## Scope Boundaries

```mermaid
flowchart TB
  subgraph Supported["Supported (ads-hide)"]
    S1[Promo group - premium ads (banner + watch-sidebar card), brand-video promo, big-screen, film purchase/rental offer module, Vorschlag-von-Zeile, in-player products overlay]
    S2[Shelves group - discover, shorts, game, dynamic game, playables, continue watching, mix]
    S3[Survey group - inline star-rating survey + per-card recommendation survey]
    S4[Membership group - member-only grid items + watch sidebar, Join button]
  end
  subgraph NotSupported["Deliberately not supported"]
    N1[Merch shelf - out of scope (belongs to watch-page discussion)]
    N2[Network-level ad blocking - DOM/CSS layer only]
  end
```

## References

- Feature: `src/lib/core/features/ads-hide.ts`
- Legacy helpers: `src/lib/core/ads.ts` (shelf text fallback, shorts-shelf pass, restore)
- Locale patterns: `src/lib/core/locale.ts` (adsText — shelf text-match fallback)
- Settings: `src/lib/core/settings.ts` (`ADS_GROUP_MODES`, `AdsGroupMode`, `adsHides`, nested groups,
  membership split, migration)
- GUI: `src/lib/gui/model/catalog.ts`, `src/lib/gui/model/catalog-utils.ts`,
  `src/lib/gui/components/SectionList.svelte`, `src/lib/gui/components/FieldRenderer.svelte`
- Decisions: [ADR 0048](../adr/0048-disabledby-matches-semantics.md) (`disabledBy` semantics; the
  ads sections no longer declare a `toggleKey`/`disabledBy`)
- Design rules: [design-contracts.md](design-contracts.md)
- Tests: `src/lib/core/__tests__/ads-hide.test.ts`, `src/lib/core/__tests__/ads-dom-mode.test.ts`,
  `src/lib/core/__tests__/ads-migration.test.ts`,
  `src/lib/core/__tests__/member-only-lockup.fixture.test.ts`,
  `src/lib/core/__tests__/artist-mixes-shelf.fixture.test.ts`,
  `src/lib/core/__tests__/recommendation-survey.fixture.test.ts`,
  `src/lib/core/__tests__/premium-sidebar-promo.fixture.test.ts`,
  `src/lib/core/__tests__/tvfilm-offer-module.fixture.test.ts`,
  `src/lib/core/__tests__/watch-suggested-by.fixture.test.ts`,
  `src/lib/core/__tests__/watch-timely-shelf.fixture.test.ts`,
  `e2e/tests/ads-section-gates.spec.ts`, `e2e/tests/ads-hide.spec.ts`
- DOM-Fixture: `src/lib/core/__fixtures__/member-only-lockup.fixture.html` (live lockup, 2026-10-24),
  `src/lib/core/__fixtures__/artist-mixes-shelf.fixture.html` (raw DOM paste, 2026-11-16),
  `src/lib/core/__fixtures__/recommendation-survey.fixture.html` (raw DOM paste, 2026-11-17),
  `src/lib/core/__fixtures__/premium-sidebar-promo.fixture.html` (user-reported lockup +
  sidebar wrapper + synthetic control, 2026-11-23),
  `src/lib/core/__fixtures__/tvfilm-offer-module.fixture.html` (watch sidebar with the film offer
  module + recommendation control, capture scene `tvfilm-offer-module`, 2026-11-28),
  `src/lib/core/__fixtures__/watch-suggested-by.fixture.html` (watch metadata with the partner
  attribution row, capture scene `watch-suggested-by`, 2026-11-28),
  `src/lib/core/__fixtures__/watch-timely-shelf.fixture.html` (user-reported player DOM with the
  shopping timely shelf, capture scene `watch-timely-shelf`, 2026-12-09)
- Marker pattern: [ADR 0001](../adr/0001-marker-attribute-over-inline-style.md)

Verified: 2026-12-09 — against `src/lib/core/features/ads-hide.ts`, `src/lib/core/ads.ts`,
`src/lib/core/settings.ts` (`ADS_GROUP_MODES`, `AdsGroupMode`, `adsHides`, nested group shapes +
flat/enabled/membership migration), `src/lib/core/locale.ts` (adsText), `src/lib/gui/model/catalog.ts`,
`src/lib/gui/model/catalog-utils.ts`, `src/lib/gui/components/SectionList.svelte`,
`src/lib/gui/components/FieldRenderer.svelte`, `src/lib/gui/components/Segmented.svelte`,
`src/lib/gui/i18n-translations.ts` @ working tree
(2026-12-09: added `ads.promo.hideVideoProducts` — hides the in-player shopping timely shelf
`.ytp-timely-shelf-overlay` inside `#movie_player` with one pure CSS rule (the player subtree is
observer-skipped), emitted through `pages["*"]` so it also covers the miniplayer; conservative scope
(featured-product pill and shopping cards button untouched); curated default `true`; unit test,
capture scene `watch-timely-shelf`, user-reported fixture test and E2E coverage added;
2026-11-28: added `ads.promo.hideFilmOffers` — hides the film/series purchase & rental offer module
`ytd-tvfilm-offer-module-renderer` and its `#offer-module` wrapper in the watch sidebar, guarded by
`:has(ytd-tvfilm-offer-module-renderer)` with the bare renderer as relocation backstop; curated
default `true`; unit test, capture scene `tvfilm-offer-module`, fixture test and E2E coverage added;
2026-11-28: added `ads.promo.hideSuggestedBy` — hides the partner attribution row in the watch
metadata's `#always-shown` block, anchored on the internal video link, with a guarded
`#always-shown` collapse via `:only-child` (never nested `:has()` — Firefox drops such rules);
curated default `true`; unit test, capture scene `watch-suggested-by`, fixture test and E2E coverage
added;
2026-11-23: `ads.promo.hidePremiumBanner` also hides the watch-sidebar Premium suggestion lockup —
`ytd-watch-next-secondary-results-renderer yt-lockup-view-model:has(a[href*="/premium"])`, anchored
on the /premium link rather than the generic `ytBadgeShapePromoted` badge; label, description,
section text and README renamed to "Premium-Werbung" / "Premium ads"; unit test, user-reported
fixture test and E2E coverage added; 2026-11-22: split the membership group out of
`ads.promo.hideMemberOnly` and `watchPage.hideMemberButton` — `ads.membership` has its own
three-state `mode`; the member-only grid and watch-sidebar rules plus the Join-button rule are
gated by `adsHides(membership.mode, flag)` independent of the promo group and `watchPage.enabled`;
effective-value migration preserves the old state, both legacy keys are removed, the catalog/i18n
expose the membership card, unit/E2E coverage added;
2026-11-22: replaced the per-group boolean `enabled` Super-Switch with the three-state `mode`
(`show`/`hide`/`granular`), virtual overwrite via `adsHides`, item rows render only in `granular`
(`visibleWhen`) with no disabled state, header switches removed, flat + enabled migrations moved to
`migrateLegacySettings`, mode keys in `liveApplyKeys`, unit + jsdom DOM-pass + E2E coverage;
2026-11-17: added `ads.survey.hideRecommendationSurvey` — per-card
`yt-slimline-survey-view-model` in `lockup-attachments-view-model`: host + attachment-wrapper +
sole-attachment-host-collapse rules, explicitly no card/rich-section hide, curated default `true`,
catalog + i18n + tests + user-reported fixture added; fixed the inverted `disabledBy` evaluation in
`SectionList`/`FieldRenderer` so the ads segmented controls are interactive while the section
switch is ON — ADR 0048; 2026-11-16: added `ads.promo.hideBrandVideoPromo` — standalone
`ytd-brand-video-singleton-renderer` rule + outer rich-section `:has()` rule, curated default `true`,
catalog + i18n + tests added; earlier 2026-11-16: added `ads.shelves.hideMixShelves` — mix-shelf rule
`ytd-rich-section-renderer:has(ytd-rich-shelf-renderer a[href*="&start_radio=1"])`, curated default
`true`, flat-shape migration untouched (deep-merge supplies the default), catalog + i18n + tests +
user-reported mix-shelf fixture and jsdom fixture test added; earlier 2026-11-15 re-check: body toggles are `bool` segments
(at that time still behind the per-group Super-Switch); 2026-10-24 meta-split change: ads slice + feature code
untouched — settings.ts only gained additive `styling.metaLayout`/`metaStatsGap` keys; 2026-10-25
ADR 0007 defaults change: `DEFAULT_SETTINGS.ads.shelves` now ships all hide flags true — feature
CSS/selector logic unchanged; 2026-11-18 — ADR consolidation (links repointed, rules moved to
design-contracts.md); 2026-11-29: the DOM-pass skip is state-coupled (`marker AND display:none`),
so a Polymer reset of the inline style re-hides on the next observer pass; restore clears both;
jsdom test added)
