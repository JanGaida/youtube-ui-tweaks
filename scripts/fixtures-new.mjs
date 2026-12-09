// ─────────────────────────────────────────────────────────────────────────────
// MARK: fixtures-new — scaffold a scene/variant + its fixture test
// ─────────────────────────────────────────────────────────────────────────────
// * Adds a manifest-only skeleton to `src/lib/dev/fixtures/scenes.json` and creates the matching
//   `*.fixture.test.ts` stub. The skeleton starts as `capture: "none"` so an incomplete scene can
//   never be captured accidentally; flip it to `"preset"` once targets/guards/waitFor are real.
//
// Usage:
//   npm run fixtures:new -- watch-secondary
//   npm run fixtures:new -- home-grid-item --variant theater-mode

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { findScene, isValidId, parseCatalog, validateCatalog } from "../src/lib/dev/fixtures/catalog.js";

const argv = process.argv.slice(2);
/** @type {string | null} */
let sceneId = null;
/** @type {string | null} */
let variantId = null;

for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--variant") {
        variantId = argv[++i] ?? null;
        if (!variantId) {
            console.error("--variant requires an id");
            process.exit(2);
        }
    } else if (arg === "--help" || arg === "-h") {
        console.log("Usage: npm run fixtures:new -- <scene-id> [--variant <variant-id>]");
        process.exit(0);
    } else if (arg.startsWith("--")) {
        console.error(`unknown option "${arg}"`);
        process.exit(2);
    } else if (sceneId === null) {
        sceneId = arg;
    } else {
        console.error(`unexpected argument "${arg}"`);
        process.exit(2);
    }
}

if (!sceneId) {
    console.error("Usage: npm run fixtures:new -- <scene-id> [--variant <variant-id>]");
    process.exit(2);
}
if (!isValidId(sceneId)) {
    console.error(`invalid scene id "${sceneId}" (lowercase letters, digits and single dashes)`);
    process.exit(2);
}
if (variantId !== null && !isValidId(variantId)) {
    console.error(`invalid variant id "${variantId}" (lowercase letters, digits and single dashes)`);
    process.exit(2);
}

const root = resolve(process.cwd());
const catalogPath = join(root, "src", "lib", "dev", "fixtures", "scenes.json");
/** @type {any} */
const catalog = parseCatalog(readFileSync(catalogPath, "utf8"), catalogPath);
const existing = findScene(catalog, sceneId);

if (variantId === null) {
    if (existing) {
        console.error(
            `scene "${sceneId}" already exists — use --variant ${sceneId} --variant <id> for a state variant`,
        );
        process.exit(1);
    }
    catalog.scenes.push({
        id: sceneId,
        label: sceneId,
        origin: "captured",
        capture: "none",
        note: 'TODO: add nav/requires/waitFor/targets; then set capture to "preset".',
        targets: [],
    });
} else {
    if (!existing) {
        console.error(`scene "${sceneId}" does not exist — create the base scene first`);
        process.exit(1);
    }
    if (existing.capture !== "preset") {
        console.error(`scene "${sceneId}" is not captureable yet — finish the base scene first (capture: "preset")`);
        process.exit(1);
    }
    if ((existing.variants ?? []).some((variant) => variant.id === variantId)) {
        console.error(`variant "${variantId}" already exists for "${sceneId}"`);
        process.exit(1);
    }
    existing.variants = [...(existing.variants ?? []), { id: variantId, label: `${existing.label} (${variantId})` }];
}

const errors = validateCatalog(catalog);
if (errors.length > 0) {
    console.error(`[fixtures:new] catalog would become invalid:\n- ${errors.join("\n- ")}`);
    process.exit(1);
}

writeFileSync(catalogPath, `${JSON.stringify(catalog, null, 4)}\n`, "utf8");

const stem = variantId === null ? sceneId : `${sceneId}--${variantId}`;
const testPath = join(root, "src", "lib", "core", "__tests__", `${stem}.fixture.test.ts`);
if (!existsSync(testPath)) {
    mkdirSync(dirname(testPath), { recursive: true });
    writeFileSync(
        testPath,
        `// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { loadFixture, fixtureExists } from "./fixture-harness";

/**
 * Fixture test for \`${stem}\`.
 *
 * * DOM-Fixture: __fixtures__/${stem}.fixture.html
 */
// * Fixtures are gitignored — skip the whole file on a fresh clone/CI.
describe.skipIf(!fixtureExists("${stem}"))("${stem} fixture", () => {
    it("carries the expected DOM anchors", () => {
        loadFixture("${stem}");
        // TODO: replace with the selectors the feature depends on.
        expect(document.body.childElementCount).toBeGreaterThan(0);
    });
});
`,
        "utf8",
    );
    console.log(`[fixtures:new] created ${testPath}`);
} else {
    console.log(`[fixtures:new] test already exists: ${testPath}`);
}

console.log(`[fixtures:new] added "${stem}" to ${catalogPath} (capture: "none")`);
console.log("[fixtures:new] next steps:");
console.log('  1. fill nav/requires/actions/waitFor/targets and set capture to "preset"');
console.log("  2. npm run fixtures:check");
console.log(`  3. npm run fixtures:capture -- ${variantId === null ? sceneId : `${sceneId}:${variantId}`}`);
