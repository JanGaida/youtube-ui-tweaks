// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
    MEASURE_CLASS,
    ROWBREAK_CLASS,
    ROW_MARKER,
    runMetaSplit,
    restoreMetaSplit,
    shouldSplitContent,
} from "../meta-split";
import { resetRegistry, getFeatures } from "../registry";
import { registerAllFeatures } from "../features/index";
import { DEFAULT_SETTINGS, type Settings, type StylingSettings } from "../settings";

/**
 * Tests for the meta-line pass (analysis 2026-10-24, adaptive mode 2026-11-18):
 *
 * - `split`: ALWAYS inserts one break before the views unit (channel names line 1,
 *   views+date line 2). Anchor: structural leading icon primary, views marker fallback
 *   (grid-styling runs before text-shorten — markers may not exist on the first pass).
 * - `mixed`: measured adaptive single line — break only when the row's single-line content
 *   width exceeds the available content box. Fits → clean one-line row (no break, no marker).
 * - Idempotent per row (mutations only on decision changes); badge rows, anchor-less rows and
 *   unrendered rows are skipped; restore removes breaks AND row markers.
 */

/** Live-structure metadata row (Fall 1, 2026-10-24): single channel, " " delimiters. */
const ROW_FALL1 = `
<div class="ytLockupMetadataViewModelMetadata">
    <div class="ytContentMetadataViewModelMetadataRow" role="group">
        <span class="ytAttributedStringHost ytContentMetadataViewModelMetadataText"><span dir="auto"><a class="ytAttributedStringLink" href="/@zdfmagazinroyale">ZDF MAGAZIN ROYALE</a></span></span>
        <span class="ytIconWrapperHost ytContentMetadataViewModelIcon" aria-label="Bestätigt" style="width: 14px; height: 14px;"></span>
        <span aria-hidden="true" class="ytContentMetadataViewModelDelimiter"> </span>
        <span class="ytIconWrapperHost ytContentMetadataViewModelLeadingIcon" style="width: 12px; height: 12px;"></span>
        <span class="ytAttributedStringHost ytContentMetadataViewModelMetadataText" data-yt-tweaks-views="1" aria-label="146.661 Aufrufe">146.7k</span>
        <span aria-hidden="true" class="ytContentMetadataViewModelDelimiter"> </span>
        <span class="ytAttributedStringHost ytContentMetadataViewModelMetadataText ytContentMetadataViewModelMetadataTextLastPart" data-yt-tweaks-date="1" aria-label="vor 10 Stunden">10h</span>
    </div>
</div>`;

/** Live-structure metadata row (Fall 2, 2026-10-24): multi-channel, EMPTY delimiters. */
const ROW_FALL2 = `
<div class="ytLockupMetadataViewModelMetadata">
    <div class="ytContentMetadataViewModelMetadataRow" role="group">
        <span class="ytAttributedStringHost ytContentMetadataViewModelMetadataText">Pyotr Kurzin | Geopolitics</span>
        <span class="ytIconWrapperHost ytContentMetadataViewModelIcon" aria-label="Bestätigt" style="width: 14px; height: 14px; margin-inline-end: 2px;"></span>
        <span aria-hidden="true" class="ytContentMetadataViewModelDelimiter"></span>
        <span class="ytAttributedStringHost ytContentMetadataViewModelMetadataText">und Pjotr ​​Kurzin | Geopolitik-Shorts</span>
        <span aria-hidden="true" class="ytContentMetadataViewModelDelimiter"></span>
        <span class="ytIconWrapperHost ytContentMetadataViewModelLeadingIcon" style="width: 12px; height: 12px;"></span>
        <span class="ytAttributedStringHost ytContentMetadataViewModelMetadataText" data-yt-tweaks-views="1" aria-label="64.293 Aufrufe">64.3k</span>
        <span aria-hidden="true" class="ytContentMetadataViewModelDelimiter"></span>
        <span class="ytAttributedStringHost ytContentMetadataViewModelMetadataText ytContentMetadataViewModelMetadataTextLastPart" data-yt-tweaks-date="1" aria-label="vor 12 Stunden">12h</span>
    </div>
</div>`;

