// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { loadFixture, fixtureExists } from "./fixture-harness";
import { adsHideFeature } from "../features/ads-hide";
import { DEFAULT_SETTINGS, type AdsSettings } from "../settings";

/**
 * Fixture test for the watch-sidebar film/series purchase & rental offer module against a REAL
 * captured DOM (watch sidebar of a TV/film clip, de-DE).
 *
 * Verifies:
 * 1. The offer module (`ytd-tvfilm-offer-module-renderer`) sits inside the `#offer-module` wrapper
 *    within `ytd-watch-next-secondary-results-renderer`.
 * 2. At least one regular recommendation lockup exists outside the wrapper (no-over-hide control).
 * 3. adsCss emits the offer-module rule for hideFilmOffers and omits it when the flag is off or
 *    the promo group is set to show.
 *
 * * DOM-Fixture: __fixtures__/tvfilm-offer-module.fixture.html (captured from
 *   https://www.youtube.com/watch?v=UOuZ0gUNd84, region/account with purchase availability).
 * ? jsdom's selector engine (nwsapi) cannot evaluate :has() — the rule is string-asserted and the
 *   wrapper relation is verified via the equivalent non-:has() selectors.
 */

const FILM_RULE = `ytd-watch-next-secondary-results-renderer #offer-module:has(ytd-tvfilm-offer-module-renderer), ytd-tvfilm-offer-module-renderer { display: none !important; }`;

const ads = (): AdsSettings => structuredClone(DEFAULT_SETTINGS.ads) as AdsSettings;

// * Fixtures are gitignored (real captured DOM) — skip the whole file on a fresh clone/CI.
describe.skipIf(!fixtureExists("tvfilm-offer-module"))("tvfilm offer module fixture", () => {
    it("places the offer module inside the sidebar's #offer-module wrapper", () => {
        loadFixture("tvfilm-offer-module");

        const renderer = document.querySelector("ytd-watch-next-secondary-results-renderer");
        expect(renderer).not.toBeNull();

        const wrapper = renderer!.querySelector("#offer-module");
        expect(wrapper).not.toBeNull();
        expect(wrapper!.querySelector("ytd-tvfilm-offer-module-renderer")).not.toBeNull();
    });

    it("keeps the module's heading and purchase CTA inside the wrapper", () => {
        loadFixture("tvfilm-offer-module");

        const module = document.querySelector(
            "ytd-watch-next-secondary-results-renderer #offer-module ytd-tvfilm-offer-module-renderer",
        );
        expect(module).not.toBeNull();
        expect(module!.querySelector("#header")).not.toBeNull();
        expect(module!.querySelector("a[href*='/show/']")).not.toBeNull();
        expect(module!.textContent).toContain("Kaufen");
    });

    it("keeps at least one regular recommendation outside the wrapper (no over-hide)", () => {
        loadFixture("tvfilm-offer-module");

        const lockups = [
            ...document.querySelectorAll("ytd-watch-next-secondary-results-renderer yt-lockup-view-model"),
        ];
        const controls = lockups.filter((lockup) => !lockup.closest("#offer-module"));
        expect(controls.length).toBeGreaterThan(0);
        expect(controls[0]!.querySelector("a[href*='/watch']")).not.toBeNull();
    });

    it("emits the rule only in granular mode with hideFilmOffers on", () => {
        const on = ads();
        on.promo.mode = "granular";
        on.promo.hideFilmOffers = true;
        expect(adsHideFeature.pages.home!.css!(on, undefined as never)).toContain(FILM_RULE);

        const off = ads();
        off.promo.mode = "granular";
        off.promo.hideFilmOffers = false;
        expect(
            adsHideFeature.pages.home!.css!(off, undefined as never).find((rule) =>
                rule.includes("ytd-tvfilm-offer-module-renderer"),
            ),
        ).toBeUndefined();

        const show = ads();
        show.promo.mode = "show";
        show.promo.hideFilmOffers = true;
        expect(
            adsHideFeature.pages.home!.css!(show, undefined as never).find((rule) =>
                rule.includes("ytd-tvfilm-offer-module-renderer"),
            ),
        ).toBeUndefined();
    });
});
