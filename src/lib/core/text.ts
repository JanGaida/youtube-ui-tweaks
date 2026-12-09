import {
    UNIT_GAP_PX_DEFAULT,
    UNIT_GAP_PX_MAX,
    UNIT_GAP_PX_MIN,
    UNIT_GAP_VALUES,
    type Settings,
    type UnitGap,
    type ViewsSettings,
} from "./settings";
import { LOCALE_PATTERNS, DATE_FIXED_VALUES } from "./locale";
import { STREAMED_MARKER, classifyStreamed, type StreamedMatch } from "./streamed";
import log, { isDebugEnabled, warnOnce, SCOPES } from "./log";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Constants — views policy (round + adaptive decimals, hardcoded)
// ─────────────────────────────────────────────────────────────────────────────
// * Views formatting comes from settings.textShorten.views:
//   roundMode (round/truncate), decimals (-1 = off, 0/1/2), suffixes (k/M/B), thresholds.
//   unitRaw: optional YT-supplied unit ("Mio."/"Tsd."/"M"/"K") → multiplied in.

// * Number parsing is CONTENT-LOCALE-dependent (the language of the YT UI, not the GUI):
//   de: "." = grouping, "," = decimal ("270.417" → 270417, "1,5" → 1.5)
//   en: "," = grouping, "." = decimal ("294,234" → 294234, "1.5" → 1.5)
//   Parsing with the wrong policy corrupts the value ("1.5M" → "15M"), so the
//   content locale must be threaded through from shortenText.
function parseViewsNumber(raw: string, locale: string): number {
    const s = String(raw).replace(/\s/g, "");
    const normalized = locale === "en" ? s.replace(/,/g, "") : s.replace(/\./g, "").replace(",", ".");
    return Number(normalized);
}

/**
 * Formats a raw view-count number with the configured rounding policy and unit suffix.
 *
 * Handles YT-supplied units ("Mio."/"Tsd." in German, "M"/"K" in English) by multiplying before
 * scaling. Below 1000, returns the rounded raw number. Non-numeric input returns null.
 *
 * @param raw     - The numeric string as captured from the YT DOM (may contain `.`/`,` separators).
 * @param unitRaw - Optional YT-supplied unit string ("Mio."/"Tsd."/"M"/"K"/"Mrd."/"B").
 * @param vcfg    - The view-formatting settings (roundMode, decimals, suffixes).
 * @param locale  - The content locale — selects the number parsing policy AND the decimal
 *                  separator of the formatted output (de "," / en "."). Defaults to "de" so
 *                  plain-call tests keep the historical German-format contract.
 * @returns The formatted string (e.g. "1,2M" for de, "1.2M" for en), or null if not a number
 *          or shortening is off (`vcfg.decimals < 0`).
 */
