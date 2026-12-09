# Architecture: Feature Registry

> The extension-point architecture: every tweak is a self-registering `Feature` with per-page
> behaviors (`css`/`run`/`restore`); the `FeatureRegistry` dispatches them per `PageCtx`.
> Replaced three hardcoded dispatch sites (runOnce body, live-apply key switch, monolithic
> `generateCSS`). Diagrams depict relationships, structure, and boundaries.

## Feature Contract

```mermaid
classDiagram
  direction TB
  class Feature {
    +id: string
    +settingsPath?: string
    +pages: Partial~Record~PageType, PageBehavior~~
    +liveApplyKeys: string[]
    +areaKey?: string
    +validate?(slice): ValidationError[]
  }
  class PageBehavior {
    +css?(slice, ctx): string[]
    +run?(ctx): void
    +restore?(): void
  }
  class FeatureRegistry {
    +registerFeature(f)
    +runAll(ctx)
    +generateCSS(settings, ctx): string
    +scheduleLiveApply(settings, key, ctx, applyCss)
    +flushLiveApply(settings, ctx, applyCss)
    +restoreAll()
    +validateSettings(settings): ValidationError[]
  }
  Feature "1" --> "1..*" PageBehavior : pages
  FeatureRegistry o-- Feature : features[]
  FeatureRegistry ..> Feature : dispatches per PageCtx
```

**Behavior types:**

- `css` — pure function `(settingsSlice, ctx) → string[]`; the registry concatenates all
  rules into a single stylesheet (`#yt-tweaks-css`). No DOM access, fully unit-testable.
  A behavior-only feature without `settingsPath` receives `undefined` and ignores the slice.
- `run` — DOM mutation pass (e.g. text-shorten, ads-hide, button hiding). Marker-based and
  idempotent: re-runs must be no-ops on already-processed nodes.
- `restore` — undoes prior mutations. Required for every `run`; marker removal is global, so
  no `PageCtx` is passed.

**Zone gate (`areaKey`):** a feature that serves exactly one panel zone declares the
persisted boolean (`zones.thumbnail`, `zones.badges`, `zones.metaRow`). `runAll` and
`generateCSS` skip it while the path is `false`; a live-apply of the zone key restores it
first, so switching a zone off returns the page to YouTube's state. A missing path fails
open. Features that feed two zones (`text-shorten`: views/date + streamed word;
`grid-styling`: typography + avatar/menu CSS) must **not** declare `areaKey` and gate the
zone inside their own code (see Zone gate rules above).

**Behavior-only features:** `settingsPath` is optional. A feature that owns no settings
slice (e.g. `streamed`, gated solely by `zones.badges`) omits it; `generateCSS` passes
`undefined` and warns only when a declared path fails to resolve.

## Dispatch: Page → Behavior

```mermaid
flowchart TB
  Trigger["Dispatch triggers:<br/>boot (applyCSS / runAll),<br/>observer (throttled 200ms),<br/>SPA nav (applyAllLive + requestLayoutRefresh),<br/>live-apply (scheduleLiveApply)"]
  Trigger --> Resolve["resolveBehavior(feature, ctx.page)<br/>= pages[page] ?? pages['*']"]
  Resolve --> Behavior{"behavior has<br/>css / run / restore?"}
  Behavior -->|css| Slice["getSlice(settings, feature.settingsPath)"]
  Slice --> Rules["css rules → joined into #yt-tweaks-css"]
  Behavior -->|run| Run["run(ctx) — DOM pass"]
  Behavior -->|restore| Restore["restore() — marker removal"]
  Rules --> ErrIso["feature throws → logged, others still run<br/>(isolation: try/catch per feature)"]
```

**`"*"` fallback**: a feature that declares `pages["*"]` runs on every page. Page-specific
features declare only their pages — dispatch on other pages is a no-op (e.g. `ytd-watch-metadata`
exists solely on `/watch`, so `watch-page` never declares `"*"`).

**Page-EXIT restore (PER-3)**: when `runAll` observes a `ctx.page` change, every feature that
had a behavior on the PREVIOUS page but none on the new one is restored (deduplicated like
`restoreAll`). YouTube is an SPA and keeps e.g. the watch tree cached after navigating away —
without this, watch-only listener/observer/marker state would keep running on a dead tree.

