// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { processAutoSyncBadge, restoreAutoSyncBadge } from "../badge";
import { autoSyncBadgeFeature } from "../features/auto-sync-badge";
import { DEFAULT_SETTINGS, type Settings, type AutoSyncBadgeSettings } from "../settings";
import type { PageCtx } from "../page";

/**
 * Tests for the auto-sync-badge DOM pass (standard | hidden | integrated).
 *
 * ! DOM shape from a live YouTube grid item (2026-11-18): the auto-sync badge row uses
 *   `...MetadataRowWrap` (the 2026-08 capture used `...MetadataRowMetadataRowWrap`) and the
 *   label is "Synchronisiert" (previously "Automatisch synchronisiert"). Both captures share
 *   the same sync glyph path, which is what the feature keys on.
 */

/** Native auto-sync glyph path (identical in the 2026-08 and 2026-11 captures). */
const SYNC_PATH =
    "M19.4.2a1 1 0 00-.2 1.4 9 9 0 01-.022 10.83 1 1 0 001.595 1.206A11 11 0 0020.8.4a1 1 0 00-1.4-.2ZM10 2a5 5 0 100 10 5 5 0 000-10Z";

const ITEM = `
<div class="ytLockupViewModelHost ytLockupViewModelVertical">
    <yt-thumbnail-view-model class="ytThumbnailViewModelHost">
        <yt-thumbnail-bottom-overlay-view-model class="ytThumbnailBottomOverlayViewModelHost">
            <div class="ytThumbnailBottomOverlayViewModelBadgeContainer ytThumbnailBottomOverlayViewModelBadgeContainerLarge">
                <yt-thumbnail-badge-view-model class="ytThumbnailBadgeViewModelHost ytThumbnailBottomOverlayViewModelBadge">
                    <badge-shape class="ytBadgeShapeHost ytBadgeShapeThumbnailDefault ytBadgeShapeThumbnailBadge ytBadgeShapeModern ytBadgeShapeTypography" role="img" aria-label="15 Minuten, 38 Sekunden">
                        <div class="ytBadgeShapeText" aria-hidden="true">15:38</div>
                    </badge-shape>
                </yt-thumbnail-badge-view-model>
            </div>
        </yt-thumbnail-bottom-overlay-view-model>
    </yt-thumbnail-view-model>
    <div class="ytLockupViewModelMetadata">
        <yt-content-metadata-view-model class="ytContentMetadataViewModelHost">
            <div class="ytContentMetadataViewModelMetadataRow ytContentMetadataViewModelMetadataRowWrap" role="group">
                <div class="ytContentMetadataViewModelBadge">
                    <yt-badge-view-model class="ytBadgeViewModelHost">
                        <badge-shape class="ytBadgeShapeHost ytBadgeShapeDefault ytBadgeShapeModern ytBadgeShapeTypography">
                            <div class="ytBadgeShapeIcon">
                                <span class="yt-icon-shape ytSpecIconShapeHost">
                                    <div style="width: 24px; height: 24px; display: block; fill: currentcolor;"><svg><path d="${SYNC_PATH}"></path></svg></div>
                                </span>
                            </div>
                            <div class="ytBadgeShapeText">Synchronisiert</div>
                        </badge-shape>
                    </yt-badge-view-model>
                </div>
            </div>
            <div class="ytContentMetadataViewModelMetadataRow" role="group">
                <span class="ytAttributedStringHost ytContentMetadataViewModelMetadataText">Kanal</span>
                <span class="ytAttributedStringHost ytContentMetadataViewModelMetadataText" data-yt-tweaks-views="1">146.7k</span>
            </div>
        </yt-content-metadata-view-model>
    </div>
</div>`;

/** Same row/badge classes, foreign glyph + label (must never be touched). */
const FOREIGN_BADGE_ROW = `
<div class="ytContentMetadataViewModelMetadataRow ytContentMetadataViewModelMetadataRowWrap" role="group" data-testid="foreign-badge">
    <div class="ytContentMetadataViewModelBadge">
        <yt-badge-view-model class="ytBadgeViewModelHost">
            <badge-shape class="ytBadgeShapeHost ytBadgeShapeDefault ytBadgeShapeTypography">
                <div class="ytBadgeShapeIcon">
                    <span class="yt-icon-shape ytSpecIconShapeHost">
                        <div style="width: 12px; height: 12px; display: block; fill: currentcolor;"><svg><path d="M5.435 1.41 3.99 3.735Z"></path></svg></div>
                    </span>
                </div>
                <div class="ytBadgeShapeText">Platz 71 im Hype-Ranking</div>
            </badge-shape>
        </yt-badge-view-model>
    </div>
</div>`;

function renderItem(html = ITEM): void {
    document.body.innerHTML = html;
}

