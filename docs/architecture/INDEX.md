# Architecture Documentation — Index

> Entry point for all architecture docs. Read order: `system-overview.md` →
> `feature-registry.md` → `design-contracts.md` → the component docs. Every agent session
> working on a component MUST read its doc first (see AGENTS.md) and keep it in sync during
> Phase 9 (Verify).
> Methodology + template + gate source live in skill `arch-docs` — this directory holds
> the project instances.

## Reading Order

| #   | Doc                                          | Answers                                                                      | Level (C4)                 |
| --- | -------------------------------------------- | ---------------------------------------------------------------------------- | -------------------------- |
| 1   | [system-overview.md](system-overview.md)     | What does the userscript consist of, how does it boot, who talks to whom?    | 1–2 (context, container)   |
| 2   | [feature-registry.md](feature-registry.md)   | How are tweaks structured, dispatched, and restored?                         | 2–3 (container, component) |
| 3   | [design-contracts.md](design-contracts.md)   | Which UI/design rules are normative across components?                       | cross-cutting              |
| 4   | [testing.md](testing.md)                     | How is the system verified at each layer?                                    | cross-cutting              |
| 5   | [system-toggles.md](system-toggles.md)       | How do the kill-switch and anonymize layer behave?                           | cross-cutting              |
| 6   | [autosave.md](autosave.md)                   | How are settings persisted, gated, closed and synced across tabs?            | 3 (component)              |
| 7   | [gui-navigation.md](gui-navigation.md)       | How is the settings panel structured and navigated?                          | 3 (component)              |
| 8   | [panel-theme.md](panel-theme.md)             | How do the panel tokens and the red accent roles work?                       | 3 (component)              |
| 9   | [field-model.md](field-model.md)             | How do catalog, dependencies and import validation stay in sync?             | 3 (component)              |
| 10  | [segmented-control.md](segmented-control.md) | How does the segmented selection control work (radios, scroll arrows, a11y)? | 3 (component)              |
| 11  | [stepper.md](stepper.md)                     | How does the numeric stepper work (material, focus ring, rem/px notation)?   | 3 (component)              |
| 12  | feature docs (below)                         | How does each feature work?                                                  | 3–4 (component, code)      |

## Feature Coverage

Every feature in `src/lib/core/features/index.ts` (registration order) must have a row.
`docs:check` fails when a registered feature is missing here or a doc link is broken.

| Feature id          | Doc                                          | Status                                        |
| ------------------- | -------------------------------------------- | --------------------------------------------- |
| `grid-styling`      | [grid-styling.md](grid-styling.md)           | documented                                    |
| `auto-sync-badge`   | [auto-sync-badge.md](auto-sync-badge.md)     | documented                                    |
| `hype-badge`        | [hype-badge.md](hype-badge.md)               | documented                                    |
| `dim-watched`       | [dim-watched.md](dim-watched.md)             | documented                                    |
| `preview-delay`     | [preview-delay.md](preview-delay.md)         | documented                                    |
| `text-shorten`      | [text-shorten.md](text-shorten.md)           | documented                                    |
| `streamed`          | [streamed.md](streamed.md)                   | documented                                    |
| `meta-split`        | [grid-styling.md](grid-styling.md)           | documented (shared doc with grid-styling)     |
| `meta-channel-link` | [meta-channel-link.md](meta-channel-link.md) | documented                                    |
| `hide-elements`     | [hide-elements.md](hide-elements.md)         | documented                                    |
| `ads-hide`          | [ads-hide.md](ads-hide.md)                   | documented                                    |
| `masthead-css`      | [masthead.md](masthead.md)                   | documented (shared doc with masthead-buttons) |
| `masthead-buttons`  | [masthead.md](masthead.md)                   | documented (shared doc with masthead-css)     |
| `guide`             | [guide-sidebar.md](guide-sidebar.md)         | documented                                    |
| `feed-chips`        | [feed-chips.md](feed-chips.md)               | documented                                    |
| `history-chips`     | [feed-chips.md](feed-chips.md)               | documented (shared doc with feed-chips)       |
| `watch-chips`       | [feed-chips.md](feed-chips.md)               | documented (shared doc with feed-chips)       |
| `channel-chips`     | [feed-chips.md](feed-chips.md)               | documented (shared doc with feed-chips)       |
| `startpage-grid`    | [startpage-grid.md](startpage-grid.md)       | documented                                    |
| `history-grid`      | [history-grid.md](history-grid.md)           | documented                                    |
| `watch-page`        | [watch-page.md](watch-page.md)               | documented                                    |
| `watch-secondary`   | [watch-secondary.md](watch-secondary.md)     | documented                                    |
| `scroll-toast`      | [scroll-toast.md](scroll-toast.md)           | documented                                    |

Helper modules that are NOT features (no registry entry, consumed by features):

