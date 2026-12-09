import type { PageCtx, PageType } from "../page";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: next foundation — feature contract (reconcile-only)
// ─────────────────────────────────────────────────────────────────────────────
// * A feature declares which DOM scopes it owns and provides a pure `css` emitter plus an
//   idempotent `apply`. There is no module-level feature state and no `run`/`restore` pair:
//   "off" is expressed by `active()` returning false, and the previous state is undone by the
//   engine calling `dispose()` once.
//
// ! `dispose` is reserved for effects that cannot be reconciled away (simulated clicks,
//   DOM moves). Everything else must be expressible as `apply(state)`.

/** DOM scopes the router can dispatch to. */
export type ScopeId = "content" | "masthead" | "guide";

/** A feature in the next core. */
export interface FeatureV2 {
    /** Unique feature id (also used by the docs gate and logs). */
    id: string;
    /** DOM scopes this feature reacts to. */
    scopes: ScopeId[];
    /** Optional page restriction (omit or `"*"` for every page). */
    pages?: PageType[] | "*";
    /** Cheap, settings-only predicate. Must not touch the DOM. */
    active(ctx: PageCtx): boolean;
    /** Pure CSS rules for the current settings (only called on settings/page change). */
    css?(ctx: PageCtx): string[];
    /** Idempotent DOM reconcile for one dirty scope. */
    apply?(scope: ScopeId, ctx: PageCtx): void;
    /** Undoes irreversible effects once (kill-switch, settings disable). */
    dispose?(): void;
}