/** ITEM plus a second metadata badge row that uses the same classes but a foreign glyph. */
function renderItemWithForeignBadge(): void {
    renderItem(
        ITEM.replace(
            '<div class="ytContentMetadataViewModelMetadataRow" role="group">',
            `${FOREIGN_BADGE_ROW}<div class="ytContentMetadataViewModelMetadataRow" role="group">`,
        ),
    );
}

function badgeSettings(mode: AutoSyncBadgeSettings["mode"]): Settings {
    const settings = structuredClone(DEFAULT_SETTINGS);
    settings.autoSyncBadge.mode = mode;
    return settings;
}

function badgeRow(): HTMLElement {
    return document
        .querySelector<HTMLElement>(".ytContentMetadataViewModelBadge")!
        .closest(".ytContentMetadataViewModelMetadataRow")!;
}

function foreignBadgeRow(): HTMLElement {
    return document.querySelector<HTMLElement>('[data-testid="foreign-badge"]')!;
}

function chip(): HTMLElement {
    return document.querySelector<HTMLElement>("yt-thumbnail-bottom-overlay-view-model badge-shape")!;
}

function ctxFor(settings: Settings): PageCtx {
    return { page: "home", locale: "de", settings };
}

afterEach(() => {
    restoreAutoSyncBadge();
    document.body.innerHTML = "";
});

describe("auto-sync-badge DOM pass", () => {
    it("standard: no mutation at all", () => {
        renderItem();
        const row = badgeRow();

        processAutoSyncBadge(badgeSettings("standard"));

        expect(row.hasAttribute("data-yt-tweaks-badge-moved")).toBe(false);
        expect(row.style.getPropertyValue("display")).toBe("");
        expect(document.querySelector(".yt-tweaks-badge-clone")).toBeNull();
    });

    it("hidden: inline display:none !important + marker, restore unhides", () => {
        renderItem();
        const row = badgeRow();

        processAutoSyncBadge(badgeSettings("hidden"));

        expect(row.getAttribute("data-yt-tweaks-badge-moved")).toBe("hidden");
        expect(row.style.getPropertyValue("display")).toBe("none");
        expect(row.style.getPropertyPriority("display")).toBe("important");
        expect(document.querySelector(".yt-tweaks-badge-clone")).toBeNull();

        restoreAutoSyncBadge();
        expect(row.hasAttribute("data-yt-tweaks-badge-moved")).toBe(false);
        expect(row.style.getPropertyValue("display")).toBe("");
    });

    it("hidden: leaves a foreign badge row untouched", () => {
        renderItemWithForeignBadge();
        const foreign = foreignBadgeRow();

        processAutoSyncBadge(badgeSettings("hidden"));

        expect(badgeRow().getAttribute("data-yt-tweaks-badge-moved")).toBe("hidden");
        expect(foreign.hasAttribute("data-yt-tweaks-badge-moved")).toBe(false);
        expect(foreign.style.getPropertyValue("display")).toBe("");
    });

    it("integrated: hides the row and inserts the icon before the duration text", () => {
        renderItem();
        const row = badgeRow();
        const chipEl = chip();
        const durationText = chipEl.querySelector(".ytBadgeShapeText")!;

        processAutoSyncBadge(badgeSettings("integrated"));

        expect(row.getAttribute("data-yt-tweaks-badge-moved")).toBe("integrated");
        expect(row.style.getPropertyPriority("display")).toBe("important");

        const clone = chipEl.querySelector<HTMLElement>(".yt-tweaks-badge-clone.ytBadgeShapeIcon");
        expect(clone).not.toBeNull();
        expect(clone!.nextElementSibling).toBe(durationText);
        expect(clone!.parentElement).toBe(chipEl);
        expect(clone!.getAttribute("aria-hidden")).toBe("true");
        // * Sizing is pure CSS — the native inline px box is left untouched in the DOM.
        expect((clone!.querySelector("div") as HTMLElement).style.width).toBe("24px");

        // * The views row stays untouched (old integrated modes are gone).
        expect(document.querySelectorAll(".yt-tweaks-badge-clone").length).toBe(1);
    });

    it("integrated: clones only the auto-sync glyph, never a foreign badge", () => {
        renderItemWithForeignBadge();
        const foreign = foreignBadgeRow();

        processAutoSyncBadge(badgeSettings("integrated"));

        const clones = document.querySelectorAll<HTMLElement>(".yt-tweaks-badge-clone");
        expect(clones.length).toBe(1);
        expect(clones[0].querySelector("path")!.getAttribute("d")).toBe(SYNC_PATH);
        expect(foreign.hasAttribute("data-yt-tweaks-badge-moved")).toBe(false);
        expect(foreign.style.getPropertyValue("display")).toBe("");
        expect(foreign.querySelector(".yt-tweaks-badge-clone")).toBeNull();
    });

    it("does nothing for an item without the auto-sync glyph", () => {
        renderItem(FOREIGN_BADGE_ROW);
        const foreign = foreignBadgeRow();

        processAutoSyncBadge(badgeSettings("hidden"));

        expect(foreign.hasAttribute("data-yt-tweaks-badge-moved")).toBe(false);
        expect(foreign.style.getPropertyValue("display")).toBe("");
    });

    it("integrated: is idempotent", () => {
        renderItem();
        const settings = badgeSettings("integrated");

        processAutoSyncBadge(settings);
        processAutoSyncBadge(settings);

        expect(document.querySelectorAll(".yt-tweaks-badge-clone").length).toBe(1);
    });

    it("integrated: reinserts the icon when YouTube re-renders the chip (stale marker)", () => {
        renderItem();
        const settings = badgeSettings("integrated");
        processAutoSyncBadge(settings);

        document.querySelector(".yt-tweaks-badge-clone")!.remove();
        processAutoSyncBadge(settings);

        expect(document.querySelectorAll(".yt-tweaks-badge-clone").length).toBe(1);
    });

    it("integrated: restores the row and removes the clone", () => {
        renderItem();
        const row = badgeRow();

        processAutoSyncBadge(badgeSettings("integrated"));
        restoreAutoSyncBadge();

        expect(row.style.getPropertyValue("display")).toBe("");
        expect(row.hasAttribute("data-yt-tweaks-badge-moved")).toBe(false);
        expect(document.querySelector(".yt-tweaks-badge-clone")).toBeNull();
        expect(chip().querySelector(".ytBadgeShapeText")!.textContent).toBe("15:38");
    });

    it("integrated: keeps the row visible when the item has no duration (LIVE)", () => {
        renderItem(ITEM.replace(">15:38<", ">LIVE<"));
        const row = badgeRow();

        processAutoSyncBadge(badgeSettings("integrated"));

        expect(row.hasAttribute("data-yt-tweaks-badge-moved")).toBe(false);
        expect(row.style.getPropertyValue("display")).toBe("");
        expect(document.querySelector(".yt-tweaks-badge-clone")).toBeNull();
    });

    it("integrated: keeps the row visible when the duration chip is missing", () => {
        renderItem(ITEM.replace(/<yt-thumbnail-view-model[\s\S]*?<\/yt-thumbnail-view-model>/, ""));
        const row = badgeRow();

        processAutoSyncBadge(badgeSettings("integrated"));

        expect(row.hasAttribute("data-yt-tweaks-badge-moved")).toBe(false);
        expect(row.style.getPropertyValue("display")).toBe("");
    });

    // ! Regression (PER-1): the off state must not pay for the document-wide glyph scan.
    it("standard: bails before the full-document glyph scan", () => {
        renderItem();
        const spy = vi.spyOn(document, "querySelectorAll");

        processAutoSyncBadge(badgeSettings("standard"));

        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
    });

    it("hidden: does scan the document (control for the standard-mode bail)", () => {
        renderItem();
        const spy = vi.spyOn(document, "querySelectorAll");

        processAutoSyncBadge(badgeSettings("hidden"));

        expect(spy).toHaveBeenCalled();
        spy.mockRestore();
    });
});

