import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { loadSettings, migrateLegacySettings, DEFAULT_SETTINGS, VIEWS_DECIMALS_OFF } from "../settings";

/**
 * Tests for the video-item typography migrations (ADR 0006 / design-contracts.md):
 *
 * 1. Legacy preset strings (titleSize/metaSize/metaSpacing) and the older free-form rem
 *    fields (titleFontSize/metaFontSize/metaPaddingTop + margins) → numeric rem values.
 *    Line-height is derived now, so the old `*LineHeight` keys are discarded.
 * 2. textShorten.viewsText free text → viewsWordMode enum ("none" | "locale").
 * 3. textShorten gap enum `Npx` → `custom` + `viewsGapPx`/`dateGapPx`.
 *
 * Pure-logic (node env) — mocks GM_getValue to return a saved-settings JSON string,
 * then verifies loadSettings() maps the old shape onto the new one and removes
 * the old fields.
 */

// * Mock GM_getValue — loadSettings calls it with SETTINGS_KEY.
function mockGmGetValue(saved: unknown): void {
    vi.stubGlobal("GM_getValue", (_key: string, _default: string) => JSON.stringify(saved));
}

function unmockGm(): void {
    vi.unstubAllGlobals();
}

/** Writes the legacy styling shape (pre-hardening) into a saved-settings object. */
function legacyStyling(saved: Record<string, unknown>, titleFs: string, metaFs: string, padTop: string): void {
    const styling = saved.styling as Record<string, unknown>;
    styling.titleFontSize = titleFs;
    styling.titleLineHeight = "1.85rem";
    styling.metaFontSize = metaFs;
    styling.metaLineHeight = "1.15rem";
    styling.metaPaddingTop = padTop;
    styling.titleMarginLeft = "0rem";
    styling.titleMarginRight = "0rem";
    delete styling.titleSize;
    delete styling.metaSize;
    delete styling.metaSpacing;
}

describe("styling rem/preset → numeric rem migration", () => {
    beforeEach(() => unmockGm());
    afterEach(() => unmockGm());

    it("exact defaults → 1.35 / 1.15 / 0.65", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        legacyStyling(saved, "1.35rem", "1.15rem", "0.65rem");
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.styling.titleSize).toBe(1.35);
        expect(result.styling.metaSize).toBe(1.15);
        expect(result.styling.metaSpacing).toBe(0.65);
    });

    it("custom rem values are kept numerically (no snapping to presets)", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        legacyStyling(saved, "1.55rem", "1.05rem", "0.9rem");
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.styling.titleSize).toBe(1.55);
        expect(result.styling.metaSize).toBe(1.05);
        expect(result.styling.metaSpacing).toBe(0.9);
    });

    it("px legacy values convert with the 10px YouTube root", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        legacyStyling(saved, "15px", "12px", "7px");
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.styling.titleSize).toBe(1.5);
        expect(result.styling.metaSize).toBe(1.2);
        expect(result.styling.metaSpacing).toBe(0.7);
    });

    it("malformed rem strings fall back to the shipped defaults (no NaN)", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        legacyStyling(saved, "garbage", "", "wat");
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.styling.titleSize).toBe(DEFAULT_SETTINGS.styling.titleSize);
        expect(result.styling.metaSize).toBe(DEFAULT_SETTINGS.styling.metaSize);
        expect(result.styling.metaSpacing).toBe(DEFAULT_SETTINGS.styling.metaSpacing);
    });

    it("maps the old preset strings to the matching rem numbers", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        const styling = saved.styling as Record<string, unknown>;
        styling.titleSize = "large";
        styling.metaSize = "small";
        styling.metaSpacing = "relaxed";
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.styling.titleSize).toBe(1.5);
        expect(result.styling.metaSize).toBe(1.08);
        expect(result.styling.metaSpacing).toBe(0.95);
    });

    it("removes all legacy keys (margins, font/line-height, padding)", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        legacyStyling(saved, "1.35rem", "1.15rem", "0.65rem");
        mockGmGetValue(saved);

        const styling = loadSettings().styling as unknown as Record<string, unknown>;
        for (const k of [
            "titleFontSize",
            "titleLineHeight",
            "metaFontSize",
            "metaLineHeight",
            "metaPaddingTop",
            "titleMarginLeft",
            "titleMarginRight",
        ]) {
            expect(styling[k]).toBeUndefined();
        }
    });

    it("does not migrate when the legacy keys are absent (already migrated)", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        const styling = saved.styling as Record<string, unknown>;
        styling.titleSize = 1.5;
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.styling.titleSize).toBe(1.5);
    });
});

