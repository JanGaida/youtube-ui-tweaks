/**
 * Fixture-capture scene catalog types (dev-only, `__DEV_CAPTURE__`).
 *
 * ! The catalog is a committed JSON file (`scenes.json`) so the same data feeds the in-page
 *   capture engine, the local ingest server and the Node scripts. Keep these types in sync with
 *   the validator in `catalog.js` — the validator is the runtime gate, these types are the
 *   compile-time mirror (ADR 0057).
 */

/** Where a fixture came from — captured from live YouTube or hand-built. */
export type FixtureOrigin = "captured" | "synthetic";

/** Whether the batch can recapture this entry. */
export type CaptureMode = "preset" | "none";

/** A pre-capture assertion against the live page (observable state only). */
export interface CaptureRequirement {
    /** CSS selector to count. */
    selector: string;
    /** Minimum match count (default 1). */
    minCount?: number;
    /** Maximum match count (default unbounded). */
    maxCount?: number;
    /** Human-readable description shown when the guard blocks the scene. */
    label: string;
}

/** A small, deliberately bounded setup action executed before the readiness wait. */
export type CaptureAction =
    | { type: "scroll"; times: number; amount?: number }
    | {
          type: "click";
          selector: string;
          optional?: boolean;
          waitAfterMs?: number;
          /** Only click when this selector matches nothing (e.g. open a collapsed drawer). */
          ifSelectorMissing?: string;
          /** Only click when this selector matches (e.g. close an open drawer). */
          ifSelectorPresent?: string;
      }
    | { type: "wait"; ms: number }
    | { type: "search"; query: string };

/** One selector target within a scene — the root(s) to capture and the selectors to probe. */
export interface CaptureTarget {
    /** CSS selector for the root element(s) captured as outerHTML. */
    root: string;
    /** Maximum number of roots to capture; `0`/absent = all roots. */
    limit?: number;
    /**
     * Record only the computed styles, not the `outerHTML`.
     *
     * * Keeps a layout fixture small: a parent target already carries the subtree, so child
     *   targets only add their measurements. Style blocks are prefixed with the target root so
     *   same-tag siblings (`#primary` / `#secondary`) stay identifiable.
     */
    stylesOnly?: boolean;
    /** Selectors whose match count is recorded in the fixture meta (informational). */
    probes?: string[];
    /** Probes that must match (> 0, light DOM) or the ingest is rejected. */
    requiredProbes?: string[];
}

/** Declarative readiness condition — the replacement for the old fixed navigation delay. */
export interface WaitSpec {
    /** Selector that must match. */
    selector: string;
    /** Minimum match count (default 1). */
    minCount?: number;
    /** Overall timeout for the readiness wait (default 15000). */
    timeoutMs?: number;
}

/** A state variant of the same scene (auth, membership, locale, layout experiment). */
export interface SceneVariant {
    /** Variant id; fixture stem becomes `<scene>--<variant>`. */
    id: string;
    /** Human-readable label for the overlay. */
    label: string;
    /** Guards that must hold before this variant is captured. */
    requires?: CaptureRequirement[];
    /** Variant-specific actions (appended to the scene actions). */
    actions?: CaptureAction[];
    /** Variant-specific readiness override. */
    waitFor?: WaitSpec;
    /** Variant-specific settle override. */
    settleMs?: number;
    /** Variant-specific target override. */
    targets?: CaptureTarget[];
}

/** One capture scene — a page (or page state) plus what to capture there. */
export interface Scene {
    /** Stable id; also the fixture stem for the base variant. */
    id: string;
    /** Human-readable label for the overlay. */
    label: string;
    /** Provenance marker — `synthetic` entries never produce staleness warnings. */
    origin: FixtureOrigin;
    /** `preset` = recapturable by the batch; `none` = manifest-only (documentation/checks). */
    capture: CaptureMode;
    /** Optional note for `capture: "none"` entries (why it is not recapturable). */
    note?: string;
    /**
     * Manual-only scene: needs state the batch cannot reach (no SPA anchor, membership content).
     * Excluded from an implicit "all" selection; capture it via the TM menu
     * "Capture Scene (current page)…", or select it explicitly.
     */
    manual?: boolean;
    /** Target page. Absent = capture the current page. */
    nav?: { url: string };
    /** Guards that must hold before capture (login, page state, …). */
    requires?: CaptureRequirement[];
    /** Setup actions executed after navigation. */
    actions?: CaptureAction[];
    /** Readiness condition. */
    waitFor?: WaitSpec;
    /** Extra quiet window after `waitFor` (no DOM mutations inside the first target root). */
    settleMs?: number;
    /** What to capture. Required for `capture: "preset"`. */
    targets?: CaptureTarget[];
    /** Opt-in state variants — never captured without an explicit selection. */
    variants?: SceneVariant[];
}

/** The committed catalog document. */
export interface SceneCatalog {
    version: 1;
    scenes: Scene[];
}

/** A resolved capture job: scene + optional variant. */
export interface CaptureSelection {
    sceneId: string;
    variantId: string | null;
    /** Fixture stem (`scene` or `scene--variant`). */
    key: string;
}
