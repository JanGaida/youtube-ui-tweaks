import type { Feature } from "../feature.types";
import type { PageCtx } from "../page";
import { adsHides, type AdsSettings } from "../settings";
import { hideAds, restoreAds } from "../ads";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: ads-hide feature — promo/shelf CSS, member-only + join-button hiding
// ─────────────────────────────────────────────────────────────────────────────
// * Premium ads (banner + watch-sidebar suggestion card) + brand-video promo + big-screen +
//   discover shelf + in-player products overlay: pure CSS (display:none !important).
// * Membership group: members-only grid items + watch-sidebar lockups are pure CSS :has() on the
//   ytBadgeShapeCommerce badge class (language-independent); the Join button is pure CSS. The DOM
//   pass covers only the Shorts shelf (title match) and the member-only shelf text-match fallback
//   on home + subscriptions (where shelves appear).

/**
 * Builds the premium-banner + big-screen + discover-section + gaming + survey CSS rules.
 *
 * Four groups (promo / membership / shelves / survey), each with a three-state `mode`. A group's
 * rules are emitted when `adsHides(mode, hideFlag)` is true: `hide` forces every flag on, `show`
 * forces every flag off, `granular` follows the stored per-item flag.
 *
 * - Premium ads: promo/dialog renderers + the watch-sidebar suggestion lockup (a /premium link).
 * - Brand-video promo: standalone `ytd-brand-video-singleton-renderer` tile.
 * - Big-screen / promoted shelves: `ytd-brand-video-shelf-renderer` carrying the
 *   `ytBadgeShapePromoted` badge ("Von YouTube empfohlen" / "Recommended by YouTube").
 * - Film offers: `ytd-tvfilm-offer-module-renderer` plus its `#offer-module` wrapper in the watch
 *   sidebar (purchase/rental CTA module, e.g. "Auf YouTube ansehen").
 * - Partner attribution: the "Vorschlag von …" / "Suggested by …" metadata row in the watch
 *   metadata's always-shown block (row links an internal video).
 * - Products in video: the in-player shopping timely shelf (`.ytp-timely-shelf-overlay`, e.g.
 *   "N Produkte im Video") — only that banner, not the featured-product pill.
 * - Membership: members-only grid items + watch-sidebar lockups (`ytBadgeShapeCommerce`) and the
 *   watch-page Join button (`#sponsor-button`).
 * - Discover shelf: `ytd-chips-shelf-with-video-shelf-renderer`.
 * - Game shelves: `ytd-game-card-renderer` + dynamic box-art shelves + Playables mini-game cards.
 * - Mix shelves: item links carry the mix/radio marker `&start_radio=1`.
 * - Inline survey: `ytd-inline-survey-renderer`.
 * - Recommendation survey: `yt-slimline-survey-view-model` inside a grid card's
 *   `lockup-attachments-view-model` (no rich-section wrapper).
 *
 * All are hidden via pure-CSS `:has()` rules on the outer `ytd-rich-section-renderer`
 * (display:none !important). This is more robust than a DOM pass: it covers the entire outer
 * wrapper (no leftover divider/empty space), survives Polymer re-renders (CSS is not cleared by
 * re-render), and is language-independent.
 *
 * @param slice - The ads settings slice (nested: promo / membership / shelves / survey).
 * @returns CSS rule strings.
 */
