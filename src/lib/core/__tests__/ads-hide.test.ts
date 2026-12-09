import { describe, it, expect } from "vitest";
import { adsHideFeature } from "../features/ads-hide";
import { DEFAULT_SETTINGS, type AdsSettings } from "../settings";

/**
 * Pure-logic tests for the ads-hide feature's CSS emission (adsCss).
 *
 * Group gate is the three-state `mode` (virtual overwrite): `hide` forces every item on, `show`
 * forces every item off, `granular` follows the stored flag. The per-rule tests therefore start
 * from `granular()`; the curated defaults are verified separately through `ads()`.
 */

const ads = (): AdsSettings => structuredClone(DEFAULT_SETTINGS.ads) as AdsSettings;

const granular = (): AdsSettings => {
    const a = ads();
    a.promo.mode = "granular";
    a.membership.mode = "granular";
    a.shelves.mode = "granular";
    a.survey.mode = "granular";
    return a;
};

const cssOf = (a: AdsSettings): string[] => adsHideFeature.pages.home!.css!(a, undefined as never);

describe("ads-hide group modes", () => {
    it("hide forces every group's rules on, regardless of stored flags", () => {
        const a = ads();
        a.promo.hidePremiumBanner = false;
        a.membership.hideMemberOnly = false;
        a.membership.hideMemberButton = false;
        a.shelves.hidePlayablesShelf = false;
        a.survey.hideRecommendationSurvey = false;
        const css = cssOf(a);
        expect(css.find((r) => r.includes("ytd-banner-promo-renderer"))).toBeDefined();
        expect(css.find((r) => r.includes("ytBadgeShapeCommerce"))).toBeDefined();
        expect(css.find((r) => r.includes("#sponsor-button"))).toBeDefined();
        expect(css.find((r) => r.includes("ytd-mini-game-card-view-model"))).toBeDefined();
        expect(css.find((r) => r.includes("yt-slimline-survey-view-model"))).toBeDefined();
    });

    it("show suppresses every group's rules, regardless of stored flags", () => {
        const a = granular();
        a.promo.mode = "show";
        a.membership.mode = "show";
        a.shelves.mode = "show";
        a.survey.mode = "show";
        a.promo.hidePremiumBanner = true;
        a.membership.hideMemberOnly = true;
        a.membership.hideMemberButton = true;
        a.shelves.hidePlayablesShelf = true;
        a.survey.hideRecommendationSurvey = true;
        expect(cssOf(a)).toEqual([]);
    });

    it("granular follows the stored flags", () => {
        const a = granular();
        a.promo.hidePremiumBanner = true;
        a.shelves.hidePlayablesShelf = false;
        a.survey.hideRecommendationSurvey = false;
        const css = cssOf(a);
        expect(css.find((r) => r.includes("ytd-banner-promo-renderer"))).toBeDefined();
        expect(css.find((r) => r.includes("ytd-mini-game-card-view-model"))).toBeUndefined();
        expect(css.find((r) => r.includes("yt-slimline-survey-view-model"))).toBeUndefined();
    });

    it("lists the four mode keys in liveApplyKeys and no legacy enabled keys", () => {
        expect(adsHideFeature.liveApplyKeys).toContain("ads.promo.mode");
        expect(adsHideFeature.liveApplyKeys).toContain("ads.membership.mode");
        expect(adsHideFeature.liveApplyKeys).toContain("ads.shelves.mode");
        expect(adsHideFeature.liveApplyKeys).toContain("ads.survey.mode");
        expect(adsHideFeature.liveApplyKeys?.some((key) => key.endsWith(".enabled"))).toBe(false);
    });
});

