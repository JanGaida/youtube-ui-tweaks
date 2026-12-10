# Architecture: Testing Layers

> Test architecture for the YouTube UI Tweaks userscript — three automated layers + manual verification.
> Diagrams depict relationships, structure, and boundaries — no implementation details.

## Test Layers Overview

```mermaid
flowchart TB
  subgraph Vitest["Vitest (node + jsdom)"]
    direction TB
    Pure[Pure-Logic Tests<br/>node env]
    Fixture["jsdom Fixture Tests<br/>jsdom env, describe.skipIf<br/>(!fixtureExists)"]
    Pure --> CoreModules[core/*.ts<br/>pure functions]
    Fixture --> FixturesDir[__fixtures__<br/>captured DOM<br/>gitignored - privacy]
  end

  subgraph Playwright["Playwright E2E (Firefox + Chromium touch)"]
    direction TB
    E2E[E2E Specs]
    E2E --> FixtureServer[Fixture Server<br/>http :4174]
    E2E --> PolyfillInject[GM Polyfill<br/>addInitScript]
    E2E --> UserscriptInject[Userscript<br/>evaluate after load]
    FixtureServer --> FixturesDir
    UserscriptInject --> BuiltScript[dist/*.user.js]
  end

  subgraph Capture["Fixture Capture (real Firefox, dev-only)"]
    direction TB
    Launcher[fixtures:capture<br/>npm script]
    Ingest[fixtures-serve.mjs<br/>loopback + per-run token]
    LiveYT[youtube.com<br/>launcher hash, real cookies]
    DevCapture[capture.ts<br/>catalog + guards + waitFor]
    Catalog[scenes.json<br/>committed catalog]
    Download[Fallback download<br/>.fixture.html]

    Launcher --> Ingest
    Launcher --> LiveYT
    LiveYT --> DevCapture
    DevCapture -->|POST /ingest| Ingest
    DevCapture -.->|server unreachable| Download
    Catalog --> Ingest
    Ingest -->|GET /scenes.json| DevCapture
    Ingest --> FixturesDir
  end

  subgraph Manual["Manual Verification"]
    ObserverTest[Observer firing<br/>live-apply timing<br/>visual layout]
  end

  BuiltDevScript[dist/*.dev.user.js]
  CoreModules --> Userscript[Userscript Logic]
  BuiltScript --> Userscript
  BuiltDevScript --> Userscript

  FixturesDir -.->|consumed by| Fixture
  FixturesDir -.->|consumed by| E2E
  Capture -.->|produces| FixturesDir
```

## Injection Order (E2E)

```mermaid
sequenceDiagram
  participant Test as E2E Test
  participant Page as Playwright Page
  participant Polyfill as GM Polyfill
  participant Script as Userscript

  Test->>Page: addInitScript(polyfill)
  Note over Polyfill: Installs GM_getValue/setValue/<br/>addStyle/registerMenuCommand<br/>Guards null documentElement
  Test->>Page: goto(/fixture.fixture.html)
  Page->>Polyfill: runs on navigation (persists)
  Test->>Page: evaluate(userscript IIFE)
  Page->>Script: executes in page context
  Script->>Polyfill: GM_getValue(settings)
  Script->>Script: boot — applyCSS, runAll, startObserver
  Script->>Page: injects #yt-tweaks-css
  Test->>Page: assert style + panel
```

## Config Separation

```mermaid
flowchart LR
  subgraph E2ECfg["playwright.config.ts"]
    E2EDir[e2e/tests/]
    FixtureSrv[global-setup<br/>fixture server]
  end

  E2ECfg -.->|no live YouTube| NoLive[local fixtures only]
```

