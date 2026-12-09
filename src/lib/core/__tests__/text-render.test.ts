// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { DEFAULT_SETTINGS, type Settings } from "../settings";
import { DATE_MARKER, UNIT_GAP_ATTR, restoreText, shortenText, VIEWS_MARKER } from "../text";

/**
 * DOM tests for the value/unit render pass (text.ts).
 *
 * Covers the plural date suffix selection and the three gap modes:
 * `none` (concatenated), `whitespace` (literal space) and `Npx` (unit marker span).
 */

const DATE_CLASS = "ytContentMetadataViewModelMetadataText";

function makeNode(text: string): HTMLElement {
    const el = document.createElement("span");
    el.className = DATE_CLASS;
    el.textContent = text;
    document.body.appendChild(el);
    return el;
}

function settings(overrides: (s: Settings) => void = () => {}): Settings {
    const s = structuredClone(DEFAULT_SETTINGS);
    s.textShorten.views.decimals = 1;
    s.textShorten.shortenDate = true;
    s.textShorten.dateFormats.days = "T";
    s.textShorten.dateFormats.daysPlural = "Tage";
    overrides(s);
    return s;
}

describe("shortenText — date plural + gap", () => {
    beforeEach(() => {
        document.body.innerHTML = "";
    });

    it("singular for count 1, plural for >1", () => {
        const one = makeNode("vor 1 Tag");
        const many = makeNode("vor 5 Tagen");
        shortenText(one, settings(), "de");
        shortenText(many, settings(), "de");
        expect(one.textContent).toBe("1 T");
        expect(many.textContent).toBe("5 Tage");
        expect(one.getAttribute(DATE_MARKER)).toBe("1");
    });

    it("falls back to the singular when the plural is empty", () => {
        const el = makeNode("vor 5 Tagen");
        shortenText(
            el,
            settings((s) => (s.textShorten.dateFormats.daysPlural = "")),
            "de",
        );
        expect(el.textContent).toBe("5 T");
    });

    it("gap=none concatenates value and unit", () => {
        const el = makeNode("vor 5 Tagen");
        shortenText(
            el,
            settings((s) => (s.textShorten.dateGap = "none")),
            "de",
        );
        expect(el.textContent).toBe("5Tage");
        expect(el.querySelector(`[${UNIT_GAP_ATTR}]`)).toBeNull();
    });

    it("gap=whitespace inserts one literal space", () => {
        const el = makeNode("vor 5 Tagen");
        shortenText(
            el,
            settings((s) => (s.textShorten.dateGap = "whitespace")),
            "de",
        );
        expect(el.textContent).toBe("5 Tage");
    });

    it("gap=custom wraps the unit in a marker span (no literal space)", () => {
        const el = makeNode("vor 5 Tagen");
        shortenText(
            el,
            settings((s) => {
                s.textShorten.dateGap = "custom";
                s.textShorten.dateGapPx = 4;
            }),
            "de",
        );
        const span = el.querySelector<HTMLElement>(`[${UNIT_GAP_ATTR}]`)!;
        expect(span).not.toBeNull();
        expect(span.getAttribute(UNIT_GAP_ATTR)).toBe("4px");
        expect(span.textContent).toBe("Tage");
        expect(el.textContent).toBe("5Tage");
        expect(el.firstChild?.textContent).toBe("5");
    });

    it("unknown gap values fall back to whitespace", () => {
        const el = makeNode("vor 5 Tagen");
        const s = settings();
        (s.textShorten as unknown as Record<string, unknown>).dateGap = "garbage";
        shortenText(el, s, "de");
        expect(el.textContent).toBe("5 Tage");
    });
});

describe("shortenText — views word gap", () => {
    beforeEach(() => {
        document.body.innerHTML = "";
    });

    it("applies the views gap between number+suffix and the locale word", () => {
        const el = makeNode("1,2 Mio. Aufrufe");
        shortenText(
            el,
            settings((s) => {
                s.textShorten.viewsWordMode = "locale";
                s.textShorten.viewsGap = "none";
            }),
            "de",
        );
        expect(el.textContent).toBe("1,2MAufrufe");
        expect(el.getAttribute(VIEWS_MARKER)).toBe("1");
    });

    it("keeps a literal space for the default whitespace gap", () => {
        const el = makeNode("1,2 Mio. Aufrufe");
        shortenText(
            el,
            settings((s) => (s.textShorten.viewsWordMode = "locale")),
            "de",
        );
        expect(el.textContent).toBe("1,2M Aufrufe");
    });

    it("emits no unit when viewsWordMode is none", () => {
        const el = makeNode("1,2 Mio. Aufrufe");
        shortenText(el, settings(), "de");
        expect(el.textContent).toBe("1,2M");
    });
});

describe("restoreText", () => {
    beforeEach(() => {
        document.body.innerHTML = "";
    });

    it("restores the original text and removes the unit span", () => {
        const el = makeNode("vor 5 Tagen");
        shortenText(
            el,
            settings((s) => {
                s.textShorten.dateGap = "custom";
                s.textShorten.dateGapPx = 4;
            }),
            "de",
        );
        expect(el.querySelector(`[${UNIT_GAP_ATTR}]`)).not.toBeNull();
        restoreText();
        expect(el.textContent).toBe("vor 5 Tagen");
        expect(el.querySelector(`[${UNIT_GAP_ATTR}]`)).toBeNull();
        expect(el.dataset.ytTweaksProcessed).toBeUndefined();
    });
});