export function formatViewsNumber(raw: string, unitRaw: string, vcfg: ViewsSettings, locale = "de"): string | null {
    let n = parseViewsNumber(raw, locale);
    if (Number.isNaN(n)) return null;
    // * Off sentinel: the caller skips the whole views pass; a direct call must not round.
    if (vcfg.decimals < 0) return null;
    const decimals = vcfg.decimals;
    const u = (unitRaw || "").trim();
    // ! Order matters: check Mrd before Mio ("Mrd." also matches the bare `M` alternative).
    if (/Tsd|K/i.test(u)) n *= 1e3;
    else if (/Mrd|B/i.test(u)) n *= 1e9;
    else if (/Mio|M/i.test(u)) n *= 1e6;

    const order = [
        { th: 1e12, key: "T" },
        { th: 1e9, key: "B" },
        { th: 1e6, key: "M" },
        { th: 1e3, key: "k" },
    ];
    const decSep = locale === "en" ? "." : ",";
    for (const u2 of order) {
        if (n >= u2.th) {
            let scaled = n / u2.th;
            if (vcfg.roundMode === "truncate") {
                const factor = Math.pow(10, decimals);
                scaled = Math.floor(scaled * factor) / factor;
            } else {
                scaled = Number(scaled.toFixed(decimals));
            }
            const body = String(scaled).replace(".", decSep);
            return `${body}${vcfg.suffixes[u2.key as "k" | "M" | "B" | "T"]}`;
        }
    }
    return String(Math.round(n));
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Phase 3 — text shortening
// ─────────────────────────────────────────────────────────────────────────────

/** CSS selector matching the metadata text nodes that contain views/dates in grid items. */
export const TEXT_SELECTOR = ".ytContentMetadataViewModelMetadataText";

/** Marker attribute set on elements classified as views texts (drives the eye icon CSS). */
export const VIEWS_MARKER = "data-yt-tweaks-views";

/** Marker attribute set on elements classified as date texts (drives the clock icon CSS). */
export const DATE_MARKER = "data-yt-tweaks-date";

/** Marker attribute set on the unit span for exact pixel gaps (drives the gap CSS). */
export const UNIT_GAP_ATTR = "data-yt-tweaks-unit-gap";

/** Date unit keys backed by `dateFormats` (each has a `*Plural` sibling). */
export type DateUnitKey = "years" | "months" | "weeks" | "days" | "hours" | "minutes";

/** The value/unit pair rendered into a metadata text element. */
interface RenderedText {
    value: string;
    unit: string;
}

/**
 * Picks the date unit abbreviation for a count.
 *
 * Singular for exactly 1, plural otherwise; an empty plural falls back to the singular.
 *
 * @param formats - The `dateFormats` settings slice.
 * @param key     - Unit key (years…minutes).
 * @param count   - Numeric count from the date text.
 * @returns The configured abbreviation (may be empty).
 */
export function dateUnitSuffix(
    formats: Settings["textShorten"]["dateFormats"],
    key: DateUnitKey,
    count: number,
): string {
    const singular = formats[key] ?? "";
    if (count === 1) return singular;
    const plural = formats[`${key}Plural` as keyof Settings["textShorten"]["dateFormats"]] ?? "";
    return plural || singular;
}

/**
 * Type guard for a supported unit gap value.
 *
 * @param value - Candidate from settings/imports.
 * @returns True when the value is one of `UNIT_GAP_VALUES`.
 */
export function isUnitGap(value: unknown): value is UnitGap {
    return typeof value === "string" && (UNIT_GAP_VALUES as readonly string[]).includes(value);
}

/** Resolved gap: the mode plus the pixel value used by `custom` (and legacy `Npx`). */
export interface ResolvedUnitGap {
    mode: UnitGap;
    px: number;
}

/**
 * Normalizes a gap value from settings/imports and resolves its pixel width.
 *
 * * `custom` → the clamped `*GapPx` number (fallback `UNIT_GAP_PX_DEFAULT`).
 * * Legacy `"Npx"` (fixed 1–12 enum from before design-contracts.md) → `custom` with that px value,
 *   so a stale tab/old import still renders the intended gap.
 * * `none`/`whitespace` pass through; anything unknown falls back to `whitespace`
 *   (junk imports must not produce a concatenated token).
 *
 * @param value    - Raw gap mode.
 * @param customPx - Raw custom pixel value.
 * @returns The resolved mode and pixel value (px is defaulted even for non-custom modes).
 */
export function resolveUnitGap(value: unknown, customPx: unknown): ResolvedUnitGap {
    const px =
        typeof customPx === "number" && Number.isFinite(customPx)
            ? Math.min(UNIT_GAP_PX_MAX, Math.max(UNIT_GAP_PX_MIN, Math.round(customPx)))
            : UNIT_GAP_PX_DEFAULT;
    if (typeof value === "string") {
        const legacy = /^(\d+)px$/.exec(value);
        if (legacy)
            return { mode: "custom", px: Math.min(UNIT_GAP_PX_MAX, Math.max(UNIT_GAP_PX_MIN, Number(legacy[1]))) };
        if (value === "custom") return { mode: "custom", px };
        if (value === "none") return { mode: "none", px };
    }
    return { mode: "whitespace", px };
}

/**
 * Text separator for non-pixel gaps.
 *
 * `none` → "", `whitespace` → " ". `custom` does not join with a space character; the
 * unit is wrapped in a marker span instead (see `setValueUnitContent`).
 *
 * @param gap - The configured gap.
 * @returns The separator string.
 */
export function unitSeparator(gap: UnitGap): string {
    return gap === "none" ? "" : " ";
}

/**
 * Writes a value/unit pair into a metadata text element.
 *
 * - `none`/`whitespace`: plain `textContent` with a literal separator.
 * - `custom`: value as text node + unit in a `[data-yt-tweaks-unit-gap="Npx"]` span; the
 *   exact margin is applied by `features/unit-gap.ts` CSS (marker-attribute pattern, ADR 0001).
 *
 * @param el    - The metadata text element.
 * @param value - Formatted value (already locale-aware).
 * @param unit  - Unit/word; empty → value only.
 * @param gap   - Resolved gap mode (see `resolveUnitGap`).
 * @param gapPx - Resolved pixel value for the `custom` mode.
 */
function setValueUnitContent(el: HTMLElement, value: string, unit: string, gap: UnitGap, gapPx: number): void {
    if (!unit) {
        el.textContent = value;
        return;
    }
    if (gap === "none" || gap === "whitespace") {
        el.textContent = `${value}${unitSeparator(gap)}${unit}`;
        return;
    }
    const unitSpan = document.createElement("span");
    unitSpan.setAttribute(UNIT_GAP_ATTR, `${gapPx}px`);
    unitSpan.textContent = unit;
    el.replaceChildren(document.createTextNode(value), unitSpan);
}

/**
 * Re-inserts the streamed word into a rendered date text (badges zone off only).
 *
 * @param el   - The metadata text element (already carries the shortened date).
 * @param word - The exact original word (case preserved).
 * @param edge - Original word position (`start` prefix / `end` suffix).
 */
function reinsertStreamWord(el: HTMLElement, word: string, edge: "start" | "end"): void {
    const node = document.createTextNode(edge === "start" ? `${word} ` : ` ${word}`);
    if (edge === "start") el.insertBefore(node, el.firstChild);
    else el.appendChild(node);
}

/**
 * Shortens the text content of a single metadata element (views + date) in place.
 *
 * Idempotent: elements already marked `data-yt-tweaks-processed` are skipped. The original text
 * is preserved in `data-yt-tweaks-original` so `restoreText` can undo the change.
 *
 * @param el       - The metadata text element to shorten.
 * @param settings - The current settings (drives views.decimals/shortenDate + formats).
 * @param locale   - The content locale (selects the regex pattern set).
 */
export function shortenText(el: HTMLElement, settings: Settings, locale: string): void {
    if (el.dataset.ytTweaksProcessed) return;
    const patterns = LOCALE_PATTERNS[locale];
    if (!patterns) {
        // * Once per locale/session — this runs per element and would otherwise flood the console.
        warnOnce(SCOPES.TEXT, `locale:${locale}`, `no content patterns for locale "${locale}"`, { locale });
        return;
    }

    // * Store the original BEFORE modifying (C3)
    const original = el.textContent || "";
    el.dataset.ytTweaksOriginal = original;

    // * Streamed classification runs even when both shortening passes are off: the
    //   badges zone removes the word independently of date shortening. `clean` is the date
    //   phrase without the streamed word (prefix/suffix), so the date regexes keep
    //   matching ("gestern gestreamt" → "gestern").
    // ! Zone gate (design-contracts.md): the streamed treatment belongs to the BADGES zone, the date
    //   shortening to the STATS zone. When badges are off the word is re-inserted even
    //   though `clean` was used for matching — otherwise a shortened date would silently
    //   swallow the native word. The marker is not set, so no antenna CSS can match.
    const badgesOn = settings.zones?.badges !== false;
    const statsOn = settings.zones?.stats !== false;
    const stream: StreamedMatch | null = classifyStreamed(el, original, patterns);
    if (stream && badgesOn) el.setAttribute(STREAMED_MARKER, "1");
    const effective = stream?.clean ?? original;

    let rendered: RenderedText | null = null;
    let kind: "views" | "date" | null = null;

    // * Views: number (+optional YT unit) + word "Aufrufe"/"views" → policy + viewsWordMode.
    //   viewsWordMode:"locale" appends the locale-native word (de "Aufrufe", en "views"),
    //   "none" leaves the number alone (the views icon carries the meaning). Replaces the
    //   old viewsText free-text field (ADR 0006).
    //   ! Classification marker (bug #11 fix): live rows mix channel names + views + date in ONE
    //   metadata row ("Name • Name2 • ▶62.345 • vor 11 Tagen") — structural CSS scoping is
    //   impossible (channel names can be plain text without <a>, so even the link anchor fails).
    //   The regex is the ONLY reliable classifier. Views marker is set ONLY when the views
    //   regex actually matched — never blanket-marked. The eye-icon CSS selects the marker
    //   instead of structural selectors.
    if (statsOn && settings.textShorten.views.decimals >= 0) {
        const m = original.match(patterns.views.regex);
        if (m) {
            const formatted = formatViewsNumber(m[1], m[2] ?? "", settings.textShorten.views, locale);
            if (formatted !== null) {
                const word = settings.textShorten.viewsWordMode === "locale" ? patterns.viewsWord : "";
                rendered = { value: formatted, unit: word };
                kind = "views";
                el.setAttribute(VIEWS_MARKER, "1");
            }
        }
    }

    // * Date: user-defined abbreviation from dateFormats[ key ] (+ optional plural).
    //   Singular for count === 1, plural otherwise — an empty plural falls back to singular.
    //   ! Date classification marker — same rationale as the views marker (bug #11): the
    //   clock icon targets the marker, not structural position (LastPart lies — live rows put
    //   the date last but channel names in LastPart position also exist).
    if (!rendered && statsOn && settings.textShorten.shortenDate) {
        for (const d of patterns.date) {
            const m = effective.match(d.regex);
            if (!m) continue;
            // * yesterday/today regex (no capture) → fixed value from DATE_FIXED_VALUES.
            //   Lookup is case-insensitive (text trimmed + lowercased) — the fixed-value
            //   regexes must therefore match case-insensitively too, or "Heute" never
            //   reaches this branch.
            const fixedKey = effective.trim().toLowerCase();
            const fixedValue = DATE_FIXED_VALUES[fixedKey];
            const count = fixedValue !== undefined ? fixedValue : Number(m[1]);
            if (!Number.isFinite(count)) continue;
            const unit = dateUnitSuffix(settings.textShorten.dateFormats, d.key as DateUnitKey, count);
            rendered = { value: String(count), unit };
            kind = "date";
            el.setAttribute(DATE_MARKER, "1");
            break;
        }
    }

    // * Markers are set exclusively inside their respective pass — the icon toggles are
    //   separately gated on views.decimals/shortenDate (meta-icons.ts), so a disabled pass
    //   leaves no marker and thus no icon.
    // * Gap is per context: views word gap vs date unit gap. Unknown values fall back to a
    //   whitespace separator (junk imports must not produce a concatenated token).
    if (rendered && kind) {
        const rawGap = kind === "views" ? settings.textShorten.viewsGap : settings.textShorten.dateGap;
        const rawPx = kind === "views" ? settings.textShorten.viewsGapPx : settings.textShorten.dateGapPx;
        const gap = resolveUnitGap(rawGap, rawPx);
        setValueUnitContent(el, rendered.value, rendered.unit, gap.mode, gap.px);
        // * The badges zone owns the streamed word. On: the word is removed and the
        //   antenna icon carries the information (always integrated, design-contracts.md). Off:
        //   YouTube's word survives a shortened date exactly like the native text.
        // ! Zone gate: with badges off the marker is not set, so no antenna CSS matches.
        if (kind === "date" && stream?.word && stream.edge && !badgesOn) {
            reinsertStreamWord(el, stream.word, stream.edge);
        }
    } else if (badgesOn && stream?.word) {
        // * Date shortening is off: the word is still removed, the date phrase stays
        //   exactly as YouTube rendered it.
        el.textContent = stream.clean;
    }

    const text = el.textContent || "";
    if (text !== original) {
        // * Hot path (runs per shortened element during scroll) — build the debug data only
        //   when debug logging is actually on.
        // ! NEVER log the raw text: metadata rows mix channel names + views + date (PII).
        if (isDebugEnabled()) {
            log.debug(SCOPES.TEXT, "metadata shortened", {
                node: el.tagName,
                beforeLength: original.length,
                afterLength: text.length,
                views: el.hasAttribute(VIEWS_MARKER),
                date: el.hasAttribute(DATE_MARKER),
                streamed: el.hasAttribute(STREAMED_MARKER),
            });
        }
    }
    // * The processed marker is set even when nothing matched: it makes this function
    //   idempotent against the observer's repeated passes (unmatched elements would be
    //   re-regexed on every mutation otherwise — hot path). restoreText clears it.
    el.dataset.ytTweaksProcessed = "1";
}

/** Restores all shortened metadata elements to their original text and clears tweak markers. */
export function restoreText(): void {
    document.querySelectorAll<HTMLElement>("[data-yt-tweaks-original]").forEach((el) => {
        if (el.dataset.ytTweaksOriginal !== undefined) el.textContent = el.dataset.ytTweaksOriginal;
        delete el.dataset.ytTweaksOriginal;
        delete el.dataset.ytTweaksProcessed;
        // * Classification markers go too (bug #11: marker drives the icon CSS — a stale
        //   marker without re-classification would paint icons on un-classified texts).
        el.removeAttribute(VIEWS_MARKER);
        el.removeAttribute(DATE_MARKER);
        el.removeAttribute(STREAMED_MARKER);
    });
}

/**
 * Runs `shortenText` over all unprocessed metadata text elements in the document.
 *
 * @param settings - The current settings.
 * @param locale   - The content locale.
 */
export function runTextShorten(settings: Settings, locale: string): void {
    // * Locale gate BEFORE the element loop: without patterns, every element would be
    //   re-selected on every observer pass (no marker is set when shortenText bails).
    if (!LOCALE_PATTERNS[locale]) {
        warnOnce(SCOPES.TEXT, `locale:${locale}`, `no content patterns for locale "${locale}"`, { locale });
        return;
    }
    document.querySelectorAll<HTMLElement>(`${TEXT_SELECTOR}:not([data-yt-tweaks-processed])`).forEach((el) => {
        shortenText(el, settings, locale);
    });
}
