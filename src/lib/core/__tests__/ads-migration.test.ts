import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { loadSettings, migrateLegacySettings, DEFAULT_SETTINGS, SETTINGS_KEY } from "../settings";

/**
 * Tests for the ads migrations:
 * - v1 flat `ads.{hideX}` → nested `ads.{promo|membership|shelves|survey}` (`mode: "granular"`)
 * - v2 nested group `enabled: boolean` → three-state `mode`
 * - interim `ads.promo.hideMemberOnly` + `watchPage.hideMemberButton` → `ads.membership`
 *
 * Pure-logic (node env) — mocks GM_getValue. Runs through both `loadSettings()` and the exported
 * `migrateLegacySettings()` (load, import, remote adopt and preview all use the same path).
 */

// * GM_getValue mock — keyed by GM-key name.
function mockGmGetValue(saved: unknown): void {
    vi.stubGlobal("GM_getValue", (key: string, def: string) => {
        if (key === SETTINGS_KEY) return JSON.stringify(saved);
        if (key === "ytTweaksEnabled") return "true";
        return def;
    });
}

function unmockGm(): void {
    vi.unstubAllGlobals();
}

/** Builds a nested pre-mode payload: no `membership`, no `mode`, the given `enabled`. */
function legacyNested(
    enabled: boolean,
    overrides: Record<string, Record<string, boolean>> = {},
): Record<string, unknown> {
    const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
    const ads = saved.ads as Record<string, Record<string, unknown>>;
    delete ads.membership;
    for (const group of ["promo", "shelves", "survey"] as const) {
        delete ads[group]!.mode;
        ads[group]!.enabled = enabled;
    }
    for (const [group, flags] of Object.entries(overrides)) {
        Object.assign(ads[group]!, flags);
    }
    return saved;
}

describe("ads flat → nested migration", () => {
    beforeEach(() => unmockGm());
    afterEach(() => unmockGm());

    it("migrates flat ads flags into the matching groups with mode granular", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        // * Simulate pre-migration flat ads: override some flags, leave others absent.
        (saved as Record<string, unknown>).ads = {
            hidePremiumBanner: false,
            hideBigScreenAds: true,
            hideMemberOnly: false,
            hideDiscoverSection: true,
            hideShortsShelf: true,
            hideGameShelves: false,
            hideDynamicGameShelves: true,
            hidePlayablesShelf: true,
            hideContinueWatchingShelf: true,
            hideInlineSurvey: false,
        };
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.ads.promo).toEqual({
            mode: "granular",
            hidePremiumBanner: false,
            hideBrandVideoPromo: true,
            hideBigScreenAds: true,
            hideFilmOffers: true,
            hideSuggestedBy: true,
            hideVideoProducts: true,
        });
        expect(result.ads.membership).toEqual({
            mode: "granular",
            hideMemberOnly: false,
            hideMemberButton: true,
        });
        expect(result.ads.shelves).toEqual({
            mode: "granular",
            hideDiscoverSection: true,
            hideShortsShelf: true,
            hideGameShelves: false,
            hideDynamicGameShelves: true,
            hidePlayablesShelf: true,
            hideContinueWatchingShelf: true,
            hideMixShelves: true,
        });
        expect(result.ads.survey).toEqual({
            mode: "granular",
            hideInlineSurvey: false,
            hideRecommendationSurvey: true,
        });
    });

    it("applies default hide-flags for absent flat ads fields", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        // * Only one flat flag present — the rest fall back to defaults via deep-merge.
        (saved as Record<string, unknown>).ads = { hideShortsShelf: true };
        mockGmGetValue(saved);

        const result = loadSettings();
        // * hideShortsShelf migrated; other flags retain defaults.
        expect(result.ads.shelves.hideShortsShelf).toBe(true);
        expect(result.ads.shelves.hideDiscoverSection).toBe(false);
        expect(result.ads.shelves.hidePlayablesShelf).toBe(false);
        expect(result.ads.shelves.hideContinueWatchingShelf).toBe(false);
        // * New flag (introduced after the flat shape) — deep-merge supplies the curated default.
        expect(result.ads.shelves.hideMixShelves).toBe(true);
        expect(result.ads.promo.hidePremiumBanner).toBe(true);
        expect(result.ads.survey.hideInlineSurvey).toBe(true);
        // * New flag (introduced after the flat shape) — deep-merge supplies the curated default.
        expect(result.ads.survey.hideRecommendationSurvey).toBe(true);
        // * Flat shape had no group gate — granular is the behavior-preserving equivalent.
        expect(result.ads.promo.mode).toBe("granular");
        expect(result.ads.membership.mode).toBe("hide");
        expect(result.ads.shelves.mode).toBe("granular");
        expect(result.ads.survey.mode).toBe("granular");
    });
});

