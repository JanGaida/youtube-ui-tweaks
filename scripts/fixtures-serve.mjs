// ─────────────────────────────────────────────────────────────────────────────
// MARK: fixtures-serve — local ingest server for dev-only fixture capture
// ─────────────────────────────────────────────────────────────────────────────
// * Dev-only companion to `scripts/fixtures-capture.mjs`. The Tampermonkey dev build loads the
//   scene catalog from here (hot reload — new scenes need no rebuild), POSTs captured fixtures to
//   `/ingest`, and posts the run summary to `/done`. This process writes the fixtures directly
//   into `src/lib/core/__fixtures__/` and the report into `logs/`.
//
// ! Security: loopback bind only, per-run token from the launcher (URL hash), filename derived
//   exclusively from the catalog (never from the client), single active client per run, body
//   limit. Fixture bodies are never logged (they contain real account data).
// ! YouTube's bot detection blocks automation-controlled browsers, so this server never drives
//   the browser — the human's real Firefox does the capture.

import { createServer } from "node:http";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { DEFAULT_CAPTURE_PORT } from "./lib/capture-port.mjs";
import {
    findScene,
    fixtureStem,
    isCaptureable,
    parseCatalog,
    resolveSelection,
    resolveTargets,
} from "../src/lib/dev/fixtures/catalog.js";
import {
    FIXTURE_SUFFIX,
    buildFixtureReport,
    findTweakMarkers,
    missingRequiredProbes,
    parseFixtureMeta,
    validateFixtureMeta,
} from "../src/lib/dev/fixtures/ingest-core.js";

const BODY_LIMIT_BYTES = 20 * 1024 * 1024;

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Arguments
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @param {string[]} argv
 * @returns {Record<string, string | true>}
 */
function parseArgs(argv) {
    /** @type {Record<string, string | true>} */
    const out = {};
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (!arg.startsWith("--")) throw new Error(`unexpected argument "${arg}"`);
        const name = arg.slice(2);
        const next = argv[i + 1];
        if (next === undefined || next.startsWith("--")) {
            out[name] = true;
        } else {
            out[name] = next;
            i += 1;
        }
    }
    return out;
}

const args = parseArgs(process.argv.slice(2));
const root = resolve(process.cwd(), typeof args.root === "string" ? args.root : ".");
const port = typeof args.port === "string" ? Number(args.port) : DEFAULT_CAPTURE_PORT;
const token = typeof args.token === "string" ? args.token : randomBytes(16).toString("hex");
const buildSha = typeof args["build-sha"] === "string" ? args["build-sha"] : "unknown";
const catalogPath = join(root, "src", "lib", "dev", "fixtures", "scenes.json");
const fixturesDir = join(root, "src", "lib", "core", "__fixtures__");
const reportPath = join(root, typeof args.report === "string" ? args.report : "logs/fixtures-report.json");
const startedAt = new Date().toISOString();
const runId = randomUUID();
const selectionTokens = typeof args.selection === "string" && args.selection !== "" ? args.selection.split(",") : [];

if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error(`[fixtures] invalid --port "${args.port}"`);
    process.exit(2);
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: State
// ─────────────────────────────────────────────────────────────────────────────

/** @type {import("../src/lib/dev/fixtures/types").CaptureSelection[]} */
let selection;
/** @type {string | null} */
let claimedClientId = null;
let finished = false;
/** @type {string} */
let artifactSha = "unknown";

async function loadCatalog() {
    const raw = await readFile(catalogPath, "utf8");
    return parseCatalog(raw, catalogPath);
}

