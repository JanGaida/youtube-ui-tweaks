// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { loadFixture, fixtureExists } from "./fixture-harness";
import { adsHideFeature } from "../features/ads-hide";
import { DEFAULT_SETTINGS, type AdsSettings } from "../settings";

/**
 * Fixture test for the recommendation-survey hide against a live YouTube DOM
 * ("Wie hilfreich ist diese Empfehlung?", user-reported 2026-11-17, locale=de-DE).
 *
 * Verifies:
 * 1. The survey lives as a lockup attachment INSIDE the grid card
 *    (`ytd-rich-item-renderer > … > lockup-attachments-view-model >
 *    .ytLockupAttachmentsViewModelAttachment > yt-slimline-survey-view-model`) — the anchor
 *    the CSS rules match on.
 * 2. The card itself (title + thumbnail) stays part of the fixture, so the rule must never
 *    target `ytd-rich-item-renderer` (it would remove the whole video).
 * 3. adsCss emits the recommendation-survey rule for this anchor structure.
 *
 * * DOM-Fixture: __fixtures__/recommendation-survey.fixture.html (raw DOM paste, user-provided).
 * ? jsdom's selector engine (nwsapi) cannot evaluate :has() — the rules are string-asserted and
 *   the :has()-anchored subtree relation is verified via the equivalent non-:has() selector.
 */

const RECOMMENDATION_RULE = `yt-slimline-survey-view-model, .ytLockupAttachmentsViewModelAttachment:has(yt-slimline-survey-view-model), lockup-attachments-view-model:has(> .ytLockupAttachmentsViewModelAttachment:only-child):has(yt-slimline-survey-view-model) { display: none !important; }`;

const ads = (): AdsSettings => structuredClone(DEFAULT_SETTINGS.ads) as AdsSettings;

// * Fixtures are gitignored (real captured DOM) — skip the whole file on a fresh clone/CI.
describe.skipIf(!fixtureExists("recommendation-survey"))("recommendation-survey fixture", () => {
    it("carries exactly one survey inside the card's lockup attachments", () => {
        loadFixture("recommendation-survey");
        expect(document.querySelectorAll("ytd-rich-item-renderer").length).toBe(1);
        expect(
            document.querySelectorAll(
                "ytd-rich-item-renderer yt-lockup-view-model lockup-attachments-view-model yt-slimline-survey-view-model",
            ).length,
        ).toBe(1);
        expect(
            document.querySelectorAll(
                "lockup-attachments-view-model > .ytLockupAttachmentsViewModelAttachment > yt-slimline-survey-view-model",
            ).length,
        ).toBe(1);
    });

    it("keeps the video card (title + thumbnail) in the fixture", () => {
        loadFixture("recommendation-survey");
        const item = document.querySelector("ytd-rich-item-renderer")!;
        expect(item.querySelector(".ytLockupMetadataViewModelTitle")).not.toBeNull();
        expect(item.querySelector("yt-thumbnail-view-model img")).not.toBeNull();
    });

    it("adsCss emits the recommendation-survey rule for this anchor", () => {
        const a = ads();
        a.survey.mode = "granular";
        a.survey.hideRecommendationSurvey = true;
        // * Isolate the new rule from the legacy inline-survey rule.
        a.survey.hideInlineSurvey = false;
        const css = adsHideFeature.pages.home!.css!(a, undefined as never);
        expect(css).toContain(RECOMMENDATION_RULE);
        expect(css.find((rule) => rule.includes("yt-slimline-survey-view-model"))).not.toContain(
            "ytd-rich-item-renderer",
        );
    });

    it("does not emit the recommendation-survey rule when the toggle is off", () => {
        const a = ads();
        a.survey.mode = "granular";
        a.survey.hideRecommendationSurvey = false;
        const css = adsHideFeature.pages.home!.css!(a, undefined as never);
        expect(css.find((rule) => rule.includes("yt-slimline-survey-view-model"))).toBeUndefined();
    });
});