describe("ads group enabled → mode migration", () => {
    beforeEach(() => unmockGm());
    afterEach(() => unmockGm());

    it("maps enabled:false to show and deletes the legacy key", () => {
        const saved = legacyNested(false, { promo: { hidePremiumBanner: true } });
        const applied = migrateLegacySettings(saved);

        expect(applied).toContain("ads.promo.enabled→mode");
        expect((saved.ads as Record<string, Record<string, unknown>>).promo!.mode).toBe("show");
        expect((saved.ads as Record<string, Record<string, unknown>>).shelves!.mode).toBe("show");
        expect((saved.ads as Record<string, Record<string, unknown>>).survey!.mode).toBe("show");
        expect("enabled" in (saved.ads as Record<string, Record<string, unknown>>).promo!).toBe(false);
        expect((saved.ads as Record<string, Record<string, unknown>>).membership).toEqual({
            mode: "granular",
            hideMemberOnly: false,
            hideMemberButton: true,
        });
    });

    it("maps enabled:true with every effective flag true to hide", () => {
        const saved = legacyNested(true);
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.ads.promo.mode).toBe("hide");
        expect(result.ads.membership.mode).toBe("hide");
        expect(result.ads.shelves.mode).toBe("hide");
        expect(result.ads.survey.mode).toBe("hide");
    });

    it("maps enabled:true with every effective flag false to show", () => {
        const saved = legacyNested(true, {
            promo: {
                hidePremiumBanner: false,
                hideBrandVideoPromo: false,
                hideBigScreenAds: false,
                hideMemberOnly: false,
            },
            shelves: {
                hideDiscoverSection: false,
                hideShortsShelf: false,
                hideGameShelves: false,
                hideDynamicGameShelves: false,
                hidePlayablesShelf: false,
                hideContinueWatchingShelf: false,
                hideMixShelves: false,
            },
            survey: { hideInlineSurvey: false, hideRecommendationSurvey: false },
        });
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.ads.promo.mode).toBe("show");
        expect(result.ads.membership.mode).toBe("granular");
        expect(result.ads.membership.hideMemberOnly).toBe(false);
        expect(result.ads.shelves.mode).toBe("show");
        expect(result.ads.survey.mode).toBe("show");
    });

    it("maps enabled:true with mixed flags to granular", () => {
        const saved = legacyNested(true, { promo: { hidePremiumBanner: false } });
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.ads.promo.mode).toBe("granular");
        expect(result.ads.membership.mode).toBe("hide");
        expect(result.ads.shelves.mode).toBe("hide");
        expect(result.ads.survey.mode).toBe("hide");
    });

    it("keeps a member-only flag that is the only effective hide flag", () => {
        const saved = legacyNested(true, {
            promo: {
                hidePremiumBanner: false,
                hideBrandVideoPromo: false,
                hideBigScreenAds: false,
                hideMemberOnly: true,
            },
        });
        mockGmGetValue(saved);

        const result = loadSettings();
        // * The promo group has no effective ad flag → show; membership stays hidden.
        expect(result.ads.promo.mode).toBe("show");
        expect(result.ads.membership.mode).toBe("hide");
        expect(result.ads.membership.hideMemberOnly).toBe(true);
    });

    it("migrates a disabled watch page to a visible Join button", () => {
        const saved = legacyNested(true);
        (saved.watchPage as Record<string, unknown>).enabled = false;
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.ads.membership.mode).toBe("granular");
        expect(result.ads.membership.hideMemberOnly).toBe(true);
        expect(result.ads.membership.hideMemberButton).toBe(false);
    });

    it("keeps a valid saved mode and only deletes enabled", () => {
        const saved = legacyNested(true);
        (saved.ads as Record<string, Record<string, unknown>>).promo!.mode = "show";
        const applied = migrateLegacySettings(saved);

        expect(applied).toContain("ads.promo.enabled→mode");
        expect((saved.ads as Record<string, Record<string, unknown>>).promo!.mode).toBe("show");
        expect("enabled" in (saved.ads as Record<string, Record<string, unknown>>).promo!).toBe(false);
        expect((saved.ads as Record<string, Record<string, unknown>>).membership).toEqual({
            mode: "granular",
            hideMemberOnly: false,
            hideMemberButton: true,
        });
    });

    it("derives the mode when enabled is present and the saved mode is invalid", () => {
        const saved = legacyNested(true);
        (saved.ads as Record<string, Record<string, unknown>>).promo!.mode = "always";
        const applied = migrateLegacySettings(saved);

        expect(applied).toContain("ads.promo.enabled→mode");
        expect((saved.ads as Record<string, Record<string, unknown>>).promo!.mode).toBe("hide");
    });

    it("deletes an invalid mode without enabled", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        (saved.ads as Record<string, Record<string, unknown>>).promo!.mode = "always";
        const applied = migrateLegacySettings(saved);

        expect(applied).toContain("ads.promo.mode unknown→default");
        expect("mode" in (saved.ads as Record<string, Record<string, unknown>>).promo!).toBe(false);
    });

    it("leaves an empty ads object as defaults", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        (saved as Record<string, unknown>).ads = {};
        mockGmGetValue(saved);

        const result = loadSettings();
        expect(result.ads.promo.mode).toBe("hide");
        expect(result.ads.promo.hidePremiumBanner).toBe(true);
        expect(result.ads.membership).toEqual({ mode: "hide", hideMemberOnly: true, hideMemberButton: true });
        expect(result.ads.survey.hideInlineSurvey).toBe(true);
    });

    it("is idempotent for a current payload", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        expect(migrateLegacySettings(saved)).toEqual([]);
    });
});

