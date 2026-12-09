// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { restoreText, runTextShorten } from "../text";
import {
    STREAMED_ICON_CLASS,
    STREAMED_MARKER,
    classifyStreamed,
    restoreStreamed,
    runStreamed,
    streamedCss,
} from "../streamed";
import { LOCALE_PATTERNS } from "../locale";
import { DEFAULT_SETTINGS, type Settings } from "../settings";
import { processAutoSyncBadge, restoreAutoSyncBadge } from "../badge";

/**
 * Tests for the streamed-entry feature (always integrated while the badges zone is on).
 *
 * ! DOM shape from a live YouTube rich-grid item (2026-11-16): the metadata date text
 *   carries "vor 19 Std. gestreamt"; the thumbnail duration chip is a `badge-shape`
 *   inside `yt-thumbnail-bottom-overlay-view-model` with `.ytBadgeShapeText`.
 */

const DURATION_CHIP = `
    <div class="ytThumbnailBottomOverlayViewModelBadgeContainer">
        <yt-thumbnail-badge-view-model class="ytThumbnailBadgeViewModelHost">
            <badge-shape class="ytBadgeShapeHost">
                <div class="ytBadgeShapeText" aria-hidden="true">1:00:00</div>
            </badge-shape>
        </yt-thumbnail-badge-view-model>
    </div>`;

const THUMBNAIL = `
    <yt-thumbnail-view-model class="ytThumbnailViewModelHost">
        <yt-thumbnail-bottom-overlay-view-model class="ytThumbnailBottomOverlayViewModelHost">
            ${DURATION_CHIP}
        </yt-thumbnail-bottom-overlay-view-model>
    </yt-thumbnail-view-model>`;

// * Live shape 2026-11-18: `...MetadataRowWrap` + "Synchronisiert"; the sync GLYPH is the
//   discriminator the badge feature keys on (the label and row class changed in 2026-11).
const AUTO_SYNC_ROW = `
    <div class="ytContentMetadataViewModelMetadataRow ytContentMetadataViewModelMetadataRowWrap">
        <div class="ytContentMetadataViewModelBadge">
            <yt-badge-view-model class="ytBadgeViewModelHost">
                <badge-shape class="ytBadgeShapeHost">
                    <div class="ytBadgeShapeIcon">
                        <svg><path d="M19.4.2a1 1 0 00-.2 1.4 9 9 0 01-.022 10.83 1 1 0 001.595 1.206A11 11 0 0020.8.4a1 1 0 00-1.4-.2ZM10 2a5 5 0 100 10 5 5 0 000-10Z"></path></svg>
                    </div>
                    <div class="ytBadgeShapeText">Synchronisiert</div>
                </badge-shape>
            </yt-badge-view-model>
        </div>
    </div>`;

function itemHtml(
    opts: {
        dateText?: string;
        dateAria?: string;
        chip?: boolean;
        autoSyncRow?: boolean;
    } = {},
): string {
    const {
        dateText = "vor 19 Std. gestreamt",
        dateAria = "vor 19 Stunden gestreamt",
        chip = true,
        autoSyncRow = false,
    } = opts;
    return `
<div class="ytLockupViewModelHost ytLockupViewModelVertical">
    ${chip ? THUMBNAIL : ""}
    <div class="ytLockupViewModelMetadata">
        <yt-content-metadata-view-model class="ytContentMetadataViewModelHost">
            ${autoSyncRow ? AUTO_SYNC_ROW : ""}
            <div class="ytContentMetadataViewModelMetadataRow">
                <span class="ytAttributedStringHost ytContentMetadataViewModelMetadataText">Skatfieber</span>
                <span class="ytAttributedStringHost ytContentMetadataViewModelMetadataText">4613</span>
                <span class="ytAttributedStringHost ytContentMetadataViewModelMetadataText" aria-label="${dateAria}">${dateText}</span>
            </div>
        </yt-content-metadata-view-model>
    </div>
</div>`;
}

function renderItem(opts: Parameters<typeof itemHtml>[0] = {}): void {
    document.body.innerHTML = itemHtml(opts);
}

function dateEl(): HTMLElement {
    const els = document.querySelectorAll<HTMLElement>(".ytContentMetadataViewModelMetadataText");
    return els[els.length - 1];
}

function chip(): HTMLElement {
    return document.querySelector<HTMLElement>("yt-thumbnail-bottom-overlay-view-model badge-shape")!;
}

function icon(): HTMLElement | null {
    return document.querySelector<HTMLElement>(`.${STREAMED_ICON_CLASS}`);
}

function settingsFor(): Settings {
    const s = structuredClone(DEFAULT_SETTINGS);
    // * Deterministic date output matching the captured DOM ("19Std gestreamt").
    s.textShorten.dateGap = "none";
    s.textShorten.dateFormats.hours = "Std";
    s.textShorten.dateFormats.days = "Tag";
    return s;
}

function run(settings: Settings, locale = "de"): void {
    runTextShorten(settings, locale);
    runStreamed();
}

afterEach(() => {
    restoreStreamed();
    restoreAutoSyncBadge();
    restoreText();
    document.body.innerHTML = "";
});

