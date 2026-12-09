# ADR 0065: Dirty-scope routing and reconcile-only features for the new core

- Status: accepted (2026-11-18)
- Deciders: human + agent session
- Applies to: `src/lib/core/next/*`, `src/lib/core/observer.ts`,
  `src/lib/core/features/guide.ts`, `src/lib/core/system-toggle.ts`
- **Related:** [ADR 0002](0002-document-delegation-over-element-listeners.md),
  [ADR 0005](0005-isdebugenabled-guard-over-unguarded-log-args.md),
  `docs/architecture/guide-sidebar.md` (guide surface/presentation model)

## Context

The legacy core dispatches every registered feature on every observer pass (200 ms throttle,
`#content` subtree). Each feature then does its own document-wide queries, including work that
is provably irrelevant to the mutation that triggered the pass. The guide was the worst case:
`collectEntries()` parsed ~29 URLs before its own no-op guard ran, and its mutations were stored
as element references plus a settings hash and an `isConnected` heuristic.

The feature contract (`css` + `run` + `restore` + `liveApplyKeys`) also made correctness depend on
ordering: `restore()` had to run before `run()`, and module-level variables carried state that
was not part of the settings snapshot. That is the root cause of "the setting only applies after
a reload".

## Decision

1. **Dirty-scope routing.** One `MutationObserver` on `document.documentElement`
   (`childList` + `subtree`, plus a filtered attribute watch for
   `guide-persistent-and-visible`, `opened`, `persistent` — the guide state lives in YT
   attributes, not only in the tree). Each record is mapped to the nearest registered scope root
   (`#content`, `ytd-masthead`,
   `tp-yt-app-drawer#guide`/`ytd-guide-renderer`/`ytd-mini-guide-renderer`). Records from
   `ytd-app` or `documentElement` mark every scope. The dirty set is coalesced (one dispatch per
   scope, minimum 150 ms) and only features declaring that scope are invoked.
2. **Reconcile-only contract.** A feature declares `scopes`, a cheap `active(ctx)` predicate, a
   pure `css(ctx)` emitter and an idempotent `apply(scope, ctx)`. There is no `run`/`restore`
   pair and no feature-owned state. "Off" is `active()` returning false; the engine calls
   `dispose()` once for the previous state. `dispose()` is reserved for irreversible effects
   (simulated clicks, DOM moves).
3. **CSS is settings-driven.** The next core owns `#yt-tweaks-next-css` and regenerates it only
   when the settings object, page, locale or active set changes — never per observer pass.
4. **Strangler migration.** Both cores run side by side. The legacy core keeps
   `#yt-tweaks-css` and its features; the next core starts with the guide domain. Live-apply,
   page changes and the kill-switch bridge into both (`applyNow`, `resetNextCore`). Features are
   migrated in batches; the legacy core is deleted when the last one has moved.

## Consequences

**Positive:**

- A feed scroll never wakes the guide; a guide re-render never wakes grid features.
- Feature correctness no longer depends on restore/run ordering or module state.
- One place (the resolver) decides what the guide does; one place (the emitter) decides the CSS.
- The route is testable in jsdom without a browser (scope dispatch, disposal, page gate).

**Negative:**

- Two cores and two stylesheets exist during the migration; the bridge must stay in sync.
- `documentElement` observation is noisier than a narrower target. The scope mapping and the
  150 ms coalescing keep the cost bounded, but a future optimization may register narrower
  targets per scope.
- The contract change requires every feature to be touched; the migration is incremental and
  the legacy adapter (`registerFeature`) remains until the last batch.
- `dispose()` is easy to misuse. The review rule is: if a feature can express "off" through
  `apply`, it must not implement `dispose`.

## References

- Implementation: `src/lib/core/next/types.ts`, `src/lib/core/next/core.ts`,
  `src/lib/core/observer.ts`, `src/lib/core/system-toggle.ts`
- Architecture: [feature-registry.md](../architecture/feature-registry.md),
  [system-overview.md](../architecture/system-overview.md),
  [guide-sidebar.md](../architecture/guide-sidebar.md)
- Tests: `src/lib/core/__tests__/next-core.test.ts`
