import { describe, expect, it } from "vitest";
import { TRANSLATIONS, type GuiLocale } from "../i18n-translations";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: UI text contract — ADR 0007 amendment + design-contracts.md "Copy and terms"
// ─────────────────────────────────────────────────────────────────────────────
// ! This gate is the reason the rules exist. A violation fails the build; there is no
// ! suppression list. Add a rule here only together with the matching line in
// ! design-contracts.md.

const LOCALES: GuiLocale[] = ["de", "en"];

interface TextRule {
    id: string;
    locales: GuiLocale[];
    /** Restricts the rule to matching i18n keys (e.g. card descriptions only). */
    keyRe?: RegExp;
    re?: RegExp;
    terms?: string[];
}

const DE_ONLY_TERMS = [
    "Guide",
    "Mini-Guide",
    "Menu-Sidebar",
    "Menü-Sidebar",
    "Guide-Sidebar",
    "Video-Eintrag",
    "Videokachel",
    "Abonnements",
    "Filme & Shows",
    "Anonymize",
    "Author",
    "Locale",
    "3-Punkte-Button",
    // design-contracts.md DE-only banned terms (existing + canon amendments)
    "Dauer-Chip",
    "Drawer",
    "Promo",
    "Shelf",
    "Shelves",
    "Auto-Sync",
    "Like/Dislike",
    "Member-Only",
    "Big-Screen-Ads",
    "Brand-Video-Promo",
    "Toast",
    "Scrolling-Toasts",
    "scrollbar-toasts",
    "Top-Toast",
    "Bottom-Toast",
    "Scroll-Chip",
    "Scroll-Chips",
    "Sprung-Hilfe",
    "Pille",
    "Grid",
    "Metadatenzeile",
    "Kartenhöhe",
    "Video-Karte",
    "Symbol",
    "Float",
    "Tab-View",
    "Home-Button",
    "Custom Features",
    "Sektionen",
    "Medium",
    "Hex-Code",
    "GUI-Sprache",
    "verbergen",
    "verbirgt",
    "versteckt",
    "verborgen",
    "YouTube Rot",
    "YouTube Grau",
    "Verborgen",
    "full-bleed",
    "Watch-Layout",
    "Benachrichtigungs-Glocke",
    "Hex-Farbe",
    "Toleranzfenster",
    "Chipgröße",
    "YouTube-nativ",
    "Split",
];

const BOTH_TERMS = ["Masthead", "Topbar", "Video-Item", "GM-Speicher", "Verbosity", "Observer"];

const EN_ONLY_TERMS = ["Guide", "Mini-Guide", "Menu Sidebar", "Masthead", "Topbar", "Video item", "Video Item"];

const RULES: TextRule[] = [
    { id: "unit-space", locales: LOCALES, re: /\d\s+(px|rem|vw|ms|s|%)(?![a-zA-Z])/ },
    { id: "placeholder-unit", locales: LOCALES, re: /\{\w+\}\s+(px|rem|vw|ms|s|%)(?![a-zA-Z])/ },
    { id: "thousand-space", locales: LOCALES, re: /\d\s\d{3}(?!\d)/ },
    { id: "straight-quote", locales: LOCALES, re: /"/ },
    { id: "de-quote", locales: ["de"], re: /\u201d/ },
    { id: "de-abbrev", locales: ["de"], re: /\bz\.B\./ },
    { id: "en-quote", locales: ["en"], re: /\u201e/ },
    { id: "exclamation", locales: LOCALES, re: /!/ },
    { id: "formula", locales: LOCALES, re: /\d\s*=\s*/ },
    {
        id: "no-switch-copy",
        locales: LOCALES,
        keyRe: /^sec\..*\.desc$/,
        re: /\b(?:[Dd]er Schalter|[Tt]he switch)\b/,
    },
    { id: "watch-history-term", locales: ["de"], re: /Wiedergabeverlauf/ },
    { id: "gutter-term", locales: ["de"], re: /Gutter/ },
    { id: "four-surfaces-case", locales: ["de"], re: /auf allen vier Bereichen/ },
    { id: "banned-term", locales: ["de"], terms: DE_ONLY_TERMS },
    { id: "banned-term", locales: LOCALES, terms: BOTH_TERMS },
    { id: "banned-term", locales: ["en"], terms: EN_ONLY_TERMS },
];

function termHit(value: string, term: string): boolean {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?<![\\w-])${escaped}(?![\\w-])`).test(value);
}

function placeholders(value: string): string[] {
    return [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]!).sort();
}

describe("UI text contract", () => {
    it("keeps de and en key sets identical", () => {
        const de = Object.keys(TRANSLATIONS.de).sort();
        const en = Object.keys(TRANSLATIONS.en).sort();
        expect(
            de.filter((key) => !en.includes(key)),
            "keys missing in en",
        ).toEqual([]);
        expect(
            en.filter((key) => !de.includes(key)),
            "keys missing in de",
        ).toEqual([]);
    });

    it("has no empty, padded or untranslated strings", () => {
        const broken: string[] = [];
        for (const locale of LOCALES) {
            for (const [key, value] of Object.entries(TRANSLATIONS[locale])) {
                if (value.trim() === "") broken.push(`${locale}:${key} is empty`);
                else if (value !== value.trim()) broken.push(`${locale}:${key} has outer whitespace`);
                else if (value === key) broken.push(`${locale}:${key} falls back to its key`);
            }
        }
        expect(broken).toEqual([]);
    });

    it("keeps placeholders identical across locales", () => {
        // * Object.keys() erases the literal key type — the satisfies-typed dictionaries
        //   need an explicit string-index view for the loop.
        const de: Record<string, string> = TRANSLATIONS.de;
        const en: Record<string, string> = TRANSLATIONS.en;
        const broken = Object.keys(de)
            .filter((key) => key in en)
            .filter((key) => placeholders(de[key]!).join("|") !== placeholders(en[key]!).join("|"));
        expect(broken).toEqual([]);
    });

    it("follows the term and notation rules", () => {
        const found: string[] = [];
        for (const locale of LOCALES) {
            for (const [key, value] of Object.entries(TRANSLATIONS[locale])) {
                for (const rule of RULES) {
                    if (!rule.locales.includes(locale)) continue;
                    if (rule.keyRe && !rule.keyRe.test(key)) continue;
                    const hit = rule.re ? rule.re.test(value) : rule.terms!.some((term) => termHit(value, term));
                    if (hit) found.push(`${locale}:${key}:${rule.id}`);
                }
            }
        }
        expect(found.sort()).toEqual([]);
    });
});