describe("textShorten.viewsText → viewsWordMode migration", () => {
    beforeEach(() => unmockGm());
    afterEach(() => unmockGm());

    it('empty string → "none"', () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        const textShorten = saved.textShorten as Record<string, unknown>;
        textShorten.viewsText = "";
        delete textShorten.viewsWordMode;
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.textShorten.viewsWordMode).toBe("none");
        expect((result.textShorten as unknown as Record<string, unknown>).viewsText).toBeUndefined();
    });

    it('non-empty string → "locale" (word comes from LOCALE_PATTERNS now)', () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        const textShorten = saved.textShorten as Record<string, unknown>;
        textShorten.viewsText = "Aufrufe";
        delete textShorten.viewsWordMode;
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.textShorten.viewsWordMode).toBe("locale");
        expect((result.textShorten as unknown as Record<string, unknown>).viewsText).toBeUndefined();
    });

    it("keeps the saved viewsWordMode when viewsText is absent (already migrated)", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        const textShorten = saved.textShorten as Record<string, unknown>;
        textShorten.viewsWordMode = "locale";
        mockGmGetValue(saved);

        expect(loadSettings().textShorten.viewsWordMode).toBe("locale");
    });

    it("icons defaults via deepMerge when absent", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        const textShorten = saved.textShorten as Record<string, unknown>;
        delete textShorten.icons;
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.textShorten.icons).toEqual({ viewsIcon: "auge", dateIcon: true, sizeEm: 0.9 });
    });
});

describe("textShorten.icons.viewsIcon boolean → three-state enum", () => {
    beforeEach(() => unmockGm());
    afterEach(() => unmockGm());

    const withIcon = (viewsIcon: unknown): Record<string, unknown> => ({
        textShorten: { icons: { viewsIcon } },
    });

    const iconsOf = (saved: Record<string, unknown>): Record<string, unknown> =>
        (saved.textShorten as Record<string, unknown>).icons as Record<string, unknown>;

    it("migrates without a styling object (import/remote-adopt path)", () => {
        const saved = withIcon(true);
        expect(migrateLegacySettings(saved)).toContain("textShorten.icons.viewsIcon→auge/standard");
        expect(iconsOf(saved)).toEqual({ viewsIcon: "auge" });
    });

    it("maps false → standard and true → auge", () => {
        const off = withIcon(false);
        migrateLegacySettings(off);
        expect(iconsOf(off)).toEqual({ viewsIcon: "standard" });

        const on = withIcon(true);
        migrateLegacySettings(on);
        expect(iconsOf(on)).toEqual({ viewsIcon: "auge" });
    });

    it("deletes unknown strings so the shipped default applies", () => {
        const saved = withIcon("eye");
        expect(migrateLegacySettings(saved)).toContain("textShorten.icons.viewsIcon unknown→default");
        expect("viewsIcon" in iconsOf(saved)).toBe(false);
    });

    it("is idempotent for current enum values", () => {
        for (const mode of ["standard", "auge", "hidden"]) {
            const saved = withIcon(mode);
            expect(migrateLegacySettings(saved)).toEqual([]);
            expect(iconsOf(saved).viewsIcon).toBe(mode);
        }
    });

    it("loads a saved boolean as the enum", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        (saved.textShorten as Record<string, unknown>).icons = {
            viewsIcon: false,
            dateIcon: true,
            sizeEm: 0.9,
        };
        mockGmGetValue(saved);

        expect(loadSettings().textShorten.icons.viewsIcon).toBe("standard");
    });
});