/** Split settings: styling enabled + metaLayout split. */
function splitSettings(): Settings {
    const s = structuredClone(DEFAULT_SETTINGS);
    s.styling.enabled = true;
    s.styling.metaLayout = "split";
    return s;
}

/** Adaptive settings: styling enabled + metaLayout mixed. */
function mixedSettings(): Settings {
    const s = structuredClone(DEFAULT_SETTINGS);
    s.styling.enabled = true;
    s.styling.metaLayout = "mixed";
    return s;
}

/** Mounts the snippet in the document and returns the metadata row. */
function mount(snippet: string): { host: HTMLElement; row: HTMLElement } {
    const host = document.createElement("div");
    host.innerHTML = snippet;
    document.body.appendChild(host);
    return { host, row: host.querySelector<HTMLElement>(".ytContentMetadataViewModelMetadataRow")! };
}

/**
 * Stubs real layout geometry in jsdom (which has no layout engine).
 *
 * `available` is the row's rect width; `content` is returned once MEASURE_CLASS is present —
 * mirroring the nowrap/max-content measurement state.
 */
function stubGeometry(row: HTMLElement, available: number, content: number): void {
    row.getBoundingClientRect = () => {
        const measured = row.classList.contains(MEASURE_CLASS);
        const width = measured ? content : available;
        return {
            width,
            height: 20,
            top: 0,
            left: 0,
            right: width,
            bottom: 20,
            x: 0,
            y: 0,
            toJSON: () => ({}),
        } as DOMRect;
    };
}

/** True when the row currently carries the split marker. */
function isMarked(row: HTMLElement): boolean {
    return row.hasAttribute(ROW_MARKER);
}

afterEach(() => {
    restoreMetaSplit();
    document.body.innerHTML = "";
});

