// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { loadFixture, fixtureExists } from "./fixture-harness";
import { adsHideFeature } from "../features/ads-hide";
import { DEFAULT_SETTINGS, type AdsSettings } from "../settings";

/**
 * Fixture test for the in-player "products in video" shopping overlay against the reported live
 * player DOM (de-DE, user-reported 2026-12-09).
 *
 * Verifies:
 * 1. The shelf lives in `.ytp-timely-shelf-overlay` inside `#movie_player` and contains the
 *    shopping host + the "Produkte im Video" text.
 * 2. adsCss emits the shelf rule for hideVideoProducts and omits it when the flag is off or the
 *    promo group is set to show.
 * 3. The rule stays conservative (no featured-product pill, no shopping cards button).
 *
 * * DOM-Fixture: __fixtures__/watch-timely-shelf.fixture.html (user-reported live-DOM snippet).
 */

const SHELF_RULE = `.ytp-timely-shelf-overlay { display: none !important; }`;

const ads = (): AdsSettings => structuredClone(DEFAULT_SETTINGS.ads) as AdsSettings;

const cssOf = (a: AdsSettings): string[] => adsHideFeature.pages.home!.css!(a, undefined as never);

// * Fixtures are gitignored (real captured DOM) — skip the whole file on a fresh clone/CI.
describe.skipIf(!fixtureExists("watch-timely-shelf"))("watch timely shelf fixture", () => {
    it("places the shelf inside #movie_player with the shopping host and text", () => {
        loadFixture("watch-timely-shelf");

        const player = document.querySelector("#movie_player");
        expect(player).not.toBeNull();

        const shelf = player!.querySelector(".ytp-timely-shelf-overlay");
        expect(shelf).not.toBeNull();
        expect(shelf!.querySelector("yt-shopping-timely-shelf-content-view-model")).not.toBeNull();
        expect(shelf!.textContent).toMatch(/Produkte im Video/u);
    });

    it("emits the shelf rule only in granular mode with hideVideoProducts on", () => {
        const on = ads();
        on.promo.mode = "granular";
        on.promo.hideVideoProducts = true;
        expect(cssOf(on)).toContain(SHELF_RULE);

        const off = ads();
        off.promo.mode = "granular";
        off.promo.hideVideoProducts = false;
        expect(cssOf(off).find((rule) => rule.includes("ytp-timely-shelf-overlay"))).toBeUndefined();

        const show = ads();
        show.promo.mode = "show";
        show.promo.hideVideoProducts = true;
        expect(cssOf(show).find((rule) => rule.includes("ytp-timely-shelf-overlay"))).toBeUndefined();
    });

    it("defaults to hiding the shelf (curated default) and stays conservative", () => {
        const rule = cssOf(ads()).find((r) => r.includes("ytp-timely-shelf-overlay"));
        expect(rule).toBe(SHELF_RULE);
        expect(rule).not.toContain("ytp-featured-product");
        expect(rule).not.toContain("ytp-cards-button");
    });
});