function adsCss(slice: unknown): string[] {
    const a = slice as AdsSettings;
    const rules: string[] = [];

    // * Group 1 — Promo (Premium banner, brand video, large format).
    if (adsHides(a.promo.mode, a.promo.hidePremiumBanner)) {
        // * Hide the promo renderers themselves — covers top-of-page banners (mealbar/banner-promo)
        // * and the membership-offer dialog, which live OUTSIDE the grid (no rich-section wrapper).
        rules.push(
            `ytd-banner-promo-renderer, ytd-mealbar-promo-renderer, ytd-statement-banner-renderer, tp-yt-paper-dialog:has(ytd-membership-offer-renderer) { display: none !important; }`,
        );
        // * Hide the ENTIRE outer rich-section when it wraps a promo banner. Without this, hiding
        // * only the inner renderer leaves the empty rich-section wrapper visible, which creates a
        // * gap in the grid and breaks the row-count override from the startpage feature (e.g. a
        // * stray empty row at row=4). CSS :has() on the outer rich-section is re-render-safe
        // * (also backstops the fragile inline display:none from the member-only DOM pass).
        rules.push(
            `ytd-rich-section-renderer:has(ytd-statement-banner-renderer, ytd-banner-promo-renderer, ytd-mealbar-promo-renderer) { display: none !important; }`,
        );
        // * Watch-sidebar Premium suggestion lockup ("Jetzt auf YouTube Premium upgraden" /
        // * "1 Monat testen"). Sidebar items are bare yt-lockup-view-model elements; the card's
        // * thumbnail, title and CTA link to /premium, whereas ytBadgeShapePromoted is the GENERIC
        // * promoted marker owned by hideBigScreenAds — matching the badge here would hide
        // * unrelated music/movie promos. Scoped to the sidebar container; fails safe when the
        // * /premium anchor disappears (under-hide, no collateral).
        rules.push(
            `ytd-watch-next-secondary-results-renderer yt-lockup-view-model:has(a[href*="/premium"]) { display: none !important; }`,
        );
    }
    // * Group 2 — Membership (member-only content + "Become a member" button).
    if (adsHides(a.membership.mode, a.membership.hideMemberOnly)) {
        // * Hide member-only grid items ("Nur für Kanalmitglieder" / "Members only") — the badge
        // * in the live lockup structure (user-reported 2026-10-24) is
        // * <badge-shape class="… ytBadgeShapeCommerce …"> inside yt-lockup-view-model metadata.
        // * Class-based match = content-locale-independent (works for every UI language), unlike
        // * the old DOM pass which probed badge-style-type-members-only (dead class — fixture
        // * probe-count 0 since 2026-08-23) and the locale-locked adsText fallback.
        // * Pure CSS :has() on the OUTER ytd-rich-item-renderer — hides the whole grid item so no
        // * empty grid cell remains (the startpage row-count override stays intact), and it is
        // * re-render-safe (no inline style Polymer could clear — ADR 0001 rationale).
        // ! Fails safe: no Commerce badge → no match → nothing hidden. If YT ever uses
        // ! ytBadgeShapeCommerce for non-member commerce badges, over-hide is the drift mode —
        // * live-verify after rollout (watch feed + sidebar for false positives).
        rules.push(`ytd-rich-item-renderer:has(badge-shape.ytBadgeShapeCommerce) { display: none !important; }`);
        // * Watch-page recommendation sidebar: items are BARE yt-lockup-view-model elements (no
        // * ytd-rich-item-renderer wrapper — see watch-recommendations.fixture.html), direct
        // * children inside ytd-watch-next-secondary-results-renderer. The lockup itself is the
        // * outermost hideable node there, so :has() targets it directly. Scoped to the sidebar
        // * container to avoid matching lockups on unrelated surfaces.
        rules.push(
            `ytd-watch-next-secondary-results-renderer yt-lockup-view-model:has(badge-shape.ytBadgeShapeCommerce) { display: none !important; }`,
        );
    }
    if (adsHides(a.membership.mode, a.membership.hideMemberButton)) {
        // * Watch-page "Mitglied werden" / "Join" button. Pure CSS on the stable owner container;
        // * independent of `watchPage.enabled` and the other watch-page layout tweaks.
        rules.push(`ytd-watch-metadata #owner #sponsor-button { display: none !important; }`);
    }
    if (adsHides(a.promo.mode, a.promo.hideBrandVideoPromo)) {
        // * Hide the single brand-video promo (e.g. "Mit Premium ansehen" / "Watch with Premium")
        // * — ytd-brand-video-singleton-renderer, a standalone tile outside the promoted
        // * ytd-brand-video-shelf-renderer that hideBigScreenAds covers.
        // * Re-render-safe pure CSS ; the outer rich-section rule removes the wrapper (no grid gap).
        rules.push(
            `ytd-brand-video-singleton-renderer { display: none !important; }`,
            `ytd-rich-section-renderer:has(ytd-brand-video-singleton-renderer) { display: none !important; }`,
        );
    }
    if (adsHides(a.promo.mode, a.promo.hideBigScreenAds)) {
        // * Hide "Von YouTube empfohlen" promoted brand shelves — matched via the
        // * ytBadgeShapePromoted badge class inside a ytd-brand-video-shelf-renderer.
        // * Language-independent (badge-class match, no text-match), so no false positives on
        // * normal brand shelves. Pure CSS :has() on the outer rich-section — re-render-safe
        // * (no inline style to clear, survives Polymer re-renders), no leftover wrapper/divider.
        // ! Was previously a DOM pass (text-match + inline style.display:none) that was cleared
        // * by Polymer re-renders, letting the shelf reappear — same fragility that hideDiscoverSection
        // * had and was migrated to CSS :has(). See git history + ads-hide.ts DECISION-LOG.
        rules.push(
            `ytd-rich-section-renderer:has(ytd-brand-video-shelf-renderer .ytBadgeShapePromoted) { display: none !important; }`,
        );
    }
    if (adsHides(a.promo.mode, a.promo.hideFilmOffers)) {
        // * Hide the film/series purchase & rental offer module ("Auf YouTube ansehen" with
        // * Kaufen/Verleihen CTAs, e.g. the Paramount+ offer) in the watch sidebar.
        // * The wrapper #offer-module is guarded by :has(ytd-tvfilm-offer-module-renderer) so a
        // * reused wrapper holding other offer renderers is never hidden (fail safe). The bare
        // * renderer selector is the backstop for placements outside the sidebar (e.g. tab or
        // * relocation modes). Pure CSS — re-render-safe, language-independent.
        rules.push(
            `ytd-watch-next-secondary-results-renderer #offer-module:has(ytd-tvfilm-offer-module-renderer), ytd-tvfilm-offer-module-renderer { display: none !important; }`,
        );
    }
    if (adsHides(a.promo.mode, a.promo.hideSuggestedBy)) {
        // * Hide the partner attribution row ("Vorschlag von …" / "Suggested by …") in the
        // * always-shown metadata block below the watch description. Rows are
        // * ytd-metadata-row-renderer; the attribution row's content links an internal video
        // * (/watch?v=…), which is the language-independent anchor (no text match). Other
        // * always-shown rows (products/music) link elsewhere and stay untouched.
        // * The second selector collapses the #always-shown wrapper ONLY when the attribution row
        // * is its only child — no gap, no sibling over-hide.
        // ! Never nest :has() inside :has(): Firefox rejects such selectors and drops the whole
        // ! rule (verified live 2026-11-28 — the row stayed visible). Use :only-child instead.
        // * Pure CSS :has() — re-render-safe; drift (link format change) under-hides, never
        // * over-hides.
        rules.push(
            `ytd-watch-metadata ytd-metadata-row-container-renderer #always-shown ytd-metadata-row-renderer:has(a[href^="/watch?v="]), ytd-watch-metadata ytd-metadata-row-container-renderer #always-shown:has(> ytd-metadata-row-renderer:only-child a[href^="/watch?v="]) { display: none !important; }`,
        );
    }
    if (adsHides(a.promo.mode, a.promo.hideVideoProducts)) {
        // * Hide the in-player shopping timely shelf ("N Produkte im Video") — the
        // * .ytp-timely-shelf-overlay wrapper inside #movie_player. The player subtree is
        // * observer-skipped and churns continuously, so this MUST stay pure CSS (no DOM pass);
        // * CSS is also re-render-safe.
        // * Conservative scope: only this banner. The featured-product pill
        // * (.ytp-featured-product), the shopping cards button and the timely-actions content
        // * stay untouched.
        rules.push(`.ytp-timely-shelf-overlay { display: none !important; }`);
    }

    // * Group 3 — Shelves (Discover + Shorts + Gaming).
    if (adsHides(a.shelves.mode, a.shelves.hideDiscoverSection)) {
        // * Hide the ENTIRE outer rich-section (not just the inner chips shelf) — the DOM pass
        //   only hid the inner custom element, leaving the outer wrapper visible (empty space +
        //   bottom divider). CSS :has() + !important is re-render-safe (no inline style to clear).
        rules.push(
            `ytd-rich-section-renderer:has(ytd-chips-shelf-with-video-shelf-renderer) { display: none !important; }`,
        );
    }
    if (adsHides(a.shelves.mode, a.shelves.hideGameShelves)) {
        // * Hide gaming shelves ("Die besten Livespiele" etc.) — ytd-rich-shelf-renderer wrapping
        // * ytd-game-card-renderer (box-art game tiles). Re-render-safe pure CSS :has() on the
        // * outer rich-section — game-card element match, language-independent, no false positives
        // * on normal video shelves. Hides the outer wrapper so no grid gap remains.
        rules.push(`ytd-rich-section-renderer:has(ytd-game-card-renderer) { display: none !important; }`);
    }
    if (adsHides(a.shelves.mode, a.shelves.hideDynamicGameShelves)) {
        // * Hide dynamic gaming shelves ("Mehr von diesem Spiel" — game-related video
        // * recommendations). Identified by the has-rounded-box-art-thumbnail-style attribute on
        // * ytd-rich-shelf-renderer (present on game-themed video shelves, absent on the game-tile
        // * shelf which hideGameShelves covers via ytd-game-card-renderer, and absent on the Shorts
        // * shelf). Re-render-safe pure CSS :has() + attribute selector, language-independent.
        rules.push(
            `ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[has-rounded-box-art-thumbnail-style]) { display: none !important; }`,
        );
    }
    if (adsHides(a.shelves.mode, a.shelves.hidePlayablesShelf)) {
        // * Hide the Playables shelf ("Playables — Instant-Games, keine Downloads") —
        // * ytd-rich-shelf-renderer wrapping ytd-mini-game-card-view-model portrait game cards
        // * (links to /playables). Distinct from the game-tile shelf (hideGameShelves via
        // * ytd-game-card-renderer) and the box-art video shelves (hideDynamicGameShelves):
        // * Playables uses its own mini-game card view-model. Re-render-safe pure CSS :has() on
        // * the outer rich-section — element match, language-independent, no false positives on
        // * normal video shelves. Hides the outer wrapper so no grid gap remains.
        rules.push(`ytd-rich-section-renderer:has(ytd-mini-game-card-view-model) { display: none !important; }`);
    }
    if (adsHides(a.shelves.mode, a.shelves.hideContinueWatchingShelf)) {
        // * Hide the "Continue watching" shelf ("Weiter ansehen") — ytd-rich-shelf-renderer whose
        // * item links carry a &t= resume timestamp (e.g. /watch?v=X&t=1005s). No dedicated
        // * element or attribute on this shelf — the resume-timestamp link is the only structural
        // * marker, language-independent. Scoped to the shelf renderer — main-grid items outside
        // * rich-sections are never matched (selector requires the rich-shelf wrapper).
        // * warn: false positive possible on other shelves containing a partially-watched video
        // * with a &t= link — accepted trade-off (decided over the localized title-match DOM pass).
        // * Re-render-safe pure CSS :has() on the outer rich-section — hides the outer wrapper
        // * so no grid gap remains.
        rules.push(
            `ytd-rich-section-renderer:has(ytd-rich-shelf-renderer a[href*="&t="]) { display: none !important; }`,
        );
    }
    if (adsHides(a.shelves.mode, a.shelves.hideMixShelves)) {
        // * Hide the "Mix" shelves ("Empfohlene Künstler-Mixe" / "Recommended artist mixes") —
        // * ytd-rich-shelf-renderer whose item links carry the mix/radio marker &start_radio=1
        // * (e.g. /watch?v=X&list=RDEM…&start_radio=1). No dedicated element or attribute on the
        // * shelf — the mix link is the only structural marker, language-independent.
        // * warn: false positive possible on any other shelf containing a mix tile (e.g.
        // * "Mixes für dich") — accepted trade-off (decided over the localized title-match
        // * DOM pass, which Polymer re-renders would clear — same rationale as the &t= marker).
        // * Re-render-safe pure CSS :has() on the outer rich-section — hides the outer wrapper
        // * so no grid gap remains.
        rules.push(
            `ytd-rich-section-renderer:has(ytd-rich-shelf-renderer a[href*="&start_radio=1"]) { display: none !important; }`,
        );
    }

    // * Group 4 — Survey (inline star rating + recommendation feedback).
    if (adsHides(a.survey.mode, a.survey.hideInlineSurvey)) {
        // * Hide the inline star-rating survey ("Wie hat dir dieses Video gefallen?") — wrapped in a
        // * ytd-rich-section-renderer. Re-render-safe pure CSS :has() on the outer rich-section —
        // * element match (ytd-inline-survey-renderer), language-independent, hides the outer
        // * wrapper so no grid gap remains (console-validated: grid closes cleanly).
        rules.push(`ytd-rich-section-renderer:has(ytd-inline-survey-renderer) { display: none !important; }`);
    }
    if (adsHides(a.survey.mode, a.survey.hideRecommendationSurvey)) {
        // * Hide the per-card recommendation survey ("Wie hilfreich ist diese Empfehlung?") — a
        // * yt-slimline-survey-view-model INSIDE the grid card:
        // * ytd-rich-item-renderer > #content > yt-lockup-view-model >
        // * lockup-attachments-view-model > div.ytLockupAttachmentsViewModelAttachment >
        // * yt-slimline-survey-view-model (user-reported live DOM, 2026-11-17).
        // * The survey host is the smallest safe hide point; the attachment wrapper removes the
        // * block itself; the host-collapse rule removes its outer spacing only when the survey
        // * attachment is the sole element child (other attachments stay intact).
        // ! No ytd-rich-section-renderer :has() rule here — a shelf that contains a surveyed card
        // ! would be hidden completely (over-hide). The video card stays visible by design.
        rules.push(
            `yt-slimline-survey-view-model, .ytLockupAttachmentsViewModelAttachment:has(yt-slimline-survey-view-model), lockup-attachments-view-model:has(> .ytLockupAttachmentsViewModelAttachment:only-child):has(yt-slimline-survey-view-model) { display: none !important; }`,
        );
    }
    return rules;
}

