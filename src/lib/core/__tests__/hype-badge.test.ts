// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import {
    HYPE_ICON_CLASS,
    HYPE_ICON_SELECTOR,
    HYPE_MARKER_ATTR,
    normalizeHypeBadgeSettings,
    processHypeBadge,
    restoreHypeBadge,
} from "../hype-badge";
import { hypeBadgeFeature } from "../features/hype-badge";
import { DEFAULT_SETTINGS, type Settings, type HypeBadgeSettings } from "../settings";
import type { PageCtx } from "../page";

/**
 * Tests for the hype-ranking-badge DOM pass (standard | hidden | integrated).
 *
 * ! DOM shape from two sources:
 *   - captures 2026-08 (`channel-grid-item`, `member-only-badge`): row
 *     `...MetadataRowMetadataRowWrap`, 12px star glyph, "Platz 71 im Hype-Ranking".
 *   - live DOM 2026-11-18: row `...RowWrap`, 24px sparkle glyph, "Platz 12 im Hype-Ranking".
 *   Both glyphs are verified prefixes; the badge classes are shared with every other
 *   metadata badge, so the pass must never key on them.
 */

/** 12x12 star (captured fixtures). */
const STAR_PATH =
    "M5.435 1.41 3.99 3.735l-2.658.656a.665.665 0 00-.349 1.074l1.765 2.093-.197 2.73a.665.665 0 00.913.665L6 9.92l2.536 1.032a.665.665 0 00.914-.665l-.197-2.73 1.764-2.093a.665.665 0 00-.35-1.074l-2.656-.656L6.565 1.41a.665.665 0 00-1.13 0Z";

/** 24x24 sparkle (live DOM 2026-11-18). */
const SPARKLE_PATH =
    "M10.373 1.52a1 1 0 00-.542.805l-.397 4.653-3.53 3.055a1 1 0 00.266 1.678l4.302 1.815 1.815 4.302a1 1 0 001.677.265l3.056-3.53 4.652-.396a1 1 0 00.771-1.514L20.03 8.656l1.06-4.548a1 1 0 00-1.2-1.2l-4.547 1.06-3.998-2.414a1 1 0 00-.97-.034Z";

/** Foreign glyph (auto-sync) — must never be touched by this feature. */
const AUTO_SYNC_PATH =
    "M19.4.2a1 1 0 00-.2 1.4 9 9 0 01-.022 10.83 1 1 0 001.595 1.206A11 11 0 0020.8.4a1 1 0 00-1.4-.2ZM10 2a5 5 0 100 10 5 5 0 000-10Z";

/** Badge row with the given glyph + box size, embedded in the item's metadata block. */
function badgeRowHtml(glyph: string, boxPx: number, label = "Platz 12 im Hype-Ranking", testid = "hype"): string {
    return `
<div class="ytContentMetadataViewModelMetadataRow ytContentMetadataViewModelMetadataRowWrap" role="group" data-testid="${testid}">
    <div class="ytContentMetadataViewModelBadge">
        <yt-badge-view-model class="ytBadgeViewModelHost">
            <badge-shape class="ytBadgeShapeHost ytBadgeShapeDefault ytBadgeShapeModern ytBadgeShapeTypography">
                <div class="ytBadgeShapeIcon">
                    <span class="yt-icon-shape ytSpecIconShapeHost">
                        <div style="width: ${boxPx}px; height: ${boxPx}px; display: block; fill: currentcolor;"><svg><path d="${glyph}"></path></svg></div>
                    </span>
                </div>
                <div class="ytBadgeShapeText">${label}</div>
            </badge-shape>
        </yt-badge-view-model>
    </div>
</div>`;
}

