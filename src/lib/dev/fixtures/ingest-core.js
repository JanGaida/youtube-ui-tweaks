// @ts-check
/**
 * Pure ingest helpers — fixture-meta parsing, probe assertions and run reports.
 *
 * ! No Node imports here: the module is unit-tested under Vitest and must stay runtime-agnostic.
 *   The HTTP shell (`scripts/fixtures-serve.mjs`) owns filesystem, token and body handling.
 */

/**
 * @typedef {import("./types").CaptureTarget} CaptureTarget
 * @typedef {import("./types").CaptureSelection} CaptureSelection
 */

/** Fixture file suffix used by the harness, E2E server and ingest writer. */
export const FIXTURE_SUFFIX = ".fixture.html";

/**
 * @typedef {object} FixtureMeta
 * @property {string} captured
 * @property {string} url
 * @property {string} locale
 * @property {string} type
 * @property {Record<string, { count: number, shadowBoundary: boolean }>} probeCounts
 */

/**
 * Parses the machine-readable `<fixture-meta>` element out of a captured fixture blob.
 *
 * @param {string} html
 * @returns {FixtureMeta | null} Parsed meta, or null when the marker is absent/malformed.
 */
export function parseFixtureMeta(html) {
    const metaMatch = html.match(/<fixture-meta\s+([^>]+)><\/fixture-meta>/);
    if (!metaMatch) return null;

    const attrs = metaMatch[1];
    /**
     * @param {string} key
     * @returns {string}
     */
    const get = (key) => {
        const match = attrs.match(new RegExp(`${key}="([^"]*)"`));
        return match ? match[1] : "";
    };

    let probeCounts = {};
    const probeCountsRaw = attrs.match(/data-probe-counts='([^']*)'/);
    if (probeCountsRaw) {
        try {
            probeCounts = JSON.parse(probeCountsRaw[1].replace(/&quot;/g, '"'));
        } catch {
            return null;
        }
    }
    if (!isRecord(probeCounts)) return null;

    const meta = {
        captured: get("data-captured"),
        url: get("data-url"),
        locale: get("data-locale"),
        type: get("data-type"),
        probeCounts: /** @type {Record<string, { count: number, shadowBoundary: boolean }>} */ (probeCounts),
    };
    // * The ingest gate needs a stem and a date; a meta block without them is unusable.
    if (meta.type === "" || meta.captured === "") return null;
    return meta;
}

/**
 * Validates a parsed fixture meta block against the selection it claims to belong to.
 *
 * @param {FixtureMeta} meta
 * @param {string} expectedType - Fixture stem (`scene` or `scene--variant`).
 * @returns {string[]} Violations; empty = valid.
 */
export function validateFixtureMeta(meta, expectedType) {
    /** @type {string[]} */
    const errors = [];
    if (meta.type !== expectedType) errors.push(`fixture meta type "${meta.type}" != expected "${expectedType}"`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.captured)) errors.push(`invalid capture date "${meta.captured}"`);
    if (meta.url === "") errors.push("fixture meta is missing data-url");
    if (meta.locale === "") errors.push("fixture meta is missing data-locale");
    for (const [selector, value] of Object.entries(meta.probeCounts)) {
        if (!isRecord(value) || typeof value.count !== "number" || typeof value.shadowBoundary !== "boolean") {
            errors.push(`probe count for "${selector}" is malformed`);
        }
    }
    return errors;
}

/**
 * Finds userscript marker attributes in captured DOM.
 *
 * ! Any `data-yt-tweaks-*` attribute means the capture ran on a page the userscript had already
 *   transformed (dim/preview markers, guide width, hidden entries). Such a fixture bakes our own
 *   output into the "pristine" snapshot — refuse it. `data-yt-tweaks-fixture` is the capture's own
 *   style marker and is not part of the captured fragment.
 *
 * @param {string} html
 * @returns {string[]} Unique marker attribute names (empty = clean).
 */
export function findTweakMarkers(html) {
    /** @type {Set<string>} */
    const markers = new Set();
    for (const match of html.matchAll(/\bdata-yt-tweaks-(?!fixture\b)[a-z-]+/g)) {
        markers.add(match[0]);
    }
    return [...markers];
}

/**
 * Returns required probes that did not match in the light DOM.
 *
 * @param {CaptureTarget[]} targets
 * @param {Record<string, { count: number, shadowBoundary: boolean }>} probeCounts
 * @returns {string[]} Missing/empty required probes.
 */
export function missingRequiredProbes(targets, probeCounts) {
    /** @type {string[]} */
    const missing = [];
    for (const target of targets) {
        for (const probe of target.requiredProbes ?? []) {
            const entry = probeCounts[probe];
            if (!entry) missing.push(probe);
            else if (entry.shadowBoundary) missing.push(`${probe} (shadow boundary)`);
            else if (entry.count < 1) missing.push(probe);
        }
    }
    return missing;
}

/**
 * @typedef {object} FixtureReport
 * @property {string} runId
 * @property {string} buildSha
 * @property {string} artifactSha
 * @property {boolean} artifactStale
 * @property {string} startedAt
 * @property {string} finishedAt
 * @property {string} transport
 * @property {string[]} selection
 * @property {Array<{ key: string, status: string, filename: string | null, bytes: number, reason: string | null }>} results
 * @property {{ ok: number, fail: number, blocked: number, skipped: number, total: number }} summary
 */

/**
 * Builds the persisted run report.
 *
 * @param {object} input
 * @param {string} input.runId
 * @param {string} input.startedAt
 * @param {CaptureSelection[]} input.selection
 * @param {Array<{ key: string, status: string, filename?: string | null, bytes?: number, reason?: string | null }>} input.results
 * @param {string} [input.buildSha]
 * @param {string} [input.artifactSha]
 * @returns {FixtureReport}
 */
export function buildFixtureReport({
    runId,
    startedAt,
    selection,
    results,
    buildSha = "unknown",
    artifactSha = "unknown",
}) {
    const allowed = new Set(selection.map((entry) => entry.key));
    const normalized = results
        .filter((result) => allowed.has(result.key))
        .map((result) => ({
            key: result.key,
            status: normalizeStatus(result.status),
            filename: result.filename ?? null,
            bytes: result.bytes ?? 0,
            reason: result.reason ?? null,
        }));

    return {
        runId,
        buildSha,
        artifactSha,
        artifactStale: artifactSha !== "unknown" && buildSha !== "unknown" && artifactSha !== buildSha,
        startedAt,
        finishedAt: new Date().toISOString(),
        transport: "ingest",
        selection: [...allowed],
        results: normalized,
        summary: summarizeResults(normalized),
    };
}

/**
 * Counts result statuses.
 *
 * @param {Array<{ status: string }>} results
 * @returns {{ ok: number, fail: number, blocked: number, skipped: number, total: number }}
 */
export function summarizeResults(results) {
    /** @type {{ ok: number, fail: number, blocked: number, skipped: number, total: number }} */
    const summary = { ok: 0, fail: 0, blocked: 0, skipped: 0, total: results.length };
    for (const result of results) {
        const status = normalizeStatus(result.status);
        summary[status] += 1;
    }
    return summary;
}

/**
 * Normalizes an untrusted status string.
 *
 * @param {string} status
 * @returns {"ok" | "fail" | "blocked" | "skipped"}
 */
function normalizeStatus(status) {
    if (status === "ok" || status === "fail" || status === "blocked" || status === "skipped") return status;
    return "fail";
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, any>}
 */
function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