try {
    const catalog = await loadCatalog();
    selection = resolveSelection(catalog, selectionTokens);
} catch (error) {
    console.error(`[fixtures] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(2);
}

const selectedKeys = new Set(selection.map((entry) => entry.key));

// ─────────────────────────────────────────────────────────────────────────────
// MARK: HTTP helpers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Constant-time token comparison.
 *
 * @param {string} provided
 * @returns {boolean}
 */
function tokenMatches(provided) {
    const a = Buffer.from(provided, "utf8");
    const b = Buffer.from(token, "utf8");
    return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Reads a request body with a hard size cap.
 *
 * @param {import("node:http").IncomingMessage} req
 * @returns {Promise<string>}
 */
function readBody(req) {
    return new Promise((resolvePromise, rejectPromise) => {
        let size = 0;
        /** @type {Buffer[]} */
        const chunks = [];
        req.on("data", (/** @type {Buffer} */ chunk) => {
            size += chunk.length;
            if (size > BODY_LIMIT_BYTES) {
                rejectPromise(Object.assign(new Error("body exceeds 20 MB"), { statusCode: 413 }));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on("end", () => resolvePromise(Buffer.concat(chunks).toString("utf8")));
        req.on("error", rejectPromise);
    });
}

/**
 * Reads and parses a JSON request body (400 on malformed JSON).
 *
 * @param {import("node:http").IncomingMessage} req
 * @returns {Promise<any>}
 */
async function readJson(req) {
    const raw = await readBody(req);
    try {
        return JSON.parse(raw);
    } catch {
        throw Object.assign(new Error("invalid JSON body"), { statusCode: 400 });
    }
}

/**
 * Writes a fixture atomically (temp file + rename, with a Windows EPERM/EEXIST retry).
 *
 * @param {string} dest
 * @param {string} content
 */
async function writeAtomic(dest, content) {
    await mkdir(dirname(dest), { recursive: true });
    const tmp = `${dest}.tmp-${process.pid}-${Date.now()}`;
    await writeFile(tmp, content, "utf8");
    try {
        await rename(tmp, dest);
    } catch (error) {
        const code = /** @type {{ code?: string }} */ (error).code;
        if (code === "EPERM" || code === "EEXIST") {
            await rm(dest, { force: true });
            await rename(tmp, dest);
            return;
        }
        await rm(tmp, { force: true });
        throw error;
    }
}

/**
 * @param {import("node:http").ServerResponse} res
 * @param {number} status
 * @param {unknown} body
 */
function sendJson(res, status, body) {
    const payload = JSON.stringify(body);
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(payload);
}

/**
 * @param {import("node:http").ServerResponse} res
 * @param {Error & { statusCode?: number }} error
 */
function sendError(res, error) {
    const status = error.statusCode ?? 500;
    if (status >= 500) console.error(`[fixtures] ${error.message}`);
    sendJson(res, status, { ok: false, error: error.message });
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Routes
// ─────────────────────────────────────────────────────────────────────────────

const server = createServer(async (req, res) => {
    try {
        const url = new URL(req.url ?? "/", "http://127.0.0.1");
        if (!tokenMatches(url.searchParams.get("token") ?? "")) {
            sendJson(res, 401, { ok: false, error: "invalid token" });
            return;
        }

        if (req.method === "GET" && url.pathname === "/scenes.json") {
            const raw = await readFile(catalogPath, "utf8");
            parseCatalog(raw, catalogPath);
            res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
            res.end(raw);
            return;
        }

        if (req.method === "GET" && url.pathname === "/selection") {
            sendJson(res, 200, { ok: true, runId, buildSha, entries: selection });
            return;
        }

        if (req.method === "POST" && url.pathname === "/ingest") {
            await handleIngest(req, res);
            return;
        }

        if (req.method === "POST" && url.pathname === "/done") {
            await handleDone(req, res);
            return;
        }

        sendJson(res, 404, { ok: false, error: `unknown route ${req.method} ${url.pathname}` });
    } catch (error) {
        sendError(res, /** @type {Error & { statusCode?: number }} */ (error));
    }
});

/**
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 */
async function handleIngest(req, res) {
    if (finished) {
        sendJson(res, 409, { ok: false, error: "run already finished" });
        return;
    }
    const body = await readJson(req);
    const clientId = typeof body.clientId === "string" ? body.clientId : "";
    if (clientId === "") throw Object.assign(new Error("clientId is required"), { statusCode: 400 });
    if (artifactSha === "unknown" && typeof body.artifactSha === "string") artifactSha = body.artifactSha;
    if (claimedClientId !== null && claimedClientId !== clientId) {
        sendJson(res, 409, { ok: false, error: "another capture tab already owns this run" });
        return;
    }

    const catalog = await loadCatalog();
    const sceneId = typeof body.sceneId === "string" ? body.sceneId : "";
    const variantId = typeof body.variantId === "string" ? body.variantId : null;
    const scene = findScene(catalog, sceneId);
    if (!scene) throw Object.assign(new Error(`unknown scene "${sceneId}"`), { statusCode: 422 });
    if (!isCaptureable(scene)) {
        throw Object.assign(new Error(`scene "${sceneId}" is manifest-only`), { statusCode: 422 });
    }
    if (variantId !== null && !(scene.variants ?? []).some((variant) => variant.id === variantId)) {
        throw Object.assign(new Error(`unknown variant "${variantId}" for "${sceneId}"`), { statusCode: 422 });
    }

    const key = fixtureStem(sceneId, variantId);
    if (!selectedKeys.has(key)) {
        throw Object.assign(new Error(`"${key}" is not part of this run's selection`), { statusCode: 422 });
    }

    const html = typeof body.html === "string" ? body.html : "";
    if (html === "") throw Object.assign(new Error("html is required"), { statusCode: 422 });

    const meta = parseFixtureMeta(html);
    if (!meta) throw Object.assign(new Error("fixture is missing <fixture-meta>"), { statusCode: 422 });
    const metaErrors = validateFixtureMeta(meta, key);
    if (metaErrors.length > 0) {
        throw Object.assign(new Error(`invalid fixture meta: ${metaErrors.join("; ")}`), { statusCode: 422 });
    }

    // * A polluted capture must never replace a clean fixture (see findTweakMarkers).
    const markers = findTweakMarkers(html);
    if (markers.length > 0) {
        throw Object.assign(new Error(`captured DOM contains userscript markers: ${markers.join(", ")}`), {
            statusCode: 422,
        });
    }

    const targets = resolveTargets(scene, variantId);
    const missing = missingRequiredProbes(targets, meta.probeCounts);
    if (missing.length > 0) {
        throw Object.assign(new Error(`required probes missing: ${missing.join(", ")}`), { statusCode: 422 });
    }

    const filename = `${key}${FIXTURE_SUFFIX}`;
    const dest = join(fixturesDir, filename);
    await writeAtomic(dest, html);

    claimedClientId = clientId;
    console.log(`[fixtures] ingest ${filename} (${Buffer.byteLength(html, "utf8")} bytes)`);
    sendJson(res, 200, {
        ok: true,
        filename,
        bytes: Buffer.byteLength(html, "utf8"),
        probeCounts: meta.probeCounts,
    });
}

