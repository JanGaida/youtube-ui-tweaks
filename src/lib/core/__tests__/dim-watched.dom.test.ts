// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { dimWatchedFeature, restoreDimWatched } from "../features/dim-watched";
import { DEFAULT_SETTINGS, type Settings } from "../settings";

/**
 * DOM regression tests for the dim-watched late-hydration bug (KOR-1).
 *
 * ! Real YouTube renders the card first and stamps the watched-progress overlay asynchronously
 *   afterwards. The pass must therefore NOT freeze an item without an overlay (or below the
 *   first step) with a permanent marker — otherwise it stays undimmed forever.
 */

/** Item WITHOUT a progress overlay yet (pre-hydration). */
const BARE_ITEM = `
<ytd-rich-item-renderer>
    <div class="ytThumbnailViewModelHost"></div>
    <div class="ytLockupViewModelMetadata"></div>
</ytd-rich-item-renderer>`;

/** Overlay markup with the given watched-progress percentage. */
function overlayHtml(percent: number): string {
    return `
    <div class="ytThumbnailOverlayProgressBarHost">
        <div class="ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment" style="width: ${percent}%"></div>
    </div>`;
}

function runDim(steps: Settings["dimWatched"]["progressSteps"]): void {
    const settings = structuredClone(DEFAULT_SETTINGS) as Settings;
    settings.dimWatched.brightness = "medium";
    settings.dimWatched.progressSteps = steps;
    dimWatchedFeature.pages.home!.run!({ page: "home", locale: "de", settings } as never);
}

function item(): HTMLElement {
    return document.querySelector<HTMLElement>("ytd-rich-item-renderer")!;
}

function marker(): string | null {
    return item().getAttribute("data-yt-tweaks-dim");
}

afterEach(() => {
    restoreDimWatched();
    document.body.innerHTML = "";
});

describe("dim-watched late hydration (KOR-1)", () => {
    it("dims an item once the progress overlay appears on a later pass", () => {
        document.body.innerHTML = BARE_ITEM;
        runDim(4);
        expect(marker()).toBeNull();

        // * Overlay + progress arrive after the first pass.
        item().querySelector(".ytThumbnailViewModelHost")!.innerHTML = overlayHtml(50);
        runDim(4);

        expect(marker()).toBe("dimmed-50");
    });

    it("re-evaluates a below-first-step item when its progress grows", () => {
        document.body.innerHTML = BARE_ITEM;
        item().querySelector(".ytThumbnailViewModelHost")!.innerHTML = overlayHtml(10);

        runDim(4);
        // * 10% < first step (25%) → no veil, and crucially NO permanent marker.
        expect(marker()).toBeNull();

        item().querySelector<HTMLElement>(".ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment")!.style.width =
            "50%";
        runDim(4);

        expect(marker()).toBe("dimmed-50");
    });

    it("keeps a real dim bucket final (idempotent, no re-evaluation)", () => {
        document.body.innerHTML = BARE_ITEM;
        item().querySelector(".ytThumbnailViewModelHost")!.innerHTML = overlayHtml(50);

        runDim(4);
        expect(marker()).toBe("dimmed-50");

        // * A removed overlay must NOT clear an already-applied dim bucket.
        item().querySelector(".ytThumbnailOverlayProgressBarHost")!.remove();
        runDim(4);
        expect(marker()).toBe("dimmed-50");
    });
});
