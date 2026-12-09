import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { injectGmPolyfill, injectUserscriptAfterLoad } from "../helpers/userscript";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Watch "cinema expanded" E2E — synthetic /watch document
// ─────────────────────────────────────────────────────────────────────────────
// * Self-contained: no captured fixture is required. The test fulfils /watch with a minimal,
//   deterministic DOM carrying the stable IDs/classes the feature targets (ytd-watch-flexy
//   [theater] > #full-bleed-container > #movie_player > .html5-video-container > video).
//   It drives the BUILT userscript end-to-end (polyfill + eval), so it guards the emitted CSS,
//   the page gate, the theater/fullscreen scoping and the on/off setting.
// ! This pins OUR CSS contract, not YouTube DOM drift. Selector drift still needs a captured
//   theater fixture (manual capture, ADR 0003) — add one later for drift coverage.
//
// * Masthead height is a distinct value (64px) so the test proves the rule consumes
//   `var(--ytd-masthead-height, …)` rather than hard-coding the 56px fallback.

const SETTINGS_KEY = "ytTweaksSettings";
const MASTHEAD_PX = 64;
const BASE_BOX_PX = 200;

const CINEMA_HTML = `<!doctype html>
<html lang="de-DE">
<head>
<meta charset="utf-8">
<style>
  :root { --ytd-masthead-height: ${MASTHEAD_PX}px; }
  html, body { margin: 0; padding: 0; }
  ytd-watch-flexy { display: block; }
  #masthead-container { height: ${MASTHEAD_PX}px; }
  #full-bleed-container { height: ${BASE_BOX_PX}px; background: #000; }
  #movie_player { height: ${BASE_BOX_PX}px; }
  .html5-video-container { width: 320px; height: 180px; }
  video.html5-main-video { width: 320px; height: 180px; }
</style>
</head>
<body>
<script>
  // * Mimics YouTube's native theater property: the feature pre-applies via root.theater = true.
  customElements.define("ytd-watch-flexy", class extends HTMLElement {
    get theater() { return this.hasAttribute("theater"); }
    set theater(value) { this.toggleAttribute("theater", Boolean(value)); }
  });
</script>
  <div id="masthead-container"></div>
  <ytd-watch-flexy theater>
    <div id="full-bleed-container">
      <div id="movie_player">
        <div class="html5-video-container">
          <video class="html5-main-video" width="320" height="180"></video>
        </div>
      </div>
    </div>
  </ytd-watch-flexy>
</body>
</html>`;

interface Metrics {
    expected: number;
    clientWidth: number;
    fullBleedH: number;
    moviePlayerH: number;
    videoBoxH: number;
    videoBoxW: number;
    videoH: number;
    videoW: number;
    objectFit: string;
    hScroll: boolean;
}

interface OpenOptions {
    cinemaExpanded: boolean;
    /** Seeds the "last session was cinema" flag. */
    lastActive?: boolean;
    /** Leaves theater OFF initially to exercise the pre-apply path. */
    startTheater?: boolean;
}

/**
 * Boots the built userscript against a synthetic `/watch` page.
 *
 * @param page    - The Playwright page.
 * @param options - Setting value + pre-apply state to seed.
 */
async function openCinemaWatch(page: Page, options: OpenOptions): Promise<void> {
    await page.route("**/watch*", (route) =>
        route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: CINEMA_HTML }),
    );
    await injectGmPolyfill(page);
    await page.goto("/watch?cinema-e2e=1");
    // * Seed BEFORE injecting the userscript: boot reads these keys at document-start.
    await page.evaluate(
        ({ key, cinemaExpanded, lastActive, startTheater }) => {
            const w = window as any;
            w.GM_setValue(key, JSON.stringify({ watchPage: { enabled: true, cinemaExpanded } }));
            w.GM_setValue("ytTweaksCinemaLastActive", lastActive ? "1" : "0");
            if (!startTheater) document.querySelector("ytd-watch-flexy")?.removeAttribute("theater");
        },
        {
            key: SETTINGS_KEY,
            cinemaExpanded: options.cinemaExpanded,
            lastActive: options.lastActive ?? false,
            startTheater: options.startTheater ?? true,
        },
    );
    await injectUserscriptAfterLoad(page);
    // * Proves the IIFE booted (menu registration runs after the CSS apply in main.ts).
    await expect.poll(async () => page.evaluate(() => (window as any).__gmCommands?.length ?? 0)).toBeGreaterThan(0);
}

