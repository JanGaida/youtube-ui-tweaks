# CONTEXT — Developer Guide

> Know-how & development flow for new agents sessions and contributors.
> End-user-facing doc: see [README.md](README.md).

## What This Is

A Tampermonkey userscript that tweaks the YouTube UI across many surfaces: video-grid metadata (typography presets, avatars, menu buttons), text shortening (view counts, relative dates), ads/promo/survey hiding, guide sidebar (visibility, width, entry/group reordering), masthead (custom buttons, spacing), chip bars, startpage grid columns, watch-page layout, dimming of watched videos, preview delay, and an anonymize layer. All configurable via an in-page settings panel (`GM_registerMenuCommand`, 10 categories + About surface).

Built with **Svelte 5 (Runes) + TypeScript**, bundled by **Vite + vite-plugin-monkey** into a single `.user.js`.

## Stack & Tooling

| Layer              | Tool                                                                                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Framework          | Svelte 5 (Runes — `$state`, `$derived`, `$props`, `$effect`)                                                                                                 |
| Language           | TypeScript (strict via `@tsconfig/svelte`)                                                                                                                   |
| Bundler            | Vite 8                                                                                                                                                       |
| Userscript wrapper | vite-plugin-monkey 8                                                                                                                                         |
| Typecheck          | `svelte-check` + `tsc` (combined in `npm run check`; includes the test files via `tsconfig.json`)                                                            |
| Docs gate          | `npm run docs:check` — `scripts/check-docs.mjs` (coverage, references, Verified footers)                                                                     |
| Format             | Prettier (4-space, double-quote) — `npm run format` / `format:check`                                                                                         |
| Test               | Vitest 4 (pure-logic `node` env + DOM/fixture `jsdom` env, 1747 tests in 120 files) — `npm run test`                                                         |
| E2E                | Playwright (Firefox — Zielplatform; Chromium Pixel 7 fuer echte Touch-Gesten) gegen hosted Fixtures + Live-YouTube-Capture — `npm run test:e2e` (local-only) |

### Commands

```bash
npm install        # install deps
npm run check      # svelte-check + tsc — typecheck gate (must be green before commit; includes tests)
npm test           # vitest run — pure-logic + jsdom fixture tests (1747 tests, 120 files)
npm run test:watch # vitest — watch mode (re-runs on change, never exits)
npm run test:e2e   # playwright test — E2E against locally hosted fixtures (needs `npm run build`)
npm run test:e2e:ui # playwright --ui — interactive E2E debugging (time-travel, watch mode)
npm run screenshots # e2e/screenshots/playwright.config.ts — README settings-panel PNG (needs `npm run build`)
npm run docs:check # architecture-docs gate (feature coverage, reference paths, Verified footers)
npm run build      # production build (capture stripped, minified) → dist/youtube-ui-tweaks.user.js
npm run build:dev  # dev build (fixture-capture tooling included, unminified) → dist/youtube-ui-tweaks.dev.user.js
npm run install:prod # serve dist artifact on 127.0.0.1 + open Tampermonkey install page (artifact must exist)
npm run install:dev  # same for the dev artifact — replaces the prod script in Tampermonkey
npm run format     # prettier --write . (4-space auto-fix)
npm run format:check # prettier --check . (CI gate)
```

VS Code tasks for the command list (incl. the sequential `Quality Gate`) live in `.vscode/tasks.json`.

**Build output**: prod → `dist/youtube-ui-tweaks.user.js`, dev → `dist/youtube-ui-tweaks.dev.user.js` (distinct name so E2E `dev` mode provably tests the dev artifact). The file you install in Tampermonkey is normally the prod build; `install:dev` replaces it with the dev artifact, and because both share name, version, and `updateURL`, the next release update restores the prod build. The userscript header (metadata block) is generated from `vite.config.ts` `monkey.userscript` block, NOT hand-written.

## Project Structure