describe("auto-sync-badge CSS", () => {
    function css(settings: Settings): string[] {
        return autoSyncBadgeFeature.pages.home!.css!(settings.autoSyncBadge, ctxFor(settings));
    }

    it("emits duration-chip rules only for integrated (native chip layout untouched)", () => {
        const rules = css(badgeSettings("integrated"));
        expect(rules).toHaveLength(4);
        expect(rules[0]).toContain("yt-thumbnail-bottom-overlay-view-model badge-shape:has(> .yt-tweaks-badge-clone)");
        // * The overlay is right-anchored and the chip is already flex: in-flow grows the pill
        //   leftwards and leaves the duration text at the exact same x/y.
        expect(rules[0]).toContain("gap: 4px !important");
        expect(rules[0]).not.toContain("display:");
        expect(rules[1]).toContain("margin: 0 !important");
        expect(rules[1]).toContain("width: 1em !important");
        expect(rules[1]).toContain("height: 1em !important");
        expect(rules[1]).toContain("color: #fff !important");
        expect(rules[2]).toContain(".yt-tweaks-badge-clone div");
        expect(rules[2]).toContain("width: 1em !important");
        expect(rules[3]).toContain("fill: #fff !important");
        // * No views-row / metaAlign coupling, and no out-of-flow icon.
        expect(rules.join(" ")).not.toContain("ytContentMetadataViewModelMetadataRow");
        expect(rules.join(" ")).not.toContain("space-between");
        expect(rules.join(" ")).not.toContain("position: absolute");
    });

    it("is empty for standard and hidden", () => {
        expect(css(badgeSettings("standard"))).toEqual([]);
        expect(css(badgeSettings("hidden"))).toEqual([]);
    });
});
