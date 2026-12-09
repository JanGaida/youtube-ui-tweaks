import type { LocalePattern } from "./locale";
import { DATE_FIXED_VALUES } from "./locale";
import { getDurationChip, getItemHost, DURATION_CHIP_ICON_SIZE_EM } from "./duration-chip";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Streamed entries — detection, word policy helpers, duration-chip icon
// ─────────────────────────────────────────────────────────────────────────────
// * A past livestream is NOT marked by a badge in the current YouTube lockup DOM
//   (checked 2026-11-16: the only `badge-shape` in an item is the duration chip).
//   The one reliable marker is the metadata date text:
//     de: "vor 19 Std. gestreamt"   (word is a SUFFIX)
//     en: "Streamed 7 days ago"     (word is a PREFIX)
//   `classifyStreamed` validates that the text WITHOUT the word still matches a date
//   pattern — this prevents channel names like "Streamed" from being classified.
//
// * Text ownership: `text.ts` classifies + rewrites the text (single owner, original
//   preserved in data-yt-tweaks-original). This module owns only the icon in the
//   thumbnail duration chip and the detection helper consumed by text.ts.
//
// * Always integrated: while `zones.badges` is on, the word is removed and the antenna is
//   inserted. Turning the zone off restores YouTube's native text and removes the icon —
//   there is no dedicated streamed mode (design-contracts.md).

/** Marker attribute set on a metadata text classified as streamed (drives the icon pass). */
export const STREAMED_MARKER = "data-yt-tweaks-streamed";

/** Class on the inserted antenna icon (restore + idempotency target). */
export const STREAMED_ICON_CLASS = "yt-tweaks-streamed-icon";

/** Filled Material "settings_input_antenna" path (Material Icons baseline, 24x24). */
const ANTENNA_SVG_PATH =
    "M12 5c-3.87 0-7 3.13-7 7h2c0-2.76 2.24-5 5-5s5 2.24 5 5h2c0-3.87-3.13-7-7-7zm1 9.29c.88-.39 1.5-1.26 1.5-2.29 0-1.38-1.12-2.5-2.5-2.5S9.5 10.62 9.5 12c0 1.02.62 1.9 1.5 2.29v3.3L7.59 21 9 22.41l3-3 3 3L16.41 21 13 17.59v-3.3zM12 1C5.93 1 1 5.93 1 12h2c0-4.97 4.03-9 9-9s9 4.03 9 9h2c0-6.07-4.93-11-11-11z";

/** Result of classifying one metadata text element as a streamed entry. */
export interface StreamedMatch {
    /** Signal source — always the metadata date word (no verified stream badge exists). */
    source: "text";
    /** Word position inside the text. */
    edge: "start" | "end";
    /** Exact matched word (case preserved). */
    word: string;
    /** Text with the streamed word removed and whitespace normalized. */
    clean: string;
}

/** Builds a mask-compatible SVG data-URI for the given path. */
function svgDataUri(path: string): string {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${path}"/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/**
 * Classifies a metadata text as a past-livestream entry.
 *
 * @param _el      - The metadata text element (reserved; currently unused).
 * @param original - YouTube's original text content.
 * @param patterns - Locale patterns (date regexes + streamed word).
 * @returns The match (word + cleaned text), or null when the text is not a streamed date.
 */
export function classifyStreamed(_el: Element, original: string, patterns: LocalePattern): StreamedMatch | null {
    const m = patterns.streamed.regex.exec(original);
    if (!m) return null;

    const before = original.slice(0, m.index);
    const after = original.slice(m.index + m[0].length);
    // * Mid-string words are rejected: a date marker can only be a prefix or suffix word.
    if (before.trim() && after.trim()) return null;

    const edge: "start" | "end" = before.trim() ? "end" : "start";
    const clean = `${before} ${after}`.replace(/\s+/g, " ").trim();
    const fixed = Object.prototype.hasOwnProperty.call(DATE_FIXED_VALUES, clean.toLowerCase());
    const isDate = fixed || patterns.date.some((d) => d.regex.test(clean));
    if (!isDate) return null;

    return { source: "text", edge, word: m[0], clean };
}

/**
 * Inserts the antenna icon into the duration chip of every classified streamed item.
 *
 * * Streamed entries are always integrated while the badges zone is on: the word is
 *   removed by `text.ts` and the antenna carries the information. There is no per-entry
 *   mode or size setting (design-contracts.md).
 * * Idempotent per item; a missing chip is a retry (next observer pass), never a hard failure.
 */
export function runStreamed(): void {
    document.querySelectorAll<HTMLElement>(`[${STREAMED_MARKER}]`).forEach((el) => {
        const host = getItemHost(el);
        if (!host) return;

        const existing = host.querySelector<HTMLElement>(`.${STREAMED_ICON_CLASS}`);
        if (existing) return;

        const duration = getDurationChip(el);
        if (!duration) return;

        const icon = document.createElement("span");
        icon.className = STREAMED_ICON_CLASS;
        icon.setAttribute("aria-hidden", "true");
        duration.chip.insertBefore(icon, duration.text);
    });
}

/** Removes every inserted antenna icon (text restoration is owned by text.ts). */
export function restoreStreamed(): void {
    document.querySelectorAll<HTMLElement>(`.${STREAMED_ICON_CLASS}`).forEach((el) => {
        el.remove();
    });
}

/**
 * Builds the duration-chip CSS (flex slot + white filled antenna icon at the fixed 1em).
 *
 * @returns CSS rule strings.
 */
export function streamedCss(): string[] {
    const uri = svgDataUri(ANTENNA_SVG_PATH);
    const size = `${DURATION_CHIP_ICON_SIZE_EM}em`;
    return [
        `yt-thumbnail-bottom-overlay-view-model badge-shape:has(> .${STREAMED_ICON_CLASS}) { display: inline-flex !important; align-items: center !important; gap: 4px !important; }`,
        `.${STREAMED_ICON_CLASS} { display: inline-block !important; width: ${size} !important; height: ${size} !important; flex-shrink: 0 !important; background-color: #fff !important; -webkit-mask-image: ${uri} !important; mask-image: ${uri} !important; -webkit-mask-repeat: no-repeat !important; mask-repeat: no-repeat !important; -webkit-mask-position: center !important; mask-position: center !important; -webkit-mask-size: contain !important; mask-size: contain !important; }`,
    ];
}