```
src/
├── main.ts                      # Boot sequence (@run-at document-start)
├── app.css                      # Empty (panel styles in gui/panel.css)
├── vite-env.d.ts                # Ambient types (GM_* globals)
├── assets/
│   ├── icon.svg                 # Userscript icon (referenced via jsdelivr in vite.config)
│   └── masthead-icons/          # 8 custom-button SVGs (history, subscriptions, playlists, ...)
└── lib/
    ├── app/panel.ts             # openSettings/closeSettings — panel orchestration (mount/unmount)
    ├── core/                     # Framework-free logic (pure TS, no DOM framework)
    │   ├── log.ts                # Structured logger (levels, SCOPES, correlation, ring buffer, warnOnce)
    │   ├── settings.ts           # DEFAULT_SETTINGS + types + GM_setValue/getValue persistence + migrations
    │   ├── locale.ts             # LOCALE_PATTERNS (content-matching regex, de/en) + detectLocale/detectGuiLocale
    │   ├── css.ts                # CSS generation + injection (STYLE_ID, applyCSS)
    │   ├── text.ts               # View/date shortening (formatViewsNumber, shortenText, runTextShorten)
    │   ├── ads.ts                # Ads hide/restore helpers + group-mode gating (DOM pass)
    │   ├── badge.ts              # Auto-sync badge DOM pass (integrate/restore)
    │   ├── hype-badge.ts         # Hype-ranking badge DOM pass (glyph, integrate/restore, CSS)
    │   ├── duration-chip.ts      # Shared duration-chip contract (chip/text lookup, item host)
    │   ├── masthead.ts           # Masthead custom-button injection (hideMasthead(settings, locale))
    │   ├── mastheadIcons.ts      # SVG icon strings for custom masthead buttons
    │   ├── page.ts               # PageCtx (detectPage + initPageContext + recomputePageCtx + SPA listeners)
    │   ├── registry.ts           # FeatureRegistry: runAll/css/live-apply/restoreAll dispatch
    │   ├── observer.ts           # MutationObserver + 200ms throttle + live-apply scheduling + restoreAndRunAll
    │   ├── feature.types.ts      # Feature/PageBehavior contracts
    │   ├── system-toggle.ts      # Kill-switch (system.tweaksEnabled)
    │   ├── system-layers.ts      # Re-apply kill-switch + anonymize after a whole-tree swap
    │   ├── anonymize.ts          # Blur layer (system.anonymize, own <style>)
    │   ├── guide-sidebar-state.ts # FSM for guide-sidebar visibility (hide-override/hide-forced/float-in)
    │   ├── title-inset.ts        # Measured symmetric inset for centered grid titles (see docs/architecture/grid-styling.md)
    │   ├── features/             # 22 feature files + 5 helpers + index.ts (registerAllFeatures — 22 features)
    │   │   ├── index.ts          # registerAllFeatures() + getComposedDefaults()
    │   │   ├── grid-styling.ts   # Title/meta/avatar presets + menu-button axes (all lockups), measured title inset
    │   │   ├── auto-sync-badge.ts # Badge hide / duration-chip integration
    │   │   ├── hype-badge.ts     # Hype-ranking badge hide / duration-chip integration
    │   │   ├── dim-watched.ts    # Watched-video dimming (buckets)
    │   │   ├── preview-delay.ts  # Hover-preview delay (pointerenter gate)
    │   │   ├── text-shorten.ts   # Registry wrapper for text.ts
    │   │   ├── hide-elements.ts  # Verified-badge hide (aria-label anchor)
    │   │   ├── ads-hide.ts       # Four groups with show/hide/granular mode: promo (Premium, Marken-Video, Großbild, Kauf/Verleih, Vorschlag von) / membership / shelves / survey
    │   │   ├── masthead-css.ts   # Masthead visibility + spacing CSS
    │   │   ├── masthead-buttons.ts # Custom buttons injection (locale-aware labels)
    │   │   ├── guide-visibility.ts # Guide pane visibility modes
    │   │   ├── guide-styling.ts  # Guide width presets
    │   │   ├── guide-entries.ts  # Entry/group reorder + hide (idempotency incl. DOM liveness)
    │   │   ├── feed-chips.ts     # Home chip colors + layout/size/alignment
    │   │   ├── history-chips.ts  # History-page filter-chip colors + layout/size/alignment
    │   │   ├── watch-chips.ts    # Watch sidebar chip colors + layout/size/alignment
    │   │   ├── channel-chips.ts  # Channel-page filter-chip colors + layout/size/alignment
    │   │   ├── startpage-grid.ts # Grid column-count override
    │   │   ├── history-grid.ts   # Watch-history layout (list/grid + columns) + Shorts + right-column visibility
    │   │   ├── watch-page.ts     # Watch-page hides + description click-fold
    │   │   ├── watch-secondary.ts # Watch secondary column: dynamic/stacked/two-column/tab view, width, item limit, playlist split
    │   │   ├── scroll-toast.ts   # Floating top/bottom jump chips (Custom Features)
    │       │   ├── chip-layout.ts    # (helper — stack/alignment/size CSS, not a feature)
    │   ├── chip-colors.ts    # (helper — shared chip preset maps/resolver, not a feature)
    │   ├── chip-settings.ts  # (helper — chip scope resolution + shared validation, not a feature)
    │   │   ├── guide-groups.ts   # (helper — guide section grouping, not a feature)
    │   │   └── meta-icons.ts     # (helper — eye/clock icon CSS, not a feature)
    │   ├── __tests__/            # 80 vitest files + fixture-harness.ts + setup.ts
    │   └── __fixtures__/         # Captured YouTube DOM (gitignored — privacy, see Fixture Capture)
    ├── dev/
    │   ├── capture.ts           # Fixture-capture tooling (dev build only, __DEV_CAPTURE__-gated)
    │   └── CaptureProgress.svelte
    ├── stores/
    │   ├── settings.svelte.ts    # Runes store ($state<Settings>) — single source of truth
    │   ├── autosave.svelte.ts    # Debounced persist, pause gate, session undo, cross-tab adoption
    │   ├── validation.svelte.ts  # Reactive validation state
    │   └── __tests__/            # Store + autosave contract tests (jsdom, fake timers)
    └── gui/                       # Svelte 5 components
        ├── App.svelte            # v12 panel shell: movable/resizable geometry, focus trap, ESC ladder
        ├── i18n.svelte.ts        # TRANSLATIONS (de/en) + reactive t() via $derived
        ├── icons.ts              # SVG path strings (CAT_ICONS + SUB_ICONS + UI_ICONS)
        ├── panel.css             # v12 tokens + base/cards/fields/controls (scoped, --yt-tweaks-*)
        ├── types.ts              # Shared GUI types (DebugStats status snapshot)
        ├── components/            # Reusable UI primitives + catalog renderer
        │   ├── Icon.svelte        # Declarative SVG (Trusted-Types-safe, no {@html})
        │   ├── Field.svelte       # v12 two-column field grid (label/control/desc + hint/error)
        │   ├── TextInput.svelte   # text input + feature validation + visible error text
        │   ├── Segmented.svelte   # all select fields: native radios, wrap, active option desc
        │   ├── Switch.svelte      # Compact toggle for guide drag rows (40×24, red tint)
        │   ├── AutosaveButton.svelte # Header stopwatch + animated progress ring + speed cycle
        │   ├── Stepper.svelte     # −[n]+ pill bound to numeric path (long-press cleaned on destroy)
        │   ├── Slider.svelte      # native range bound to a numeric path (aria-valuetext)
        │   ├── DraggableRow.svelte # drag row (grip button, ArrowUp/Down keyboard reorder)
        │   ├── Section.svelte     # v12 summary card + dirty dot/icon reset/off badge
        │   ├── StatusCard.svelte  # About KPI-hero status card (live signals + context)
        │   ├── SectionList.svelte # catalog-driven section renderer
        │   ├── FieldRenderer.svelte # FieldDef → control mapping (selects + booleans → Segmented)
        │   └── Subsection.svelte  # titled sub-region within a Section
        ├── model/                 # Declarative settings catalog (single source of truth)
        │   ├── field.types.ts     # FieldDef/SectionDef/Catalog types
        │   ├── boolean-options.ts # VISIBILITY_OPTIONS / STATE_OPTIONS for bool segments
        │   ├── catalog.ts         # all categories/sections/fields + guide group metadata
        │   ├── catalog-utils.ts   # dirty diff, section reset, dependencies, import validation
        │   ├── autosave-speed.ts  # Canonical speed steps + nearest/next delay mapping
        │   └── panel-geometry.ts  # Panel bounds: clamping, resize math, restore
        ├── shell/                 # v12 shell (start page, chips, surfaces, palette)
        │   ├── StartPage.svelte / CategoryPage.svelte
        │   ├── StatusBar.svelte / Palette.svelte / DataSurface.svelte
        │   ├── InfoSurface.svelte / Toast.svelte
        │   └── shell.css          # shell layout + container queries (599/419)
        ├── stores/
        │   └── toast.svelte.ts    # toast + undo lifecycle (pause on focus/hover)
        ├── navigation/            # Navigation infrastructure
        │   ├── categories.ts      # 10 category definitions (+ About/Info surface)
        │   └── scrollSpy.svelte.ts # v12 deterministic active-section scan (lock + scrollend)
        └── tabs/                  # Only bespoke categories remain
            ├── MenubarTab.svelte       # Menubar: search/left(hamburger/logo)/right/custom-buttons/styling
            ├── GuideSidebarTab.svelte  # Guide-Sidebar: visibility/styling/entry-hide-sort/groups
            ├── SystemTab.svelte        # System: tweaks/panel/logging
            └── AboutTab.svelte         # Version/build/status/changelog
```