describe("streamed integrated pass", () => {
    it("removes the word and inserts the icon before the duration text", () => {
        renderItem();
        const durationText = chip().querySelector(".ytBadgeShapeText")!;

        run(settingsFor());

        expect(dateEl().textContent).toBe("19Std");
        expect(dateEl().hasAttribute(STREAMED_MARKER)).toBe(true);
        const antenna = icon();
        expect(antenna).not.toBeNull();
        expect(antenna!.parentElement).toBe(chip());
        expect(antenna!.nextElementSibling).toBe(durationText);
        expect(antenna!.getAttribute("aria-hidden")).toBe("true");
    });

    it("is idempotent", () => {
        renderItem();
        const settings = settingsFor();

        run(settings);
        run(settings);

        expect(document.querySelectorAll(`.${STREAMED_ICON_CLASS}`).length).toBe(1);
    });

    it("reinserts the icon when YouTube re-renders the chip (stale icon)", () => {
        renderItem();
        const settings = settingsFor();
        run(settings);

        icon()!.remove();
        run(settings);

        expect(document.querySelectorAll(`.${STREAMED_ICON_CLASS}`).length).toBe(1);
    });

    it("restore removes the icon and restores the original text", () => {
        renderItem();
        run(settingsFor());

        restoreStreamed();
        restoreText();

        expect(icon()).toBeNull();
        expect(dateEl().textContent).toBe("vor 19 Std. gestreamt");
        expect(dateEl().hasAttribute(STREAMED_MARKER)).toBe(false);
    });
});

describe("streamed independent of date shortening", () => {
    it("removes the word and shows the icon with shortenDate off", () => {
        renderItem();
        const settings = settingsFor();
        settings.textShorten.shortenDate = false;

        run(settings);

        expect(dateEl().textContent).toBe("vor 19 Std.");
        expect(icon()).not.toBeNull();
    });
});

describe("streamed detection", () => {
    it("handles the English prefix form", () => {
        renderItem({ dateText: "Streamed 7 days ago", dateAria: "Streamed 7 days ago" });
        const settings = settingsFor();
        settings.textShorten.dateFormats.days = "D";

        run(settings, "en");

        expect(dateEl().textContent).toBe("7D");
        expect(icon()).not.toBeNull();
    });

    it("renders the German prefix-equivalent fixed value 'gestern'", () => {
        renderItem({ dateText: "gestern gestreamt", dateAria: "gestern gestreamt" });

        run(settingsFor());

        expect(dateEl().textContent).toBe("1Tag");
        expect(icon()).not.toBeNull();
    });

    it("does not classify non-streamed dates", () => {
        renderItem({ dateText: "vor 5 Tagen", dateAria: "vor 5 Tagen" });

        run(settingsFor());

        expect(dateEl().hasAttribute(STREAMED_MARKER)).toBe(false);
        expect(dateEl().textContent).toBe("5Tag");
        expect(icon()).toBeNull();
    });

    it("does not classify a channel name that contains 'Streamed'", () => {
        renderItem({ dateText: "vor 5 Tagen", dateAria: "vor 5 Tagen" });
        const channel = document.querySelector<HTMLElement>(".ytContentMetadataViewModelMetadataText")!;
        channel.textContent = "Streamed";
        channel.setAttribute("aria-label", "Streamed");

        run(settingsFor());

        expect(channel.hasAttribute(STREAMED_MARKER)).toBe(false);
        expect(channel.textContent).toBe("Streamed");
        expect(icon()).toBeNull();
    });

    it("classifyStreamed rejects mid-string words and unknown text", () => {
        const el = document.createElement("span");

        expect(classifyStreamed(el, "vor 19 Std. gestreamt extra", LOCALE_PATTERNS.de)).toBeNull();
        expect(classifyStreamed(el, "Streamed", LOCALE_PATTERNS.en)).toBeNull();
        expect(classifyStreamed(el, "vor 19 Std. gestreamt", LOCALE_PATTERNS.de)).toMatchObject({
            source: "text",
            edge: "end",
            word: "gestreamt",
            clean: "vor 19 Std.",
        });
        expect(classifyStreamed(el, "Streamed 7 days ago", LOCALE_PATTERNS.en)).toMatchObject({
            source: "text",
            edge: "start",
            word: "Streamed",
            clean: "7 days ago",
        });
    });
});

describe("streamed chip failure and coexistence", () => {
    it("removes the word without a chip and inserts the icon on the next pass", () => {
        renderItem({ chip: false });
        const settings = settingsFor();

        run(settings);
        expect(dateEl().textContent).toBe("19Std");
        expect(icon()).toBeNull();

        document.querySelector(".ytLockupViewModelHost")!.insertAdjacentHTML("afterbegin", THUMBNAIL);
        runStreamed();

        expect(icon()).not.toBeNull();
        expect(icon()!.nextElementSibling).toBe(chip().querySelector(".ytBadgeShapeText"));
    });

    it("coexists with the auto-sync badge icon in the same chip", () => {
        renderItem({ autoSyncRow: true });
        const settings = settingsFor();
        settings.autoSyncBadge.mode = "integrated";

        processAutoSyncBadge(settings);
        run(settings);

        const durationText = chip().querySelector(".ytBadgeShapeText");
        const clone = chip().querySelector<HTMLElement>(".yt-tweaks-badge-clone");
        const antenna = icon();

        expect(clone).not.toBeNull();
        expect(antenna).not.toBeNull();
        expect(antenna!.nextElementSibling).toBe(durationText);
        expect(clone!.nextElementSibling).toBe(antenna);
    });
});

describe("streamed CSS", () => {
    it("emits the duration-chip rules at the fixed 1em size", () => {
        const rules = streamedCss();

        expect(rules).toHaveLength(2);
        expect(rules[0]).toContain(`:has(> .${STREAMED_ICON_CLASS})`);
        expect(rules[1]).toContain("width: 1em !important");
        expect(rules[1]).toContain("height: 1em !important");
        expect(rules[1]).toContain("background-color: #fff !important");
        expect(rules[1]).toContain('mask-image: url("data:image/svg+xml,');
    });
});