/**
 * Runs the ads-hiding DOM pass — shorts shelf + member-only shelf text fallback (delegates to
 * ads.ts). Member-only grid items + watch-sidebar lockups are pure CSS (see adsCss) — not here.
 *
 * @param ctx - The page context.
 */
function adsRun(ctx: PageCtx): void {
    hideAds(ctx.settings, ctx.locale);
}

/**
 * Ads-hide feature: hides Premium ads (banner + watch-sidebar card) + brand-video promo (CSS) +
 * big-screen/promoted shelves (CSS :has) + film purchase/rental offer module (CSS) + partner
 * attribution row (CSS) + in-player products overlay (CSS) +
 * discover/gaming/playables/continue-watching/mix shelves (CSS :has) +
 * member-only grid items + watch-sidebar lockups (CSS :has) + inline/recommendation surveys
 * (CSS :has) + shorts shelf + member-only shelves (DOM pass).
 *
 * ! Group gating: four groups (promo / membership / shelves / survey), each with a three-state `mode`.
 *   `show` skips the group's CSS/DOM pass entirely, `hide` applies every item, and `granular`
 *   follows the stored `hide*` flags (see `adsHides` in settings.ts).
 *
 * * DOM-Fixture: __fixtures__/member-only-lockup.fixture.html (captured 2026-10-24 from a
 *   user-reported live home-grid DOM — badge-shape.ytBadgeShapeCommerce inside the lockup).
 *   Shadow-DOM-Grenze: none for these selectors.
 * ~ DECISION-LOG: member-only was a DOM pass probing badge-style-type-members-only — that class
 * ~ is dead in the lockup structure (fixture probe-count 0 since 2026-08-23) and the pass never
 * ~ matched. Migrated to pure CSS :has() on the live ytBadgeShapeCommerce badge class (grid +
 * ~ watch sidebar), mirroring the hideBigScreenAds ytBadgeShapePromoted precedent: class match
 * ~ = content-locale-independent, :has()+!important = re-render-safe. The DOM pass retains the
 * ~ shelf text-match fallback (adsText) + the Shorts-shelf title pass.
 */