| Module                                      | Consumed by                                                                                                 |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `features/chip-layout.ts`                   | `feed-chips`, `watch-chips`, `channel-chips` (color, size, stack, alignment), `history-chips` (color, size) |
| `features/chip-settings.ts`                 | `feed-chips`, `history-chips`, `watch-chips`, `channel-chips` (scope resolution + validation)               |
| `features/chip-colors.ts`                   | `feed-chips`, `history-chips`, `watch-chips`, `channel-chips`, `gui/model/chip-swatch.ts`                   |
| `features/guide-groups.ts`                  | `guide-entries`, `gui/model/catalog.ts`                                                                     |
| `features/unit-gap.ts`                      | `text-shorten` (pixel value/unit gap CSS)                                                                   |
| `core/duration-chip.ts`                     | `auto-sync-badge`, `hype-badge`, `streamed` (chip contract)                                                 |
| `core/hype-badge.ts`                        | `hype-badge` (glyph selector, DOM move, restore, CSS)                                                       |
| `core/meta-channel-link.ts`                 | `meta-channel-link` (row markers, anchor resolution, click delegation)                                      |
| `core/guide/*`                              | `guide` (resolve, CSS emitter, DOM reconcile, entry selectors)                                              |
| `core/layout-version.ts`                    | measured passes (`title-inset`, `meta-split`, clamp markers): token + gate                                  |
| `core/mastheadIcons.ts`, `core/masthead.ts` | `masthead-buttons`                                                                                          |
| `gui/model/catalog.ts` + `catalog-utils.ts` | shell, palette, dependencies, import validation                                                             |
| `gui/model/stepper-units.ts`                | stepper display-unit resolution and rem/px conversion                                                       |

## Architecture Decision Records

Cross-cutting decisions live in [docs/adr/](../adr/). Feature docs link them instead of
duplicating rationale.

| ADR                                                                    | Decision                                                             |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------- |
| [0001](../adr/0001-marker-attribute-over-inline-style.md)              | Marker attribute over inline style (re-render-safety)                |
| [0002](../adr/0002-document-delegation-over-element-listeners.md)      | Document-level delegated listeners over per-element listeners        |
| [0003](../adr/0003-fixture-based-testing.md)                           | Fixture-based testing (capture vs. E2E separation)                   |
| [0005](../adr/0005-isdebugenabled-guard-over-unguarded-log-args.md)    | `isDebugEnabled()` guards over unguarded hot-path log args           |
| [0006](../adr/0006-preset-enums-over-freeform-css-inputs.md)           | Preset enums over free-form CSS inputs (settings schema)             |
| [0007](../adr/0007-curated-opinionated-defaults.md)                    | Curated opinionated defaults + UI-text policy (amendment 2026-11-20) |
| [0008](../adr/0008-release-please-automation-contract.md)              | Release-please automation and changelog visibility                   |
| [0009](../adr/0009-squash-merge-and-pr-title-contract.md)              | Squash-only merges with Conventional-Commits PR titles               |
| [0010](../adr/0010-about-tab-changelog-embedded-at-build-time.md)      | About-tab changelog embedded at build time (no runtime fetch)        |
| [0011](../adr/0011-static-text-build-time-base64-encoding.md)          | Build-time Base64 for static text literals                           |
| [0012](../adr/0012-structured-logging-and-correlation.md)              | Structured logging, correlation IDs, ring buffer, privacy            |
| [0016](../adr/0016-debounced-autosave-with-session-snapshot.md)        | Debounced autosave, pause gate, session snapshot, read guard         |
| [0048](../adr/0048-disabledby-matches-semantics.md)                    | `disabledBy` blocks when the rule matches                            |
| [0057](../adr/0057-fixture-ingest-and-declarative-scene-catalog.md)    | Fixture capture: loopback ingest + declarative scene catalog         |
| [0065](../adr/0065-dirty-scope-routing-and-reconcile-only-features.md) | Dirty-scope routing + reconcile-only feature contract                |
| [0066](../adr/0066-coverage-badge-release-asset.md)                    | Coverage badge data as a release asset (Vitest json-summary)         |

Numbers are stable and gaps are intentional. Deleted ADRs are removed from the tree; their
durable rules live in [design-contracts.md](design-contracts.md) and the owning component
docs. A new ADR requires explicit human approval and an architecture contract — see
[docs/adr/README.md](../adr/README.md).

## Diagram Conventions (Legend)

Notation follows the C4 model review checklist (c4model.com/diagrams/checklist):

- **Title**: every doc section heading names what the diagram answers.
- **Node labels**: real file/component/DOM-selector names from `src/` — grep-verified before
  writing, never invented. YouTube DOM selectors (`ytd-*`, `#yt-tweaks-css`,
  `[data-yt-tweaks-hidden]`) are part of the architecture: the YouTube DOM is the unstable
  interface this userscript codes against.
- **Arrows**: labeled with the relationship intent (`setByPath`, `css: ...`, `run: ...`).
- **Content**: diagrams + prose only — no embedded code snippets.
- **Line styles**: solid = direct call/data flow; dotted (`-.->`) = production/consumption
  across a boundary (e.g. fixtures produced by capture, consumed by tests).
- **Subgraphs**: group by directory (`gui/`, `stores/`, `core/`) or by page scope.
- **Scope Boundaries**: every feature doc has a `Supported` / `Deliberately not supported`
  block — the anti-feature-creep contract for future sessions.
- **Line breaks in labels**: use `<br/>` (Mermaid portability) — never `\n`.
- **Language**: English. German UI strings (aria-labels like "Teilen") are quoted verbatim
  where they are the locale-dependent anchor.
- **Verified footer**: every doc ends with `Verified: YYYY-MM-DD — against ...` stating
  which code it was checked against. Stale = re-verify when touching the component.