/** Full grid item: thumbnail duration chip + metadata badge row. */
function itemHtml(options: { glyph?: string; boxPx?: number; duration?: string; rows?: string } = {}): string {
    const { glyph = SPARKLE_PATH, boxPx = 24, duration = "15:38", rows = badgeRowHtml(glyph, boxPx) } = options;
    return `
<div class="ytLockupViewModelHost ytLockupViewModelVertical" data-testid="item">
    <yt-thumbnail-view-model class="ytThumbnailViewModelHost">
        <yt-thumbnail-bottom-overlay-view-model class="ytThumbnailBottomOverlayViewModelHost">
            <div class="ytThumbnailBottomOverlayViewModelBadgeContainer ytThumbnailBottomOverlayViewModelBadgeContainerLarge">
                <yt-thumbnail-badge-view-model class="ytThumbnailBadgeViewModelHost ytThumbnailBottomOverlayViewModelBadge">
                    <badge-shape class="ytBadgeShapeHost ytBadgeShapeThumbnailDefault ytBadgeShapeThumbnailBadge ytBadgeShapeModern ytBadgeShapeTypography" role="img">
                        <div class="ytBadgeShapeText" aria-hidden="true">${duration}</div>
                    </badge-shape>
                </yt-thumbnail-badge-view-model>
            </div>
        </yt-thumbnail-bottom-overlay-view-model>
    </yt-thumbnail-view-model>
    <div class="ytLockupMetadataViewModelMetadata">
        <yt-content-metadata-view-model class="ytContentMetadataViewModelHost">
            ${rows}
            <div class="ytContentMetadataViewModelMetadataRow" role="group">
                <span class="ytAttributedStringHost ytContentMetadataViewModelMetadataText">Kanal</span>
                <span class="ytAttributedStringHost ytContentMetadataViewModelMetadataText" data-yt-tweaks-views="1">146.7k</span>
            </div>
        </yt-content-metadata-view-model>
    </div>
</div>`;
}

function renderItem(html = itemHtml()): void {
    document.body.innerHTML = html;
}

function badgeSettings(mode: HypeBadgeSettings["mode"]): Settings {
    const settings = structuredClone(DEFAULT_SETTINGS);
    settings.hypeBadge.mode = mode;
    return settings;
}

function hypeRow(): HTMLElement {
    return document.querySelector<HTMLElement>('[data-testid="hype"]')!;
}

function foreignRow(): HTMLElement {
    return document.querySelector<HTMLElement>('[data-testid="foreign"]')!;
}

function chip(): HTMLElement {
    return document.querySelector<HTMLElement>("yt-thumbnail-bottom-overlay-view-model badge-shape")!;
}

function ctxFor(settings: Settings): PageCtx {
    return { page: "home", locale: "de", settings };
}

afterEach(() => {
    restoreHypeBadge();
    document.body.innerHTML = "";
});