The five standard categories (video-item, feed-chips, startpage, watch-page,
ads-promotions) are rendered from `model/catalog.ts` via `SectionList` + `FieldRenderer`;
the bespoke categories above keep their drag lists/debug tools but expose identical catalog
metadata for palette search, dirty tracking and per-section reset. The old sidebar, masonry
and iconbar were removed (see `docs/architecture/gui-navigation.md`); panel drag/resize was
reinstated as UI-state geometry (see `docs/architecture/gui-navigation.md`).

Architecture docs are indexed in `docs/architecture/INDEX.md`; durable UI rules live in
`docs/architecture/design-contracts.md`; ADR creation rules live in `docs/adr/README.md`.

## Architecture

### Two-Part Split

The codebase has two clearly separated concerns:

1. **Core** (`lib/core/`): Framework-free DOM mutation logic — CSS injection, text shortening, ads hiding, MutationObserver. Runs at `document-start` (before `document.body` exists). No Svelte, no framework.

2. **GUI** (`lib/gui/`): Svelte 5 settings panel. Mounted **lazily** when the user opens settings via `GM_registerMenuCommand` — never at `document-start`.

### Boot Sequence (`main.ts`)

```
@run-at document-start
  │
  ├─ setLogLevel(readStoredLogLevel())  # Persisted debug.logLevel BEFORE any load/migration log
  ├─ registerAllFeatures()     # 22 features register BEFORE CSS (registry generates the CSS)
  ├─ store.load()              # loadSettingsResult → settings + trusted-read flag (defaults on error)
  ├─ startRemoteSync()         # GM_addValueChangeListener: adopt other tabs' writes while clean
  ├─ registerUnloadFlush()     # beforeunload → flush pending autosave (prompt only if still dirty)
  ├─ setLogLevel(settings.debug.logLevel)  # Re-apply the authoritative loaded level
  ├─ initPageContext(settings, callback)  # PageCtx + SPA listeners (yt-navigate-finish, popstate)
  ├─ detectLocale()            # YouTube content language (document.documentElement.lang)
  └─ applyCSS()                # Inject <style> immediately (before page renders — avoids FOUC)
       │                        (skipped when system.tweaksEnabled === false)
       ▼
   DOMContentLoaded
        │
        ├─ recomputePageCtx()   # Re-detect page + locale (documentElement.lang may have been absent at boot)
        ├─ runAll()             # Initial feature dispatch
        ├─ startObserver()      # MutationObserver on #content (200ms THROTTLE, leading+trailing)
        └─ if debug.autoOpen → setTimeout(openSettings, 300)
             │
             ▼
       openSettings() (lazy, via GM menu or autoOpen)
         │
         ├─ create <div> in document.body
         ├─ mount(App, { target })   # Svelte 5 mount
         └─ onClose → unmount()       # Cleanup on close
```

