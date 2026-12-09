// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fixtureExists, loadFixture } from "./fixture-harness";
import { previewDelayFeature, restorePreviewDelay } from "../features/preview-delay";
import type { PageCtx } from "../page";
import type { Settings } from "../settings";
import { DEFAULT_SETTINGS } from "../settings";

/**
 * Fixture test for the preview-delay same-card re-entry guard (nested transitions + overlay).
 *
 * * DOM-Fixture: __fixtures__/home-grid-item.fixture.html — real lockup DOM with the thumbnail
 *   touch-feedback shape and the title/metadata as siblings (selector boundary: light DOM).
 * ! Fixtures are gitignored; the file skips itself on a fresh clone/CI.
 *
 * The preview itself (`#video-preview`) is a body-level overlay that real YouTube injects; the
 * fixture does not contain it, so the test appends a stand-in and drives the boundary events
 * that the browser emits when the pointer moves from the overlay to the card's metadata.
 */

const GATE_ATTR = "data-yt-tweaks-preview-gate";
const PREVIEW_ID = "video-preview";
const ITEM_SELECTOR = "ytd-rich-item-renderer";

/** Arms every fixture item through the home-page run pass with the smallest valid custom delay. */
function runDelay(customMs = 100): void {
    const settings = structuredClone(DEFAULT_SETTINGS) as Settings;
    settings.previewDelay = { preset: "custom", customMs };
    previewDelayFeature.pages.home!.run!({ page: "home", locale: "de", settings } as PageCtx);
}

/** Appends the body-level preview overlay stand-in and returns it. */
function makePreview(): HTMLElement {
    const preview = document.createElement("div");
    preview.id = PREVIEW_ID;
    preview.appendChild(document.createElement("video"));
    document.body.appendChild(preview);
    return preview;
}

/** Dispatches the boundary event the browser fires when the pointer enters the item. */
function enter(item: HTMLElement, relatedTarget: EventTarget | null): void {
    item.dispatchEvent(new MouseEvent("pointerenter", { relatedTarget, bubbles: false }));
}

/** Returns the first two regular video grid items (the fixture also has ad slots and a shorts shelf). */
function gridItems(): [HTMLElement, HTMLElement] {
    // ! The 2026-11-23 capture leads with an in-feed AD whose metadata uses the ad view-models
    //   (no `.ytLockupMetadataViewModelTitle`), so filter by structure instead of DOM order.
    const items = Array.from(document.querySelectorAll<HTMLElement>(ITEM_SELECTOR)).filter(
        (item) =>
            item.querySelector(".ytLockupMetadataViewModelTitle") !== null &&
            item.querySelector("yt-thumbnail-view-model") !== null,
    );
    return [items[0]!, items[1]!];
}

describe.skipIf(!fixtureExists("home-grid-item"))("preview-delay same-card re-entry guard", () => {
    let preview: HTMLElement;

    beforeEach(() => {
        restorePreviewDelay();
        vi.useFakeTimers();
        loadFixture("home-grid-item");
        preview = makePreview();
    });

    afterEach(() => {
        restorePreviewDelay();
        vi.useRealTimers();
        document.body.innerHTML = "";
    });

    it("keeps the delay and the lifted gate across same-card transitions", () => {
        runDelay();
        const [first] = gridItems();
        const video = preview.querySelector("video")!;
        const thumb = first.querySelector<HTMLElement>("yt-thumbnail-view-model")!;
        const title = first.querySelector<HTMLElement>(".ytLockupMetadataViewModelTitle")!;

        // * Boot arms the item without gating: the gate is only needed while a delay is pending.
        expect(document.documentElement.hasAttribute(GATE_ATTR)).toBe(false);
        expect(first.getAttribute("data-yt-tweaks-preview")).toBe("armed");

        // * First hover starts the delay and applies the gate.
        enter(first, null);
        expect(first.getAttribute("data-yt-tweaks-preview")).toBe("pending");
        expect(document.documentElement.hasAttribute(GATE_ATTR)).toBe(true);

        // * Nested boundary crossing mid-delay (thumbnail → title) must NOT restart the timer:
        //   40 ms + 60 ms after the original enter the gate lifts.
        vi.advanceTimersByTime(40);
        enter(title, thumb);
        expect(first.getAttribute("data-yt-tweaks-preview")).toBe("pending");
        vi.advanceTimersByTime(60);
        expect(first.getAttribute("data-yt-tweaks-preview")).toBe("shown");
        expect(document.documentElement.hasAttribute(GATE_ATTR)).toBe(false);

        // * Nested boundary crossing after the lift (title → metadata) keeps the preview.
        enter(title, first.querySelector<HTMLElement>(".ytLockupMetadataViewModelMetadata"));
        expect(first.getAttribute("data-yt-tweaks-preview")).toBe("shown");
        expect(document.documentElement.hasAttribute(GATE_ATTR)).toBe(false);

        // * Overlay → title/metadata of the SAME card: no re-gate, no restart.
        enter(first, video);
        expect(first.getAttribute("data-yt-tweaks-preview")).toBe("shown");
        expect(document.documentElement.hasAttribute(GATE_ATTR)).toBe(false);

        // * Genuine re-entry from outside the card restarts the delay.
        enter(first, document.body);
        expect(first.getAttribute("data-yt-tweaks-preview")).toBe("pending");
        expect(document.documentElement.hasAttribute(GATE_ATTR)).toBe(true);
    });

    it("restarts for a different card even when the pointer came from the overlay", () => {
        runDelay();
        const [first, second] = gridItems();

        enter(first, null);
        vi.advanceTimersByTime(100);
        expect(document.documentElement.hasAttribute(GATE_ATTR)).toBe(false);

        enter(second, preview);
        expect(second.getAttribute("data-yt-tweaks-preview")).toBe("pending");
        expect(document.documentElement.hasAttribute(GATE_ATTR)).toBe(true);
    });
});