describe("ads-hide shelves", () => {
    it("emits the playables shelf rule when hidePlayablesShelf is on", () => {
        const a = granular();
        a.shelves.hidePlayablesShelf = true;
        const rule = cssOf(a).find((r) => r.includes("ytd-mini-game-card-view-model"));
        expect(rule).toBe("ytd-rich-section-renderer:has(ytd-mini-game-card-view-model) { display: none !important; }");
    });

    it("does not emit the playables shelf rule when hidePlayablesShelf is off", () => {
        const a = granular();
        a.shelves.hidePlayablesShelf = false;
        expect(cssOf(a).find((r) => r.includes("ytd-mini-game-card-view-model"))).toBeUndefined();
    });

    it("does not emit shelf rules when the shelves group is set to show", () => {
        const a = granular();
        a.shelves.mode = "show";
        a.shelves.hidePlayablesShelf = true;
        a.shelves.hideGameShelves = true;
        a.shelves.hideDynamicGameShelves = true;
        const css = cssOf(a);
        expect(css.find((r) => r.includes("ytd-mini-game-card-view-model"))).toBeUndefined();
        expect(css.find((r) => r.includes("ytd-game-card-renderer"))).toBeUndefined();
        expect(css.find((r) => r.includes("has-rounded-box-art-thumbnail-style"))).toBeUndefined();
    });

    it("emits game + dynamic game shelf rules independently of the playables rule", () => {
        const a = granular();
        a.shelves.hideGameShelves = true;
        a.shelves.hideDynamicGameShelves = true;
        // * Curated default ships hidePlayablesShelf=true — opt out explicitly to prove
        //   the game rules fire independently of the playables rule.
        a.shelves.hidePlayablesShelf = false;
        const css = cssOf(a);
        expect(css.find((r) => r.includes("ytd-game-card-renderer"))).toBeDefined();
        expect(css.find((r) => r.includes("has-rounded-box-art-thumbnail-style"))).toBeDefined();
        expect(css.find((r) => r.includes("ytd-mini-game-card-view-model"))).toBeUndefined();
    });

    it("defaults hide the playables shelf (curated default)", () => {
        const css = cssOf(ads());
        expect(css.find((r) => r.includes("ytd-mini-game-card-view-model"))).toBeDefined();
    });

    it("lists the playables toggle in liveApplyKeys", () => {
        expect(adsHideFeature.liveApplyKeys).toContain("ads.shelves.hidePlayablesShelf");
    });

    it("emits the continue-watching shelf rule when hideContinueWatchingShelf is on", () => {
        const a = granular();
        a.shelves.hideContinueWatchingShelf = true;
        const rule = cssOf(a).find((r) => r.includes('[href*="&t="]'));
        expect(rule).toBe(
            `ytd-rich-section-renderer:has(ytd-rich-shelf-renderer a[href*="&t="]) { display: none !important; }`,
        );
    });

    it("does not emit the continue-watching shelf rule when hideContinueWatchingShelf is off", () => {
        const a = granular();
        // * Curated default ships hideContinueWatchingShelf=true — opt out explicitly.
        a.shelves.hideContinueWatchingShelf = false;
        expect(cssOf(a).find((r) => r.includes('[href*="&t="]'))).toBeUndefined();
    });

    it("does not emit the continue-watching rule when the shelves group is set to show", () => {
        const a = granular();
        a.shelves.mode = "show";
        a.shelves.hideContinueWatchingShelf = true;
        expect(cssOf(a).find((r) => r.includes('[href*="&t="]'))).toBeUndefined();
    });

    it("lists the continue-watching toggle in liveApplyKeys", () => {
        expect(adsHideFeature.liveApplyKeys).toContain("ads.shelves.hideContinueWatchingShelf");
    });

    it("emits the mix shelf rule when hideMixShelves is on", () => {
        const a = granular();
        a.shelves.hideMixShelves = true;
        const rule = cssOf(a).find((r) => r.includes("start_radio=1"));
        expect(rule).toBe(
            `ytd-rich-section-renderer:has(ytd-rich-shelf-renderer a[href*="&start_radio=1"]) { display: none !important; }`,
        );
    });

    it("does not emit the mix shelf rule when hideMixShelves is off", () => {
        const a = granular();
        // * Curated default ships hideMixShelves=true — opt out explicitly.
        a.shelves.hideMixShelves = false;
        expect(cssOf(a).find((r) => r.includes("start_radio=1"))).toBeUndefined();
    });

    it("does not emit the mix shelf rule when the shelves group is set to show", () => {
        const a = granular();
        a.shelves.mode = "show";
        a.shelves.hideMixShelves = true;
        expect(cssOf(a).find((r) => r.includes("start_radio=1"))).toBeUndefined();
    });

    it("defaults hide mix shelves (curated default)", () => {
        expect(cssOf(ads()).find((r) => r.includes("start_radio=1"))).toBeDefined();
    });

    it("lists the mix shelf toggle in liveApplyKeys", () => {
        expect(adsHideFeature.liveApplyKeys).toContain("ads.shelves.hideMixShelves");
    });
});