describe("textShorten.shortenViews boolean → views.decimals off", () => {
    beforeEach(() => unmockGm());
    afterEach(() => unmockGm());

    const textShortenOf = (saved: Record<string, unknown>): Record<string, unknown> =>
        saved.textShorten as Record<string, unknown>;

    it("maps false → decimals -1 and deletes the legacy key", () => {
        const saved: Record<string, unknown> = {
            textShorten: { shortenViews: false, views: { decimals: 2 } },
        };
        expect(migrateLegacySettings(saved)).toContain("textShorten.shortenViews→views.decimals(off)");
        const textShorten = textShortenOf(saved);
        expect(textShorten.shortenViews).toBeUndefined();
        expect((textShorten.views as Record<string, unknown>).decimals).toBe(VIEWS_DECIMALS_OFF);
    });

    it("keeps the saved decimals and only deletes the legacy key when true", () => {
        const saved: Record<string, unknown> = {
            textShorten: { shortenViews: true, views: { decimals: 2 } },
        };
        expect(migrateLegacySettings(saved)).toContain("textShorten.shortenViews removed");
        const textShorten = textShortenOf(saved);
        expect(textShorten.shortenViews).toBeUndefined();
        expect((textShorten.views as Record<string, unknown>).decimals).toBe(2);
    });

    it("creates the views object when off was saved without one", () => {
        const saved: Record<string, unknown> = { textShorten: { shortenViews: false } };
        migrateLegacySettings(saved);
        const textShorten = textShortenOf(saved);
        expect((textShorten.views as Record<string, unknown>).decimals).toBe(VIEWS_DECIMALS_OFF);
    });

    it("loads a saved false as decimals -1 and drops the legacy key", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        (saved.textShorten as Record<string, unknown>).shortenViews = false;
        mockGmGetValue(saved);

        const loaded = loadSettings();
        expect(loaded.textShorten.views.decimals).toBe(VIEWS_DECIMALS_OFF);
        expect("shortenViews" in loaded.textShorten).toBe(false);
    });
});

describe("textShorten gap/plural defaults + badge divider removal", () => {
    beforeEach(() => unmockGm());
    afterEach(() => unmockGm());

    it("defaults both gaps to whitespace and every plural to empty when absent", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        const textShorten = saved.textShorten as Record<string, unknown>;
        delete textShorten.dateGap;
        delete textShorten.viewsGap;
        const dateFormats = textShorten.dateFormats as Record<string, unknown>;
        for (const unit of ["years", "months", "weeks", "days", "hours", "minutes"]) {
            delete dateFormats[`${unit}Plural`];
        }
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.textShorten.dateGap).toBe("whitespace");
        expect(result.textShorten.viewsGap).toBe("whitespace");
        expect(result.textShorten.dateFormats.yearsPlural).toBe("");
    });

    it("migrates legacy Npx gaps to custom + px and keeps plural values", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        const textShorten = saved.textShorten as Record<string, unknown>;
        textShorten.dateGap = "4px";
        textShorten.viewsGap = "none";
        (textShorten.dateFormats as Record<string, unknown>).daysPlural = "Tage";
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.textShorten.dateGap).toBe("custom");
        expect(result.textShorten.dateGapPx).toBe(4);
        expect(result.textShorten.viewsGap).toBe("none");
        expect(result.textShorten.dateFormats.daysPlural).toBe("Tage");
    });

    it("drops the removed autoSyncBadge.divider key", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        (saved.autoSyncBadge as Record<string, unknown>).divider = "•";
        mockGmGetValue(saved);

        const result = loadSettings();
        expect("divider" in result.autoSyncBadge).toBe(false);
    });
});