The GM menu label is locale-aware: `Einstellungen` on German YouTube, `Settings` otherwise.

### Data Flow: Store ↔ Observer

```
store.settings ($state<Settings>)  ──┐
  ▲                                  │ setCurrentSettings() + updatePageCtxSettings()
  │ save()/reset()/setByPath()       ▼
  │                            observer.currentSettings (display ref)
  │                                  │
  ▼                                  ▼
GUI components                registry.runAll(PageCtx) — feature dispatch
(read via $derived)           (registry reads currentSettings + currentLocale)
```

The store is the **single source of truth**. GUI mutations (`setByPath`) call `setCurrentSettings()` to sync the observer's reference, then `scheduleLiveApply()` (registry-level **150ms DEBOUNCE** — batches rapid input; key matching is prefix-based, so `"guide.entries.hidden.<id>"` matches the registered key `"guide.entries.hidden"`). The observer's MutationObserver pass uses a **200ms THROTTLE** (leading+trailing edge — a pure trailing debounce would never fire during continuous scrolling). Wholesale settings replacement (`reset()`/`importJson()`) flushes the debounce and calls `restoreAndRunAll()` — a full restore of every feature's DOM mutations, then re-apply from the new settings. The observer never owns state — it reads what the store provides.

**Persistence is a separate path**: `autosave.svelte.ts` re-arms a debounce (default 2 s, `gui.autosaveDelayMs`) on every serialized change, gates it at fire time (trusted read → `validateSettings` → write result) and calls `store.persist()` (write + `savedSnapshot`, no DOM work). Closing flushes; a blocked gate switches the status bar to the discard confirmation. Another tab's write is adopted only while the local state is clean. Rationale + invariants: `docs/architecture/autosave.md` / ADR 0016.

### i18n (`gui/i18n.svelte.ts`)