export const adsHideFeature: Feature = {
    id: "ads-hide",
    settingsPath: "ads",
    pages: {
        home: { css: adsCss, run: adsRun, restore: restoreAds },
        subscriptions: { css: adsCss, run: adsRun, restore: restoreAds },
        "*": { css: adsCss },
    },
    liveApplyKeys: [
        "ads.promo.mode",
        "ads.promo.hidePremiumBanner",
        "ads.promo.hideBrandVideoPromo",
        "ads.promo.hideBigScreenAds",
        "ads.promo.hideFilmOffers",
        "ads.promo.hideSuggestedBy",
        "ads.promo.hideVideoProducts",
        "ads.membership.mode",
        "ads.membership.hideMemberOnly",
        "ads.membership.hideMemberButton",
        "ads.shelves.mode",
        "ads.shelves.hideDiscoverSection",
        "ads.shelves.hideShortsShelf",
        "ads.shelves.hideGameShelves",
        "ads.shelves.hideDynamicGameShelves",
        "ads.shelves.hidePlayablesShelf",
        "ads.shelves.hideContinueWatchingShelf",
        "ads.shelves.hideMixShelves",
        "ads.survey.mode",
        "ads.survey.hideInlineSurvey",
        "ads.survey.hideRecommendationSurvey",
    ],
};
