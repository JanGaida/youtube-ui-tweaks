// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { loadFixture, fixtureExists } from "./fixture-harness";
import { DEFAULT_SETTINGS, type Settings } from "../settings";
import { mastheadButtonsFeature } from "../features/masthead-buttons";
import { restoreMasthead } from "../masthead";
import type { PageCtx } from "../page";

/**
 * Replacement home button for logoMode "custom-home" (design-contracts.md).
 *
 * The home button is owned by the "left" masthead segment (leftEnabled), NOT by the
 * custom-buttons segment: it must render even when buttonsEnabled is off, and it gets its own
 * bar so leftBarAlign cannot move it away from the native logo position.
 *
 * Fixtures are gitignored, so the whole suite skips on a fresh clone/CI.
 */
function run(settings: Settings): void {
    const ctx: PageCtx = { page: "home", locale: "de", settings };
    mastheadButtonsFeature.pages["*"]?.run?.(ctx);
}

describe.skipIf(!fixtureExists("masthead"))("masthead replacement home button", () => {
    let settings: Settings;

    beforeEach(() => {
        loadFixture("masthead");
        restoreMasthead();
        settings = structuredClone(DEFAULT_SETTINGS);
        settings.styling.masthead.buttonsEnabled = false;
        settings.styling.masthead.logoMode = "custom-home";
        settings.styling.masthead.leftEnabled = true;
    });

    it("injects the home button in its own bar when custom-home is active", () => {
        run(settings);

        const bar = document.getElementById("yt-tweaks-homebar");
        expect(bar).toBeTruthy();
        expect(bar!.style.display).toBe("flex");
        expect(bar!.style.marginRight).toBe("auto");

        const link = bar!.querySelector<HTMLAnchorElement>('a[href="/"]');
        expect(link).toBeTruthy();
        expect(link!.getAttribute("aria-label")).toBe("Startseite");
        expect(link!.querySelector("svg path")).toBeTruthy();

        // * buttonsEnabled off → the right bar stays hidden, the left bar stays empty.
        expect(document.getElementById("yt-tweaks-rightbar")!.style.display).toBe("none");
        expect(document.getElementById("yt-tweaks-leftbar")!.style.display).toBe("none");
    });

    it("does not inject the home button when the left segment is off", () => {
        settings.styling.masthead.leftEnabled = false;
        run(settings);

        expect(document.getElementById("yt-tweaks-homebar")).toBeNull();
    });

    it("keeps the home bar before the left custom-button bar", () => {
        settings.styling.masthead.buttonsEnabled = true;
        settings.styling.masthead.historyButton = "left";
        run(settings);

        const homeBar = document.getElementById("yt-tweaks-homebar")!;
        const leftBar = document.getElementById("yt-tweaks-leftbar")!;
        expect(homeBar.compareDocumentPosition(leftBar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(leftBar.querySelector('a[href="/feed/history"]')).toBeTruthy();
        expect(homeBar.style.marginRight).toBe("0px");
    });

    it("removes the home bar on restore", () => {
        run(settings);
        expect(document.getElementById("yt-tweaks-homebar")).toBeTruthy();

        restoreMasthead();

        expect(document.getElementById("yt-tweaks-homebar")).toBeNull();
        expect(document.getElementById("yt-tweaks-leftbar")).toBeNull();
    });

    it("live-applies logoMode and leftEnabled changes", () => {
        expect(mastheadButtonsFeature.liveApplyKeys).toContain("styling.masthead.leftEnabled");
        expect(mastheadButtonsFeature.liveApplyKeys).toContain("styling.masthead.logoMode");
    });
});