describe("membership split migration", () => {
    it("preserves an existing membership and removes both legacy keys", () => {
        const saved = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
        (saved.ads as Record<string, unknown>).membership = {
            mode: "show",
            hideMemberOnly: false,
            hideMemberButton: false,
        };
        ((saved.ads as Record<string, unknown>).promo as Record<string, unknown>).hideMemberOnly = true;
        (saved.watchPage as Record<string, unknown>).hideMemberButton = true;

        const applied = migrateLegacySettings(saved);

        expect(applied).not.toContain("ads membership split");
        expect((saved.ads as Record<string, unknown>).membership).toEqual({
            mode: "show",
            hideMemberOnly: false,
            hideMemberButton: false,
        });
        expect("hideMemberOnly" in ((saved.ads as Record<string, unknown>).promo as Record<string, unknown>)).toBe(
            false,
        );
        expect("hideMemberButton" in (saved.watchPage as Record<string, unknown>)).toBe(false);
    });

    it("creates the ads object for a partial import carrying only the legacy Join key", () => {
        const saved: Record<string, unknown> = { watchPage: { hideMemberButton: false } };

        const applied = migrateLegacySettings(saved);

        expect(applied).toContain("ads membership split");
        expect((saved.ads as Record<string, unknown>).membership).toEqual({
            mode: "granular",
            hideMemberOnly: true,
            hideMemberButton: false,
        });
        expect("hideMemberButton" in (saved.watchPage as Record<string, unknown>)).toBe(false);
    });

    it("maps both effective values false to show", () => {
        const saved = legacyNested(false);
        (saved.watchPage as Record<string, unknown>).enabled = false;

        migrateLegacySettings(saved);

        expect((saved.ads as Record<string, unknown>).membership).toEqual({
            mode: "show",
            hideMemberOnly: false,
            hideMemberButton: false,
        });
    });
});
