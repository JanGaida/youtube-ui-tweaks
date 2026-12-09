/**
 * Fixture capture tooling (dev-only, gated by `__DEV_CAPTURE__`).
 *
 * Captures real YouTube DOM snippets plus computed styles and shadow-boundary markers into a
 * self-contained `.fixture.html` file. The batch is driven by the committed scene catalog
 * (`fixtures/scenes.json`): the automated path fetches the catalog from the local ingest server
 * (so a new scene needs no rebuild), the manual TM-menu path uses the embedded copy and downloads
 * the files (ADR 0057).
 *
 * ! This module is only imported when `__DEV_CAPTURE__` is true. In production builds the import
 *   sites are guarded by `if (__DEV_CAPTURE__)` and the code is dead-code-eliminated.
 * ! Must run in the real YouTube page (Tampermonkey, dev build). YouTube's bot detection blocks
 *   Playwright-driven capture.
 */

import { mount, unmount, type Component } from "svelte";
import CaptureProgress from "./CaptureProgress.svelte";
import scenesJson from "./fixtures/scenes.json";
import {
    findScene,
    fixtureStem,
    isCaptureable,
    parseCatalog,
    resolveSelection,
    resolveTargets,
    selectionLabel,
} from "./fixtures/catalog.js";
import { findTweakMarkers, missingRequiredProbes } from "./fixtures/ingest-core.js";
import { waitForRequires, settle, waitFor } from "./fixtures/wait.js";
import { store } from "../stores/settings.svelte";
import { CAPTURE_HASH_RE } from "../core/capture-launcher";
import type { CaptureAction, CaptureSelection, CaptureTarget, Scene, SceneCatalog } from "./fixtures/types";

/** Local ingest server coordinates parsed from the launcher's URL hash. */
export interface CaptureEnv {
    /** Base URL, e.g. `http://127.0.0.1:4175`. */
    base: string;
    /** Per-run auth token. */
    token: string;
}

/** One captured scene's outcome (feeds the overlay + `POST /done`). */
export interface CaptureRunResult {
    key: string;
    status: "ok" | "fail" | "blocked" | "skipped";
    filename: string | null;
    bytes: number;
    reason: string | null;
}

/** Overlay row states (mirrors the component's internal status union). */
type OverlayState = "pending" | "navigating" | "capturing" | "ok" | "fail" | "blocked";

/** Metadata embedded in the fixture header (machine-readable via `<fixture-meta>`). */
export interface FixtureMeta {
    /** ISO date the fixture was captured. */
    captured: string;
    /** URL at capture time. */
    url: string;
    /** Content locale at capture time. */
    locale: string;
    /** Fixture stem (`scene` or `scene--variant`). */
    type: string;
    /** Selector → match-count map (light DOM only; shadow-boundary selectors marked). */
    probeCounts: Record<string, { count: number; shadowBoundary: boolean }>;
}

const NAV_TIMEOUT_MS = 15000;
/** Random per page load — the server uses it to reject a second capture tab. */
const CLIENT_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

let running = false;

/**
 * Returns a reason when the current page load is not pristine, else null.
 *
 * ! The automated path suppresses features at boot (clean capture mode in main.ts). The manual
 *   menu paths cannot, so they must refuse to capture a page the userscript has already
 *   transformed — otherwise the fixture bakes in our markers/shortened text.
 *
 * @returns Human-readable abort reason, or null when the state is clean.
 */