**Explicit layout-refresh API (PER-6)**: features that restructure layout-relevant DOM call
`observer.requestLayoutRefresh()` (dirty mark + throttled run-all) instead of dispatching a
synthetic `window.resize`; the kill-switch gate inside `runOnce` still applies.

**Error isolation**: every dispatch (`run`, `css`, `restore`) is wrapped in try/catch per
feature — one broken feature logs an error but never breaks the pass for the others.

**Observer pass filtering (2026-11-29)**: the observer does not blindly run a pass for every
`#content` childList batch.

- Batches whose targets and added/removed nodes all live inside the video player
  (`#movie_player`, `ytd-player`, `.html5-video-player`) are skipped entirely — no feature owns
  that subtree and it churns continuously.
- Grid-relevant batches bump the layout version in `src/lib/core/layout-version.ts`:
  a `ytd-rich-item-renderer` added/removed, or a childList change whose target IS
  `ytd-rich-grid-renderer` / `ytd-rich-shelf-renderer`. `yt-navigate-finish` and
  `window resize` bump it too.
  In-card text/badge updates do **not** bump it: the settings path restores the measured
  features (`restoreTitleInset` / `restoreMetaSplit` / `clearClampRelease` reset their gates)
  and YouTube's own text churn is covered by each gate's 1.5 s safety interval.
- `runAll` still dispatches every feature, but measured features (`title-inset`, `meta-split`,
  the clamp-release marker pass) consult that version through a measure gate and skip their
  forced-layout work while it is unchanged. The observer stays the correctness mechanism; the
  gate only removes redundant measurement.

## Live-Apply Pipeline (settings change → DOM update)

```mermaid
sequenceDiagram
  participant GUI as GUI (setByPath)
  participant Store as settings store
  participant Obs as observer.ts
  participant Reg as registry.ts
  participant DOM as DOM

  GUI->>Store: setByPath(path, value)
  Store->>Obs: scheduleLiveApply(settings, changedKey)
  Obs->>Reg: scheduleLiveApply(settings, key, ctx, injectCSS) [debounced 150ms]
  Note over Reg: batches rapid input (typing) — keys accumulate
  Reg->>Reg: restore features whose liveApplyKeys PREFIX-MATCH a changed key<br/>(equal OR child path: "guide.entries.hidden.&lt;id&gt;" matches "guide.entries.hidden")<br/>across ALL pages — no current-page behavior lookup
  Reg->>DOM: restore() (marker removal)
  Reg->>Reg: generateCSS(settings, ctx)
  Reg->>DOM: injectCSS(css) — #yt-tweaks-css textContent update
  Reg->>Reg: runAll(ctx) — ALL features re-run unconditionally
```

**Why key-driven restore**: an untargeted restore-all would flash unchanged features (e.g.
re-shortening all text on a font-size change). `liveApplyKeys` declares which settings
paths actually require the feature's restore+rerun; everything else keeps its DOM state.

**One restore path, global semantics**: the key-driven live-apply and the kill-switch share
`runUniqueRestores(features, logPhase)`. Restore never resolves `pages[ctx.page]` — a matched
feature is restored even when it has no behavior for the current page (restore functions are
marker-based and page-independent). The helper dedupes restore functions registered under
multiple `pages[]` entries so each runs exactly once.

**Why PREFIX matching**: changed keys can be dynamic child paths of a registered key —
per-entry guide toggles change `"guide.entries.hidden.<entryId>"`, which must match the
registered `"guide.entries.hidden"`. Exact equality alone would silently drop every
dynamic sub-path mutation. The timer body then re-runs ALL features unconditionally
(not only matched ones) — that unconditional re-run is what makes per-entry toggles
apply live.

**Why debounce (150ms) + flush**: rapid slider/stepper input batches into one pass;
`flushLiveApply` EXECUTES a pending restore pass immediately on save/import (dropping it
would leave a feature toggled off within the debounce window mutated until reload —
the pending keys decide which features get restored; the CALLER's settings/ctx decide
what is re-applied). With no pending pass, flush only refreshes the CSS. Wholesale
settings replacement (reset/importJson) additionally goes through the observer's
`restoreAndRunAll(settings)` — restore every feature's mutations, then re-apply CSS +
re-run all features from the new settings.