**Firefox launch args (upstream teardown race)**: the `firefox` project drops Playwright's
`-silent` default via `launchOptions.ignoreDefaultArgs`. Without that, `Browser.enable` can
answer before `SessionStore.init()` on Windows; the first window then misses its `__SSi` and
`context.close()` throws `Browser.removeBrowserContext: ... "_maybeDontRestoreTabs"`. Dropping
`-silent` makes `Browser.enable` wait for `browser-idle-startup-tasks-finished`, closing the
startup gap. Upstream: [microsoft/playwright#43413](https://github.com/microsoft/playwright/issues/43413)
(closed as not planned). Remove the override once Playwright fixes the race.

**Firefox pointer capabilities**: headless Firefox reports no primary pointer, so `(hover: none)`
matches and the touch fallbacks run in specs that assert hover behavior (grid-menu resting opacity,
scroll-toast hover band). The `firefox` project therefore sets `ui.primaryPointerCapabilities` /
`ui.allPointerCapabilities` to `0x02 | 0x04` (fine pointer + hover-capable mouse) through
`launchOptions.firefoxUserPrefs` ([microsoft/playwright#7769](https://github.com/microsoft/playwright/issues/7769)).
The hover specs assert `matchMedia("(hover: hover)")` first; the `touch-chromium` project keeps the
`(hover: none)` fallback coverage.

## README Screenshots (local, not CI)

```mermaid
flowchart LR
  subgraph ShotCfg["e2e/screenshots/playwright.config.ts"]
    ShotDir[e2e/screenshots/]
    Viewport[Chromium 1440x1300<br/>dark + reduced motion]
  end

  subgraph ShotSpec["e2e/screenshots/capture.spec.ts"]
    Shell[synthetic youtube.com shell<br/>route-fulfilled]
    Seed[seed gui.locale=en +<br/>PanelUiState view=start]
    Measure[measure content height<br/>reopen without scroll]
  end

  ShotDir --> Shell
  Shell --> Build[dist/youtube-ui-tweaks.user.js]
  Seed --> Build
  Build --> Panel[.yt-tweaks-panel<br/>locator screenshot]
  Measure --> Panel
  Panel --> Png[assets/screenshots/settings-start.png]
```

- Separate, colocated config: `testDir: "."` resolves to `e2e/screenshots/` (relative paths resolve
  against the config file's own directory), so `npm run test:e2e` (which only scans `e2e/tests/`)
  never picks it up. Run with `npm run screenshots` after `npm run build` (the stale-build guard
  still applies).
- No captured fixtures: the spec fulfills `https://www.youtube.com/` with a minimal shell, so a
  fresh clone can regenerate the asset even though `__fixtures__/` is gitignored.
- Deterministic seed: `gui.locale = "en"` and a persisted `PanelUiState` with `view: "start"`. The
  panel height is measured from the rendered content and re-seeded, so all ten category cards fit
  without a scrollbar.
- The prod artifact is injected with the real `package.json` version (the GM polyfill would
  otherwise show `0.0.0-polyfill`), animations are disabled for the shot, and the header icon is
  asserted loaded.
- Chromium instead of the E2E Firefox: Firefox does not implement `omitBackground`, and the
  capture needs true alpha in the panel's 12 px corner cut-outs. The page and modal backdrop are
  made transparent for the shot; the outer box-shadow is dropped because it would bleed
  semi-transparent black into the corners (it lies outside the panel box anyway).
- Only the panel is captured; the synthetic page behind it never appears. There is no
  phone/mobile capture.
- Not a CI gate: Chromium rendering and local fonts are not part of the quality suite.

## When Each Layer Runs

| Layer         | Trigger                                                | Target                                          | Cookies | CI-safe                  |
| ------------- | ------------------------------------------------------ | ----------------------------------------------- | ------- | ------------------------ |
| Typecheck     | `npm run check` (incl. tests)                          | src + tests (svelte-check + tsc)                | no      | yes                      |
| Pure-logic    | `npm run test`                                         | core functions                                  | no      | yes                      |
| jsdom fixture | `npm run test` (skips when fixtures absent)            | captured DOM                                    | no      | yes                      |
| Coverage      | `npm run test:coverage` (CI gate + release job)        | `src/**/*.ts` only (Svelte markup is E2E-owned) | no      | yes                      |
| E2E           | `npm run test:e2e` (after build, local-only)           | hosted fixtures + route-served synthetic pages  | no      | no (fixtures gitignored) |
| Touch E2E     | `npm run test:e2e -- --project=touch-chromium`         | Pixel 7 touch context + hosted fixtures         | no      | no (fixtures gitignored) |
| Capture       | `npm run fixtures:capture` (TM menu = manual fallback) | live YouTube (real Firefox)                     | yes     | no                       |
| Manual        | human in Tampermonkey                                  | live YouTube                                    | yes     | no                       |

**Fixture privacy & skipping**: fixtures are real captured YouTube DOM (including personal
subscription data) — deliberately gitignored and never published. Fixture suites wrap in
`describe.skipIf(!fixtureExists(...))` (helper `fixture-harness.ts`), so a fresh clone runs
green with those suites skipped. CI (`.github/workflows/ci.yml`) runs only
check / test:coverage / docs:check / format:check / build — no E2E. The coverage run produces
`coverage/` (gitignored, `.prettierignore`d) with the `json-summary` that the release job
publishes for the README badge (ADR 0066).

**Capture automation (ADR 0057)**: `npm run fixtures:capture` starts
`scripts/fixtures-serve.mjs` (loopback bind, per-run token), opens
`https://www.youtube.com/#yt-tweaks-capture=<port>.<token>`, and the dev build auto-starts the
batch. The launcher URL is opened without a shell: on Windows the script spawns
`rundll32 url.dll,FileProtocolHandler <url>` (no `cmd /c start` re-parsing of `&|<>%`), on
macOS `open -a Firefox`, otherwise Firefox directly. The engine reads the committed catalog
`src/lib/dev/fixtures/scenes.json` from the
server (hot reload — a new scene needs no rebuild), evaluates `requires` guards (unmet → scene
`blocked`, nothing written), runs the declared `actions` (`scroll`/`click`/`wait`/`search`),
then `waitFor` + `settleMs` (replacing the old fixed post-navigation delay), and POSTs each
fixture. The launcher hash selects a **pristine page load** — CSS, features, observer and
anonymize are suppressed for that tab (nothing persisted), so the fixture contains unmodified
YouTube DOM; the ingest server rejects fixtures carrying `data-yt-tweaks-*` markers, and the meta
URL is stripped of the launcher hash (it carries the run token). The server validates
`<fixture-meta>` and `requiredProbes`, writes atomically into
`__fixtures__/`, and records the run report under `logs/` (gitignored); the launcher then runs
`vitest run fixture.test`. ! The capture engine must avoid Trusted Types sinks (`innerHTML`,
`DOMParser.parseFromString`): YouTube's CSP (`require-trusted-types-for 'script'`) blocks them —
probe counts are therefore computed directly on the captured roots. Variants are state variants (`<scene>--<variant>.fixture.html`) and
opt-in; `"manual": true` scenes are excluded from the implicit "all" selection because they need
state the batch cannot reach (no SPA anchor, membership content). Without a running server the
batch downloads files (the TM-menu fallback), so a dead server never loses a run; the TM entry
**Capture Scene (current page)…** captures one scene/variant on the tab the user navigated to
(pages the SPA batch cannot reach, e.g. channel). A target may declare `stylesOnly: true`: it
then contributes computed styles (display, flex, flex-direction, widths, paddings, …) with a
`/* <selector> */` header instead of `outerHTML`, so a layout scene can measure parent and
child boxes without duplicating the whole subtree in the fixture. `npm run fixtures:check`
compares catalog ↔ files ↔ test references (warnings only — fixtures are absent on a fresh
clone/CI).

**Logger tests**: `log.test.ts` covers level filtering and console-method mapping, unknown-level
warnings, `warnOnce`, `toErrorInfo`, DOM-node normalization, the 500-record ring buffer,
`withLogContext` restore-on-throw and correlation ids. `settings.test.ts` covers the boot-time
level pre-read and persistence failures; `page-context.test.ts` covers page-change listener
isolation; `css.test.ts` covers the shared injector; `next-core.test.ts` covers dirty-scope
routing, the reconcile-only lifecycle and disposal; `guide-resolve.test.ts`/`guide-css.test.ts`/
`guide-dom.test.ts` cover the guide surface matrix, the single CSS owner, reorder idempotency
and the expander navigation guard.

**GUI catalog tests**: `src/lib/gui/model/__tests__/catalog.test.ts` enforces the v12 shell contract —
category/section order matches `categories.ts`, no duplicate paths, every
`DEFAULT_SETTINGS` leaf is reachable through a field/toggle/extra path, all label/option
keys exist in `de` and `en`, control metadata is complete, and import validation plus the
leaf-level `settings-diff` counter behave as specified.

**Panel geometry tests**: `src/lib/gui/model/__tests__/panel-geometry.test.ts` covers the pure
bounds calculations — default centering, restore/clamp, opposite-edge anchoring, min/max hard
caps and cap idempotence.

**Chip bar tests**: `src/lib/gui/shell/__tests__/chip-reveal.test.ts` covers the reveal-only
math (inside → null, padded left/right edges, wide chip). `shell-navigation.spec.ts` also
asserts the YouTube chip shape (32 px height, 8 px radius, `0 12px` padding, 14 px/500, red
active surface, `#272727`/`#f1f1f1` inactive chips), the 1.7 arrow stroke, the
`max(120, 66 %)` arrow step/end states and the roving tab stop (ArrowRight moves focus/tabindex
without activating).

**Stepper tests**: `src/lib/gui/model/__tests__/stepper-units.test.ts` covers unit resolution,
the rem→px factor-10 conversion in both directions, px/rem/vw storage conversion with
six-decimal precision, range scaling and float rounding;
`stepper-math.test.ts` covers step precision. `e2e/tests/stepper.spec.ts` asserts the
segmented material on the stacked field row (9 px radius, sidebar surface, ≤ 280 px width,
height parity with a segmented control), the focus ring spanning the value cell while the
input draws none, the rem/px toggle keeping the stored value canonical (and surviving a
reload), and the decorative unit cell on a single-unit field (see
[panel-theme.md](panel-theme.md)).
`e2e/tests/watch-secondary.spec.ts` covers the unbounded px/rem/vw stepper: the 402 px
default, no `max`, persisted `0` (hide), the px → rem → vw → px cycle with converted values,
and persistence across reload (see [watch-secondary.md](watch-secondary.md)).
`e2e/tests/watch-secondary-tab-view.spec.ts` covers the tab view against the captured narrow
watch page: host position after the metadata, rail/pane/track geometry, the 260 ms slide,
the inert inactive pane, rail hit-testing under hostile generic button CSS, and the host
edge-strip fallback after the rail buttons are stripped (skips when the gitignored fixture
is absent). `e2e/tests/watch-secondary-playlist-split.spec.ts` covers the vertical playlist
split against the captured wide playlist page: metadata/playlist top alignment and
side-by-side geometry, native sidebar width, full-width recommendations/comments below,
no horizontal overflow, and the restored native sidebar after switching back to `dynamic`
(skips when the gitignored fixture is absent). The DOM suite also pins the shared
metadata/media box, metadata outside `#below`, active-tree selection with a cached hidden
`ytd-watch-flexy`, and the one-tab no-rail state; it additionally pins the playlist move,
split markers, hidden/empty playlists, idempotency and exact restore.

**Shell E2E**: `e2e/tests/shell-navigation.spec.ts` covers the start page (9 cards), category
chips, palette search + jump (grouped sections), inline reset confirmation + undo, per-section
reset, the Escape ladder (category → start → panel) and the data surface (real file input,
export button, dialog contract). `e2e/tests/panel-geometry.spec.ts` covers header drag, corner
resize, the hard min/max caps and geometry restore. Both suites are selector/behavior-based;
v12 pixel parity is verified manually (see [segmented-control.md](segmented-control.md),
[panel-theme.md](panel-theme.md)). The existing panel-interaction spec remains the store →
observer → CSS contract and
is intentionally not pixel-coupled to the shell.

**Touch E2E**: the `touch-chromium` project (`playwright.config.ts`) runs only
`e2e/tests/touch.spec.ts` with `devices["Pixel 7"]` (hasTouch, isMobile, pointer coarse) and
real CDP touch gestures from `e2e/helpers/touch.ts` — tap, long-press, interpolated drag and
swipe through Chromium's input pipeline, so `touch-action`, pointer capture, native scrolling
and the compatibility click are exercised. The Firefox project ignores the touch spec and
stays the functional regression target. Because the captured fixtures are desktop HTML without
a viewport meta, the spec route-rewrites the fixture response with
`width=device-width, initial-scale=1`; without it Chromium lays the page out at 980 px and the
panel clamps to 950 px instead of the phone width. The suite pins coarse media, the ≥ 44 px
critical targets and pseudo hit areas, segmented tap/swipe, the vertical touch fallback on a
pill, stepper tap/long-press, grip reorder, label-scroll/no-reorder, header drag, corner
resize plus the edge handles' outward-only coarse hit area, backdrop close, palette selection,
toast undo, the masthead custom-button target plus the no-hover idle opacity, and tapping the
scroll-toast chips through their coarse hit ring. It
needs the local fixtures and a fresh `npm run build`; Chromium must be installed
(`npx playwright install chromium`).

**History headings E2E**: `e2e/tests/history-headings.spec.ts` fulfills `/feed/history` with a
synthetic page whose day `#header` is a YouTube-like flex column. It drives the real panel
(history → Überschriften → icon/divider/red) and a seeded-boot variant for both prod and dev
artifacts, asserts persisted settings, injected CSS, shell/h2 growth and the red line geometry,
and writes `test-results/history-headings/*.png` for visual inspection (see
[history-grid.md](history-grid.md)).

**Guide drawer E2E**: `e2e/tests/guide-drawer.spec.ts` route-serves a synthetic YouTube shell
that mirrors the live 2026-12-10 geometry and boots the built userscript with seeded guide
settings. Two native layouts are exercised: `wide` (drawer `top: 56px`, container padding
`0 0 120px`) and `compact` (`top: -120px`, padding `120px 0 120px`). Two page variants: `watch`
(served at `/watch`, `--ytd-masthead-height: 56px`, no content band) and `home` (no variable,
112 px `#frosted-glass`, sticky chip bar at 56–112 px with a higher z). The shell mirrors the
live chain (`#guide-content > #guide-wrapper > #guide-inner-content`, the inner node is the
scroller) and pins the host-owned band (`#guide` top 55, container padding 0, inner scroller top
= 55 and height = viewport − 55, first entry at the masthead bottom) across both layouts × pages
× `docked`/`float`/`pinned`, the former scroller margin never returning, docked z 2015, the
glass pin, the non-watch isolation cap (the chip bar cannot cover the first entry; `watch` emits
no cap) and the float outside-click chain (`elementFromPoint` over the gray area = the extension
scrim, a click closes, a panel click keeps it open). The long-content float case pins the surface
carrier (`#guide-content` carries the milky background + blur, the renderer stays transparent),
containment on `#guide-inner-content` and no page chaining (a wheel scroll keeps
`window.scrollY === 0`). It is a geometry/hit-testing harness, not a capture — a static fixture
cannot open or close a real drawer.

**Guide native-geometry fixture guard**:
`src/lib/core/__tests__/guide-geometry.fixture.test.ts` reads the `guide-full` capture's
`stylesOnly` computed blocks and asserts the native matrix is still one of the modeled layouts
(`#guide` top 56/-120; `#contentContainer` vertical padding `0/120` or `120/120`) and that
`#guide-inner-content` is still the scroller. It skips until the fixture is recaptured (the
`stylesOnly` roots were added to the scene on 2026-12-10); after `npm run fixtures:capture` it is
the first alarm when YouTube shifts the native band, pointing at `src/lib/core/guide/css.ts` and
the wide/compact shell in `e2e/tests/guide-drawer.spec.ts`. Fixtures cannot test layout — the
real position contract stays in the E2E browser harness above.

**Grid geometry contract**: `e2e/tests/grid-thumbnail-ratio.spec.ts` drives the synthetic
`grid-thumbnail-row.fixture.html` (rich-grid + lockup box model whose grid cell is shorter than the
natural card) and asserts the thumbnail box keeps `height == width × 9/16` (border box: `height: 0`

- `padding-top: 56.25 %`) under every `forceEqualHeight` / `titleMaxLines` combination, plus that no
  emitted rule pins `height`, `min-height` or `padding-top` on the thumbnail box.
  `src/lib/core/__tests__/grid-thumbnail-geometry.fixture.test.ts` parses the captured computed values
  of the `home-grid-item` capture (`stylesOnly` blocks for `.ytThumbnailViewModelHost`,
  `.ytLockupViewModelContentImage`, `.ytLockupViewModelHost`, `ytd-rich-grid-renderer`) and asserts the
  same ratio on LIVE data — the 2026-11-23 capture confirms it exactly (`288.567 / 513.033`). The capture property list records `aspect-ratio`, `overflow`,
  `contain`, `position`, `object-fit`, `grid-template-columns`, `grid-auto-rows`, `margin-top` and
  `transform` for exactly this purpose — the live assertions only run after a recapture with the
  chain probe (`npm run fixtures:capture`).

**Typecheck includes tests**: `tsconfig.json` includes `src/**/*.ts` (the test files live
under `src/lib/core/__tests__/`), so the typecheck gate covers the test suite; `noEmit` is
required there (a previously emitted stale `vite.config.js` shadowed `vite.config.ts`
because Vite loads `.js` first).

**Dev artifact**: the E2E `dev` mode tests the dev build — `build:dev` writes the dev
artifact `youtube-ui-tweaks.dev.user.js` into `dist/` (distinct name, unminified via
`minify: !DEV_CAPTURE`), so it can never silently load the prod artifact. The
fixture-server port is single-sourced (`FIXTURE_SERVER_PORT` in
`e2e/helpers/fixture-server.ts`, default 4174 — global-setup and the Playwright baseURL
import it).

**Loopback-only fixture server**: `startFixtureServer` binds `127.0.0.1` (never `0.0.0.0`)
and answers 403 when the `Host` header is not `localhost:<port>` or `127.0.0.1:<port>`; the
Playwright `baseURL` is `http://127.0.0.1:<port>`. A missing `__fixtures__/` directory starts
an empty route map and logs "no fixtures captured — fixture-backed specs will skip" instead
of an `ENOENT` crash in globalSetup. `wrapFixture` takes the document language from
`<fixture-meta data-locale>` and falls back to `DEFAULT_FIXTURE_LANG = "de-DE"` — the
captured pages are German, and specs must resolve panel copy via `readGuiLocale`
(`e2e/helpers/i18n.ts`), never infer it from the document language.

**Stale-build guard**: `loadUserscriptSource` compares the dist artifact's mtime with the
newest of all `.ts`/`.svelte` files under `src/` plus `vite.config.ts` and throws
`stale build, run npm run build` otherwise (no git call). CI builds directly before E2E, so
the rule holds there.

**Two artifacts, one `dist/`**: `vite.config.ts` sets `build.emptyOutDir: false` — a prod build
must not delete `youtube-ui-tweaks.dev.user.js`, because the fixture capture installs exactly that
file in Tampermonkey. Capture order is `npm run build:dev` → `npm run install:dev` → `npm run
fixtures:capture`; the install shim is served over HTTP (never a `file://` temp page, which
Firefox refuses to redirect), and the runner prints the dev artifact's mtime and warns when the
file is missing or no batch starts within 25 s. The **prod** build reacts to the launcher hash too:
`src/lib/core/capture-launcher.ts` (`hasCaptureRequest` + `showProdCaptureHint`, wired at the top of
`src/main.ts`) renders a fixed banner with the install commands and logs a console error;
`e2e/tests/capture-prod-guard.spec.ts` pins the hint (hash present) and the silence (hash absent).
The launcher hash is anchored (`#yt-tweaks-capture=<1-5 digit port>.<16-64 hex token>`), so a
truncated or over-long token never counts as a request; the hint element is `#yt-tweaks-capture-hint`.

## Scope Boundaries

```mermaid
flowchart TB
  subgraph Supported["Supported (automated)"]
    S1["Pure-logic tests — CSS builders, validate, detectPage (node env)"]
    S2["jsdom fixture tests — selectors + feature transforms against captured DOM"]
    S3["Playwright E2E — built userscript + GM polyfill against hosted fixtures"]
  end
  subgraph Manual["Manual only (cannot be automated)"]
    M1["Fixture capture — YouTube bot detection blocks automated capture"]
    M2["Observer firing, live-apply timing; visual layout only via recorded geometry"]
  end
```

## References

- Config: `playwright.config.ts`, `vitest.config.ts`, `tsconfig.json` (typecheck gate), `e2e/global-setup.ts`
- Screenshot capture (README asset, local-only): `e2e/screenshots/playwright.config.ts`,
  `e2e/screenshots/capture.spec.ts`, `assets/screenshots/settings-start.png`
- E2E helpers: `e2e/helpers/gm-polyfill.ts`, `e2e/helpers/userscript.ts`,
  `e2e/helpers/fixture-server.ts`, `e2e/helpers/touch.ts` (CDP touch gestures)
- Fixture harness (skip-if-absent): `src/lib/core/__tests__/fixture-harness.ts`
- CI: `.github/workflows/ci.yml` (check / test:coverage / docs:check / format:check / build —
  no E2E)
- Capture tooling: `src/lib/dev/capture.ts`, `src/lib/dev/CaptureProgress.svelte`,
  `src/lib/dev/fixtures/` (`scenes.json`, `types.ts`, `catalog.js`, `wait.js`, `ingest-core.js`)
- Capture automation: `scripts/fixtures-capture.mjs`, `scripts/fixtures-serve.mjs`,
  `scripts/fixtures-check.mjs`, `scripts/fixtures-new.mjs`
- Tests: `src/lib/gui/model/__tests__/catalog.test.ts`,
  `src/lib/gui/model/__tests__/panel-geometry.test.ts`,
  `src/lib/gui/model/__tests__/stepper-units.test.ts`,
  `src/lib/gui/shell/__tests__/chip-reveal.test.ts`, `e2e/tests/shell-navigation.spec.ts`,
  `e2e/tests/panel-interaction.spec.ts`, `e2e/tests/panel-geometry.spec.ts`,
  `e2e/tests/stepper.spec.ts`, `e2e/tests/watch-secondary.spec.ts`,
  `e2e/tests/watch-secondary-tab-view.spec.ts`, `e2e/tests/grid-thumbnail-ratio.spec.ts`,
  `e2e/tests/touch.spec.ts`,
  `e2e/tests/history-headings.spec.ts`, `e2e/tests/capture-prod-guard.spec.ts`,
  `src/lib/core/__tests__/grid-thumbnail-geometry.fixture.test.ts`,
  `src/lib/core/__tests__/capture-launcher.test.ts`
- Decision record: [ADR 0003 — fixture-based testing](../adr/0003-fixture-based-testing.md),
  [ADR 0057 — fixture ingest + declarative scene catalog](../adr/0057-fixture-ingest-and-declarative-scene-catalog.md),
  [ADR 0012 — structured logging](../adr/0012-structured-logging-and-correlation.md)
- Design rules: [design-contracts.md](design-contracts.md)

Verified: 2026-12-10 — Firefox project sets `ui.primaryPointerCapabilities` /
`ui.allPointerCapabilities` (`0x02 | 0x04`) so headless Firefox reports a fine hover-capable
pointer, and the menu-button/scroll-toast hover assertions run the desktop path while
`touch-chromium` keeps the `(hover: none)` fallback coverage; earlier 2026-12-10 — touch E2E added: the `touch-chromium` Pixel 7 project runs
`e2e/tests/touch.spec.ts` with real CDP tap/long-press/drag/swipe gestures
(`e2e/helpers/touch.ts`), route-injects the missing fixture viewport meta, and covers coarse
targets, segmented/chip touch scrolling, the vertical touch fallback, stepper repeat, grip
reorder, panel drag/resize (incl. the edge handles' outward-only coarse target), palette, toast,
the masthead custom-button coarse target with the no-hover idle opacity, and scroll-toast chip
taps; the Firefox project stays the functional
target and ignores the touch spec. Earlier 2026-12-09 — unit coverage scope is TypeScript-only (`src/**/*.ts`; Svelte markup
is E2E-owned and leaves the denominator, same as `redirect-rules` ADR 0048);
`vitest.config.ts` and ADR 0066 (amendment 2026-12-09) updated. Later 2026-12-10: the guide
drawer spec serves both native layouts (`wide` 56px host reserve, `compact` -120/120), models the
native container `padding-bottom: 120px` and the live inner scroller, and both page variants
(`/watch`, `home`); it pins the host-owned 55px drawer band (no scroller margin, outer paddings
zeroed) and covers the float surface carrier plus `overscroll-behavior: contain` on
`#guide-inner-content` (`e2e/tests/guide-drawer.spec.ts`,
`src/lib/core/__tests__/guide-css.test.ts`). The `guide-full` scene now records
`#contentContainer`/`#guide-inner-content` as `stylesOnly` computed blocks so
`guide-geometry.fixture.test.ts` can alarm on native-geometry drift after a recapture.
Earlier: 2026-12-07 — new coverage: vertical playlist split (playlist beside metadata via
marker-scoped grid) in `watch-secondary.dom.test.ts`, `watch-secondary.test.ts`; the
`watch-flexy-playlist` capture scene + fixture test and
`e2e/tests/watch-secondary-playlist-split.spec.ts` pin the real browser geometry and native
restore. Earlier: 2026-12-07 — new coverage: i18n literal usage
(`src/lib/gui/__tests__/i18n-literals.test.ts`),
dim-watched late-hydration DOM pass (`dim-watched.dom.test.ts`), registry page-exit restore,
`save()` validation gate, and payload migrations on the import/adopt paths. Still valid as of
2026-12-04 — the dead menu-redesign v12 prototype reference removed
(the prototype directory no longer ships), so the docs gate's path check stays green;
2026-11-29 — against `playwright.config.ts`, `vitest.config.ts`, `tsconfig.json`,
`e2e/helpers/`, `e2e/global-setup.ts`, `src/lib/core/__tests__/fixture-harness.ts`,
`src/lib/dev/capture.ts`, `src/lib/dev/fixtures/`, `scripts/fixtures-capture.mjs`,
`scripts/fixtures-serve.mjs`, `scripts/fixtures-check.mjs`, `scripts/fixtures-new.mjs`,
`.github/workflows/ci.yml`, `src/lib/gui/model/__tests__/catalog.test.ts`,
`src/lib/gui/model/__tests__/panel-geometry.test.ts`,
`src/lib/gui/model/__tests__/stepper-units.test.ts`,
`src/lib/gui/shell/__tests__/chip-reveal.test.ts`, `e2e/tests/shell-navigation.spec.ts`,
`e2e/tests/panel-geometry.spec.ts`, `e2e/tests/stepper.spec.ts`,
`e2e/tests/watch-secondary.spec.ts`, `e2e/tests/watch-secondary-tab-view.spec.ts`,
`e2e/tests/watch-secondary-playlist-split.spec.ts` @ working tree
(66 unit test
files, 888 tests; fixture capture is ingest-based with a declarative catalog (ADR 0057) —
guards, `waitFor`/settle, opt-in state variants; v12 pixel-parity port: all select-like fields segmented, steppers on their
own stacked row with the segmented material and the rem/px notation toggle (see
[panel-theme.md](panel-theme.md)),
watch-secondary as an unbounded px/rem/vw width stepper with `0` = hide (see
[watch-secondary.md](watch-secondary.md)), panel
geometry in `PanelUiState` with hard viewport caps, deterministic scroll-spy,
YouTube-native section chips (32 px, 8 px radius, red active fill) with reveal-only track
scrolling and a roving tab stop; shell + geometry E2E selectors remain green; two stale shell
expectations — the German `ß` word-boundary in an accessible-name regex and a pre-existing
section-chip count — are unrelated to the stepper change); 2026-11-18 — ADR consolidation
(links repointed, rules moved to design-contracts.md); 2026-11-22 — `CaptureTarget.stylesOnly`
(computed styles without `outerHTML`, `/* <selector> */` prefixed) and the extended
computed-style props (`flex`, `flex-direction`, `flex-wrap`, `align-items`, `order`,
`box-sizing`, `max-width`/`max-height`, `padding-right`/`padding-bottom`) for layout scenes
(`watch-flexy` in `src/lib/dev/fixtures/scenes.json`); 2026-11-22 — tab-view E2E
(`e2e/tests/watch-secondary-tab-view.spec.ts`) pins host placement, rail/pane/track geometry,
the slide, rail hit-testing under hostile button CSS and the host edge-strip fallback against
the captured narrow watch fixture; the tab DOM/unit/fixture suites cover extras placement,
hidden extras, single-column, shared metadata/media box, metadata outside `#below`,
active-tree selection, one-tab state, video reset and exact restore;
2026-11-22 — the Firefox project drops Playwright's `-silent` default to avoid the upstream
SessionStore teardown race ([microsoft/playwright#43413](https://github.com/microsoft/playwright/issues/43413)),
and the text-shorten E2E selects views nodes by `aria-label*="Aufrufe"` + numeric visible text
(the 2026 lockups no longer render the word in `data-yt-tweaks-original`); 2026-11-22 —
unit line coverage: `npm run test:coverage` (V8, `json-summary` + `text` + `html` over
`src/**/*.{ts,svelte}` minus tests, `.d.ts` and the dev-only `src/lib/dev/**`) replaces
`npm test` in the CI gate; the summary is published as the `coverage-summary.json` release
asset and read by the README chip (ADR 0066); 2026-11-23 — grid-thumbnail geometry layer:
`e2e/tests/grid-thumbnail-ratio.spec.ts` + synthetic `grid-thumbnail-row.fixture.html` pin the
16:9 thumbnail-box contract (and that no rule pins a height), the capture records `aspect-ratio`,
`overflow`, `contain`, `position`, `object-fit`, `grid-template-columns`, `grid-auto-rows`,
`margin-top`, `transform` plus `stylesOnly` chain targets on `home-grid-item`, and
`grid-thumbnail-geometry.fixture.test.ts` asserts the same ratio on recorded live values
(measured fact: an `aspect-ratio` flex item is not compressible — the equal-height chain cannot
crop the thumbnail); 2026-11-29 — history-headings E2E: synthetic `/feed/history` with a
content-sized column `#header`, real panel toggles + seeded boot for prod/dev, persisted-settings
and injected-CSS assertions, shell/h2 geometry, 2px line height, screenshot read for visual
confirmation; the harness caught the narrow-shell line (~40 px) and the `Aktiv`/`Inaktiv` substring
click ambiguity; 2026-11-29 — E2E infra hardening: fixture server binds loopback only and
enforces a Host allowlist, a missing `__fixtures__/` starts an empty server instead of crashing
globalSetup, `wrapFixture` uses the fixture-meta locale with a named German fallback, and
`loadUserscriptSource` rejects stale dist artifacts by mtime; `field-descriptions.spec.ts`
covers all 10 categories (incl. `history`) and resolves the panel locale via `readGuiLocale`
instead of guessing from the back label; 2026-11-29 — capture launcher opens the URL without a
shell (Windows: `rundll32 url.dll,FileProtocolHandler`), so URL metacharacters cannot be
re-parsed by `cmd.exe`; 2026-12-01 — guide-drawer E2E: a route-served synthetic YouTube shell
(no capture) pins the drawer-below-masthead geometry (header hidden, renderer top = masthead
height, docked z 2015, glass pinned) and the float outside-click chain (gray hit = extension
scrim, click closes, panel click keeps it open); `guide-css.test.ts`/`guide-dom.test.ts` cover the
new rule strings and the live-masthead scrim delegation; 2026-12-01 — README screenshot pipeline:
a separate, colocated `e2e/screenshots/playwright.config.ts` + `e2e/screenshots/capture.spec.ts` capture the
settings start page from a route-fulfilled synthetic home page (no fixtures), seed
`gui.locale=en` + `PanelUiState view=start`, measure and re-seed the panel height so all ten
category cards fit without a scrollbar, patch the real package version, assert the inlined header
icon, and write `assets/screenshots/settings-start.png` in Chromium with a transparent page/backdrop
and no outer box-shadow so the 12 px rounded corners carry true alpha (panel-only, no mobile
capture, not in CI); 2026-12-07 — README screenshot config moved from the repo root to
`e2e/screenshots/playwright.config.ts`, colocated with its spec (`testDir: "."`,
`outputDir: "../../test-results/screenshots"`); `package.json`, `tsconfig.node.json` and
`CONTEXT.md` references updated.
