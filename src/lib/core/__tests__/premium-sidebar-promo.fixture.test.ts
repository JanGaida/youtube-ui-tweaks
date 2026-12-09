// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { loadFixture, fixtureExists } from "./fixture-harness";
import { adsHideFeature } from "../features/ads-hide";
import { DEFAULT_SETTINGS, type AdsSettings } from "../settings";

/**
 * Fixture test for the watch-sidebar Premium suggestion lockup against a REAL user-reported DOM
 * (live lockup structure, captured 2026-11-23 from the watch recommendation sidebar, de-DE).
 *
 * Verifies:
 * 1. The Premium card carries three /premium anchors inside exactly one bare
 *    yt-lockup-view-model inside ytd-watch-next-secondary-results-renderer.
 * 2. The card ALSO carries the generic ytBadgeShapePromoted badge — the fixture documents why
 *    the rule anchors on /premium instead of that badge (the badge is owned by hideBigScreenAds
 *    for all promoted content, not just Premium).
 * 3. The synthetic control lockup has no /premium anchor (the no-over-hide assertion).
 * 4. adsCss emits the sidebar rule for hidePremiumBanner.
 *
 * * DOM-Fixture: __fixtures__/premium-sidebar-promo.fixture.html (captured 2026-11-23, locale=de-DE,
 *   user-reported live DOM + sidebar wrapper + synthetic control lockup).
 * ? jsdom's selector engine (nwsapi) cannot evaluate :has() — the rule is string-asserted and the
 *   :has()-anchored subtree relation is verified via the equivalent non-:has() selector.
 */

const SIDEBAR_RULE = `ytd-watch-next-secondary-results-renderer yt-lockup-view-model:has(a[href*="/premium"]) { display: none !important; }`;

const ads = (): AdsSettings => structuredClone(DEFAULT_SETTINGS.ads) as AdsSettings;

// * Fixtures are gitignored (real captured DOM) — skip the whole file on a fresh clone/CI.
describe.skipIf(!fixtureExists("premium-sidebar-promo"))("premium sidebar promo fixture", () => {
    it("carries the /premium anchors inside exactly one sidebar lockup", () => {
        loadFixture("premium-sidebar-promo");
        expect(document.querySelectorAll("ytd-watch-next-secondary-results-renderer").length).toBe(1);
        expect(document.querySelectorAll("ytd-watch-next-secondary-results-renderer a[href*='/premium']").length).toBe(
            3,
        );

        const promo = document
            .querySelector("ytd-watch-next-secondary-results-renderer a[href*='/premium']")!
            .closest("yt-lockup-view-model");
        expect(promo).not.toBeNull();
        expect(promo!.querySelectorAll("a[href*='/premium']").length).toBe(3);
    });

    it("documents the generic promoted badge the rule deliberately does NOT anchor on", () => {
        loadFixture("premium-sidebar-promo");
        const promo = document
            .querySelector("ytd-watch-next-secondary-results-renderer a[href*='/premium']")!
            .closest("yt-lockup-view-model")!;
        expect(promo.querySelector("badge-shape.ytBadgeShapePromoted")).not.toBeNull();
    });

    it("keeps the control lockup free of /premium anchors (no over-hide)", () => {
        loadFixture("premium-sidebar-promo");
        const lockups = [
            ...document.querySelectorAll("ytd-watch-next-secondary-results-renderer yt-lockup-view-model"),
        ];
        expect(lockups.length).toBe(2);

        const control = lockups.find((lockup) => !lockup.querySelector("a[href*='/premium']"));
        expect(control).toBeDefined();
        expect(control!.querySelector("a[href*='/watch']")).not.toBeNull();
        expect(control!.querySelector("a[href*='/premium']")).toBeNull();
    });

    it("adsCss emits the sidebar rule for this fixture's anchor", () => {
        const a = ads();
        a.promo.mode = "granular";
        a.promo.hidePremiumBanner = true;
        const css = adsHideFeature.pages.home!.css!(a, undefined as never);
        expect(css).toContain(SIDEBAR_RULE);
    });
});
