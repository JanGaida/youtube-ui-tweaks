// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { hideAds, restoreAds } from "../ads";
import { DEFAULT_SETTINGS, type Settings } from "../settings";

/**
 * `hideAds` DOM-pass mode gating (virtual overwrite).
 *
 * The CSS :has() rules are string-tested in ads-hide.test.ts; this file covers the only two
 * selectors that still need a DOM pass (Shorts title match + member-only shelf text fallback).
 * `show` must never hide, `hide` must hide even when the stored flag is false, `granular` must
 * follow the stored flag.
 */

const settings = (): Settings => structuredClone(DEFAULT_SETTINGS) as Settings;

const isMarked = (selector: string): boolean =>
    document.querySelector<HTMLElement>(selector)?.dataset.ytTweaksHidden === "1";

const SHORTS =
    '<ytd-rich-section-renderer id="shorts"><ytd-rich-shelf-renderer><div id="rich-shelf-header">' +
    '<span id="title">Shorts</span></div></ytd-rich-shelf-renderer></ytd-rich-section-renderer>';
const MEMBER = '<ytd-rich-section-renderer id="member"><span>Members only</span></ytd-rich-section-renderer>';

describe("hideAds group modes", () => {
    beforeEach(() => {
        document.body.innerHTML = "";
    });

    it("show never hides the shorts or member-only shelf, even with flags true", () => {
        document.body.innerHTML = SHORTS + MEMBER;
        const s = settings();
        s.ads.shelves.mode = "show";
        s.ads.membership.mode = "show";
        s.ads.shelves.hideShortsShelf = true;
        s.ads.membership.hideMemberOnly = true;

        hideAds(s, "en");

        expect(isMarked("#shorts")).toBe(false);
        expect(isMarked("#member")).toBe(false);
    });

    it("hide hides both shelves even when the stored flags are false", () => {
        document.body.innerHTML = SHORTS + MEMBER;
        const s = settings();
        s.ads.shelves.mode = "hide";
        s.ads.membership.mode = "hide";
        s.ads.shelves.hideShortsShelf = false;
        s.ads.membership.hideMemberOnly = false;

        hideAds(s, "en");

        expect(isMarked("#shorts")).toBe(true);
        expect(isMarked("#member")).toBe(true);
    });

    it("re-hides a shelf after Polymer resets the inline display while the marker survives", () => {
        document.body.innerHTML = SHORTS + MEMBER;
        const s = settings();
        s.ads.shelves.mode = "hide";
        s.ads.membership.mode = "hide";

        hideAds(s, "en");
        const shorts = document.querySelector<HTMLElement>("#shorts")!;
        const member = document.querySelector<HTMLElement>("#member")!;
        expect(shorts.style.display).toBe("none");
        expect(member.style.display).toBe("none");

        // * Simulated Polymer re-render: inline style is dropped, our marker stays behind.
        shorts.style.display = "";
        member.style.display = "";
        expect(isMarked("#shorts")).toBe(true);

        hideAds(s, "en");

        expect(shorts.style.display).toBe("none");
        expect(member.style.display).toBe("none");
    });

    it("restore removes the marker and the inline display", () => {
        document.body.innerHTML = SHORTS + MEMBER;
        const s = settings();
        s.ads.shelves.mode = "hide";
        s.ads.membership.mode = "hide";

        hideAds(s, "en");
        restoreAds();

        for (const selector of ["#shorts", "#member"]) {
            const el = document.querySelector<HTMLElement>(selector)!;
            expect(el.style.display).toBe("");
            expect(isMarked(selector)).toBe(false);
        }
    });

    it("granular follows the stored flags", () => {
        document.body.innerHTML = SHORTS + MEMBER;
        const s = settings();
        s.ads.shelves.mode = "granular";
        s.ads.membership.mode = "granular";
        s.ads.shelves.hideShortsShelf = false;
        s.ads.membership.hideMemberOnly = false;

        hideAds(s, "en");
        expect(isMarked("#shorts")).toBe(false);
        expect(isMarked("#member")).toBe(false);

        restoreAds();
        s.ads.shelves.hideShortsShelf = true;
        s.ads.membership.hideMemberOnly = true;
        hideAds(s, "en");
        expect(isMarked("#shorts")).toBe(true);
        expect(isMarked("#member")).toBe(true);
    });
});
