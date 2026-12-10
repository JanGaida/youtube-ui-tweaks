import { defineConfig, devices } from "@playwright/test";
import { FIXTURE_SERVER_PORT } from "./e2e/helpers/fixture-server";

/**
 * Playwright configuration — E2E tests against locally hosted fixtures.
 *
 * ! This config must NEVER hit live YouTube (the fixture server serves captured DOM only).
 *   If live-capture E2E is ever added, give it a SEPARATE config so this invariant stays
 *   enforceable.
 *
 * ! The E2E layer DOES require fixtures: the captured `.fixture.html` files must exist in
 *   `src/lib/core/__fixtures__/`. They are gitignored (personal YouTube DOM, see ADR 0003),
 *   not absent by design — a fresh clone has none, so capture them first.
 *
 * Two pieces run here:
 * - globalSetup: starts the fixture server (node:http, loopback-only) serving wrapped
 *   `__fixtures__/*.fixture.html` as renderable HTML documents.
 * - tests: inject the built userscript via evaluate + GM polyfill (addInitScript), then
 *   assert CSS injection, text-shorten, ads-hide, and panel interaction.
 *
 * ! E2E tests run in Firefox (the userscript's target platform). Run `npm run build`
 *   (or `build:dev` for the capture-instrumented tests) first.
 *
 * * fullyParallel + 4 workers: the fixture server serves from an in-memory route map, so it
 *   is not the bottleneck (serial 5.8 min vs 2.1 min with 4 workers, measured 2026-12-05).
 *   Navigation-then-click flows must settle first (see e2e/helpers/waits.ts) so the extra
 *   workers do not expose the 160 ms page-enter race.
 */
export default defineConfig({
    testDir: "./e2e/tests",
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 2 : 0,
    // * Parallel workers: the server holds every fixture in memory (no disk/stream path), so
    //   the measured bottleneck was CPU/render, not the server. 4 workers cut the suite from
    //   5.8 min to ~2.1 min on 16 logical cores.
    workers: 4,
    timeout: 60000,
    reporter: "list",
    use: {
        // ! 127.0.0.1, not localhost: the server binds loopback IPv4 only, and `localhost`
        //   may resolve to ::1 first on Windows/Firefox.
        baseURL: `http://127.0.0.1:${FIXTURE_SERVER_PORT}`,
        trace: "on-first-retry",
    },
    projects: [
        {
            name: "firefox",
            // * The touch suite needs Chromium's real gesture pipeline (CDP touch events,
            //   touch-action, native fling). Firefox stays the functional regression target.
            testIgnore: /touch\.spec\.ts$/,
            use: {
                ...devices["Desktop Firefox"],
                // ! Upstream Playwright/Firefox teardown race (Windows): a window created before
                //   SessionStore.init() never gets `__SSi`, so `context.close()` throws
                //   `Browser.removeBrowserContext: can't access property "_maybeDontRestoreTabs",
                //   this._windows[aWindow.__SSi] is undefined`.
                // * Dropping `-silent` makes `Browser.enable` wait for
                //   `browser-idle-startup-tasks-finished`, closing the startup gap. Reported as the
                //   reliable workaround on stock builds; one extra browser launch (~1 s) per run.
                //   Upstream: https://github.com/microsoft/playwright/issues/43413 (closed not planned).
                // TODO: remove once Playwright fixes the Firefox startup/teardown race.
                launchOptions: {
                    ignoreDefaultArgs: ["-silent"],
                    // ! Headless Firefox reports no primary pointer, so `(hover: none)` matches and
                    //   the touch fallbacks run instead of the hover paths (grid menu resting
                    //   opacity, scroll-toast hover band). 0x02 = fine pointer, 0x04 = hover-capable
                    //   mouse. Upstream: https://github.com/microsoft/playwright/issues/7769
                    firefoxUserPrefs: {
                        "ui.primaryPointerCapabilities": 0x02 | 0x04,
                        "ui.allPointerCapabilities": 0x02 | 0x04,
                    },
                },
            },
        },
        {
            // * Real touch gestures (tap/long-press/drag/swipe) through Chromium's CDP
            //   pipeline. Pixel 7 provides hasTouch, isMobile and (pointer: coarse).
            name: "touch-chromium",
            testMatch: /touch\.spec\.ts$/,
            use: {
                ...devices["Pixel 7"],
            },
        },
    ],
    globalSetup: "./e2e/global-setup.ts",
    globalTeardown: "./e2e/global-teardown.ts",
});