function dirtyPageReason(): string | null {
    const tweaks = Boolean(store.getByPath("system.tweaksEnabled"));
    const anonymize = Boolean(store.getByPath("system.anonymize"));
    if (!tweaks && !anonymize) return null;
    const active = [tweaks ? "Tweaks" : "", anonymize ? "Anonymize" : ""].filter(Boolean).join(" + ");
    return (
        `Fixture capture needs an unmodified YouTube DOM, but ${active} is active. ` +
        "Disable it in the TM menu, reload the page, then start again " +
        "(or use the automated run `npm run fixtures:capture`)."
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Ingest transport (GM_xmlhttpRequest)
// ─────────────────────────────────────────────────────────────────────────────
// * GM_xmlhttpRequest instead of page fetch: YouTube's connect-src CSP blocks localhost, while
//   the GM request runs in the extension context. The @grant/@connect header entries exist only
//   in the dev build (vite.config.ts).
// ! On any transport failure the batch falls back to the old download path per scene, so a dead
//   ingest server never loses the run.

/**
 * Parses the launcher's hash coordinates.
 *
 * @param hash - Location hash at document-start (read before the SPA may rewrite it).
 * @returns The server coordinates, or null when the page was opened without the launcher.
 */
export function readCaptureEnv(hash = location.hash): CaptureEnv | null {
    const match = hash.match(CAPTURE_HASH_RE);
    if (!match) return null;
    return { base: `http://127.0.0.1:${match[1]}`, token: match[2] };
}

/**
 * Performs a JSON request through GM_xmlhttpRequest.
 *
 * @param env     - Server coordinates.
 * @param method  - HTTP method.
 * @param path    - Path below the base URL.
 * @param payload - JSON body (POST only).
 * @returns The parsed response body.
 */
function ingestRequest<T>(env: CaptureEnv, method: "GET" | "POST", path: string, payload?: unknown): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        if (typeof GM_xmlhttpRequest !== "function") {
            reject(new Error("GM_xmlhttpRequest is not available in this script build"));
            return;
        }
        const url = `${env.base}${path}?token=${encodeURIComponent(env.token)}`;
        GM_xmlhttpRequest({
            method,
            url,
            data: payload === undefined ? undefined : JSON.stringify(payload),
            headers: payload === undefined ? undefined : { "Content-Type": "application/json" },
            timeout: 30000,
            onload: (response) => {
                if (response.status < 200 || response.status >= 300) {
                    reject(new Error(`HTTP ${response.status}: ${response.responseText.slice(0, 200)}`));
                    return;
                }
                try {
                    resolve(JSON.parse(response.responseText) as T);
                } catch {
                    reject(new Error("invalid JSON response"));
                }
            },
            onerror: (response) => reject(new Error(response.error ?? "network error")),
            ontimeout: () => reject(new Error("request timed out")),
        });
    });
}

/**
 * Loads the catalog from the ingest server, falling back to the embedded copy.
 *
 * @param env - Server coordinates (null = manual TM-menu run).
 * @returns The validated catalog and its source.
 */
async function loadCatalog(env: CaptureEnv | null): Promise<{ catalog: SceneCatalog; source: "server" | "embedded" }> {
    if (env) {
        try {
            const raw = await ingestRequest<unknown>(env, "GET", "/scenes.json");
            return { catalog: parseCatalog(raw, "server catalog"), source: "server" };
        } catch (error) {
            console.warn("[capture] server catalog unavailable — using embedded catalog", error);
        }
    }
    return { catalog: parseCatalog(scenesJson, "embedded catalog"), source: "embedded" };
}

/**
 * Resolves the run selection (server selection for automated runs, all presets otherwise).
 *
 * @param env     - Server coordinates (null = manual run).
 * @param catalog - The loaded catalog.
 * @returns The ordered capture jobs.
 */