describe("hype-badge DOM pass", () => {
    it("standard: no mutation at all", () => {
        renderItem();
        const row = hypeRow();

        processHypeBadge(badgeSettings("standard"));

        expect(row.hasAttribute(HYPE_MARKER_ATTR)).toBe(false);
        expect(row.style.getPropertyValue("display")).toBe("");
        expect(document.querySelector(`.${HYPE_ICON_CLASS}`)).toBeNull();
    });

    // ! Regression (PER-1): standard is the DEFAULT mode — the off state must not pay
    //   for the document-wide glyph scan on every observer pass.
    it("standard: bails before the full-document glyph scan", () => {
        renderItem();
        const spy = vi.spyOn(document, "querySelectorAll");

        processHypeBadge(badgeSettings("standard"));

        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
    });

    it("hidden: does scan the document (control for the standard-mode bail)", () => {
        renderItem();
        const spy = vi.spyOn(document, "querySelectorAll");

        processHypeBadge(badgeSettings("hidden"));

        expect(spy).toHaveBeenCalled();
        spy.mockRestore();
    });

    it("hidden: inline display:none !important + marker, restore unhides", () => {
        renderItem();
        const row = hypeRow();

        processHypeBadge(badgeSettings("hidden"));

        expect(row.getAttribute(HYPE_MARKER_ATTR)).toBe("hidden");
        expect(row.style.getPropertyValue("display")).toBe("none");
        expect(row.style.getPropertyPriority("display")).toBe("important");
        expect(document.querySelector(`.${HYPE_ICON_CLASS}`)).toBeNull();

        restoreHypeBadge();
        expect(row.hasAttribute(HYPE_MARKER_ATTR)).toBe(false);
        expect(row.style.getPropertyValue("display")).toBe("");
    });

    it("hidden: leaves a foreign badge row untouched", () => {
        renderItem(
            itemHtml({
                rows: `${badgeRowHtml(SPARKLE_PATH, 24)}${badgeRowHtml(AUTO_SYNC_PATH, 24, "Synchronisiert", "foreign")}`,
            }),
        );
        const foreign = foreignRow();

        processHypeBadge(badgeSettings("hidden"));

        expect(hypeRow().getAttribute(HYPE_MARKER_ATTR)).toBe("hidden");
        expect(foreign.hasAttribute(HYPE_MARKER_ATTR)).toBe(false);
        expect(foreign.style.getPropertyValue("display")).toBe("");
    });

    it("integrated: hides the row and inserts the native icon before the duration text", () => {
        renderItem();
        const row = hypeRow();
        const chipEl = chip();
        const durationText = chipEl.querySelector(".ytBadgeShapeText")!;

        processHypeBadge(badgeSettings("integrated"));

        expect(row.getAttribute(HYPE_MARKER_ATTR)).toBe("integrated");
        expect(row.style.getPropertyPriority("display")).toBe("important");

        const clone = chipEl.querySelector<HTMLElement>(`.${HYPE_ICON_CLASS}`);
        expect(clone).not.toBeNull();
        expect(clone!.classList.contains("ytBadgeShapeIcon")).toBe(true);
        expect(clone!.nextElementSibling).toBe(durationText);
        expect(clone!.parentElement).toBe(chipEl);
        expect(clone!.getAttribute("aria-hidden")).toBe("true");
        // * Sizing is pure CSS — the native inline px box is left untouched in the DOM.
        expect((clone!.querySelector("div") as HTMLElement).style.width).toBe("24px");

        expect(document.querySelectorAll(`.${HYPE_ICON_CLASS}`).length).toBe(1);
    });

    it("integrated: works for both verified glyphs (12px star + 24px sparkle)", () => {
        for (const [glyph, boxPx] of [
            [STAR_PATH, 12],
            [SPARKLE_PATH, 24],
        ] as const) {
            document.body.innerHTML = "";
            restoreHypeBadge();
            renderItem(itemHtml({ glyph, boxPx }));

            processHypeBadge(badgeSettings("integrated"));

            const clone = chip().querySelector<HTMLElement>(`.${HYPE_ICON_CLASS}`);
            expect(clone, glyph.slice(0, 12)).not.toBeNull();
            expect(clone!.querySelector("path")!.getAttribute("d")).toBe(glyph);
        }
    });

    it("integrated: clones only the hype glyph, never a foreign badge", () => {
        renderItem(
            itemHtml({
                rows: `${badgeRowHtml(SPARKLE_PATH, 24)}${badgeRowHtml(AUTO_SYNC_PATH, 24, "Synchronisiert", "foreign")}`,
            }),
        );
        const foreign = foreignRow();

        processHypeBadge(badgeSettings("integrated"));

        const clones = document.querySelectorAll<HTMLElement>(`.${HYPE_ICON_CLASS}`);
        expect(clones.length).toBe(1);
        expect(clones[0].querySelector("path")!.getAttribute("d")).toBe(SPARKLE_PATH);
        expect(foreign.hasAttribute(HYPE_MARKER_ATTR)).toBe(false);
        expect(foreign.style.getPropertyValue("display")).toBe("");
        expect(foreign.querySelector(`.${HYPE_ICON_CLASS}`)).toBeNull();
    });

    it("does nothing for an item without a hype glyph", () => {
        renderItem(itemHtml({ glyph: AUTO_SYNC_PATH }));
        const row = hypeRow();

        processHypeBadge(badgeSettings("hidden"));

        expect(document.querySelectorAll(`[${HYPE_MARKER_ATTR}]`).length).toBe(0);
        expect(row.hasAttribute(HYPE_MARKER_ATTR)).toBe(false);
        expect(row.style.getPropertyValue("display")).toBe("");
    });

    it("integrated: is idempotent", () => {
        renderItem();
        const settings = badgeSettings("integrated");

        processHypeBadge(settings);
        processHypeBadge(settings);

        expect(document.querySelectorAll(`.${HYPE_ICON_CLASS}`).length).toBe(1);
    });

    it("integrated: reinserts the icon when YouTube re-renders the chip (stale marker)", () => {
        renderItem();
        const settings = badgeSettings("integrated");
        processHypeBadge(settings);

        document.querySelector(`.${HYPE_ICON_CLASS}`)!.remove();
        processHypeBadge(settings);

        expect(document.querySelectorAll(`.${HYPE_ICON_CLASS}`).length).toBe(1);
    });

    it("integrated: restores the row and removes the clone", () => {
        renderItem();
        const row = hypeRow();

        processHypeBadge(badgeSettings("integrated"));
        restoreHypeBadge();

        expect(row.style.getPropertyValue("display")).toBe("");
        expect(row.hasAttribute(HYPE_MARKER_ATTR)).toBe(false);
        expect(document.querySelector(`.${HYPE_ICON_CLASS}`)).toBeNull();
        expect(chip().querySelector(".ytBadgeShapeText")!.textContent).toBe("15:38");
    });

    it("integrated: keeps the row visible when the item has no duration (LIVE)", () => {
        renderItem(itemHtml({ duration: "LIVE" }));
        const row = hypeRow();

        processHypeBadge(badgeSettings("integrated"));

        expect(row.hasAttribute(HYPE_MARKER_ATTR)).toBe(false);
        expect(row.style.getPropertyValue("display")).toBe("");
        expect(document.querySelector(`.${HYPE_ICON_CLASS}`)).toBeNull();
    });

    it("integrated: keeps the row visible when the duration chip is missing", () => {
        renderItem(itemHtml().replace(/<yt-thumbnail-view-model[\s\S]*?<\/yt-thumbnail-view-model>/, ""));
        const row = hypeRow();

        processHypeBadge(badgeSettings("integrated"));

        expect(row.hasAttribute(HYPE_MARKER_ATTR)).toBe(false);
        expect(row.style.getPropertyValue("display")).toBe("");
    });

    it("exposes a glyph selector that ignores the cloned icon in the chip", () => {
        renderItem();
        processHypeBadge(badgeSettings("integrated"));

        const rows = document.querySelectorAll(HYPE_ICON_SELECTOR);
        expect(rows.length).toBe(1);
        expect(rows[0].closest("[data-testid='item']")).not.toBeNull();
        expect(rows[0].closest(".ytContentMetadataViewModelBadge")).not.toBeNull();
    });
});