describe("meta-split run pass — split mode (always two lines)", () => {
    it("inserts exactly ONE break before the leading icon (Fall 1 structure)", () => {
        const { host, row } = mount(ROW_FALL1);
        runMetaSplit(splitSettings());
        const breaks = row.querySelectorAll(`.${ROWBREAK_CLASS}`);
        expect(breaks.length).toBe(1);
        const brk = breaks[0];
        // * Break sits between the trailing delimiter (line 1) and the leading icon (line 2).
        expect(brk.previousElementSibling!.classList).toContain("ytContentMetadataViewModelDelimiter");
        expect(brk.nextElementSibling!.classList).toContain("ytContentMetadataViewModelLeadingIcon");
        expect(brk.getAttribute("aria-hidden")).toBe("true");
        expect(isMarked(row)).toBe(true);
        host.remove();
    });

    it("inserts the break before the second channel name's delimiter chain (Fall 2 structure)", () => {
        const { host, row } = mount(ROW_FALL2);
        runMetaSplit(splitSettings());
        const brk = row.querySelector(`.${ROWBREAK_CLASS}`)!;
        expect(brk).not.toBeNull();
        // * Line 1 keeps BOTH channel names; line 2 starts at the leading icon.
        expect(brk.previousElementSibling!.classList).toContain("ytContentMetadataViewModelDelimiter");
        expect(brk.nextElementSibling!.classList).toContain("ytContentMetadataViewModelLeadingIcon");
        const name2 = row.querySelectorAll(".ytContentMetadataViewModelMetadataText")[1];
        expect(brk.compareDocumentPosition(name2) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
        host.remove();
    });

    it("falls back to the views marker when the leading icon is absent", () => {
        const { host, row } = mount(ROW_FALL1);
        row.querySelector(".ytContentMetadataViewModelLeadingIcon")!.remove();
        runMetaSplit(splitSettings());
        const brk = row.querySelector(`.${ROWBREAK_CLASS}`)!;
        expect(brk.nextElementSibling!.hasAttribute("data-yt-tweaks-views")).toBe(true);
        host.remove();
    });

    it("leaves anchor-less rows untouched (graceful degradation)", () => {
        const { host, row } = mount(ROW_FALL1);
        row.querySelector(".ytContentMetadataViewModelLeadingIcon")!.remove();
        row.querySelector("[data-yt-tweaks-views]")!.removeAttribute("data-yt-tweaks-views");
        runMetaSplit(splitSettings());
        expect(row.querySelector(`.${ROWBREAK_CLASS}`)).toBeNull();
        expect(isMarked(row)).toBe(false);
        host.remove();
    });

    it("skips when the anchor is the first child (nothing on line 1)", () => {
        const { host, row } = mount(ROW_FALL1);
        // * Degenerate row: only the views unit — a break would add an empty line.
        row.replaceChildren(row.querySelector(".ytContentMetadataViewModelLeadingIcon")!);
        runMetaSplit(splitSettings());
        expect(row.querySelector(`.${ROWBREAK_CLASS}`)).toBeNull();
        host.remove();
    });

    it("skips badge rows (their own metadata row)", () => {
        const { host } = mount(ROW_FALL1);
        const wrap = document.createElement("div");
        wrap.className = "ytContentMetadataViewModelMetadataRow ytContentMetadataViewModelMetadataRowWrap";
        // * Badge host is the stable discriminator; the `…RowWrap` suffix changed in 2026-11.
        wrap.innerHTML = `<div class="ytContentMetadataViewModelBadge"></div><span class="ytIconWrapperHost ytContentMetadataViewModelLeadingIcon"></span><span>Kanal</span>`;
        host.querySelector(".ytLockupMetadataViewModelMetadata")!.appendChild(wrap);
        runMetaSplit(splitSettings());
        expect(wrap.querySelector(`.${ROWBREAK_CLASS}`)).toBeNull();
        expect(isMarked(wrap)).toBe(false);
        host.remove();
    });

    it("is idempotent — repeated passes neither duplicate nor remove the break", () => {
        const { host, row } = mount(ROW_FALL1);
        const s = splitSettings();
        runMetaSplit(s);
        runMetaSplit(s);
        runMetaSplit(s);
        expect(row.querySelectorAll(`.${ROWBREAK_CLASS}`).length).toBe(1);
        expect(isMarked(row)).toBe(true);
        host.remove();
    });
});

describe("meta-split run pass — mixed mode (adaptive single line)", () => {
    it("keeps a row that fits on one line untouched (no break, no marker)", () => {
        const { host, row } = mount(ROW_FALL1);
        stubGeometry(row, 300, 250);
        runMetaSplit(mixedSettings());
        expect(row.querySelector(`.${ROWBREAK_CLASS}`)).toBeNull();
        expect(isMarked(row)).toBe(false);
        expect(row.classList.contains(MEASURE_CLASS)).toBe(false);
        host.remove();
    });

    it("inserts one break + marker when the single-line content overflows", () => {
        const { host, row } = mount(ROW_FALL1);
        stubGeometry(row, 300, 360);
        runMetaSplit(mixedSettings());
        expect(row.querySelectorAll(`.${ROWBREAK_CLASS}`).length).toBe(1);
        expect(isMarked(row)).toBe(true);
        // * Measurement class must never leak into the final state.
        expect(row.classList.contains(MEASURE_CLASS)).toBe(false);
        host.remove();
    });

    it("removes break + marker when a previously split row now fits", () => {
        const { host, row } = mount(ROW_FALL1);
        const s = mixedSettings();
        stubGeometry(row, 300, 360);
        runMetaSplit(s);
        expect(row.querySelectorAll(`.${ROWBREAK_CLASS}`).length).toBe(1);
        expect(isMarked(row)).toBe(true);

        stubGeometry(row, 400, 360);
        runMetaSplit(s);
        expect(row.querySelector(`.${ROWBREAK_CLASS}`)).toBeNull();
        expect(isMarked(row)).toBe(false);
        host.remove();
    });

    it("keeps the last decision for unrendered rows (measured width <= 0)", () => {
        const { host, row } = mount(ROW_FALL1);
        const s = mixedSettings();
        stubGeometry(row, 300, 360);
        runMetaSplit(s);
        expect(isMarked(row)).toBe(true);

        stubGeometry(row, 0, 360);
        runMetaSplit(s);
        expect(row.querySelectorAll(`.${ROWBREAK_CLASS}`).length).toBe(1);
        expect(isMarked(row)).toBe(true);
        host.remove();
    });

    it("is idempotent — a stable decision does not touch the DOM again", () => {
        const { host, row } = mount(ROW_FALL1);
        const s = mixedSettings();
        stubGeometry(row, 300, 360);
        runMetaSplit(s);
        const brk = row.querySelector(`.${ROWBREAK_CLASS}`);
        runMetaSplit(s);
        runMetaSplit(s);
        expect(row.querySelectorAll(`.${ROWBREAK_CLASS}`).length).toBe(1);
        expect(row.querySelector(`.${ROWBREAK_CLASS}`)).toBe(brk);
        host.remove();
    });

    it("clears stale split state for badge rows and anchor-less rows", () => {
        const { host, row } = mount(ROW_FALL1);
        const s = mixedSettings();
        stubGeometry(row, 300, 360);
        runMetaSplit(s);
        expect(isMarked(row)).toBe(true);

        // * Anchor disappears (YouTube re-render) → the pass must self-heal.
        row.querySelector(".ytContentMetadataViewModelLeadingIcon")!.remove();
        row.querySelector("[data-yt-tweaks-views]")!.removeAttribute("data-yt-tweaks-views");
        runMetaSplit(s);
        expect(row.querySelector(`.${ROWBREAK_CLASS}`)).toBeNull();
        expect(isMarked(row)).toBe(false);
        host.remove();
    });
});

describe("meta-split decision + restore", () => {
    it("shouldSplitContent compares content against the available content box with tolerance", () => {
        expect(shouldSplitContent(300, 300)).toBe(false);
        expect(shouldSplitContent(300.5, 300)).toBe(false);
        expect(shouldSplitContent(300.6, 300)).toBe(true);
        expect(shouldSplitContent(400, 300)).toBe(true);
        expect(shouldSplitContent(400, 0)).toBe(false);
    });

    it("restore removes break elements AND row markers, then a re-run re-inserts them", () => {
        const { host, row } = mount(ROW_FALL1);
        const s = splitSettings();
        runMetaSplit(s);
        expect(row.querySelectorAll(`.${ROWBREAK_CLASS}`).length).toBe(1);
        expect(isMarked(row)).toBe(true);

        restoreMetaSplit();
        expect(row.querySelector(`.${ROWBREAK_CLASS}`)).toBeNull();
        expect(isMarked(row)).toBe(false);

        runMetaSplit(s);
        expect(row.querySelectorAll(`.${ROWBREAK_CLASS}`).length).toBe(1);
        expect(isMarked(row)).toBe(true);
        host.remove();
    });

    it("does nothing for styling disabled", () => {
        const { host, row } = mount(ROW_FALL1);
        const s = splitSettings();
        s.styling.enabled = false;
        runMetaSplit(s);
        expect(row.querySelector(`.${ROWBREAK_CLASS}`)).toBeNull();
        host.remove();
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// MARK: settings shape — enum keys exist and default correctly
// ─────────────────────────────────────────────────────────────────────────────

describe("meta-split settings defaults", () => {
    it("defaults to adaptive mixed layout + normal gap (curated defaults, design-contracts.md)", () => {
        expect(DEFAULT_SETTINGS.styling.metaLayout).toBe("mixed");
        expect(DEFAULT_SETTINGS.styling.metaStatsGap).toBe("normal");
    });

    it("unknown enum values split nothing and do not leave stale state behind", () => {
        const s = splitSettings();
        (s.styling as unknown as Record<string, unknown>).metaLayout = "bogus";
        (s.styling as unknown as Record<string, unknown>).metaStatsGap = "bogus";
        const { host, row } = mount(ROW_FALL1);
        runMetaSplit(s);
        expect(row.querySelector(`.${ROWBREAK_CLASS}`)).toBeNull();
        expect(isMarked(row)).toBe(false);
        host.remove();
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// MARK: registry order — the marker-fallback anchor requires text-shorten first
// ─────────────────────────────────────────────────────────────────────────────

describe("meta-split registration order", () => {
    it("registers meta-split AFTER text-shorten (views marker set within the same pass)", () => {
        resetRegistry();
        registerAllFeatures();
        const ids = getFeatures().map((f) => f.id);
        expect(ids.indexOf("meta-split")).toBeGreaterThan(ids.indexOf("text-shorten"));
    });
});

/** Type-compile guard: the new keys are part of StylingSettings. */
export type _MetaSplitSettingsKeys = Pick<StylingSettings, "metaLayout" | "metaStatsGap">;