async function loadSelection(env: CaptureEnv | null, catalog: SceneCatalog): Promise<CaptureSelection[]> {
    if (!env) return resolveSelection(catalog, []);
    const response = await ingestRequest<{ entries?: unknown }>(env, "GET", "/selection");
    if (!Array.isArray(response.entries)) throw new Error("selection response is malformed");
    return response.entries.map((entry) => {
        if (typeof entry !== "object" || entry === null) throw new Error("selection entry is malformed");
        const record = entry as { sceneId?: unknown; variantId?: unknown; key?: unknown };
        const sceneId = typeof record.sceneId === "string" ? record.sceneId : "";
        const variantId = typeof record.variantId === "string" ? record.variantId : null;
        const scene = findScene(catalog, sceneId);
        if (!scene || !isCaptureable(scene)) throw new Error(`selection references unknown scene "${sceneId}"`);
        if (variantId !== null && !(scene.variants ?? []).some((variant) => variant.id === variantId)) {
            throw new Error(`selection references unknown variant "${variantId}" for "${sceneId}"`);
        }
        const key = fixtureStem(sceneId, variantId);
        if (typeof record.key === "string" && record.key !== key) {
            throw new Error(`selection key "${record.key}" does not match "${key}"`);
        }
        return { sceneId, variantId, key };
    });
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Fixture blob (unchanged format — consumed by the jsdom harness + E2E server)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Walks an element and records which descendants cross a shadow-DOM boundary.
 *
 * @param root - The root element to walk.
 * @returns A set of tag names known to shadow-root inside this root (best-effort).
 */
function detectShadowBoundaries(root: Element): Set<string> {
    const shadow = new Set<string>();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    let node: Node | null = walker.currentNode;
    while (node) {
        if (node instanceof Element && node.shadowRoot) shadow.add(node.tagName.toLowerCase());
        node = walker.nextNode();
    }
    return shadow;
}

/**
 * Extracts layout-relevant computed styles of an element as a comment block.
 *
 * @param el - The element to inspect.
 * @returns A compact CSS-comment block of relevant computed declarations.
 */
function extractComputedStyles(el: Element): string {
    const cs = getComputedStyle(el);
    const props = [
        "display",
        "flex",
        "flex-direction",
        "flex-wrap",
        "align-items",
        "justify-content",
        "order",
        "box-sizing",
        "position",
        "top",
        "overflow",
        "contain",
        "transform",
        "aspect-ratio",
        "object-fit",
        "grid-template-columns",
        "grid-auto-rows",
        "font-size",
        "line-height",
        "text-align",
        "width",
        "max-width",
        "height",
        "max-height",
        "min-width",
        "min-height",
        "padding-top",
        "padding-right",
        "padding-bottom",
        "margin-top",
        "margin-left",
        "margin-right",
        "color",
        "fill",
        "visibility",
    ];
    const lines: string[] = [];
    const tag = el.tagName.toLowerCase();
    for (const p of props) {
        const val = cs.getPropertyValue(p);
        if (val) lines.push(`/* ${tag} { ${p}: ${val} } */`);
    }
    return lines.join("\n");
}

/**
 * Builds the self-contained fixture HTML blob.
 *
 * @param meta    - The capture metadata.
 * @param domHtml - The captured outerHTML of all target roots.
 * @param styles  - The extracted computed-style text.
 * @param via     - Transport used for this capture (header hint only).
 * @returns The full `.fixture.html` content.
 */
function buildFixtureBlob(meta: FixtureMeta, domHtml: string, styles: string, via: "ingest" | "download"): string {
    const header = [
        `<!-- FIXTURE: ${meta.type} | captured: ${meta.captured} | url: ${meta.url} | locale: ${meta.locale}`,
        `     | capture-tool: dev/capture.ts (${via})`,
        `     | probe-counts: ${JSON.stringify(meta.probeCounts)}`,
        `     | recapture: npm run fixtures:capture`,
        `-->`,
    ].join("\n");
    // * Escape single quotes as JSON \u0027: the attribute is single-quoted, so an apostrophe in a
    // * probe selector (e.g. a[href^='/watch?v=']) would terminate it and the ingest would reject
    // * the blob as "missing <fixture-meta>". JSON.parse decodes \u0027 back to the original.
    const probeCountsJson = JSON.stringify(meta.probeCounts).replace(/'/g, "\\u0027");
    const metaTag = `<fixture-meta data-captured="${meta.captured}" data-locale="${meta.locale}" data-url="${meta.url}" data-type="${meta.type}" data-probe-counts='${probeCountsJson}'></fixture-meta>`;
    const styleBlock = styles ? `<style id="fixture-computed" data-yt-tweaks-fixture>\n${styles}\n</style>` : "";
    return `${header}\n${metaTag}\n${styleBlock}\n<!-- captured DOM -->\n${domHtml}\n`;
}

/**
 * Triggers an auto-download of the fixture blob (manual-run fallback).
 *
 * @param filename - The download filename.
 * @param content  - The fixture HTML content.
 */
function downloadFixture(filename: string, content: string): void {
    const blob = new Blob([content], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Navigation + setup actions
// ─────────────────────────────────────────────────────────────────────────────

/** Returns a promise resolving on the next `yt-navigate-finish` event, with a timeout fallback. */
function waitForNavigateFinish(timeoutMs: number): Promise<void> {
    return new Promise((resolve) => {
        let done = false;
        const finish = (): void => {
            if (done) return;
            done = true;
            window.removeEventListener("yt-navigate-finish", finish);
            clearTimeout(timer);
            // * Small attach delay: grid nodes mount just after the nav event.
            setTimeout(resolve, 300);
        };
        window.addEventListener("yt-navigate-finish", finish, { once: true });
        const timer = setTimeout(() => {
            console.warn(`[capture] yt-navigate-finish timeout after ${timeoutMs}ms — continuing`);
            finish();
        }, timeoutMs);
    });
}

/**
 * Triggers YouTube SPA navigation to the given URL by clicking a matching anchor link.
 *
 * @param targetUrl - The absolute YouTube URL to navigate to.
 * @returns True if a matching anchor was found and clicked.
 */
function spaNavigate(targetUrl: string): boolean {
    let target: URL;
    try {
        target = new URL(targetUrl, "https://www.youtube.com");
    } catch {
        return false;
    }
    const links = Array.from(
        document.querySelectorAll<HTMLAnchorElement>("#guide a, ytd-guide-renderer a, #contentContainer a, a"),
    );
    const match = links.find((a) => {
        try {
            const href = new URL(a.href, "https://www.youtube.com");
            return href.pathname === target.pathname && href.search === target.search;
        } catch {
            return false;
        }
    });
    if (!match) {
        console.warn(`[capture] no anchor link found for ${targetUrl}`);
        return false;
    }
    console.info(`[capture] clicking SPA link → ${targetUrl}`);
    match.click();
    return true;
}

/**
 * Compares two YouTube URLs for "same page" (pathname + search match).
 *
 * @param a - First URL.
 * @param b - Second URL.
 * @returns True if both URLs point to the same YouTube SPA page.
 */
function samePage(a: string, b: string): boolean {
    try {
        const ua = new URL(a, "https://www.youtube.com");
        const ub = new URL(b, "https://www.youtube.com");
        return ua.pathname === ub.pathname && ua.search === ub.search;
    } catch {
        return a === b;
    }
}

/**
 * Checks whether the current page matches the scene's nav target.
 *
 * Search scenes may add extra query params (`sp`, `persist_gl`, …), so they are matched on
 * pathname + `search_query` instead of an exact search string.
 *
 * @param navUrl  - Expected URL.
 * @param actions - Scene/variant actions (detects the search case).
 * @returns True when the current page satisfies the nav target.
 */
function navigationMatches(navUrl: string, actions: CaptureAction[]): boolean {
    try {
        const target = new URL(navUrl, "https://www.youtube.com");
        const current = new URL(location.href, "https://www.youtube.com");
        if (current.pathname !== target.pathname) return false;
        if (actions.some((action) => action.type === "search")) {
            const query = target.searchParams.get("search_query");
            return query === null || current.searchParams.get("search_query") === query;
        }
        return current.search === target.search;
    } catch {
        return false;
    }
}

/**
 * Submits a search query through YouTube's own search box (SPA, no reload).
 *
 * ! The 2026 masthead uses `<yt-searchbox>` with `input.ytSearchboxComponentInput`; the old
 *   `input#search` / `ytd-searchbox` selectors no longer match. Keep both for older layouts.
 *
 * @param query - The search string.
 */
async function spaSearch(query: string): Promise<void> {
    const input = document.querySelector<HTMLInputElement>(
        "input.ytSearchboxComponentInput, input[name='search_query'], ytd-searchbox input#search, input#search",
    );
    if (!input) throw new Error("search input not found");
    input.focus();
    // * Native setter + input event: the component reads the value through its own listener.
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, query);
    input.dispatchEvent(new Event("input", { bubbles: true }));

    // * Enter first: both the old and new search box intercept it for SPA navigation. The button
    //   is only the fallback (a native form submit there would reload and kill the batch).
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true }));
    await waitForNavigateFinish(NAV_TIMEOUT_MS);
    if (currentSearchQuery() !== query) {
        document
            .querySelector<HTMLElement>(
                "button.ytSearchboxComponentSearchButton, button#search-icon-legacy, ytd-searchbox button",
            )
            ?.click();
        await waitForNavigateFinish(NAV_TIMEOUT_MS);
    }
}