## Restore-All (kill-switch) and Dedup

```mermaid
flowchart LR
  Kill["system.tweaksEnabled = false<br/>(system-toggle.ts)"] --> Stop["stopObserver()"]
  Kill --> Remove["remove #yt-tweaks-css"]
  Kill --> Rest["restoreAll()"]
  Rest --> Dedup["dedup restore fns across ALL pages[] entries<br/>(page-scoped features register the same fn under multiple pages —<br/>without dedup restoreText would run up to 5x)"]
  Dedup --> Clean["DOM back to YouTube-original:<br/>[data-yt-tweaks-processed], [data-yt-tweaks-hidden], .yt-tweaks-* removed"]
  Clean --> AnonNote["#yt-tweaks-anonymize-css NOT touched<br/>(independent layer — see system-toggles.md)"]
```

## Adding a Feature (workflow)

```mermaid
flowchart TB
  A["1. Create features/<name>.ts<br/>export const xFeature: Feature"] --> B["2. registerFeature(xFeature) in features/index.ts<br/>(! order = run order)"]
  B --> C["3. Settings: extend interface + DEFAULT_SETTINGS in settings.ts<br/>(feature-owned defaults are NOT supported — DEFAULT_SETTINGS is the only default source)"]
  C --> D["4. GUI: control in tabs/<Tab>.svelte via store.setByPath"]
  D --> E["5. Tests: pure-logic (css builders, validate) + jsdom fixture (run/restore)"]
  E --> F["6. Architecture doc: docs/architecture/<name>.md from _template.md<br/>+ row in INDEX.md (docs:check enforces)"]
```

**Registration order = run order**: `runAll` dispatches in registration order. An order
dependency is legitimate when one feature's pass consumes another's DOM output within the
SAME registry pass — `meta-split` registers AFTER `text-shorten` because its marker-fallback
anchor (`[data-yt-tweaks-views]`) is set by the text pass, and boot runs `runAll()` only
once before the observer starts (a first-pass marker dependency on a later pass would
never resolve on static DOM). Features still never import each other (N2) — the dependency
is run-order only and is asserted by a unit test over the registration order.

