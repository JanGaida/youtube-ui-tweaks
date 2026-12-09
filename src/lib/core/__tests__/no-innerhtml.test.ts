// ─────────────────────────────────────────────────────────────────────────────
// MARK: Gate — no string HTML sinks in production sources
// ─────────────────────────────────────────────────────────────────────────────
// ! YouTube enforces Trusted Types (`require-trusted-types-for 'script'`), so assigning
// !   a string to innerHTML/outerHTML or calling insertAdjacentHTML throws at runtime and
// !   the feature fails silently behind logFeatureError. Production code must build DOM.
// * Test files are excluded on purpose: jsdom fixtures build markup with innerHTML and
//   Trusted Types does not apply there. The gate covers shipped sources only.
// * Deliberately coarse and fast (line scan, no parser): a hit anywhere is a bug.

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** Repository `src/` root, resolved from this test file. */
const SRC_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
/** Shipped source extensions scanned by the gate. */
const SOURCE_EXTENSIONS = [".ts", ".svelte"];
/** Declarations carry no runtime code. */
const DECLARATION_EXTENSION = ".d.ts";
/** Forbidden sink patterns, each paired with a readable label. */
const FORBIDDEN = [
    { label: "innerHTML assignment", re: /\.innerHTML\s*=/ },
    { label: "outerHTML assignment", re: /\.outerHTML\s*=/ },
    { label: "insertAdjacentHTML call", re: /insertAdjacentHTML\s*\(/ },
];

/**
 * Collects production source files under a directory.
 *
 * @param dir - Directory to walk.
 * @returns Absolute paths of `.ts`/`.svelte` files outside `__tests__` and `.d.ts`.
 */
function listSources(dir: string): string[] {
    const files: string[] = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
            if (entry.name === "__tests__") continue;
            files.push(...listSources(full));
            continue;
        }
        const isSource = SOURCE_EXTENSIONS.some((ext) => entry.name.endsWith(ext));
        const isTest = entry.name.endsWith(".test.ts");
        if (isSource && !isTest && !entry.name.endsWith(DECLARATION_EXTENSION)) files.push(full);
    }
    return files;
}

describe("no string HTML sinks in production sources", () => {
    it("builds DOM without innerHTML/outerHTML/insertAdjacentHTML", () => {
        const sources = listSources(SRC_ROOT);
        expect(sources.length).toBeGreaterThan(0);

        const offenders: string[] = [];
        for (const file of sources) {
            const lines = readFileSync(file, "utf8").split(/\r?\n/);
            lines.forEach((line, index) => {
                for (const rule of FORBIDDEN) {
                    if (rule.re.test(line)) {
                        offenders.push(`${relative(SRC_ROOT, file)}:${index + 1} — ${rule.label}`);
                    }
                }
            });
        }
        expect(offenders).toEqual([]);
    });
});