/** Returns the current `search_query` URL parameter (empty string when absent). */
function currentSearchQuery(): string {
    return new URL(location.href, "https://www.youtube.com").searchParams.get("search_query") ?? "";
}

/**
 * Executes one declarative setup action.
 *
 * @param action - The catalog action.
 */
async function runAction(action: CaptureAction): Promise<void> {
    switch (action.type) {
        case "wait":
            await new Promise((resolve) => setTimeout(resolve, action.ms));
            return;
        case "scroll": {
            const amount = action.amount ?? Math.round(window.innerHeight * 0.9);
            for (let i = 0; i < action.times; i += 1) {
                window.scrollBy({ top: amount, behavior: "instant" as ScrollBehavior });
                await new Promise((resolve) => setTimeout(resolve, 300));
            }
            return;
        }
        case "click": {
            if (action.ifSelectorMissing && document.querySelector(action.ifSelectorMissing)) {
                console.info(`[capture] click skipped (${action.ifSelectorMissing} already present)`);
                return;
            }
            if (action.ifSelectorPresent && !document.querySelector(action.ifSelectorPresent)) {
                console.info(`[capture] click skipped (${action.ifSelectorPresent} absent)`);
                return;
            }
            const el = document.querySelector<HTMLElement>(action.selector);
            if (!el) {
                if (action.optional) {
                    console.info(`[capture] optional click skipped (missing): ${action.selector}`);
                    return;
                }
                throw new Error(`click target not found: ${action.selector}`);
            }
            el.click();
            await new Promise((resolve) => setTimeout(resolve, action.waitAfterMs ?? 300));
            return;
        }
        case "search":
            await spaSearch(action.query);
            return;
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Capture
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Captures the configured targets from the current DOM.
 *
 * * `stylesOnly` targets contribute computed styles but no `outerHTML` — a parent target
 *   already carries their subtree, so the fixture stays one copy of the DOM.
 *
 * @param targets - Target definitions for the scene/variant.
 * @returns Captured DOM, computed styles and probe counts; null when no root matched.
 */
function captureTargets(targets: CaptureTarget[]): {
    dom: string;
    styles: string;
    probeCounts: Record<string, { count: number; shadowBoundary: boolean }>;
} | null {
    const domParts: string[] = [];
    const styleParts: string[] = [];
    const probeSpecs: { probes: string[]; roots: HTMLElement[]; shadowTags: Set<string> }[] = [];

    for (const target of targets) {
        const all = Array.from(document.querySelectorAll<HTMLElement>(target.root));
        if (all.length === 0) continue;
        const roots = target.limit && target.limit > 0 ? all.slice(0, target.limit) : all;
        const shadowTags = detectShadowBoundaries(roots[0]);
        for (const el of roots) {
            if (!target.stylesOnly) domParts.push(el.outerHTML);
            const styles = extractComputedStyles(el);
            // * Prefix styles-only blocks: `#primary` and `#secondary` are both `div`, so the
            //   per-declaration tags alone cannot tell them apart in the fixture.
            styleParts.push(target.stylesOnly ? `/* ${target.root} */\n${styles}` : styles);
        }
        probeSpecs.push({ probes: target.probes ?? [], roots, shadowTags });
    }

    if (domParts.length === 0 && styleParts.length === 0) return null;
    const dom = domParts.join("\n");

    // * Count probes on the captured roots directly — NOT via `innerHTML` (YouTube enforces
    //   Trusted Types: assigning a string to innerHTML throws "Sink type mismatch ... CSP").
    //   Summing per root matches the serialized fixture, including nested roots captured twice
    //   (#guide and its descendant ytd-guide-renderer), which is what the fixture tests load.
    const probeCounts: Record<string, { count: number; shadowBoundary: boolean }> = {};
    for (const { probes, roots, shadowTags } of probeSpecs) {
        for (const probe of probes) {
            const count = roots.reduce((sum, root) => sum + root.querySelectorAll(probe).length, 0);
            const shadowBoundary = Array.from(shadowTags).some((tag) => probe.includes(tag));
            probeCounts[probe] = { count, shadowBoundary };
        }
    }

    return { dom, styles: styleParts.join("\n"), probeCounts };
}

/**
 * Runs one selection: navigation, guards, actions, readiness, capture, transport.
 *
 * @param scene     - The scene definition.
 * @param entry     - The resolved selection.
 * @param env       - Server coordinates (null = manual download mode).
 * @param overlay   - Progress overlay handle.
 * @param skipNavigation - True for the "capture current page" menu path (user already navigated).
 * @returns The scene outcome.
 */
async function captureSelection(
    scene: Scene,
    entry: CaptureSelection,
    env: CaptureEnv | null,
    overlay: CaptureOverlay,
    skipNavigation = false,
): Promise<CaptureRunResult> {
    const variantId = entry.variantId;
    const variant = variantId === null ? undefined : (scene.variants ?? []).find((v) => v.id === variantId);
    const requires = [...(scene.requires ?? []), ...(variant?.requires ?? [])];
    const actions = [...(scene.actions ?? []), ...(variant?.actions ?? [])];
    const waitForSpec = variant?.waitFor ?? scene.waitFor;
    const settleMs = variant?.settleMs ?? scene.settleMs ?? 300;
    const targets = resolveTargets(scene, variantId);

    const blocked = (reason: string): CaptureRunResult => {
        overlay.update(entry.key, "blocked", null, reason);
        return { key: entry.key, status: "blocked", filename: null, bytes: 0, reason };
    };
    const failed = (reason: string): CaptureRunResult => {
        overlay.update(entry.key, "fail", null, reason);
        return { key: entry.key, status: "fail", filename: null, bytes: 0, reason };
    };

    overlay.update(entry.key, "navigating");
    if (!skipNavigation && scene.nav && !samePage(location.href, scene.nav.url)) {
        const clicked = spaNavigate(scene.nav.url);
        if (clicked) {
            await waitForNavigateFinish(NAV_TIMEOUT_MS);
        } else if (!actions.some((action) => action.type === "search")) {
            // * No anchor and no action that navigates: capturing the current page would produce a
            //   wrong fixture under the right name — exactly the failure guards exist to prevent.
            return blocked(`Navigation failed (no SPA link for ${scene.nav.url})`);
        }
    }
    if (scene.nav && actions.every((a) => a.type !== "search") && !navigationMatches(scene.nav.url, actions)) {
        return blocked(`URL mismatch: ${location.pathname}${location.search} ≠ ${scene.nav.url}`);
    }
    // * Guards before actions: a logged-out page should not run login-dependent setup steps.
    //   Poll briefly — masthead chrome (avatar) renders after the nav event.
    const unmet = await waitForRequires(document, requires);
    if (unmet.length > 0) return blocked(unmet.join("; "));

    for (const action of actions) {
        try {
            await runAction(action);
        } catch (error) {
            return failed(error instanceof Error ? error.message : String(error));
        }
    }

    if (scene.nav && !navigationMatches(scene.nav.url, actions)) {
        return blocked(`Navigation failed: ${location.pathname}${location.search} ≠ ${scene.nav.url}`);
    }

    overlay.update(entry.key, "capturing");
    if (waitForSpec) {
        const ready = await waitFor(document, waitForSpec);
        if (!ready) return failed(`Readiness-Timeout (${waitForSpec.selector})`);
    }
    const firstRoot = targets.length > 0 ? document.querySelector(targets[0].root) : null;
    const settled = await settle(firstRoot ? [firstRoot] : [], settleMs);
    if (!settled) {
        console.warn(`[capture] settle timeout for "${entry.key}" — capturing anyway`);
    }

    const captured = captureTargets(targets);
    if (!captured) return failed("no target roots found");

    const markers = findTweakMarkers(captured.dom);
    if (markers.length > 0) {
        return failed(`Fixture contains tweaks markers (${markers.join(", ")}) — page was not clean`);
    }

    const missing = missingRequiredProbes(targets, captured.probeCounts);
    if (missing.length > 0) return failed(`missing required probes: ${missing.join(", ")}`);

    const meta: FixtureMeta = {
        captured: new Date().toISOString().slice(0, 10),
        // * Never embed the launcher hash: it carries the per-run ingest token.
        url: `${location.origin}${location.pathname}${location.search}`,
        locale: document.documentElement.lang || "unknown",
        type: entry.key,
        probeCounts: captured.probeCounts,
    };

    if (env) {
        const blob = buildFixtureBlob(meta, captured.dom, captured.styles, "ingest");
        try {
            const response = await ingestRequest<{ filename?: unknown; bytes?: unknown }>(env, "POST", "/ingest", {
                clientId: CLIENT_ID,
                artifactSha: __BUILD_SHA__,
                sceneId: entry.sceneId,
                variantId,
                html: blob,
            });
            const filename = typeof response.filename === "string" ? response.filename : `${entry.key}.fixture.html`;
            const bytes = typeof response.bytes === "number" ? response.bytes : blob.length;
            overlay.update(entry.key, "ok", filename, null);
            return { key: entry.key, status: "ok", filename, bytes, reason: null };
        } catch (error) {
            const reason = error instanceof Error ? error.message : String(error);
            // * A conflicting tab must not trigger the download fallback for every scene — that
            //   would drop a full duplicate set into the download folder. Abort instead.
            if (/^HTTP 409/.test(reason)) {
                return blocked("Conflict: another capture tab owns this run");
            }
            console.warn(`[capture] ingest failed for "${entry.key}" — download fallback`, error);
            const blob = buildFixtureBlob(meta, captured.dom, captured.styles, "download");
            const filename = `${entry.key}.fixture.html`;
            downloadFixture(filename, blob);
            overlay.update(entry.key, "ok", filename, `download-fallback: ${reason}`);
            return {
                key: entry.key,
                status: "ok",
                filename,
                bytes: blob.length,
                reason: `download-fallback: ${reason}`,
            };
        }
    }

    const blob = buildFixtureBlob(meta, captured.dom, captured.styles, "download");
    const filename = `${entry.key}.fixture.html`;
    downloadFixture(filename, blob);
    overlay.update(entry.key, "ok", filename, null);
    return { key: entry.key, status: "ok", filename, bytes: blob.length, reason: null };
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: CaptureOverlay — Svelte-backed progress UI for the batch
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Manages the CaptureProgress overlay lifecycle + live status updates.
 *
 * Mount/unmount pattern mirrors main.ts openSettings/closeSettings. Body is not wiped by SPA
 * navigation, so the overlay survives the batch's route changes.
 */
class CaptureOverlay {
    private app: ReturnType<typeof mount> | null = null;
    private target: HTMLDivElement | null = null;

    /**
     * Mounts the progress component.
     *
     * @param items     - Overlay rows (one per selection).
     * @param transport - Active transport, controls the closing instructions.
     */
    mount(items: { id: string; label: string }[], transport: "ingest" | "download"): void {
        if (this.app) return;
        this.target = document.createElement("div");
        document.body.append(this.target);
        this.app = mount(CaptureProgress as unknown as Component, {
            target: this.target,
            props: {
                items,
                transport,
                onClose: () => this.close(),
            },
        });
    }

    /**
     * Updates a selection's status.
     *
     * @param id       - Selection key.
     * @param state    - New state.
     * @param filename - Written/downloaded filename (ok state), else null.
     * @param reason   - Blocked/failed reason or fallback note.
     */
    update(id: string, state: OverlayState, filename: string | null = null, reason: string | null = null): void {
        const api = this.app as unknown as {
            update: (id: string, state: string, filename: string | null, reason: string | null) => void;
        } | null;
        api?.update(id, state, filename, reason);
    }

    /** Marks every row as failed (catalog/selection could not be loaded). */
    failAll(reason: string): void {
        const api = this.app as unknown as { failAll: (reason: string) => void } | null;
        api?.failAll(reason);
    }

    /** Marks the batch as done — shows instructions + close button. */
    done(): void {
        const api = this.app as unknown as { done: () => void } | null;
        api?.done();
    }

    /** Unmounts the overlay + removes the target node. */
    close(): void {
        if (!this.app || !this.target) return;
        try {
            unmount(this.app);
        } catch (e) {
            console.error("[capture-overlay] unmount failed", e);
        }
        this.target.remove();
        this.app = null;
        this.target = null;
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Batch
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Captures the selected scenes sequentially via YouTube SPA navigation.
 *
 * @param env - Ingest-server coordinates; null = manual TM-menu run (downloads files).
 * @returns One result per selection.
 */
export async function captureAllSequential(env: CaptureEnv | null = null): Promise<CaptureRunResult[]> {
    if (running) {
        console.warn("[capture] a batch is already running — ignoring");
        return [];
    }
    if (env === null) {
        const dirty = dirtyPageReason();
        if (dirty !== null) {
            window.alert(dirty);
            return [];
        }
    }
    running = true;
    const overlay = new CaptureOverlay();
    try {
        let catalog: SceneCatalog;
        let selection: CaptureSelection[];
        let activeEnv = env;
        try {
            const loaded = await loadCatalog(env);
            catalog = loaded.catalog;
            if (loaded.source === "embedded" && env) {
                // * Server unreachable: fall back to the manual download path (all base presets).
                //   Downloads never overwrite fixtures, so this is safe even without a selection.
                console.warn("[capture] ingest server unreachable — manual download mode");
                activeEnv = null;
            }
            selection = await loadSelection(activeEnv, catalog);
        } catch (error) {
            // * Config errors (server reachable but selection/catalog invalid) must not silently
            //   fall back to "all presets" — the launcher selected specific scenes.
            console.error("[capture] could not load catalog/selection", error);
            overlay.mount([], "download");
            overlay.failAll(error instanceof Error ? error.message : String(error));
            overlay.done();
            return [];
        }

        const items = selection.map((entry) => {
            const scene = findScene(catalog, entry.sceneId);
            return { id: entry.key, label: scene ? selectionLabel(scene, entry.variantId) : entry.key };
        });
        const transport: "ingest" | "download" = activeEnv ? "ingest" : "download";
        overlay.mount(items, transport);
        console.info(`[capture] starting — ${selection.length} scene(s), transport=${transport}`);

        const results: CaptureRunResult[] = [];
        for (let index = 0; index < selection.length; index += 1) {
            const entry = selection[index];
            const scene = findScene(catalog, entry.sceneId);
            if (!scene) continue;
            console.info(`[capture] "${entry.key}" (${scene.label})`);
            let result: CaptureRunResult;
            try {
                result = await captureSelection(scene, entry, activeEnv, overlay);
            } catch (error) {
                const reason = error instanceof Error ? error.message : String(error);
                console.error(`[capture] "${entry.key}" failed:`, error);
                overlay.update(entry.key, "fail", null, reason);
                result = { key: entry.key, status: "fail", filename: null, bytes: 0, reason };
            }
            results.push(result);
            if (result.reason?.startsWith("Conflict:")) {
                console.warn(`[capture] aborting the run — ${result.reason}`);
                for (const rest of selection.slice(index + 1)) {
                    overlay.update(rest.key, "blocked", null, result.reason);
                    results.push({ key: rest.key, status: "skipped", filename: null, bytes: 0, reason: result.reason });
                }
                break;
            }
        }

        if (activeEnv) {
            try {
                await ingestRequest(activeEnv, "POST", "/done", {
                    clientId: CLIENT_ID,
                    artifactSha: __BUILD_SHA__,
                    results,
                });
            } catch (error) {
                console.error("[capture] could not post the run summary", error);
            }
        }

        const ok = results.filter((result) => result.status === "ok").length;
        console.info(`[capture] done — ${ok}/${selection.length} succeeded`, results);
        overlay.done();
        return results;
    } finally {
        running = false;
    }
}

/**
 * Manual single-scene capture on the current tab (TM menu).
 *
 * ! Escape hatch for scenes the batch cannot navigate to (no matching SPA anchor, e.g. a channel
 *   page) and for state variants: navigate the tab yourself, then pick the scene. Guards and the
 *   URL assertion still run, so a wrong page is blocked instead of written.
 */
export function captureSceneOnCurrentPage(): void {
    if (running) {
        console.warn("[capture] a batch is already running — ignoring");
        return;
    }
    const dirty = dirtyPageReason();
    if (dirty !== null) {
        window.alert(dirty);
        return;
    }
    let catalog: SceneCatalog;
    try {
        catalog = parseCatalog(scenesJson, "embedded catalog");
    } catch (error) {
        window.alert(`Invalid fixture catalog: ${error instanceof Error ? error.message : String(error)}`);
        return;
    }

    const keys = catalog.scenes
        .filter(isCaptureable)
        .flatMap((scene) => [scene.id, ...(scene.variants ?? []).map((variant) => `${scene.id}--${variant.id}`)]);
    const input = window.prompt(`Capture fixture scene in the current tab:\n${keys.join(", ")}`, "");
    if (input === null || input.trim() === "") return;

    const raw = input.trim();
    const [sceneId, variantId] = raw.includes("--")
        ? (raw.split("--") as [string, string])
        : raw.includes(":")
          ? (raw.split(":") as [string, string])
          : [raw, null];
    const scene = findScene(catalog, sceneId);
    if (!scene || !isCaptureable(scene)) {
        window.alert(`Unknown scene: ${raw}`);
        return;
    }
    if (variantId !== null && !(scene.variants ?? []).some((variant) => variant.id === variantId)) {
        window.alert(`Unknown variant "${variantId}" for "${sceneId}"`);
        return;
    }

    const entry: CaptureSelection = { sceneId, variantId, key: fixtureStem(sceneId, variantId) };
    running = true;
    const overlay = new CaptureOverlay();
    overlay.mount([{ id: entry.key, label: selectionLabel(scene, variantId) }], "download");
    void captureSelection(scene, entry, null, overlay, true)
        .catch((error) => {
            const reason = error instanceof Error ? error.message : String(error);
            console.error("[capture] manual scene capture failed", error);
            overlay.update(entry.key, "fail", null, reason);
        })
        .finally(() => {
            running = false;
            overlay.done();
        });
}

/**
 * Auto-start hook for the launcher-opened page.
 *
 * ! Reads the hash synchronously at document-start (YouTube's SPA may rewrite it later), then
 *   defers the batch until the document has loaded and `document.body` exists.
 *
 * @returns True when a launcher hash was found and a batch was scheduled.
 */
export function startCaptureFromHash(): boolean {
    const env = readCaptureEnv();
    if (!env) return false;
    const start = (): void => {
        void captureAllSequential(env).catch((error) => {
            console.error("[capture] auto-start failed", error);
        });
    };
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return true;
}