/** Reads the computed geometry the feature controls. */
async function metrics(page: Page): Promise<Metrics> {
    return page.evaluate(() => {
        const el = (sel: string) => document.querySelector(sel) as HTMLElement;
        const h = (sel: string) => parseFloat(getComputedStyle(el(sel)).height);
        const w = (sel: string) => parseFloat(getComputedStyle(el(sel)).width);
        const video = el("video.html5-main-video");
        return {
            expected: window.innerHeight - 64,
            clientWidth: document.documentElement.clientWidth,
            fullBleedH: h("#full-bleed-container"),
            moviePlayerH: h("#movie_player"),
            videoBoxH: h(".html5-video-container"),
            videoBoxW: w(".html5-video-container"),
            videoH: h("video.html5-main-video"),
            videoW: w("video.html5-main-video"),
            objectFit: getComputedStyle(video).objectFit,
            hScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        };
    });
}

/** Unique text of the emitted cinema rule (the guide feature uses a different selector). */
const CINEMA_RULE_MARKER = "#full-bleed-container { height: calc(100vh - var(--ytd-masthead-height, 56px))";

/** Counts injected stylesheets that contain the cinema rule text. */
async function cinemaRuleCount(page: Page): Promise<number> {
    return page.evaluate(
        (marker) => [...document.querySelectorAll("style")].filter((s) => s.textContent?.includes(marker)).length,
        CINEMA_RULE_MARKER,
    );
}

test.describe("watch cinema expanded", () => {
    test("fills the theater player to the height below the header", async ({ page }) => {
        await openCinemaWatch(page, { cinemaExpanded: true });
        const expected = (await metrics(page)).expected;
        await expect.poll(async () => Math.abs((await metrics(page)).fullBleedH - expected)).toBeLessThanOrEqual(1);

        const m = await metrics(page);
        expect(Math.abs(m.fullBleedH - m.expected)).toBeLessThanOrEqual(1);
        expect(Math.abs(m.moviePlayerH - m.expected)).toBeLessThanOrEqual(1);
        expect(Math.abs(m.videoBoxH - m.expected)).toBeLessThanOrEqual(1);
        expect(Math.abs(m.videoH - m.expected)).toBeLessThanOrEqual(1);
        expect(Math.abs(m.videoBoxW - m.clientWidth)).toBeLessThanOrEqual(1);
        expect(Math.abs(m.videoW - m.clientWidth)).toBeLessThanOrEqual(1);
        expect(m.objectFit).toBe("contain");
        expect(m.hScroll).toBe(false);
        await expect.poll(() => cinemaRuleCount(page)).toBeGreaterThan(0);
    });

    test("is inert outside theater and in fullscreen", async ({ page }) => {
        await openCinemaWatch(page, { cinemaExpanded: true });
        const expected = (await metrics(page)).expected;
        await expect.poll(async () => Math.abs((await metrics(page)).fullBleedH - expected)).toBeLessThanOrEqual(1);

        // * Leave theater → the rule no longer matches; the base height returns.
        await page.evaluate(() => document.querySelector("ytd-watch-flexy")!.removeAttribute("theater"));
        await expect.poll(async () => (await metrics(page)).fullBleedH).toBe(BASE_BOX_PX);

        // * Theater + fullscreen → `:not([fullscreen])` keeps real fullscreen untouched.
        await page.evaluate(() => {
            const root = document.querySelector("ytd-watch-flexy")!;
            root.setAttribute("theater", "");
            root.setAttribute("fullscreen", "");
        });
        await expect.poll(async () => (await metrics(page)).fullBleedH).toBe(BASE_BOX_PX);
    });

    test("stays native when the setting is off", async ({ page }) => {
        await openCinemaWatch(page, { cinemaExpanded: false });
        const m = await metrics(page);
        expect(m.fullBleedH).toBe(BASE_BOX_PX);
        expect(m.moviePlayerH).toBe(BASE_BOX_PX);
        await expect.poll(() => cinemaRuleCount(page)).toBe(0);
    });

    test("pre-applies theater on load when cinema was active last time", async ({ page }) => {
        await openCinemaWatch(page, { cinemaExpanded: true, lastActive: true, startTheater: false });
        await expect
            .poll(() =>
                page.evaluate(() => document.querySelector("ytd-watch-flexy")?.hasAttribute("theater") ?? false),
            )
            .toBe(true);
        const expected = (await metrics(page)).expected;
        await expect.poll(async () => Math.abs((await metrics(page)).fullBleedH - expected)).toBeLessThanOrEqual(1);
    });

    test("does not pre-apply when cinema was inactive last time", async ({ page }) => {
        await openCinemaWatch(page, { cinemaExpanded: true, lastActive: false, startTheater: false });
        expect(
            await page.evaluate(() => document.querySelector("ytd-watch-flexy")?.hasAttribute("theater") ?? false),
        ).toBe(false);
        expect((await metrics(page)).fullBleedH).toBe(BASE_BOX_PX);
    });
});
