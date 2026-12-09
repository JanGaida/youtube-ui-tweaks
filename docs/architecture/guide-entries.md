# Architecture: Guide Entries (superseded)

> This document is historical. The `guide-entries` feature no longer exists: entry hiding,
> group hiding, ordering and the "Mehr anzeigen" expander are now part of the single `guide`
> feature. See [guide-sidebar.md](guide-sidebar.md).

What changed:

```mermaid
flowchart LR
  Old["guide-entries feature<br/>(markers + hash + liveness)"] --> New["guide feature"]
  New --> Hide["guide/entries/selectors.ts<br/>(CSS-first hiding)"]
  New --> Order["guide/dom/reorder.ts<br/>(signature-checked moves)"]
  New --> Exp["guide/dom/reconcile.ts<br/>(structural expanders)"]
```

- Hiding is CSS-first (`src/lib/core/guide/entries/selectors.ts`) instead of element markers +
  a settings hash + an `isConnected` liveness heuristic.
- Key detection lives in `src/lib/core/guide/entries/keys.ts` (unchanged strategies: hostname,
  path, title, parent section).
- Ordering is signature-checked in `src/lib/core/guide/dom/reorder.ts`; the original order is
  restored on dispose.
- Expanders are selected structurally (`#expander-item` / `#collapser-item`) and clicked once
  per renderer, never by localized title.

## References

- Current doc: [guide-sidebar.md](guide-sidebar.md)
- Current implementation: `src/lib/core/guide/entries/keys.ts`,
  `src/lib/core/guide/entries/selectors.ts`, `src/lib/core/guide/dom/reorder.ts`,
  `src/lib/core/guide/dom/reconcile.ts`
- Tests: `src/lib/core/__tests__/guide-css.test.ts`,
  `src/lib/core/__tests__/guide-dom.test.ts`

Verified: 2026-12-07 — dead exports removed from `src/lib/core/guide/entries/keys.ts`
(`collectEntries`, `DetectedEntry`) and `src/lib/core/guide/entries/selectors.ts`
(`groupSignatureSelector`); the shared selector literals (`GUIDE_BUTTON_SELECTOR`,
expander/collapser) now live in the keys module. Still valid as of
2026-11-18 — historical note; the described feature is replaced by `guide`; 2026-11-18 — ADR consolidation (links repointed, rules moved to design-contracts.md)