describe("auto-sync-badge mode migration (standard/hidden/integrated)", () => {
    beforeEach(() => unmockGm());
    afterEach(() => unmockGm());

    const cases: Array<[string, "standard" | "hidden" | "integrated"]> = [
        ["original", "standard"],
        ["integrated-start", "integrated"],
        ["integrated-end", "integrated"],
        ["standard", "standard"],
        ["hidden", "hidden"],
        ["integrated", "integrated"],
    ];

    it("maps legacy modes and keeps current modes", () => {
        for (const [savedMode, expected] of cases) {
            const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
            (saved.autoSyncBadge as Record<string, unknown>).mode = savedMode;
            mockGmGetValue(saved);
            expect(loadSettings().autoSyncBadge.mode, savedMode).toBe(expected);
        }
    });

    it("drops an unknown mode so the shipped default applies", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        (saved.autoSyncBadge as Record<string, unknown>).mode = "bogus";
        mockGmGetValue(saved);

        expect(loadSettings().autoSyncBadge.mode).toBe(DEFAULT_SETTINGS.autoSyncBadge.mode);
    });
});

describe("retired badge toggles and icon sizes (design-contracts.md)", () => {
    beforeEach(() => unmockGm());
    afterEach(() => unmockGm());

    it("maps autoSyncBadge.enabled:false onto standard and drops both retired keys", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        saved.autoSyncBadge = { enabled: false, mode: "hidden", iconSizeEm: 1.4 };
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.autoSyncBadge).toEqual({ mode: "standard" });
    });

    it("keeps the saved auto-sync mode when enabled:true and drops the size", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        saved.autoSyncBadge = { enabled: true, mode: "integrated", iconSizeEm: 2 };
        mockGmGetValue(saved);

        expect(loadSettings().autoSyncBadge).toEqual({ mode: "integrated" });
    });

    it("maps hypeBadge.enabled:false onto standard and drops both retired keys", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        saved.hypeBadge = { enabled: false, mode: "integrated", iconSizeEm: 1.6 };
        mockGmGetValue(saved);

        expect(loadSettings().hypeBadge).toEqual({ mode: "standard" });
    });

    it("keeps the saved hype mode when enabled:true and drops the size", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        saved.hypeBadge = { enabled: true, mode: "hidden", iconSizeEm: 0.7 };
        mockGmGetValue(saved);

        expect(loadSettings().hypeBadge).toEqual({ mode: "hidden" });
    });

    it("removes the retired streamed slice entirely", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        saved.streamed = { mode: "standard", iconSizeEm: 1.2 };
        mockGmGetValue(saved);

        expect(loadSettings()).not.toHaveProperty("streamed");
    });

    it("migrates imports/remote adopts without a styling object", () => {
        const saved: Record<string, unknown> = {
            autoSyncBadge: { enabled: false, mode: "integrated", iconSizeEm: 1.2 },
            hypeBadge: { enabled: false, mode: "hidden", iconSizeEm: 0.8 },
            streamed: { mode: "hidden", iconSizeEm: 1 },
        };

        const applied = migrateLegacySettings(saved);
        expect(applied).toContain("autoSyncBadge.enabled→standard");
        expect(applied).toContain("hypeBadge.enabled→standard");
        expect(applied).toContain("streamed retired");
        expect(saved.autoSyncBadge).toEqual({ mode: "standard" });
        expect(saved.hypeBadge).toEqual({ mode: "standard" });
        expect(saved).not.toHaveProperty("streamed");
    });
});

describe("new keys default via deepMerge", () => {
    beforeEach(() => unmockGm());
    afterEach(() => unmockGm());

    it("dimWatched.progressSteps defaults to 3 when absent (curated default)", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        delete (saved.dimWatched as Record<string, unknown>).progressSteps;
        mockGmGetValue(saved);

        expect(loadSettings().dimWatched.progressSteps).toBe(3);
    });

    it("dimWatched.stepIntensity defaults to medium when absent (bug #5 fix)", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        delete (saved.dimWatched as Record<string, unknown>).stepIntensity;
        mockGmGetValue(saved);

        expect(loadSettings().dimWatched.stepIntensity).toBe("medium");
    });

    it("drops the retired dimWatched.hoverReveal key so the reveal stays always-on (design-contracts.md)", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        (saved.dimWatched as Record<string, unknown>).hoverReveal = false;
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.dimWatched).not.toHaveProperty("hoverReveal");
        expect(result.dimWatched.brightness).toBe("medium");
        expect(result.dimWatched.progressSteps).toBe(3);
        expect(result.dimWatched.stepIntensity).toBe("medium");
    });

    it("hideElements defaults when absent entirely", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        delete saved.hideElements;
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.hideElements).toEqual({ enabled: true, hideVerifiedBadge: true });
    });

    it("saved hideElements values survive deepMerge", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        saved.hideElements = { enabled: true, hideVerifiedBadge: true };
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.hideElements.hideVerifiedBadge).toBe(true);
    });
});

