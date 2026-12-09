# Architecture: System Overview

> The YouTube UI Tweaks userscript: a Tampermonkey script that restyles YouTube's DOM via a
> registry of self-registering features, plus a lazily-mounted Svelte settings panel. This doc
> is the top-level map — read it first. Diagrams depict relationships, structure, and
> boundaries; selectors and element ids are part of those boundaries.

## System Context (C4 Level 1)

```mermaid
flowchart TB
  User(("End user"))
  Script["YouTube UI Tweaks<br/>(userscript, dist/*.user.js)"]
  TM["Tampermonkey<br/>(GM_* grant APIs, script host)"]
  YT["youtube.com<br/>(SPA, Polymer, Trusted Types CSP)"]

  User -->|installs + configures via| TM
  TM -->|injects at document-start| Script
  Script -->|reads + mutates DOM of| YT
  User -->|sees restyled| YT
```

**Environment constraints that shape the architecture:**

- YouTube enforces `require-trusted-types-for 'script'` — no `innerHTML` sinks; Svelte's
  imperative DOM APIs are the reason the panel is Svelte 5.
- `@run-at document-start` runs before `document.head`/`document.body` exist — CSS injection
  falls back to `documentElement`; the GUI must mount lazily.
- YouTube is an SPA: page changes happen without reload (`yt-navigate-finish` events);
  Polymer re-renders mutate the DOM under our feet — the MutationObserver is the backstop.

## Container Diagram (C4 Level 2)

```mermaid
flowchart TB
  subgraph Userscript["Userscript bundle (single .user.js)"]
    subgraph Core["core/ — framework-free"]
      Reg["registry.ts<br/>(FeatureRegistry)"]
      Next["next/core.ts<br/>(dirty-scope router)"]
      Obs["observer.ts<br/>(MutationObserver dispatcher)"]
      Page["page.ts<br/>(PageCtx: page + locale + settings)"]
      Css["css.ts<br/>(CSS injection, #yt-tweaks-css)"]
      Setts["settings.ts<br/>(DEFAULT_SETTINGS + GM persistence)"]
    end
    subgraph GUI["gui/ — Svelte 5 panel (lazy)"]
      App["App.svelte + tabs/"]
      Store["settings.svelte.ts<br/>($state — single source of truth)"]
      Auto["autosave.svelte.ts<br/>(debounce · gate · session undo)"]
    end
  end

  subgraph YTDOM["youtube.com DOM"]
    YTPolymer["Polymer SPA<br/>(ytd-* custom elements)"]
    StyleEl["#yt-tweaks-css style element"]
    Markers["[data-yt-tweaks-processed] / [data-yt-tweaks-*] markers"]
  end

  GM["GM storage<br/>ytTweaksSettings"]
  OtherTab["another YouTube tab"]

  Store -->|setByPath / save / reset| Obs
  Store -->|settings reference| Page
  Obs -->|runAll / applyCSS| Reg
  Page -->|PageCtx per dispatch| Reg
  Reg -->|aggregated CSS string| Css
  Css -->|textContent write| StyleEl
  Reg -->|run: DOM pass| YTPolymer
  Reg -->|restore: remove markers| Markers
  App -->|read/write| Store
  App -->|schedule / flush| Auto
  Auto -->|persist + savedSnapshot| Store
  Store -->|GM_setValue| GM
  GM -->|GM_getValue at boot| Store
  OtherTab -->|GM_addValueChangeListener| Auto
  Auto -->|adoptRemote while clean| Store
```

**Two-part split (the load-bearing boundary):** `core/` is framework-free DOM logic that runs
at `document-start`; `gui/` is the Svelte panel that mounts only when the user opens settings.
Core never imports Svelte; the GUI reads and writes the store, and the store notifies the
observer pipeline.

## Boot Sequence

