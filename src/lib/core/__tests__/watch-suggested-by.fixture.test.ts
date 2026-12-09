// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { loadFixture, fixtureExists } from "./fixture-harness";
import { adsHideFeature } from "../features/ads-hide";
import { DEFAULT_SETTINGS, type AdsSettings } from "../settings";

/**
 * Fixture test for the watch-page partner attribution row ("Vorschlag von …" / "Suggested by …")
 * against a REAL captured DOM (ytd-watch-metadata of a partner-supplied video).
 *
 * Verifies:
 * 1. The attribution row lives in the always-shown metadata block
 *    (`ytd-watch-metadata ytd-metadata-row-container-renderer #always-shown ytd-metadata-row-renderer`).
 * 2. The row's content links an internal video (`a[href^="/watch?v="]`) — the language-independent
 *    anchor the CSS rule relies on.
 * 3. adsCss emits the attribution rule for hideSuggestedBy and omits it when the flag is off or
 *    the promo group is set to show.
 *
 * * DOM-Fixture: __fixtures__/watch-suggested-by.fixture.html (capture scene `watch-suggested-by`).
 * ? jsdom's selector engine (nwsapi) cannot evaluate :has() — the rule is string-asserted and the
 *   row relation is verified via the equivalent non-:has() selectors.
 */

const SUGGESTED_RULE = `ytd-watch-metadata ytd-metadata-row-container-renderer #always-shown ytd-metadata-row-renderer:has(a[href^="/watch?v="]), ytd-watch-metadata ytd-metadata-row-container-renderer #always-shown:has(> ytd-metadata-row-renderer:only-child a[href^="/watch?v="]) { display: none !important; }`;

const ads = (): AdsSettings => structuredClone(DEFAULT_SETTINGS.ads) as AdsSettings;

const cssOf = (a: AdsSettings): string[] => adsHideFeature.pages.home!.css!(a, undefined as never);

// * Fixtures are gitignored (real captured DOM) — skip the whole file on a fresh clone/CI.
describe.skipIf(!fixtureExists("watch-suggested-by"))("watch suggested-by fixture", () => {
    it("places the attribution row in the always-shown metadata block", () => {
        loadFixture("watch-suggested-by");

        // ? nwsapi (jsdom) mis-resolves long descendant chains and #id lookups inside custom
        //   elements (querySelector returns null while querySelectorAll finds the match) — stay on
        //   simple selectors and element-scoped traversal.
        const row = document.querySelectorAll("#always-shown ytd-metadata-row-renderer")[0] ?? null;
        expect(row).not.toBeNull();
        expect(row!.closest("ytd-watch-metadata")).not.toBeNull();
        expect(row!.closest("ytd-metadata-row-container-renderer")).not.toBeNull();
        expect(row!.querySelector("h4")?.textContent ?? "").toMatch(/Vorschlag von|Suggested by/u);
    });

    it("anchors the row on an internal video link (the CSS rule's hook)", () => {
        loadFixture("watch-suggested-by");

        const row = document.querySelectorAll("#always-shown ytd-metadata-row-renderer")[0] ?? null;
        const href = row?.querySelector("a")?.getAttribute("href") ?? "";
        expect(href.startsWith("/watch?v=")).toBe(true);
    });

    it("emits the rule only in granular mode with hideSuggestedBy on", () => {
        const on = ads();
        on.promo.mode = "granular";
        on.promo.hideSuggestedBy = true;
        expect(cssOf(on)).toContain(SUGGESTED_RULE);

        const off = ads();
        off.promo.mode = "granular";
        off.promo.hideSuggestedBy = false;
        expect(cssOf(off).find((rule) => rule.includes("#always-shown"))).toBeUndefined();

        const show = ads();
        show.promo.mode = "show";
        show.promo.hideSuggestedBy = true;
        expect(cssOf(show).find((rule) => rule.includes("#always-shown"))).toBeUndefined();
    });
});