/**
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 */
async function handleDone(req, res) {
    if (finished) {
        sendJson(res, 409, { ok: false, error: "run already finished" });
        return;
    }
    const body = await readJson(req);
    const clientId = typeof body.clientId === "string" ? body.clientId : "";
    if (clientId === "") throw Object.assign(new Error("clientId is required"), { statusCode: 400 });
    if (artifactSha === "unknown" && typeof body.artifactSha === "string") artifactSha = body.artifactSha;
    if (claimedClientId !== null && claimedClientId !== clientId) {
        sendJson(res, 409, { ok: false, error: "another capture tab already owns this run" });
        return;
    }
    claimedClientId = clientId;

    const results = Array.isArray(body.results) ? body.results : [];
    /** @type {Array<{ key: string, status: string, filename?: string | null, bytes?: number, reason?: string | null }>} */
    const normalized = results
        .filter((entry) => entry !== null && typeof entry === "object")
        .map((entry) => ({
            key: typeof entry.key === "string" ? entry.key : "",
            status: typeof entry.status === "string" ? entry.status : "fail",
            filename: typeof entry.filename === "string" ? entry.filename : null,
            bytes: typeof entry.bytes === "number" ? entry.bytes : 0,
            reason: typeof entry.reason === "string" ? entry.reason : null,
        }));

    const report = buildFixtureReport({ runId, startedAt, selection, results: normalized, buildSha, artifactSha });
    await writeAtomic(reportPath, `${JSON.stringify(report, null, 4)}\n`);
    finished = true;

    if (report.artifactStale) {
        console.warn(
            `[fixtures] WARNING: installed dev script is from ${report.artifactSha}, repo is at ${report.buildSha} — run \`npm run install:dev\``,
        );
    }

    console.log(
        `[fixtures] done — ${report.summary.ok} ok, ${report.summary.fail} fail, ` +
            `${report.summary.blocked} blocked; report: ${reportPath}`,
    );
    sendJson(res, 200, { ok: true, report });

    setTimeout(() => {
        server.closeAllConnections?.();
        server.close(() => process.exit(report.summary.fail > 0 || report.summary.blocked > 0 ? 1 : 0));
    }, 300).unref();
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Start
// ─────────────────────────────────────────────────────────────────────────────

server.listen(port, "127.0.0.1", () => {
    console.log(`[fixtures] listening http://127.0.0.1:${port}`);
    console.log(
        `[fixtures] run ${runId} — ${selection.length} scene(s): ${selection.map((entry) => entry.key).join(", ")}`,
    );
    console.log(`[fixtures] token ${token}`);
});

server.on("error", (error) => {
    console.error(`[fixtures] server error: ${error.message}`);
    process.exit(2);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
        server.close(() => process.exit(0));
    });
}