describe("ads-hide brand-video promo (hideBrandVideoPromo)", () => {
    const RENDERER_RULE = `ytd-brand-video-singleton-renderer { display: none !important; }`;
    const SECTION_RULE = `ytd-rich-section-renderer:has(ytd-brand-video-singleton-renderer) { display: none !important; }`;

    it("emits the renderer + outer rich-section rules in granular mode when hideBrandVideoPromo is on", () => {
        const a = granular();
        a.promo.hideBrandVideoPromo = true;
        const css = cssOf(a);
        expect(css).toContain(RENDERER_RULE);
        expect(css).toContain(SECTION_RULE);
    });

    it("does not emit brand-video rules when hideBrandVideoPromo is off", () => {
        const a = granular();
        a.promo.hideBrandVideoPromo = false;
        expect(cssOf(a).find((r) => r.includes("ytd-brand-video-singleton-renderer"))).toBeUndefined();
    });

    it("does not emit brand-video rules when the promo group is set to show", () => {
        const a = granular();
        a.promo.mode = "show";
        a.promo.hideBrandVideoPromo = true;
        expect(cssOf(a).find((r) => r.includes("ytd-brand-video-singleton-renderer"))).toBeUndefined();
    });

    it("defaults hide the brand-video promo (curated default)", () => {
        const css = cssOf(ads());
        expect(css).toContain(RENDERER_RULE);
        expect(css).toContain(SECTION_RULE);
    });

    it("lists the brand-video toggle in liveApplyKeys", () => {
        expect(adsHideFeature.liveApplyKeys).toContain("ads.promo.hideBrandVideoPromo");
    });
});

describe("ads-hide premium ads (hidePremiumBanner)", () => {
    const BANNER_RULE = `ytd-banner-promo-renderer, ytd-mealbar-promo-renderer, ytd-statement-banner-renderer, tp-yt-paper-dialog:has(ytd-membership-offer-renderer) { display: none !important; }`;
    const SIDEBAR_RULE = `ytd-watch-next-secondary-results-renderer yt-lockup-view-model:has(a[href*="/premium"]) { display: none !important; }`;

    it("emits the banner + watch-sidebar rules in granular mode when hidePremiumBanner is on", () => {
        const a = granular();
        a.promo.hidePremiumBanner = true;
        const css = cssOf(a);
        expect(css).toContain(BANNER_RULE);
        expect(css).toContain(SIDEBAR_RULE);
    });

    it("does not emit premium rules when hidePremiumBanner is off", () => {
        const a = granular();
        a.promo.hidePremiumBanner = false;
        const css = cssOf(a);
        expect(css.find((r) => r.includes("ytd-banner-promo-renderer"))).toBeUndefined();
        expect(css.find((r) => r.includes('a[href*="/premium"]'))).toBeUndefined();
    });

    it("does not emit premium rules when the promo group is set to show", () => {
        const a = granular();
        a.promo.mode = "show";
        a.promo.hidePremiumBanner = true;
        expect(cssOf(a).find((r) => r.includes('a[href*="/premium"]'))).toBeUndefined();
    });

    it("defaults hide the Premium banner and the watch-sidebar suggestion card", () => {
        const css = cssOf(ads());
        expect(css).toContain(BANNER_RULE);
        expect(css).toContain(SIDEBAR_RULE);
    });

    it("lists the premium toggle in liveApplyKeys", () => {
        expect(adsHideFeature.liveApplyKeys).toContain("ads.promo.hidePremiumBanner");
    });
});

describe("ads-hide film offers (hideFilmOffers)", () => {
    const FILM_RULE = `ytd-watch-next-secondary-results-renderer #offer-module:has(ytd-tvfilm-offer-module-renderer), ytd-tvfilm-offer-module-renderer { display: none !important; }`;

    it("emits the offer-module rule in granular mode when hideFilmOffers is on", () => {
        const a = granular();
        a.promo.hideFilmOffers = true;
        expect(cssOf(a)).toContain(FILM_RULE);
    });

    it("does not emit the offer-module rule when hideFilmOffers is off", () => {
        const a = granular();
        a.promo.hideFilmOffers = false;
        expect(cssOf(a).find((r) => r.includes("ytd-tvfilm-offer-module-renderer"))).toBeUndefined();
    });

    it("does not emit the offer-module rule when the promo group is set to show", () => {
        const a = granular();
        a.promo.mode = "show";
        a.promo.hideFilmOffers = true;
        expect(cssOf(a).find((r) => r.includes("ytd-tvfilm-offer-module-renderer"))).toBeUndefined();
    });

    it("defaults hide the film purchase/rental offer module (curated default)", () => {
        expect(cssOf(ads())).toContain(FILM_RULE);
    });

    it("keeps the wrapper hide guarded by the tvfilm renderer (no over-hide)", () => {
        const rule = cssOf(ads()).find((r) => r.includes("ytd-tvfilm-offer-module-renderer"));
        expect(rule).toBeDefined();
        expect(rule).toContain("#offer-module:has(ytd-tvfilm-offer-module-renderer)");
    });

    it("lists the film-offer toggle in liveApplyKeys", () => {
        expect(adsHideFeature.liveApplyKeys).toContain("ads.promo.hideFilmOffers");
    });
});