**Helper modules are not features**: `chip-layout.ts`, `guide-groups.ts`, and `meta-icons.ts`
export shared functions consumed by features — they never register with the registry and get
no doc of their own (documented inside their consumer's doc).

## Next Core (migration in progress)

The guide subsystem already runs on the next core; the remaining features still use the
contract above. Both cores coexist until the last feature has moved
([ADR 0065](../adr/0065-dirty-scope-routing-and-reconcile-only-features.md)).

```mermaid
flowchart LR
  Obs["MutationObserver<br/>document.documentElement"] --> Map["record → nearest scope root"]
  Map --> Dirty["dirty scopes<br/>(coalesced 150 ms)"]
  Dirty --> Dispatch["features declaring that scope"]
  Settings["settings / page / locale change"] --> Full["applyNow()"]
  Full --> Css["compose CSS → #yt-tweaks-next-css"]
  Full --> Dispatch
  Dispatch --> Apply["apply(scope, ctx)<br/>idempotent reconcile"]
  Inactive["active(ctx) = false"] --> Dispose["dispose() once"]
```

| Legacy (`Feature`)            | Next (`FeatureV2`)                                               |
| ----------------------------- | ---------------------------------------------------------------- |
| `settingsPath` slice          | full `PageCtx` (`active`/`css`/`apply` read what they need)      |
| `pages` behavior map          | `pages` filter + `scopes`                                        |
| `css(slice, ctx)`             | `css(ctx)` — regenerated on settings/page change only            |
| `run(ctx)` / `restore()`      | `apply(scope, ctx)` / `dispose()`                                |
| `liveApplyKeys` restore+rerun | `active()` + full apply; no key matching                         |
| `#yt-tweaks-css`              | `#yt-tweaks-next-css` (separate stylesheet during the migration) |

**Router cost (2026-11-29):** `onRecords` resolves the nearest scope once per target element
and caches it in a `WeakMap`; `ytd-app` / `document.documentElement` still fan out to every
scope. The CSS composer keys its stylesheet on `page|locale|active feature ids|settings
revision` — a monotonic revision bumped by the store mutation choke point
(`observer.setCurrentSettings`), so no `JSON.stringify(settings)` runs per apply flush.

**Migration recipe for one feature:** declare `scopes`, turn `run` into an idempotent `apply`
(marker-based re-runs are already idempotent), turn `css(slice)` into `css(ctx)`, replace
`restore()` with the "off" branch of `apply` (use `dispose` only for clicks/DOM moves), remove
`liveApplyKeys`, register with `registerNextFeature`, and delete the legacy registration.
`observer.ts` already bridges live-apply, page changes and the kill-switch into both cores.

## Scope Boundaries

```mermaid
flowchart TB
  subgraph Supported["Supported (registry)"]
    S1[Registered features — see INDEX.md coverage table<br/>(legacy core + next core during the migration)]
    S2[Per-page dispatch with "*" fallback]
    S3[Prefix-matched key-driven live-apply restore + debounced rerun (legacy)]
    S4[Aggregated validation errors per feature]
    S5[Next core: dirty-scope routing + reconcile-only apply]
  end
  subgraph NotSupported["Deliberately not supported"]
    N1[Runtime feature registration/unregistration by users]
    N2[Feature interdependencies — features never import each other<br/>(shared logic goes into helper modules)]
    N3[Cross-feature orchestration — the registry stays a dumb dispatcher]
    N4[Two cores as a permanent state — the legacy core is deleted after the last migration]
  end
```

## References

- Registry: `src/lib/core/registry.ts`
- Feature contract: `src/lib/core/feature.types.ts`
- Registration: `src/lib/core/features/index.ts`
- Observer dispatch: `src/lib/core/observer.ts`
- Page detection: `src/lib/core/page.ts`
- Settings: `src/lib/core/settings.ts`
- Related docs: [system-overview.md](system-overview.md), [system-toggles.md](system-toggles.md)
- Design rules: [design-contracts.md](design-contracts.md)
- Hot-path debug guards: [ADR 0005](../adr/0005-isdebugenabled-guard-over-unguarded-log-args.md)

Verified: 2026-12-07 — page-EXIT restore in `runAll` (PER-3) and `requestLayoutRefresh()` as
the explicit layout API (PER-6); SPA nav now schedules the DOM pass through the observer
throttle. Still valid as of 2026-11-29 — S8 refactor: `Feature.defaults`, `composeDefaults`,
`getComposedDefaults`, and the registry's private merge helpers were removed — `DEFAULT_SETTINGS`
remains the only default source, and settings merging has one implementation
(`mergeWithDefaults` in `settings.ts`). Text shortening marks `data-yt-tweaks-processed` (original
backup `data-yt-tweaks-original`). S6 performance: `observer.touchesMeasuredLayout` counts only card
insertions/removals and renderer-target changes (no in-card target match); `next/core.onRecords`
caches the scope per target in a `WeakMap`; `applyCssIfNeeded` keys on
`getSettingsRevision()` (bumped in `observer.setCurrentSettings`) instead of
`JSON.stringify(settings)`; `layout-version` / `next/core` emit debug batch/flush/gate records.
S1 restore contract: `restoreAll` and the key-driven live-apply both delegate to `runUniqueRestores(features, logPhase)`; `restoreForKeySet(keys)` matches on keys/`areaKey` only and no longer resolves `pages[ctx.page]`, so restore is global; `restoreForFeature` (single-feature, page-scoped) was removed. Earlier: 2026-11-18 (final) — against `src/lib/core/registry.ts`, `src/lib/core/feature.types.ts` (`settingsPath` optional for behavior-only features), `src/lib/core/features/index.ts`, `src/lib/core/next/types.ts`, `src/lib/core/next/core.ts`, `src/lib/core/observer.ts`, `src/lib/core/system-toggle.ts`, `src/lib/core/layout-version.ts` @ working tree (next core introduced: dirty-scope routing, reconcile-only contract, `#yt-tweaks-next-css`, guide migrated; legacy registry unchanged; performance pass: player-only batches skipped, grid-relevant batches bump the layout version, `yt-navigate-finish` + `resize` bump it; live-apply/page-change/kill-switch bridged into both cores; the retired badge
toggles removed the dummy `streamed` slice; 2026-11-18 — ADR consolidation (links repointed,
rules moved to design-contracts.md))
