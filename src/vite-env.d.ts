/// <reference types="svelte" />
/// <reference types="vite/client" />

/**
 * Compile-time build flag: true in `build:dev`, false in `build` (prod).
 *
 * Replaced by Vite `define` with a boolean literal, so code guarded by `if (__DEV_CAPTURE__)`
 * is dead-code-eliminated in production builds. Used to gate the fixture-capture tooling.
 */
declare const __DEV_CAPTURE__: boolean;

/**
 * Compile-time embedded CHANGELOG.md content (ADR 0010).
 *
 * Newline-normalized + BASE64-ENCODED by Vite `define` in vite.config.ts (one compact,
 * non-readable literal in the bundle); `decodeChangelog()` (about-changelog.ts) turns it
 * back into markdown at runtime. The release PR keeps header version and changelog in the
 * same merge, so they cannot drift.
 */
declare const __CHANGELOG_B64__: string;

/**
 * Compile-time build provenance (design-contracts.md).
 *
 * - `__BUILD_SHA__`: 12-char short commit hash (or `"unknown"` outside a git checkout).
 * - `__BUILD_DATE__`: commit date in ISO-8601 (`git show -s --format=%cI`), e.g.
 *   `2026-11-14T00:41:23+01:00`.
 *
 * Baked in by `vite.config.ts` so the About surface reports exactly which commit produced
 * the installed build.
 */
declare const __BUILD_SHA__: string;
declare const __BUILD_DATE__: string;

// * GM_* ambient declarations — vite-plugin-monkey/client types aren't
//   resolvable via triple-slash (package has no `./client` exports map).
//   Declare only the subset we use.
declare const GM_getValue: {
    <T>(key: string, defaultValue: T): T;
    (key: string, defaultValue?: string): string;
};
declare const GM_setValue: {
    (key: string, value: string): void;
};
declare const GM_registerMenuCommand: {
    (name: string, fn: () => void, accessKey?: string): void;
};
// * Cross-tab settings sync (multi-tab adoption). Optional at runtime — autosave guards with
//   `typeof GM_addValueChangeListener === "function"` and continues without it.
declare const GM_addValueChangeListener: (
    key: string,
    listener: (name: string, oldValue: unknown, newValue: unknown, remote: boolean) => void,
) => number;
// * Fixture capture (dev-only, `__DEV_CAPTURE__`). GM_xmlhttpRequest bypasses YouTube's
//   connect-src CSP because the request runs in the extension context — the reason the ingest
//   transport is a GM request instead of page fetch. Only the subset the capture engine uses;
//   the @grant/@connect header entries are DEV-only (vite.config.ts, ADR 0057).
declare const GM_xmlhttpRequest: (details: {
    method: "GET" | "POST";
    url: string;
    data?: string;
    headers?: Record<string, string>;
    timeout?: number;
    onload?: (response: { status: number; responseText: string }) => void;
    onerror?: (response: { error?: string }) => void;
    ontimeout?: () => void;
}) => { abort: () => void };
// * GM_info needs no explicit @grant (Tampermonkey provides it unconditionally).
//   The subset actually consumed — AboutTab reads the userscript version.
// warn: top-level `version` is OPTIONAL per the Tampermonkey docs and was observed to
//   return the script-handler (extension) version on some TM builds — the authoritative
//   script-version field is the REQUIRED `script.version` (header @version). See ADR 0010.
declare const GM_info: {
    version?: string;
    scriptHandler?: string;
    script?: {
        version: string;
        name?: string;
        header?: string | null;
        fileURL?: string | null;
        updateURL?: string | null;
        downloadURL?: string | null;
    };
};
