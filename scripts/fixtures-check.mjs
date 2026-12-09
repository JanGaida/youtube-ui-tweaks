// ─────────────────────────────────────────────────────────────────────────────
// MARK: fixtures-check — catalog ↔ file ↔ test consistency report
// ─────────────────────────────────────────────────────────────────────────────
// * Hard failures: malformed/invalid `scenes.json` (exit 1).
// * Everything else is a warning by design: fixtures are gitignored, so a fresh clone (and CI)
//   legitimately has no files. The report surfaces missing captures, stale captures, orphans and
//   dead test references without failing the pipeline.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import process from "node:process";
import { findScene, isCaptureable, parseCatalog } from "../src/lib/dev/fixtures/catalog.js";
import { parseFixtureMeta } from "../src/lib/dev/fixtures/ingest-core.js";

const STALE_AFTER_DAYS = 90;
const root = resolve(process.cwd());
const catalogPath = join(root, "src", "lib", "dev", "fixtures", "scenes.json");
const fixturesDir = join(root, "src", "lib", "core", "__fixtures__");

/** @type {string[]} */
const warnings = [];

/** @type {any} */
let catalog;
try {
    catalog = parseCatalog(readFileSync(catalogPath, "utf8"), catalogPath);
} catch (error) {
    console.error(`[fixtures:check] FAIL ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Catalog-derived stems
// ─────────────────────────────────────────────────────────────────────────────

/** @type {Map<string, { scene: any, variantId: string | null, captureable: boolean }>} */
const known = new Map();
for (const scene of catalog.scenes) {
    known.set(scene.id, { scene, variantId: null, captureable: isCaptureable(scene) });
    for (const variant of scene.variants ?? []) {
        known.set(`${scene.id}--${variant.id}`, {
            scene,
            variantId: variant.id,
            captureable: isCaptureable(scene),
        });
    }
}

// * requiredProbes must also be probed, otherwise the ingest gate can never see a count.
for (const scene of catalog.scenes) {
    const entries = [
        { label: scene.id, targets: scene.targets ?? [] },
        ...(scene.variants ?? []).map((variant) => ({
            label: `${scene.id}--${variant.id}`,
            targets: variant.targets ?? scene.targets ?? [],
        })),
    ];
    for (const entry of entries) {
        for (const target of entry.targets) {
            for (const probe of target.requiredProbes ?? []) {
                if (!(target.probes ?? []).includes(probe)) {
                    warnings.push(
                        `${entry.label}: requiredProbe "${probe}" is not listed in probes — it can never be counted`,
                    );
                }
            }
        }
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Fixture files
// ─────────────────────────────────────────────────────────────────────────────

/** @type {string[]} */
const fixtureFiles = existsSync(fixturesDir)
    ? readdirSync(fixturesDir).filter((file) => file.endsWith(".fixture.html"))
    : [];
if (fixtureFiles.length === 0) {
    warnings.push(`no fixtures found in ${fixturesDir} (expected on a fresh clone/CI)`);
}

/** @type {Set<string>} */
const fileStems = new Set();
for (const file of fixtureFiles) {
    const stem = file.slice(0, -".fixture.html".length);
    fileStems.add(stem);
    const entry = known.get(stem);
    if (!entry) {
        warnings.push(`${file}: fixture is not in the catalog`);
        continue;
    }
    const meta = parseFixtureMeta(readFileSync(join(fixturesDir, file), "utf8"));
    if (!meta) {
        warnings.push(`${file}: missing/unreadable <fixture-meta>`);
        continue;
    }
    if (meta.type !== stem) warnings.push(`${file}: meta type "${meta.type}" != "${stem}"`);
    const captured = Date.parse(`${meta.captured}T00:00:00Z`);
    if (Number.isNaN(captured)) {
        warnings.push(`${file}: invalid capture date "${meta.captured}"`);
    } else if (entry.scene.origin === "synthetic") {
        // * Hand-built fixtures have no recapture path — staleness is meaningless for them.
    } else {
        const ageDays = Math.floor((Date.now() - captured) / 86_400_000);
        if (ageDays > STALE_AFTER_DAYS) {
            warnings.push(`${file}: captured ${meta.captured} (${ageDays} days ago) — consider recapturing`);
        }
    }
}

// * Missing base captures for captureable scenes (variants are opt-in and may never be captured).
for (const scene of catalog.scenes) {
    if (!isCaptureable(scene)) continue;
    if (!fileStems.has(scene.id)) warnings.push(`${scene.id}: captureable scene has no fixture file yet`);
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Test references
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Recursively collects test/spec files.
 *
 * @param {string} dir
 * @returns {string[]}
 */
function collectTestFiles(dir) {
    if (!existsSync(dir)) return [];
    /** @type {string[]} */
    const out = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) out.push(...collectTestFiles(full));
        else if (entry.isFile() && (entry.name.endsWith(".test.ts") || entry.name.endsWith(".spec.ts"))) out.push(full);
    }
    return out;
}

/** @type {Set<string>} */
const referenced = new Set();
for (const file of [...collectTestFiles(join(root, "src")), ...collectTestFiles(join(root, "e2e"))]) {
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(/loadFixture\(\s*["']([^"']+)["']/g)) referenced.add(match[1]);
    for (const match of source.matchAll(/["']\/([A-Za-z0-9-]+)\.fixture\.html["']/g)) referenced.add(match[1]);
}

for (const stem of referenced) {
    if (!known.has(stem)) warnings.push(`tests reference fixture "${stem}" which is not in the catalog`);
}
for (const stem of known.keys()) {
    if (!referenced.has(stem) && fileStems.has(stem)) {
        warnings.push(`${stem}: fixture exists but no test references it`);
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Report
// ─────────────────────────────────────────────────────────────────────────────

const captureableCount = catalog.scenes.filter(isCaptureable).length;
console.log(
    `[fixtures:check] ${catalog.scenes.length} scenes (${captureableCount} captureable), ` +
        `${fixtureFiles.length} fixture file(s), ${referenced.size} referenced stem(s)`,
);
for (const warning of warnings) console.warn(`[fixtures:check] warn  ${warning}`);

console.log(`[fixtures:check] ok — ${warnings.length} warning(s)`);