```mermaid
sequenceDiagram
  participant TM as Tampermonkey
  participant Main as main.ts
  participant Reg as features (registry)
  participant Store as settings store
  participant Auto as autosave
  participant Obs as observer.ts

  TM->>Main: document-start (readyState=loading)
  Main->>Main: setLogLevel(readStoredLogLevel()) — persisted debug.logLevel, before any load
  Main->>Reg: registerAllFeatures() (18 features)
  Main->>Store: store.load() (loadSettingsResult → defaults + read-ok flag)
  Main->>Auto: startRemoteSync() + registerUnloadFlush()
  Main->>Main: setLogLevel(settings.debug.logLevel) + initPageContext(settings, onNavChange)
  Main->>Main: detectLocale() + boot log (page, locale, level, enabled)
  alt system.tweaksEnabled
    Main->>Main: applyCSS() — inject #yt-tweaks-css (before first paint, avoids FOUC)
    Main->>Main: applyAllLive(settings) + runAll() (page-context callback)
  else disabled
    Main->>Main: skip CSS + observer (clean state)
  end
  opt system.anonymize
    Main->>Main: applyAnonymize(true) — mount #yt-tweaks-anonymize-css (independent of kill-switch)
  end
  TM->>Main: DOMContentLoaded
  Main->>Main: recomputePageCtx() — re-detect page + locale (boot snapshot may hold a wrong locale)
  Main->>Obs: runAll() + startObserver() (MutationObserver on #content, 200ms throttle, yt-navigate-finish listener)
  TM->>Main: GM_registerMenuCommand("Einstellungen"/"Settings", openSettings) — label locale-aware, lazy GUI mount
```

**Why the log level is read before the settings load**: the default is `silent` (ADR 0007), so
setting the level only after `store.load()` would discard every registration and migration debug
log. `readStoredLogLevel()` parses the persisted level directly and never throws; the full load
then re-applies the authoritative value defensively. Both the pre-read and `setLogLevel()` use an
own-property check, so prototype keys (`toString`, `__proto__`) are rejected instead of becoming a
function-valued level that would break the numeric filter.

**Logging contract**: every emitted record carries a timestamp, sequence, level, scope and the
active correlation context (`sessionId` per page load, `navSeq` per SPA navigation, `runId` per
observer pass). See [ADR 0012](../adr/0012-structured-logging-and-correlation.md).

**Why registration precedes CSS generation**: `applyCSS` asks the registry to generate the
feature-driven CSS (`generateCSS(settings, ctx)`); an empty registry would emit an empty
stylesheet. PageCtx initialization precedes it for the same reason — features are dispatched
per page.

**Why the page-change callback reads `store.settings` live**: `reset()`/`importJson()`
REPLACE the settings object — a stale boot-time capture would re-apply old CSS after the
new state was already applied.

## Data Flow: Store ↔ Observer ↔ Registry

```mermaid
flowchart LR
  GUI["GUI components<br/>(read $derived, write setByPath)"]
  Store["settings.svelte.ts<br/>$state — single source of truth"]
  Auto["autosave.svelte.ts<br/>debounce + gate"]
  GM["GM storage<br/>ytTweaksSettings"]
  Obs["observer.ts"]
  Reg["registry.ts"]
  Next["next/core.ts<br/>(dirty-scope router)"]
  DOM["YouTube DOM<br/>(#yt-tweaks-css + #yt-tweaks-next-css + markers)"]

  GUI -->|setByPath| Store
  GUI -->|schedule via effect| Auto
  Auto -->|persist() + savedSnapshot| Store
  Store -->|GM_setValue| GM
  Auto -->|flush on close / unload| Store
  Store -->|setCurrentSettings| Obs
  Store -->|scheduleLiveApply settings, changedKey| Obs
  Obs -->|runAll ctx| Reg
  Obs -->|applyNow ctx| Next
  Obs -->|generateCSS → injectCSS| DOM
  Reg -->|run: DOM passes (throttled 200ms, idle callback)| DOM
  Next -->|apply: scope-routed reconcile| DOM
  Mutation["MutationObserver on #content<br/>(childList, subtree)"] -->|throttledRunAll| Obs
  NextMutation["MutationObserver on documentElement<br/>(childList, subtree + filtered guide attrs)"] -->|dirty scopes, 150 ms| Next
  SPANav["yt-navigate-finish / popstate<br/>(PageCtx re-detect)"] -->|page or locale changed → applyAllLive + runAll| Obs
```

**Ownership rule**: the store owns the state; the observer owns the timing (throttle with
leading+trailing edge and max-wait — a pure trailing debounce would never fire during
continuous scrolling); the registry owns the legacy dispatch (which feature runs on which page);
the next core owns the scope-routed dispatch (which feature reacts to which DOM area); features
own the mutation (what changes in the DOM). Both cores coexist during the migration
([ADR 0065](../adr/0065-dirty-scope-routing-and-reconcile-only-features.md)).

