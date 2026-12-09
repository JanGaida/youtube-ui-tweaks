import { describe, it, expect } from "vitest";
import {
    buildFixtureReport,
    findTweakMarkers,
    missingRequiredProbes,
    parseFixtureMeta,
    summarizeResults,
    validateFixtureMeta,
} from "../fixtures/ingest-core.js";

/**
 * Ingest contract tests — meta parsing/validation and the required-probe assertion are the gate
 * that prevents a broken recapture from replacing a good fixture.
 */

/** Builds a fixture blob in the exact shape `buildFixtureBlob` emits. */
function fixtureBlob(overrides: Partial<Record<"captured" | "url" | "locale" | "type", string>> = {}): string {
    const meta = {
        captured: "2026-11-17",
        url: "https://www.youtube.com/",
        locale: "de-DE",
        type: "home-grid-item",
        ...overrides,
    };
    const probeCounts = { ".ytLockupMetadataViewModelStandard": { count: 4, shadowBoundary: false } };
    return [
        `<fixture-meta data-captured="${meta.captured}" data-locale="${meta.locale}" data-url="${meta.url}" data-type="${meta.type}" data-probe-counts='${JSON.stringify(probeCounts)}'></fixture-meta>`,
        '<style id="fixture-computed"></style>',
        "<!-- captured DOM -->",
        "<div>card</div>",
    ].join("\n");
}

describe("parseFixtureMeta", () => {
    it("reads the machine-readable meta block", () => {
        const meta = parseFixtureMeta(fixtureBlob());
        expect(meta).not.toBeNull();
        expect(meta!.type).toBe("home-grid-item");
        expect(meta!.captured).toBe("2026-11-17");
        expect(meta!.locale).toBe("de-DE");
        expect(meta!.probeCounts[".ytLockupMetadataViewModelStandard"]).toEqual({
            count: 4,
            shadowBoundary: false,
        });
    });

    it("returns null for a missing or malformed meta block", () => {
        expect(parseFixtureMeta("<div>no meta</div>")).toBeNull();
        expect(parseFixtureMeta("<fixture-meta data-type='x'></fixture-meta>")).toBeNull();
    });
});

describe("validateFixtureMeta", () => {
    it("accepts a consistent meta block", () => {
        const meta = parseFixtureMeta(fixtureBlob())!;
        expect(validateFixtureMeta(meta, "home-grid-item")).toEqual([]);
    });

    it("rejects a type mismatch, bad date and missing url/locale", () => {
        const meta = parseFixtureMeta(
            fixtureBlob({ type: "other-scene", captured: "17.11.2026", url: "", locale: "" }),
        )!;
        const errors = validateFixtureMeta(meta, "home-grid-item");
        expect(errors.some((error) => error.includes("!="))).toBe(true);
        expect(errors.some((error) => error.includes("invalid capture date"))).toBe(true);
        expect(errors.some((error) => error.includes("data-url"))).toBe(true);
        expect(errors.some((error) => error.includes("data-locale"))).toBe(true);
    });
});

describe("findTweakMarkers", () => {
    it("accepts pristine YouTube DOM and its own fixture style marker", () => {
        expect(findTweakMarkers('<ytd-rich-item-renderer class="x"></ytd-rich-item-renderer>')).toEqual([]);
        expect(findTweakMarkers('<style id="fixture-computed" data-yt-tweaks-fixture></style>')).toEqual([]);
    });

    it("reports userscript markers baked into the capture", () => {
        const html = [
            '<ytd-rich-item-renderer data-yt-tweaks-dim="dimmed-33" data-yt-tweaks-preview="armed">',
            '<tp-yt-app-drawer data-yt-tweaks-guide-width="280">',
        ].join("");
        expect(findTweakMarkers(html).sort()).toEqual([
            "data-yt-tweaks-dim",
            "data-yt-tweaks-guide-width",
            "data-yt-tweaks-preview",
        ]);
    });
});

describe("missingRequiredProbes", () => {
    const counts = {
        ".present": { count: 2, shadowBoundary: false },
        ".shadow": { count: 0, shadowBoundary: true },
        ".empty": { count: 0, shadowBoundary: false },
    };

    it("passes when required probes matched", () => {
        expect(missingRequiredProbes([{ root: "div", requiredProbes: [".present"] }], counts)).toEqual([]);
    });

    it("reports missing and shadow-bound probes", () => {
        expect(missingRequiredProbes([{ root: "div", requiredProbes: [".empty"] }], counts)).toEqual([".empty"]);
        expect(missingRequiredProbes([{ root: "div", requiredProbes: [".shadow"] }], counts)).toEqual([
            ".shadow (shadow boundary)",
        ]);
    });

    it("ignores probes that are not required", () => {
        expect(missingRequiredProbes([{ root: "div", probes: [".empty"] }], counts)).toEqual([]);
    });
});

describe("buildFixtureReport", () => {
    it("normalizes statuses, filters unselected keys and counts the summary", () => {
        const report = buildFixtureReport({
            runId: "run-1",
            startedAt: "2026-11-17T10:00:00.000Z",
            buildSha: "abc123",
            selection: [
                { sceneId: "home-grid-item", variantId: null, key: "home-grid-item" },
                { sceneId: "masthead", variantId: null, key: "masthead" },
            ],
            results: [
                { key: "home-grid-item", status: "ok", filename: "home-grid-item.fixture.html", bytes: 10 },
                { key: "masthead", status: "blocked", reason: "not logged in" },
                { key: "not-selected", status: "ok" },
                { key: "home-grid-item", status: "weird" },
            ],
        });
        expect(report.results).toHaveLength(3);
        expect(report.results.map((entry: { key: string }) => entry.key)).not.toContain("not-selected");
        expect(report.summary).toEqual({ ok: 1, fail: 1, blocked: 1, skipped: 0, total: 3 });
        expect(report.transport).toBe("ingest");
        expect(report.buildSha).toBe("abc123");
    });

    it("summarizes empty results", () => {
        expect(summarizeResults([])).toEqual({ ok: 0, fail: 0, blocked: 0, skipped: 0, total: 0 });
    });
});