- `TRANSLATIONS: Record<"de" | "en", Record<string, string>>` — 1014 keys per language (de/en key sets identical; measured with the key-drift snippet below)
- Key structure: `cat.*` (category labels), `sec.*` (section titles + `.desc` descriptions), `field.*` (field labels), `opt.*`/`optdesc.*` (select options + descriptions), `subsec.*` (in-section sub-groups), `a11y.*` (accessible names — incl. the 8 `a11y.resize*` labels for the focusable resize-handle buttons), `ads.*`, `about.*`, `btn.*`, `msg.*`, `close.title`
- `t(key)` is reactive: reads `gui.locale` setting via internal `$derived` → labels update instantly on locale switch (no remount)
- `resolveGuiLocale("auto")` → `detectGuiLocale()` (YouTube content language); only `de` → German, unknown/missing → `en` fallback
- `gui.locale` values: `"auto"` (default) | `"de"` | `"en"`
- **Content-matching** (`LOCALE_PATTERNS` in `locale.ts`) is **separate** from GUI i18n — adding a GUI language does NOT add content-matching patterns. See [Open Work](#open-work).

## Critical Constraints

### Trusted Types CSP (YouTube)

YouTube enforces `require-trusted-types-for 'script'` — `innerHTML` sinks are blocked. Implications:

- **Svelte 5 is safe**: compiles templates to imperative DOM API calls (`createElement`, `appendChild`, `textContent`) — no `innerHTML` in our component code.
- **Never use `{@html}`** in Svelte components — it would use the `innerHTML` sink.
- **Icons**: `Icon.svelte` builds SVG declaratively (`<svg><path d={...} /></svg>`), not via string injection.
- **CSS**: `applyCSS()` uses `el.textContent = css` (safe), not `innerHTML`.
- **Panel CSS**: imported via `import "./panel.css"` — Vite injects via `textContent`.

If you add a component that needs raw HTML, find a declarative alternative. The `{@html}` helper exists in the Svelte runtime (dead code for us) but is never invoked.

### `@run-at document-start`

CSS must inject before YouTube renders to avoid FOUC. At `document-start`, `document.head` may be `null` — `applyCSS()` falls back to `document.documentElement`. The GUI (`mount(App)`) must NOT run at `document-start` (no `document.body` yet) — it mounts lazily when settings open.

### GM_* Globals

`GM_getValue`, `GM_setValue`, `GM_registerMenuCommand`, `GM_addValueChangeListener` are Tampermonkey-provided globals. Types are declared in `src/vite-env.d.ts` (vite-plugin-monkey's own client types aren't resolvable via triple-slash — no `./client` exports map). The `@grant` directives in `vite.config.ts` must match what the code uses. The value-change listener is optional at runtime — autosave guards with `typeof ... === "function"` and continues without cross-tab sync.

## Dev Workflow

### Making a Change

1. **Typecheck gate**: `npm run check` must be green. Run after every module change.
2. **Build**: `npm run build` → `dist/youtube-ui-tweaks.user.js`.
3. **Test in Tampermonkey**: Install/update the built userscript, open YouTube, open settings via Tampermonkey menu command "Einstellungen" (or via `debug.autoOpen` setting for dev convenience).

### Enabling `debug.autoOpen`

For rapid iteration: open settings once, go to System → Panel → toggle Auto-Öffnen (autosave persists it). Next page load auto-opens the panel after 300ms. Disable before release.

### Adding a New Setting

1. Add field to `DEFAULT_SETTINGS` + interface in `src/lib/core/settings.ts`
2. Add a `FieldDef` to `src/lib/gui/model/catalog.ts` (label/desc/options i18n keys; `kind`, `num`/`bool`, `min`/`max`/`step`/`unit`, `dependsOn`) — unit-bearing numbers are `stepper` fields (see `docs/architecture/design-contracts.md`); the parity tests require every settings leaf to be cataloged
3. Add the control to the relevant tab (`tabs/*.svelte`) inside a `Section.svelte` — bind via `store.setByPath(path, value)`. If it's a new section, also add a `SectionDef` entry to the category in `navigation/categories.ts` + an i18n `sec.*` key.
4. If it affects CSS: handled automatically by `generateCSS()` (reads the setting)
5. If it affects DOM mutations: add the settings path to the feature's `liveApplyKeys` (`src/lib/core/features/<name>.ts`) — prefix-matched by the registry's live-apply
6. Add i18n key to `TRANSLATIONS` (both `de` and `en` — run key-drift check)
7. Persistence needs no extra wiring: autosave persists any change; immediate-write actions (`system-toggle`, `anonymize`) keep calling `store.save()`
8. `npm run check` + `npm test` + `npm run build`

### Adding a GUI Translation Language

1. Add locale code to `TRANSLATIONS` in `i18n-translations.ts` (e.g. `"fr": { ... }`) — copy all 1014 keys from `en`, translate values
2. Update `GuiLocale` type: `"de" | "en"` → add `"fr"`
3. Add to `getLocaleOptions()` in `i18n.svelte.ts`
4. Update `resolveGuiLocale()` if the language should be auto-detected from YouTube content language
5. Run key-drift check: compare key sets between all languages (see [Verification](#verification))

### Adding Content-Matching (LOCALE_PATTERNS)

Separate from GUI i18n. Requires verifying the actual YouTube UI strings in that language (open YouTube with language set to `fr`, inspect the view-count/date text). Add regex patterns to `LOCALE_PATTERNS[locale]` in `locale.ts`. Update `detectLocale()` fallback if needed.

## Testing

Two test layers via Vitest (120 test files, 1747 tests), plus a Playwright E2E layer, plus manual verification for the rest.

- **Pure-logic tests** (`node` env): `formatViewsNumber`, `detectPage`, CSS string builders, registry dispatch. No DOM.
- **DOM/fixture tests** (`jsdom` env, per-file `// @vitest-environment jsdom`): run selectors and feature transforms against captured YouTube DOM snippets in `src/lib/core/__fixtures__/`. Guard selector regressions (YT DOM changes → test rot). Fixtures are **gitignored** (privacy — see [Fixture Capture](#fixture-capture-dev-only)), so these suites wrap themselves in `describe.skipIf(!fixtureExists(...))` (helper: `__tests__/fixture-harness.ts`) and skip green on a fresh clone.
- **Typecheck includes tests**: `tsconfig.json` includes `src/**/*.ts` (the test files live under `src/`), so `npm run check` type-checks the test suite too.
- **Autosave contract tests** (`jsdom` + `vi.useFakeTimers`): `src/lib/stores/__tests__/autosave.test.ts` (re-arm, gate at fire time, flush, session undo, multi-tab) and `src/lib/stores/__tests__/settings-store.test.ts` (trusted-read flag, persist/dirty, reset/import recovery, snapshot restore).
- **E2E tests** (Playwright, Firefox — target platform): inject the built userscript + GM polyfill into a browser loading the hosted fixtures, then assert CSS injection, text-shorten re-run via MutationObserver, ads-hide CSS rules, anonymize, panel mount/interaction, and that autosave persists without closing the panel. Run via `npm run test:e2e` (needs `npm run build` first; local-only — CI has no fixtures). Config: `playwright.config.ts`. Tests: `e2e/tests/*.spec.ts` (one spec per surface/feature). Helpers: `e2e/helpers/`.
- **Touch E2E** (Playwright, Chromium Pixel 7): the `touch-chromium` project runs only `e2e/tests/touch.spec.ts` with real CDP tap/long-press/drag/swipe gestures (`e2e/helpers/touch.ts`), route-injects the missing fixture viewport meta, and covers coarse ≥ 44 px targets, segmented/chip touch scrolling, the vertical touch fallback, stepper repeat, grip reorder, panel drag/resize, palette, toast, the masthead custom-button target/no-hover idle opacity, and scroll-toast chip taps. Run `npm run test:e2e -- --project=touch-chromium`. Firefox ignores the touch spec and stays the functional target.
- **README screenshots**: `npm run screenshots` (own `e2e/screenshots/playwright.config.ts` + `e2e/screenshots/capture.spec.ts`, colocated) captures the settings start page in Chromium from a route-fulfilled synthetic home page with a seeded English GUI. Panel-only locator screenshot with transparent corners, no gitignored fixtures, no mobile capture, not part of CI.
- **Manual**: observer firing, throttle/debounce timing, visual rendering/layout.

### E2E Architecture (Playwright)

```
e2e/
├── global-setup.ts        # Starts fixture server (http, FIXTURE_SERVER_PORT from helpers/fixture-server.ts = 4174) before tests
├── global-teardown.ts     # Stops fixture server after tests
├── helpers/
│   ├── gm-polyfill.ts     # GM_getValue/setValue/addStyle/registerMenuCommand/addValueChangeListener polyfill (addInitScript)
│   ├── userscript.ts      # Loads dist/*.user.js, injects polyfill + userscript (polyfill via addInitScript,
│   │                      #   userscript via evaluate after load — see file for the document-start rationale)
│   ├── touch.ts           # CDP touch gestures (tap/long-press/drag/swipe) for the Chromium touch project
│   └── fixture-server.ts  # node:http server wrapping __fixtures__/*.fixture.html as renderable docs
│                          #   (single-sources FIXTURE_SERVER_PORT)
├── screenshots/           # README capture (own playwright.config.ts + capture.spec.ts; synthetic page, no fixtures)
└── tests/                 # E2E specs (one spec per surface/feature)
```

**Why userscript is injected after load, not via addInitScript**: the userscript was written for Tampermonkey's `@run-at document-start` and assumes `document.documentElement` exists. Playwright's `addInitScript` runs earlier (pre-document-start), so injecting the userscript there crashes `detectLocale` (null documentElement). The polyfill is `addInitScript` (persists across reloads, guards against null document); the userscript is `page.evaluate` after `page.goto`. This loses FOUC-avoidance (irrelevant for static fixtures).

**Why `alert()` is no-op'd in the polyfill**: the disable/enable toggle menu command calls `alert()`, which opens a native modal that blocks Playwright. The polyfill overrides `window.alert` to no-op (test-only; Tampermonkey shows real dialogs).

**Capture vs E2E separation**: E2E tests never touch live YouTube (local fixtures, no cookies, no ToS risk). Fixture capture runs in the real Firefox via Tampermonkey (dev build only) — never automated via Playwright, because YouTube's bot detection blocks Playwright-driven page loads (grid data fetch is silently withheld, leaving a skeleton shell). Configs: `playwright.config.ts` (E2E, local fixtures) and `e2e/screenshots/playwright.config.ts` (README screenshots, synthetic route, colocated with its spec).

### Fixture Capture (dev-only)

**Privacy decision:** fixtures are real captured YouTube DOM (including personal subscription data) — they are **deliberately gitignored and never published** (see `.gitignore`). Consequences: fixture-based tests skip via `describe.skipIf(!fixtureExists(...))` on a fresh clone, CI runs without them, and the docs gate (`scripts/check-docs.mjs`, project hook 3 `GLOBALLY_IGNORED_PATH_RE`) downgrades `__fixtures__` doc references to warnings instead of failing.

Fixtures are real YouTube DOM snippets (HTML + computed styles + shadow-boundary markers) stored in `src/lib/core/__fixtures__/`. The capture tooling is **integrated into the userscript** and only present in `build:dev` (gated by the `__DEV_CAPTURE__` compile-time flag; stripped in production builds). Scenes and state variants are declared in the committed catalog `src/lib/dev/fixtures/scenes.json`; the automated run fetches it from the local ingest server, so adding a scene or variant needs **no rebuild** ([ADR 0057](docs/adr/0057-fixture-ingest-and-declarative-scene-catalog.md)).

**One-time setup:**

1. `npm run build:dev && npm run install:dev` — installs the dev artifact and replaces the prod script in Tampermonkey.
2. Tampermonkey asks once for `GM_xmlhttpRequest` + `@connect 127.0.0.1` (dev-only grant, absent from prod) — approve it.
3. Be logged into YouTube in your normal Firefox profile. Capture uses those cookies as-is (subscriptions, brand account, membership, de-DE) — no second profile, no cookie export.

**Capture loop:**

```bash
npm run fixtures:capture                          # all captureable base scenes
npm run fixtures:capture -- home-grid-item        # one scene
npm run fixtures:capture -- home-grid-item:logged-out   # one state variant
npm run fixtures:capture -- --build --no-test     # rebuild first, skip the test run
npm run fixtures:capture -- watch-suggested-by --start "https://www.youtube.com/watch?v=ID"
                                                  # launcher starts on that page (no SPA anchor needed)
```

The launcher starts the ingest server on `127.0.0.1`, opens
`https://www.youtube.com/#yt-tweaks-capture=<port>.<token>`, and the dev build auto-starts the
batch. Every fixture is POSTed to the server, which validates `<fixture-meta>` + required probes
and writes atomically into `src/lib/core/__fixtures__/`; the launcher then prints
`logs/fixtures-report.json` and runs `vitest run fixture.test`.

- **Clean capture**: the launcher hash activates a pristine page load for that tab — CSS,
  features, observer and anonymize are suppressed, nothing is persisted. Manual menu runs refuse
  a page where Tweaks/Anonymize are active (a polluted capture would bake our markers and
  shortened text into the fixture). The ingest server also rejects fixtures containing
  `data-yt-tweaks-*` markers.
- **Guards**: scenes declare `requires` (selector/count assertions, e.g. `#avatar-btn`). An unmet
  guard marks the scene `blocked` and writes **nothing** — a wrong page can no longer overwrite a
  good fixture.
- **Variants**: state variants (`<scene>--<variant>.fixture.html`) are opt-in; without an explicit
  `scene:variant` token they never run.
- **Manual scenes**: entries with `"manual": true` need state the batch cannot reach (no SPA
  anchor, membership content) and are excluded from the implicit "all" selection. Capture them via
  **Capture Scene (current page)…** after navigating the tab yourself, or start the launcher on the
  target page with `--start <url>` (the batch then matches the first scene via `samePage`).
- **Readiness**: scenes declare `waitFor` + `settleMs` instead of the old fixed navigation delay.
- **Fallback**: on POST failure, or when the TM menu entry is used without a server, the batch
  downloads the files (the pre-automation behaviour). **Capture Scene (current page)…** in the TM
  menu captures one scene/variant on the tab you navigated to — the escape hatch for pages the
  batch cannot reach via SPA anchors (e.g. a channel page).

! Playwright-driven capture was tried and abandoned — YouTube's bot detection silently withholds grid data when the browser is automation-controlled (the page renders only a skeleton shell). Capture must run in a real Firefox via Tampermonkey.

```bash
npm run build:dev        # dev build (capture tooling + "Capture All" menu entry present)
npm run install:dev      # open the Tampermonkey install page for the dev artifact
npm run fixtures:capture # ingest server + auto-start + report + fixture tests
npm run fixtures:check   # catalog ↔ file ↔ test consistency (warnings on a fresh clone)
npm run install:prod     # restore the prod artifact in Tampermonkey
```

! Fixture capture touches live youtube.com — run manually, never in CI. For auth-gated fixtures (subscriptions, member-only), ensure you're logged into YouTube in the real Firefox first.

**Recapture when:** a fixture test goes red (YouTube changed its DOM) or a new feature needs a new fixture type. New scene: `npm run fixtures:new -- <scene>` (catalog skeleton + test stub), fill `nav`/`requires`/`waitFor`/`targets` in the catalog, set `capture: "preset"`, then `npm run fixtures:capture -- <scene>`.

**Missing fixtures** (referenced by feature code but not yet captured):

| Fixture     | YT page                                             | Captures                                                                                   | Feature code                  |
| ----------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------- |
| `badge-row` | Home/subscriptions (grid item with auto-sync badge) | `.ytContentMetadataViewModelMetadataRow`, `.ytBadgeShapeIcon`, `badge-shape` duration chip | `features/auto-sync-badge.ts` |

The hype-ranking badge (`features/hype-badge.ts`) needs **no** new fixture: the captured
`channel-grid-item` and `member-only-badge` fixtures already contain a hype row (12px star
glyph); the live 24px sparkle glyph is covered by the synthetic DOM in
`__tests__/hype-badge.test.ts`. Both tests skip on a fresh clone (fixtures are gitignored).

**Synthetic fixture** (hand-built, NOT captured — lives in the same gitignored `__fixtures__/` dir and is marked `origin: "synthetic"` in the catalog):

| Fixture                   | Source                                                                          | Covers                                                                                                                                                                                                                  | Feature code             |
| ------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| `lockup-meta-split`       | User-reported LIVE DOM 2026-10-24 (Fall 1/2/3)                                  | Current ONE-row lockup metadata (names + views + date mixed); the home capture was re-taken 2026-11-17 and uses the same one-row structure — E2E pins card widths to make the adaptive split deterministic              | `features/meta-split.ts` |
| `lockup-title-clamp-menu` | Synthesised grid + native CSS (extended 2026-11-18, absolute layout 2026-12-07) | Title clamp chain + the reported live 24px anchor padding + the native ABSOLUTE menu wrapper; the short-title card proves "no truncation when it fits"; menu-button axes (size/arrangement/position/reserve/visibility) | `features/grid-styling`  |
| `watch-recommendations`   | Captured LIVE watch page (recommendations)                                      | Off-grid menu-only dispatch: 3-dot settings apply to the secondary recommendations without grid typography/avatar CSS                                                                                                   | `features/grid-styling`  |

`guide-full`/`guide-mini` are captured; the earlier `home-promo-shelf`/`home-discover-shelf` presets are no longer referenced by feature code (the promo/discover shelves are hidden via CSS `:has()` selectors that don't need a fixture). To capture `badge-row`: `npm run fixtures:new -- badge-row`, fill the catalog entry, then `npm run fixtures:capture -- badge-row`.

**jsdom limit:** jsdom has limited shadow-DOM support. Selectors ending in shadow DOM are marked `shadowBoundary: true` in the fixture meta; tests for those should be skipped with a `// * shadow-dom: manually verified` comment. ~70-80% of selectors are light-DOM-testable.

## Verification

### Typecheck

```bash
npm run check   # 0 errors, 0 warnings required
```

`tsconfig.json` sets `noEmit` — REQUIRED: without it `tsc` emits a stale `vite.config.js`/`vitest.config.js` next to the `.ts` originals, and Vite loads the stale `.js` with priority, silently ignoring config edits (this actually happened once — a emitted `vite.config.js` shadowed `vite.config.ts`). The test files under `src/lib/core/__tests__/` are included in this gate via the `src/**/*.ts` include pattern.

### Build

```bash
npm run build   # dist/youtube-ui-tweaks.user.js must have correct userscript header
```

### i18n Key-Drift Check

The `TRANSLATIONS.de` and `.en` key sets must be identical (1014 keys each). The
`src/lib/gui/__tests__/i18n-text.test.ts` gate enforces parity. Quick manual check (counts keys
line-by-line inside the `de: {` / `en: {` blocks):

```bash
node -e "const c=require('fs').readFileSync('src/lib/gui/i18n-translations.ts','utf8').split('\n');const grab=(m)=>{const i=c.findIndex(l=>l.trim()===m);const ks=[];for(let j=i+1;j<c.length;j++){if(/^\s{4}\},?\s*$/.test(c[j]))break;const k=c[j].match(/^\s*\"([a-zA-Z0-9_.-]+)\":/);if(k)ks.push(k[1]);}return ks;};const d=grab('de: {'),e=grab('en: {');console.log('de:',d.length,'en:',e.length);console.log('missing in en:',d.filter(k=>!e.includes(k)));console.log('missing in de:',e.filter(k=>!d.includes(k)));"
```

### Trusted Types Check

Grep the built userscript for `innerHTML` — should only show Svelte runtime dead code (never invoked) and string comparisons, not actual sinks:

```bash
# In dist/youtube-ui-tweaks.user.js: search for innerHTML — verify context is safe
```

## Conventions

- **Comments**: Better Comments tags — `!` important, `?` question, `TODO`, `FIXME`, `MARK:`, `//` dead code only. See `AGENTS.md` for full tag list.
- **CSS classes**: `.yt-tweaks-*` prefix, global (not scoped) in `panel.css`.
- **Settings paths**: dot-notation (`"styling.titleFontSize"`) — used by `store.setByPath` / `getByPath`.
- **No comments unless necessary** — code should be self-explanatory; comments explain _why_, not _what_.

## Release Workflow

- **Dev branch (local)**: work on a dev branch; keep the repo green with the gates below.
- **Merge to main**: squash-merge dev → main with a **Conventional Commits** message (`feat:`, `fix:`, `docs:`, `chore:`, ...).
- **Release automation**: `release-please` (`.github/workflows/release-please.yml` + `release-please-config.json`) watches main and maintains a release PR ("chore(main): release X.Y.Z") containing `CHANGELOG.md` + version bumps in **`package.json` AND `vite.config.ts`** (userscript `@version` header — kept in sync via the generic updater in `extra-files`).
- **Merging the release PR** creates the git tag `vX.Y.Z` + the GitHub Release, which triggers `.github/workflows/release.yml`: it builds the prod userscript and attaches `dist/youtube-ui-tweaks.user.js` to the Release.
- **Auto-update**: the userscript's `updateURL`/`downloadURL` point at `github.com/JanGaida/youtube-ui-tweaks/releases/latest/download/youtube-ui-tweaks.user.js` — Tampermonkey picks up every new Release without URL changes.
- **CI** (`.github/workflows/ci.yml`): runs `check` / `test` / `docs:check` / `format:check` / `build` on every push/PR to main — **no E2E** (fixtures are deliberately absent from the repo, fixture tests skip).

## Open Work

| Item                                   | Location                     | Note                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Content-matching locales (fr/es/da/nl) | `locale.ts` `TODO[locale]`   | Requires verifying YouTube UI strings per language — open by decision (needs live verification per language)                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Missing fixture: `badge-row`           | `__fixtures__/`              | Referenced by `features/auto-sync-badge.ts` but not yet captured; fixture tests for it skip. See [Fixture Capture](#fixture-capture-dev-only) for the manual workflow.                                                                                                                                                                                                                                                                                                                                                                                          |
| Fixtures deliberately unpublished      | `.gitignore`                 | Captured YouTube DOM includes personal data — tests skip when absent; docs gate tolerates references (hook 3). Re-capture locally after cloning. By decision, NOT an open item to "fix".                                                                                                                                                                                                                                                                                                                                                                        |
| Verify release-please `extra-files`    | `release-please-config.json` | Confirm the generic updater actually bumps `vite.config.ts`'s `@version` on the FIRST real release (untested — no release has happened yet).                                                                                                                                                                                                                                                                                                                                                                                                                    |
| First publish-day checklist            | GitHub                       | Create the GitHub repo (`JanGaida/youtube-ui-tweaks`), push `main` (repo currently has no commits/remote), verify CI runs green, merge the first release PR and verify the asset + auto-update URL work.                                                                                                                                                                                                                                                                                                                                                        |
| video-items bug fix                    | (author-planned)             | Closed 2026-11-18: (a) title clamp — the clamp count owns the height (`max-height: none` forced, every heading level except the anchor released, anchor padding-free) so the ellipsis can only land on the last line; (b) centering — the side insets L/R of the text column are MEASURED per item and the smaller side is padded up to the larger (`core/title-inset.ts`, see `docs/architecture/grid-styling.md`), which replaces the preset-based symmetric menu-column reserve and removes the `avatar.hide` gate. See `docs/architecture/grid-styling.md`. |
| Autosave extraction to a package       | `stores/autosave.svelte.ts`  | Deliberately deferred (ADR 0016): ~150 lines of generic timer/phase code vs domain-specific gates. Revisit with a third consumer or after both implementations prove identical.                                                                                                                                                                                                                                                                                                                                                                                 |

Recently closed (do NOT reopen): `updateURL`/`downloadURL` set (GitHub Releases, see Release Workflow); `vite.config.ts` description typos fixed; tests included in the typecheck gate (`tsconfig.json` + `noEmit`); panel a11y keyboard support implemented (modal focus trap, DraggableRow ArrowUp/Down reorder, accessible names via `a11y.*` i18n keys); guide-group sections use `.desc` i18n keys; ESLint removed (gates: check / test / docs:check / format:check / build); panel drag/resize was removed in v12 and deliberately reinstated as UI-state geometry (`docs/architecture/gui-navigation.md`) — do NOT remove it again without a human-approved ADR.

## License

GPL-3.0 — see [LICENSE](LICENSE). The `@license` directive in `vite.config.ts` userscript block must stay `GPL-3.0` to match.
