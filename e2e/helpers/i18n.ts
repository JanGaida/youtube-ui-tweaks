import type { Page } from "@playwright/test";
import { TRANSLATIONS, type GuiLocale, type TranslationKey } from "../../src/lib/gui/i18n-translations";
import { invokeGmCommand } from "./gm-polyfill";

/** Resolves a translation key for one fixed GUI locale. */
export type CopyFn = (key: TranslationKey) => string;

/** Returns a `TRANSLATIONS` lookup bound to one locale. */
export function copyFor(locale: GuiLocale): CopyFn {
    return (key) => TRANSLATIONS[locale][key];
}

/**
 * Mirrors production `resolveGuiLocale`: an explicit `gui.locale` wins; otherwise only a `de`
 * base language selects German, and unknown or missing languages fall back to English.
 *
 * @param page - The Playwright page (GM polyfill already installed).
 * @returns The effective GUI locale.
 */
export async function readGuiLocale(page: Page): Promise<GuiLocale> {
    const stored = await page.evaluate(() => {
        const w = window as unknown as { GM_getValue?: (key: string, def: string) => string };
        try {
            const raw = w.GM_getValue?.("ytTweaksSettings", "{}") ?? "{}";
            return String((JSON.parse(raw) as { gui?: { locale?: unknown } }).gui?.locale ?? "auto");
        } catch {
            return "auto";
        }
    });
    if (stored === "de" || stored === "en") return stored;
    const lang = await page.evaluate(() => document.documentElement.lang);
    return lang.split("-")[0].toLowerCase() === "de" ? "de" : "en";
}

/**
 * Opens the settings panel through the registered GM menu command, resolving the command
 * label from the effective GUI locale.
 *
 * ! `main.ts` registers the command as `locale === "de" ? "Einstellungen" : "Settings"`, the
 *   same values as `start.title` in `TRANSLATIONS`. Never hardcode the label in a spec.
 *
 * @param page - The Playwright page (GM polyfill + userscript already injected).
 * @throws When no menu command matches the locale-resolved label.
 */
export async function openPanelViaCommand(page: Page): Promise<void> {
    const locale = await readGuiLocale(page);
    const label = copyFor(locale)("start.title");
    const invoked = await invokeGmCommand(page, label);
    if (!invoked) throw new Error(`GM menu command "${label}" not registered (locale=${locale})`);
}

/**
 * Interpolates `{name}` placeholders exactly like `t()`.
 *
 * @param copy   - Locale-bound translation lookup.
 * @param key    - Translation key.
 * @param params - Placeholder values.
 * @returns The interpolated string.
 */
export function filled(copy: CopyFn, key: TranslationKey, params: Record<string, string | number>): string {
    return copy(key).replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
}

/**
 * Turns a dictionary string into a substring regex; every `{name}` becomes `.+`.
 *
 * @param copy - Locale-bound translation lookup.
 * @param key  - Translation key.
 * @returns A regex derived from the shipped copy.
 */
export function copyPattern(copy: CopyFn, key: TranslationKey): RegExp {
    const hole = "\u0000";
    const source = copy(key)
        .replace(/\{\w+\}/g, hole)
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        .split(hole)
        .join(".+");
    return new RegExp(source);
}
