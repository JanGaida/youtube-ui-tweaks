import { store } from "../stores/settings.svelte";
import { detectGuiLocale } from "../core/locale";
import { TRANSLATIONS, type GuiLocale, type TranslationKey } from "./i18n-translations";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: GUI i18n — reactive t() over the translation module
// ─────────────────────────────────────────────────────────────────────────────
// * Runes module (.svelte.ts). t(key) internally reads $derived(store.getByPath("gui.locale"))
//   → reactive to locale switches. Components import t directly.
// * Keys: keyof typeof TRANSLATIONS.en → compile-time safety (missing key = TS error).
// * gui.locale values: "auto" | "de" | "en". auto = detectLocale (YT language).
//   GUI fallback for unknown YT languages = en (not detectLocale's "de").
// * The dictionaries themselves live in `./i18n-translations` (single source, pure data).
// * Key structure:
//   cat.*      — category labels (sidebar)
//   sec.*      — section titles/descriptions (content + pill-nav)
//   field.*    — field labels (right of the controls)
//   opt.*      — select option labels
//   optsuffix.* — localized second line under an option label
//   subsec.*   — subsection titles INSIDE a section (visual grouping)
//   ads.*      — ads toggle labels
//   about.*    — About tab labels
//   btn.*      — button labels (iconbar)
//   msg.*      — messages (reset/import errors)
//   close.title — close button tooltip

export type { GuiLocale, TranslationKey };

/** Option entry for the GUI-locale select (value + localized label + desc). */
export interface LocaleOption {
    value: string;
    label: string;
    desc?: string;
}

/**
 * Resolves the effective GUI locale from the `gui.locale` setting.
 *
 * `auto` (or an unknown value) resolves via `detectGuiLocale`; only a `de` base language
 * selects German, everything else (including unknown or missing languages) uses `en`.
 *
 * @param setting - The raw `gui.locale` value ("auto" | "de" | "en" | other).
 * @returns The resolved GUI locale.
 */
function resolveGuiLocale(setting: string): GuiLocale {
    if (setting === "de") return "de";
    if (setting === "en") return "en";
    // * auto (or invalid): German only for a `de` base language; every other or missing
    //   language uses the English GUI fallback (content matching keeps its own `de` fallback).
    return detectGuiLocale();
}

const effLocale = $derived(resolveGuiLocale(String(store.getByPath("gui.locale") ?? "auto")));

/** Current reactive GUI locale — for locale-aware formatting (dates, numbers). */
export function getGuiLocale(): GuiLocale {
    return effLocale;
}

/**
 * Returns the localized string for a translation key, reactive to `gui.locale`.
 *
 * Falls back to `en`, then to the raw key string if both are absent. Optional
 * `params` interpolate `{placeholders}` in the resolved string (e.g. `{n}`).
 *
 * @param key    - The translation key.
 * @param params - Optional placeholder values.
 * @returns The localized, interpolated string.
 */
export function t(key: TranslationKey, params?: Record<string, string | number>): string {
    const raw = TRANSLATIONS[effLocale][key] ?? TRANSLATIONS.en[key] ?? key;
    if (!params) return raw;
    return raw.replace(/\{(\w+)\}/g, (m, p: string) => (p in params ? String(params[p]) : m));
}

/**
 * Test helper: true when the key exists in BOTH dictionaries (de + en).
 *
 * @param key - Candidate translation key.
 * @returns True when both locales define the key.
 */
export function hasTranslationKey(key: string): boolean {
    return key in TRANSLATIONS.en && key in TRANSLATIONS.de;
}

/**
 * Turns a machine-readable validation result into the localized message shown to the user.
 *
 * @param issue - The validation code plus its optional placeholders.
 * @returns The localized reason text.
 */
export function getValidationMessage(issue: { code: string; params?: Record<string, string | number> }): string {
    return t(`msg.validate.${issue.code}` as TranslationKey, issue.params);
}

/**
 * Returns the locale select options (auto/de/en) with localized labels.
 *
 * @returns The locale option list.
 */
export function getLocaleOptions(): LocaleOption[] {
    return [
        { value: "auto", label: t("opt.localeAuto"), desc: t("optdesc.localeAuto") },
        { value: "de", label: t("opt.localeDe"), desc: t("optdesc.localeDe") },
        { value: "en", label: t("opt.localeEn"), desc: t("optdesc.localeEn") },
    ];
}