describe("hype-badge settings normalization", () => {
    it("falls back to standard for junk modes", () => {
        expect(normalizeHypeBadgeSettings(undefined)).toEqual({ mode: "standard" });
        expect(normalizeHypeBadgeSettings({ mode: "bogus" })).toEqual({ mode: "standard" });
        expect(normalizeHypeBadgeSettings({ mode: "hidden" })).toEqual({ mode: "hidden" });
        expect(normalizeHypeBadgeSettings({ mode: "integrated" })).toEqual({ mode: "integrated" });
    });
});

describe("hype-badge CSS", () => {
    function css(settings: Settings): string[] {
        return hypeBadgeFeature.pages.home!.css!(settings.hypeBadge, ctxFor(settings));
    }

    it("emits duration-chip rules only for integrated (native chip layout untouched)", () => {
        const rules = css(badgeSettings("integrated"));
        expect(rules).toHaveLength(4);
        expect(rules[0]).toContain(`yt-thumbnail-bottom-overlay-view-model badge-shape:has(> .${HYPE_ICON_CLASS})`);
        expect(rules[0]).toContain("gap: 4px !important");
        // * The chip is natively flex: the in-flow icon grows the pill leftwards.
        expect(rules[0]).not.toContain("display:");
        expect(rules[0]).not.toContain("position:");
        // * Root + inner box are sized (YT's box carries an inline px size).
        expect(rules[1]).toContain("width: 1em !important");
        expect(rules[1]).toContain("height: 1em !important");
        expect(rules[1]).toContain("flex-shrink: 0 !important");
        expect(rules[1]).toContain("color: #fff !important");
        expect(rules[2]).toContain(`.${HYPE_ICON_CLASS} div`);
        expect(rules[2]).toContain("width: 1em !important");
        expect(rules[3]).toContain("fill: #fff !important");
        expect(rules.join(" ")).not.toContain("ytContentMetadataViewModelMetadataRow");
    });

    it("is empty for standard and hidden", () => {
        expect(css(badgeSettings("standard"))).toEqual([]);
        expect(css(badgeSettings("hidden"))).toEqual([]);
    });
});
