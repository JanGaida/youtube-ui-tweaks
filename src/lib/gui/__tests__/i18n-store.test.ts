// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { TRANSLATIONS } from "../i18n-translations";

/**
 * GUI i18n — locale resolution and translated lookups.
 *
 * `i18n.svelte.ts` derives the effective locale from `store.getByPath("gui.locale")` and
 * `detectGuiLocale()`. Both dependencies are mocked: the settings store for deterministic
 * `gui.locale` values, the locale detector for deterministic "auto" resolution.
 *
 * ! `effLocale` is a module-level `$derived`; the module is re-imported per test so each case
 *   starts from a fresh derived value.
 */

const mocks = vi.hoisted(() => ({
    localeSetting: "auto",
    detected: "de" as "de" | "en",
}));

vi.mock("../../stores/settings.svelte", () => ({
    store: {
        getByPath: (path: string) => (path === "gui.locale" ? mocks.localeSetting : undefined),
    },
}));
vi.mock("../../core/locale", () => ({ detectGuiLocale: () => mocks.detected }));

type I18nModule = typeof import("../i18n.svelte");

async function loadI18n(): Promise<I18nModule> {
    vi.resetModules();
    return import("../i18n.svelte");
}

beforeEach(() => {
    mocks.localeSetting = "auto";
    mocks.detected = "de";
});

describe("getGuiLocale", { timeout: 15000 }, () => {
    it("uses an explicit German locale", async () => {
        mocks.localeSetting = "de";
        const { getGuiLocale, t } = await loadI18n();

        expect(getGuiLocale()).toBe("de");
        expect(t("optdesc.localeDe")).toBe(TRANSLATIONS.de["optdesc.localeDe"]);
    });

    it("uses an explicit English locale", async () => {
        mocks.localeSetting = "en";
        const { getGuiLocale, t } = await loadI18n();

        expect(getGuiLocale()).toBe("en");
        expect(t("optdesc.localeDe")).toBe(TRANSLATIONS.en["optdesc.localeDe"]);
        expect(t("optdesc.localeDe")).not.toBe(TRANSLATIONS.de["optdesc.localeDe"]);
    });

    it("resolves auto via detectGuiLocale", async () => {
        mocks.localeSetting = "auto";
        mocks.detected = "en";
        expect((await loadI18n()).getGuiLocale()).toBe("en");

        mocks.detected = "de";
        expect((await loadI18n()).getGuiLocale()).toBe("de");
    });

    it("treats an unknown locale value like auto", async () => {
        mocks.localeSetting = "fr";
        mocks.detected = "en";
        expect((await loadI18n()).getGuiLocale()).toBe("en");
    });
});

describe("t", { timeout: 15000 }, () => {
    it("interpolates placeholders", async () => {
        const { t } = await loadI18n();
        const expected = TRANSLATIONS.de["opt.gridColumns"].replace("{n}", "4");
        expect(t("opt.gridColumns", { n: 4 })).toBe(expected);
    });

    it("falls back to the key for unknown translations", async () => {
        const { t } = await loadI18n();
        expect(t("does.not.exist" as never)).toBe("does.not.exist");
    });

    it("reports whether a key exists in both dictionaries", async () => {
        const { hasTranslationKey } = await loadI18n();
        expect(hasTranslationKey("opt.localeAuto")).toBe(true);
        expect(hasTranslationKey("does.not.exist")).toBe(false);
    });

    it("formats validation issues with their params", async () => {
        const { getValidationMessage } = await loadI18n();
        const expected = TRANSLATIONS.de["msg.validate.notLogLevel"].replace("{value}", "verbose");
        expect(getValidationMessage({ code: "notLogLevel", params: { value: "verbose" } })).toBe(expected);
    });
});

describe("getLocaleOptions", { timeout: 15000 }, () => {
    it("returns auto/de/en with localized labels and descriptions", async () => {
        const { getLocaleOptions } = await loadI18n();
        const options = getLocaleOptions();

        expect(options.map((option) => option.value)).toEqual(["auto", "de", "en"]);
        expect(options.map((option) => option.label)).toEqual(["Auto", "Deutsch", "English"]);
        expect(options[0].desc).toBe(TRANSLATIONS.de["optdesc.localeAuto"]);
    });
});
