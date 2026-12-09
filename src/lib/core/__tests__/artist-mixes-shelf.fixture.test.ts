// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { loadFixture, fixtureExists } from "./fixture-harness";
import { adsHideFeature } from "../features/ads-hide";
import { DEFAULT_SETTINGS, type AdsSettings } from "../settings";

/**
 * Fixture test for the mix-shelf hide against a live YouTube DOM
 * ("Empfohlene Künstler-Mixe", user-reported 2026-11-16, locale=de-DE).
 *
 * Verifies:
 * 1. The fixture carries one mix shelf with six mix anchors (image + title link per item) — the
 *    structural marker the CSS rule :has() matches on (`a[href*="&start_radio=1"]`,
 *    language-independent).
 * 2. The mix anchors sit inside the outer rich-section wrapper — the non-:has() equivalent of
 *    the emitted rule selector.
 * 3. adsCss emits the mix shelf rule for this fixture's anchor structure.
 *
 * * DOM-Fixture: __fixtures__/artist-mixes-shelf.fixture.html (raw DOM paste, user-provided).
 * ? jsdom's selector engine (nwsapi) cannot evaluate :has() — the rule is string-asserted and
 *   the :has()-anchored subtree relation is verified via the equivalent non-:has() selector.
 */

const MIX_RULE = `ytd-rich-section-renderer:has(ytd-rich-shelf-renderer a[href*="&start_radio=1"]) { display: none !important; }`;

const ads = (): AdsSettings => structuredClone(DEFAULT_SETTINGS.ads) as AdsSettings;

// * Fixtures are gitignored (real captured DOM) — skip the whole file on a fresh clone/CI.
describe.skipIf(!fixtureExists("artist-mixes-shelf"))("artist-mixes-shelf fixture", () => {
    it("the fixture carries exactly one mix shelf with six mix anchors", () => {
        loadFixture("artist-mixes-shelf");
        expect(document.querySelectorAll("ytd-rich-section-renderer ytd-rich-shelf-renderer").length).toBe(1);
        expect(document.querySelectorAll('ytd-rich-shelf-renderer a[href*="&start_radio=1"]').length).toBe(6);
    });

    it("the mix anchors sit inside the outer rich-section wrapper (non-:has() equivalent)", () => {
        loadFixture("artist-mixes-shelf");
        expect(
            document.querySelectorAll('ytd-rich-section-renderer ytd-rich-shelf-renderer a[href*="&start_radio=1"]')
                .length,
        ).toBe(6);
    });

    it("adsCss emits the mix shelf rule for this fixture's anchor", () => {
        const a = ads();
        a.shelves.mode = "granular";
        a.shelves.hideMixShelves = true;
        const css = adsHideFeature.pages.home!.css!(a, undefined as never);
        expect(css).toContain(MIX_RULE);
    });
});
