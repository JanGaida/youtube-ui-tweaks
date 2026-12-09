import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { TRANSLATIONS } from "../i18n-translations";

/**
 * Usage coverage for translation keys.
 *
 * ! The catalog-owned keys are covered by model/__tests__/catalog.test.ts, but the
 *   component-internal t("...") literals (btn.*, status.*, a11y.*, palette.*, autosave.*,
 *   msg.*) previously had NO check: with TRANSLATIONS typed as Record<string, string>,
 *   TranslationKey collapsed to `string` and typos only surfaced as visible key strings
 *   at runtime. The satisfies change (i18n-translations.ts) restores compile-time safety
 *   for direct literal calls; this test is the net under dynamic call shapes that slip
 *   past TS (e.g. `t(key as never)` at catalog boundaries).
 */

/** src/lib/gui root (this file lives in src/lib/gui/__tests__). */
const GUI_ROOT = fileURLToPath(new URL("..", import.meta.url));

/** Yields every .svelte/.ts file below dir, skipping test folders (they quote t() patterns). */
function* walk(dir: string): Generator<string> {
    for (const entry of readdirSync(dir)) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) {
            if (entry === "__tests__") continue;
            yield* walk(path);
        } else if (/\.(svelte|ts)$/.test(entry)) {
            yield path;
        }
    }
}

// * Literal t("...") / t('...') calls only; template literals (dynamic keys) are excluded
//   on purpose — they are covered by the catalog tests or intentionally dynamic.
const T_LITERAL_RE = /\bt\(\s*["']([a-z0-9][a-z0-9._-]*)["']/gi;

describe("i18n literal usage coverage", () => {
    it("every literal t() key in src/lib/gui exists in BOTH dictionaries", () => {
        const missing: string[] = [];
        for (const file of walk(GUI_ROOT)) {
            const source = readFileSync(file, "utf8");
            for (const match of source.matchAll(T_LITERAL_RE)) {
                const key = match[1]!;
                if (!(key in TRANSLATIONS.en && key in TRANSLATIONS.de)) {
                    missing.push(`${key}  (${relative(GUI_ROOT, file)})`);
                }
            }
        }
        expect(missing).toEqual([]);
    });

    it("no dictionary key lacks a literal reference anywhere in the GUI surface", () => {
        // ? Reverse check against dead keys: labelKey/lookup-table usage references the key
        //   as a plain string literal, so a raw occurrence search covers both t("...") calls
        //   and Record<..., TranslationKey> maps. Keys reachable only through template-built
        //   paths (e.g. `sec.${card}`) are excluded by prefix — their structural coverage
        //   lives in catalog.test.ts.
        let corpus = "";
        for (const file of walk(GUI_ROOT)) {
            corpus += readFileSync(file, "utf8");
        }
        const DYNAMIC_PREFIXES =
            /^(cat\.|sec\.|field\.|fielddesc\.|opt\.|optdesc\.|optsuffix\.|subsec\.|ads\.|about\.|data\.|msg\.validate\.|start\.)/;
        const dead = Object.keys(TRANSLATIONS.en).filter(
            (key) => !DYNAMIC_PREFIXES.test(key) && !corpus.includes(`"${key}"`) && !corpus.includes(`'${key}'`),
        );
        expect(dead).toEqual([]);
    });
});