**Live-apply pipeline**: a settings change (`setByPath`) schedules a debounced restore+rerun
(default 150 ms) that restores only features whose `liveApplyKeys` prefix-match the changed key
(equal or child path), then regenerates CSS and re-runs all features for the current page.
`flushLiveApply` EXECUTES a pending pass immediately on save/import (never drops it);
wholesale settings replacement (reset/importJson) goes through `restoreAndRunAll(settings)`
(full restore of every feature's mutations, then re-apply).

**Persistence path**: the store's `setByPath` only mutates state; `autosave.svelte.ts` decides
when that state becomes the persisted state. It re-arms a debounce on every serialized change,
checks a gate at fire time (trusted read → validation → write result) and calls `store.persist()`
(write + snapshot, no DOM work). Closing flushes first and falls back to an inline discard
confirmation when the gate blocks. A second tab's write is adopted only while the local state is
clean. See [autosave.md](autosave.md).

## Page Detection (PageCtx)

```mermaid
flowchart LR
  URL["location.href"] --> Detect["detectPage(url, domProbe)"]
  DomCue["DOM cues:<br/>ytd-rich-grid-renderer → home<br/>ytd-watch-flexy → watch"] --> Detect
  Detect --> PageType["PageType: home | subscriptions | history | channel | watch | search | shorts | embed"]
  Detect --> Ctx["PageCtx = page + locale + settings (immutable snapshot)"]
  Ctx -->|dispatch key pages[ctx.page] ?? pages['*']| Features
```

**Why DOM cues on top of URL**: YouTube keeps `ytd-watch-flexy` in the DOM after navigating
_away_ from watch (fast back-nav caching) — a bare presence check would false-positive
"watch" on the homepage and break home-only features. `ytd-rich-grid-renderer` exists only
on grid pages, resolving the ambiguity. `/embed/<id>` is detected from the URL path before
the DOM cues, so the standalone player page gets its own `embed` page behavior. `/feed/history`
is its own `history` page (explicit URL branch **before** the DOM cues) because the history page
has no `ytd-rich-grid-renderer` and would otherwise be reclassified as `watch` whenever
`ytd-watch-flexy` lingers from a previous visit. `"*"` is a
feature-level fallback, never a detection result. See `feature-registry.md` for dispatch.

## Scope Boundaries

```mermaid
flowchart TB
  subgraph In["In scope (userscript)"]
    S1[CSS injection per page + feature registry dispatch]
    S2[DOM passes (text-shorten, ads-hide, button hiding) with marker-based restore]
    S3[Svelte 5 settings panel — lazy mount, Trusted-Types-safe]
    S4[GM_* persistence of one settings JSON — debounced autosave + cross-tab adoption]
  end
  subgraph Out["Deliberately out of scope"]
    N1[No adblock-style network blocking — DOM/CSS layer only]
    N2[No YouTube account interaction, no API calls]
    N3[No styling of pages other than youtube.com]
  end
```

## References

- Boot: `src/main.ts`
- Registry: `src/lib/core/registry.ts`, contracts: `src/lib/core/feature.types.ts`
- Observer: `src/lib/core/observer.ts`, page context: `src/lib/core/page.ts`
- Store: `src/lib/stores/settings.svelte.ts`, `src/lib/stores/autosave.svelte.ts`
- Feature registration: `src/lib/core/features/index.ts` (legacy registry + `registerNextFeature`)
- Next core: `src/lib/core/next/{types,core}.ts`
- Cross-cutting decisions: [docs/adr/](../adr/)

Verified: 2026-11-29 — against `src/main.ts`, `src/lib/core/{registry,observer,page,feature.types,settings}.ts`,
`src/lib/core/next/{types,core}.ts`, `src/lib/stores/{settings,autosave}.svelte.ts`,
`src/lib/core/features/index.ts` (guide migrated to the next core; both observers coexist:
`#content` → legacy pass, `documentElement` → dirty-scope routing; boot sequence unchanged:
runAll() once, THEN startObserver(); boot also registers the cross-tab settings listener and the
unload flush) @ working tree
(re-verified 2026-11-13 after the structured-logging change: boot now reads the persisted level
before registration/load, boot diagnostics go through the logger, and every run carries
session/run/nav correlation — see ADR 0012; re-verified 2026-11-15 after the autosave change:
`loadSettingsResult` read flag, `startRemoteSync`/`registerUnloadFlush` registered after
`initPageContext`, debounced persistence path, ADR 0016; 2026-11-18 next core + guide
migration, [guide-sidebar.md](guide-sidebar.md), ADR 0065; 2026-11-18 — ADR consolidation
(links repointed, rules moved to design-contracts.md); 2026-11-29: log-level resolution
(pre-read and `setLogLevel`) rejects prototype keys via an own-property check, so the stored
level always stays a numeric severity)