describe("dimWatched brightness migration (design-contracts.md)", () => {
    beforeEach(() => unmockGm());
    afterEach(() => unmockGm());

    /** Writes the legacy enabled/brightness slice into a saved-settings object. */
    function legacyDim(slice: Record<string, unknown>): Record<string, unknown> {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        saved.dimWatched = slice;
        return saved;
    }

    it("maps enabled:false onto brightness off and drops the legacy key", () => {
        mockGmGetValue(legacyDim({ enabled: false, brightness: "strong" }));

        const result = loadSettings();
        expect(result.dimWatched.brightness).toBe("off");
        expect(result.dimWatched).not.toHaveProperty("enabled");
    });

    it("keeps a valid brightness when enabled:true and drops the legacy key", () => {
        mockGmGetValue(legacyDim({ enabled: true, brightness: "strong" }));

        const result = loadSettings();
        expect(result.dimWatched.brightness).toBe("strong");
        expect(result.dimWatched).not.toHaveProperty("enabled");
    });

    it("falls back to medium for enabled:true with an invalid brightness", () => {
        mockGmGetValue(legacyDim({ enabled: true, brightness: "extreme" }));

        expect(loadSettings().dimWatched.brightness).toBe("medium");
    });

    it("drops an unknown brightness when enabled is absent so the shipped default applies", () => {
        mockGmGetValue(legacyDim({ brightness: "extreme" }));

        expect(loadSettings().dimWatched.brightness).toBe("medium");
    });

    it("maps a legacy highlightUnseen enabled:false onto brightness off", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        delete saved.dimWatched;
        saved.highlightUnseen = { enabled: false, brightness: "strong" };
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.dimWatched.brightness).toBe("off");
        expect(result.dimWatched).not.toHaveProperty("enabled");
    });
});

describe("dimWatched progressSteps enum → step count 1–10 migration", () => {
    beforeEach(() => unmockGm());
    afterEach(() => unmockGm());

    /** Saved settings with a raw progressSteps value (other dim keys stay default). */
    function withSteps(value: unknown): Record<string, unknown> {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        (saved.dimWatched as Record<string, unknown>).progressSteps = value;
        return saved;
    }

    it.each([
        ["off", 1],
        ["half", 2],
        ["third", 3],
        ["quarter", 4],
    ] as const)("maps the legacy %s enum onto %d steps", (legacy, expected) => {
        const applied = migrateLegacySettings(withSteps(legacy));
        expect(applied).toContain("dimWatched.progressSteps→count");
        mockGmGetValue(withSteps(legacy));
        expect(loadSettings().dimWatched.progressSteps).toBe(expected);
    });

    it("keeps a valid step count untouched", () => {
        expect(migrateLegacySettings(withSteps(7))).not.toContain("dimWatched.progressSteps→count");
        mockGmGetValue(withSteps(7));
        expect(loadSettings().dimWatched.progressSteps).toBe(7);
    });

    it("coerces a numeric string", () => {
        mockGmGetValue(withSteps("6"));
        expect(loadSettings().dimWatched.progressSteps).toBe(6);
    });

    it.each([["fifth"], [0], [11], [2.5], [null]])("drops the invalid value %s so the default applies", (bad) => {
        const applied = migrateLegacySettings(withSteps(bad));
        expect(applied).toContain("dimWatched.progressSteps invalid→default");
        mockGmGetValue(withSteps(bad));
        expect(loadSettings().dimWatched.progressSteps).toBe(DEFAULT_SETTINGS.dimWatched.progressSteps);
    });
});