describe("ads-hide partner attribution (hideSuggestedBy)", () => {
    const SUGGESTED_RULE = `ytd-watch-metadata ytd-metadata-row-container-renderer #always-shown ytd-metadata-row-renderer:has(a[href^="/watch?v="]), ytd-watch-metadata ytd-metadata-row-container-renderer #always-shown:has(> ytd-metadata-row-renderer:only-child a[href^="/watch?v="]) { display: none !important; }`;

    it("emits the always-shown attribution rule in granular mode when hideSuggestedBy is on", () => {
        const a = granular();
        a.promo.hideSuggestedBy = true;
        expect(cssOf(a)).toContain(SUGGESTED_RULE);
    });

    it("does not emit the always-shown attribution rule when hideSuggestedBy is off", () => {
        const a = granular();
        a.promo.hideSuggestedBy = false;
        expect(cssOf(a).find((r) => r.includes("#always-shown"))).toBeUndefined();
    });

    it("does not emit the always-shown attribution rule when the promo group is set to show", () => {
        const a = granular();
        a.promo.mode = "show";
        a.promo.hideSuggestedBy = true;
        expect(cssOf(a).find((r) => r.includes("#always-shown"))).toBeUndefined();
    });

    it("defaults hide the partner attribution row (curated default)", () => {
        expect(cssOf(ads())).toContain(SUGGESTED_RULE);
    });

    it("keeps the #always-shown collapse valid: :only-child, never nested :has()", () => {
        const rule = cssOf(ads()).find((r) => r.includes("#always-shown"));
        expect(rule).toBeDefined();
        expect(rule).toContain(":has(> ytd-metadata-row-renderer:only-child");
        // ! Firefox rejects :has() inside :has() and drops the whole rule — guard the regression.
        expect(rule).not.toContain(":not(:has(");
        expect(rule!.match(/:has\(/g)?.length).toBe(2);
    });

    it("lists the attribution toggle in liveApplyKeys", () => {
        expect(adsHideFeature.liveApplyKeys).toContain("ads.promo.hideSuggestedBy");
    });
});

describe("ads-hide products in video (hideVideoProducts)", () => {
    const SHELF_RULE = `.ytp-timely-shelf-overlay { display: none !important; }`;

    it("emits the timely-shelf rule in granular mode when hideVideoProducts is on", () => {
        const a = granular();
        a.promo.hideVideoProducts = true;
        expect(cssOf(a)).toContain(SHELF_RULE);
    });

    it("does not emit the timely-shelf rule when hideVideoProducts is off", () => {
        const a = granular();
        a.promo.hideVideoProducts = false;
        expect(cssOf(a).find((r) => r.includes("ytp-timely-shelf-overlay"))).toBeUndefined();
    });

    it("does not emit the timely-shelf rule when the promo group is set to show", () => {
        const a = granular();
        a.promo.mode = "show";
        a.promo.hideVideoProducts = true;
        expect(cssOf(a).find((r) => r.includes("ytp-timely-shelf-overlay"))).toBeUndefined();
    });

    it("defaults hide the products-in-video overlay (curated default)", () => {
        expect(cssOf(ads())).toContain(SHELF_RULE);
    });

    it("stays conservative: no featured-product pill or shopping cards rule", () => {
        const rule = cssOf(ads()).find((r) => r.includes("ytp-timely-shelf-overlay"));
        expect(rule).toBe(SHELF_RULE);
        expect(rule).not.toContain("ytp-featured-product");
        expect(rule).not.toContain("ytp-cards-button");
    });

    it("lists the products-in-video toggle in liveApplyKeys", () => {
        expect(adsHideFeature.liveApplyKeys).toContain("ads.promo.hideVideoProducts");
    });
});

describe("ads-hide surveys (hideInlineSurvey / hideRecommendationSurvey)", () => {
    const INLINE_RULE = `ytd-rich-section-renderer:has(ytd-inline-survey-renderer) { display: none !important; }`;
    const RECOMMENDATION_RULE = `yt-slimline-survey-view-model, .ytLockupAttachmentsViewModelAttachment:has(yt-slimline-survey-view-model), lockup-attachments-view-model:has(> .ytLockupAttachmentsViewModelAttachment:only-child):has(yt-slimline-survey-view-model) { display: none !important; }`;

    it("emits both survey rules by default (curated default)", () => {
        const css = cssOf(ads());
        expect(css).toContain(INLINE_RULE);
        expect(css).toContain(RECOMMENDATION_RULE);
    });

    it("does not emit the recommendation rule when hideRecommendationSurvey is off", () => {
        const a = granular();
        a.survey.hideRecommendationSurvey = false;
        const css = cssOf(a);
        expect(css.find((r) => r.includes("yt-slimline-survey-view-model"))).toBeUndefined();
        // * The inline star-rating toggle stays independent.
        expect(css).toContain(INLINE_RULE);
    });

    it("does not emit the inline rule when hideInlineSurvey is off", () => {
        const a = granular();
        a.survey.hideInlineSurvey = false;
        a.survey.hideRecommendationSurvey = true;
        const css = cssOf(a);
        expect(css.find((r) => r.includes("ytd-inline-survey-renderer"))).toBeUndefined();
        expect(css).toContain(RECOMMENDATION_RULE);
    });

    it("does not emit survey rules when the survey group is set to show", () => {
        const a = granular();
        a.survey.mode = "show";
        a.survey.hideInlineSurvey = true;
        a.survey.hideRecommendationSurvey = true;
        const css = cssOf(a);
        expect(css.find((r) => r.includes("ytd-inline-survey-renderer"))).toBeUndefined();
        expect(css.find((r) => r.includes("yt-slimline-survey-view-model"))).toBeUndefined();
    });

    it("never hides the video card or a rich-section for the recommendation survey", () => {
        const rule = cssOf(ads()).find((r) => r.includes("yt-slimline-survey-view-model"));
        expect(rule).toBeDefined();
        expect(rule).not.toContain("ytd-rich-item-renderer");
        expect(rule).not.toContain("ytd-rich-section-renderer");
    });

    it("lists the recommendation toggle in liveApplyKeys", () => {
        expect(adsHideFeature.liveApplyKeys).toContain("ads.survey.hideRecommendationSurvey");
    });
});

describe("ads-hide membership (hideMemberOnly + hideMemberButton)", () => {
    const GRID_RULE = `ytd-rich-item-renderer:has(badge-shape.ytBadgeShapeCommerce) { display: none !important; }`;
    const SIDEBAR_RULE = `ytd-watch-next-secondary-results-renderer yt-lockup-view-model:has(badge-shape.ytBadgeShapeCommerce) { display: none !important; }`;
    const JOIN_RULE = `ytd-watch-metadata #owner #sponsor-button { display: none !important; }`;

    it("emits the grid + watch-sidebar rules in granular mode when hideMemberOnly is on", () => {
        const a = granular();
        a.membership.hideMemberOnly = true;
        const css = cssOf(a);
        expect(css).toContain(GRID_RULE);
        expect(css).toContain(SIDEBAR_RULE);
    });

    it("does not emit member-only rules when hideMemberOnly is off", () => {
        const a = granular();
        a.membership.hideMemberOnly = false;
        expect(cssOf(a).find((r) => r.includes("ytBadgeShapeCommerce"))).toBeUndefined();
    });

    it("does not emit member-only rules when the membership group is set to show", () => {
        const a = granular();
        a.membership.mode = "show";
        a.membership.hideMemberOnly = true;
        expect(cssOf(a).find((r) => r.includes("ytBadgeShapeCommerce"))).toBeUndefined();
    });

    it("emits the Join-button rule only while hideMemberButton is on", () => {
        const a = granular();
        a.membership.hideMemberButton = true;
        expect(cssOf(a)).toContain(JOIN_RULE);
        a.membership.hideMemberButton = false;
        expect(cssOf(a)).not.toContain(JOIN_RULE);
    });

    it("does not emit the Join-button rule when the membership group is set to show", () => {
        const a = granular();
        a.membership.mode = "show";
        a.membership.hideMemberButton = true;
        expect(cssOf(a)).not.toContain(JOIN_RULE);
    });

    it("defaults hide member-only grid items and the Join button", () => {
        const css = cssOf(ads());
        expect(css).toContain(GRID_RULE);
        expect(css).toContain(SIDEBAR_RULE);
        expect(css).toContain(JOIN_RULE);
    });

    it("lists the membership toggles in liveApplyKeys", () => {
        expect(adsHideFeature.liveApplyKeys).toContain("ads.membership.hideMemberOnly");
        expect(adsHideFeature.liveApplyKeys).toContain("ads.membership.hideMemberButton");
    });
});
