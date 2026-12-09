import { test, expect, type Page } from "@playwright/test";
import { injectGmPolyfill, injectUserscriptAfterLoad } from "../helpers/userscript";

/**
 * Guide drawer geometry + float outside-click — synthetic shell, no captured fixture.
 *
 * ! This spec does NOT use a YouTube capture: a static capture has no YouTube JS, so the drawer
 *   could never open or close. The shell below mirrors the live DOM/geometry observed by the
 *   2026-12-01 probe (`#guide #header` = #guide-button + ytd-topbar-logo-renderer, panel top 0,
 *   renderer top 56, full-viewport drawer host) and owns a minimal open/close script, so the
 *   real extension CSS and the real scrim handler are exercised in a browser. It is a
 *   geometry/hit-testing regression harness, not a YouTube DOM fixture.
 *
 * * 2026-12-09 report: the live drawer reserves the masthead band on its own content wrapper,
 *   so hiding `#header` no longer collapses the panel to 0. The shell keeps `#header` out of
 *   flow (absolute) so the probe geometry (header 0–56, renderer 56) stays intact while the
 *   content wrapper keeps the 56 px reserve. The extension must NOT add a second renderer
 *   margin: reserve 56 + margin 56 pushed the first guide entry to 112 (empty band).
 */

const MASTHEAD_H = 56;
/** Native section padding allowance between the panel top and its first row. */
const FIRST_ENTRY_MAX_GAP = 16;

type Presentation = "docked" | "float" | "pinned";

/** Synthetic YouTube shell; `presentation` only seeds the guide settings, not the DOM. */
function shell(): string {
    return `<!DOCTYPE html>
<html lang="de-DE">
<head>
<meta charset="utf-8">
<title>synthetic guide</title>
<style>
  :root { --ytd-masthead-height: ${MASTHEAD_H}px; }
  html, body { margin: 0; height: 100%; background: #0f0f0f; color: #f1f1f1; }
  ytd-app { display: block; height: 100%; }
  ytd-masthead { position: fixed; top: 0; left: 0; right: 0; height: ${MASTHEAD_H}px; z-index: 2020; background: #0f0f0f; }
  ytd-masthead #frosted-glass { position: absolute; inset: 0 0 auto 0; height: 112px; background: #0f0f0f; }
  ytd-masthead #guide-button { position: relative; z-index: 1; width: 40px; height: 40px; margin: 8px 16px; }
  tp-yt-app-drawer#guide { position: fixed; inset: 0; z-index: 2000; display: block; background: #0f0f0f; }
  tp-yt-app-drawer#guide:not([opened]) { display: none; }
  #guide #contentContainer { position: absolute; inset: 0; }
  #guide #guide-content { display: flex; flex-direction: column; padding-top: ${MASTHEAD_H}px; }
  #guide #guide-content > #header { position: absolute; top: 0; left: 0; right: 0; display: flex; height: ${MASTHEAD_H}px; align-items: center; }
  #guide #guide-content > #header #guide-button { width: 40px; height: 40px; }
  #guide ytd-topbar-logo-renderer { display: block; height: 20px; }
  #guide ytd-guide-renderer { display: block; }
  #guide ytd-guide-entry-renderer { display: block; height: 40px; }
  ytd-guide-collapsible-section-entry-renderer { display: block; }
  ytd-guide-collapsible-section-entry-renderer > #header { display: block; }
  #guide #scrim { position: absolute; inset: 0; z-index: 1; background: rgba(0, 0, 0, 0.25); }
  #page-manager { position: relative; min-height: 100%; padding-left: 240px; }
</style>
</head>
<body>
<ytd-app>
  <ytd-masthead guide-persistent-and-visible="">
    <div id="frosted-glass"></div>
    <button id="guide-button" aria-label="Übersicht">menu</button>
  </ytd-masthead>
  <tp-yt-app-drawer id="guide" opened>
    <div id="scrim"></div>
    <div id="contentContainer">
      <div id="guide-content">
        <div id="header">
          <button id="guide-button" pressed="true" aria-label="Übersicht">menu</button>
          <ytd-topbar-logo-renderer>YouTube</ytd-topbar-logo-renderer>
        </div>
        <ytd-guide-renderer>
          <ytd-guide-entry-renderer id="entry-shorts"><a href="/shorts">Shorts</a></ytd-guide-entry-renderer>
          <ytd-guide-entry-renderer id="entry-home"><a href="/">Startseite</a></ytd-guide-entry-renderer>
          <ytd-guide-collapsible-section-entry-renderer>
            <div id="header">
              <ytd-guide-entry-renderer id="header-entry"><a href="/feed/you">Mein YouTube</a></ytd-guide-entry-renderer>
            </div>
          </ytd-guide-collapsible-section-entry-renderer>
        </ytd-guide-renderer>
      </div>
    </div>
  </tp-yt-app-drawer>
  <div id="page-manager">content</div>
</ytd-app>
<script>
  const drawer = document.querySelector("#guide");
  const masthead = document.querySelector("ytd-masthead");
  const live = masthead.querySelector("#guide-button");
  const setOpen = (open) => {
    if (open) {
      drawer.setAttribute("opened", "");
      masthead.setAttribute("guide-persistent-and-visible", "");
    } else {
      drawer.removeAttribute("opened");
      masthead.removeAttribute("guide-persistent-and-visible");
    }
  };
  live.addEventListener("click", () => setOpen(!drawer.hasAttribute("opened")));
  document.querySelector("#scrim").addEventListener("click", () => setOpen(false));
</script>
</body>
</html>`;
}

/**
 * Seeds the guide settings and boots the built userscript on a route-served synthetic page.
 *
 * @param page         - Playwright page.
 * @param presentation - Docked, float or pinned.
 */
async function bootSyntheticGuide(page: Page, presentation: Presentation): Promise<void> {
    await injectGmPolyfill(page);
    await page.route("**/synthetic-guide.html", (route) =>
        route.fulfill({ contentType: "text/html; charset=utf-8", body: shell() }),
    );
    await page.goto("/synthetic-guide.html");
    await page.evaluate(
        (settings) => {
            (window as unknown as { GM_setValue: (key: string, value: string) => void }).GM_setValue(
                "ytTweaksSettings",
                JSON.stringify(settings),
            );
        },
        {
            guide: {
                enabled: true,
                surface: "drawer-only",
                presentation,
                openOnStart: false,
                ...(presentation === "pinned" ? { launcher: "hidden" } : {}),
            },
        },
    );
    await injectUserscriptAfterLoad(page, false);
    await expect
        .poll(() => page.locator("#yt-tweaks-next-css").textContent(), { timeout: 5000 })
        .toContain("tp-yt-app-drawer#guide");
}

/** Returns the viewport-relative top of the drawer's guide renderer. */
function rendererTop(page: Page): Promise<number> {
    return page.locator("#guide ytd-guide-renderer").evaluate((el) => el.getBoundingClientRect().top);
}

/** Returns the viewport-relative bottom of the live masthead. */
function mastheadBottom(page: Page): Promise<number> {
    return page.locator("ytd-masthead").evaluate((el) => el.getBoundingClientRect().bottom);
}

/** Returns the top of the first VISIBLE guide entry (height > 0), or NaN. */
function firstEntryTop(page: Page): Promise<number> {
    return page.locator("#guide ytd-guide-entry-renderer").evaluateAll((entries) => {
        for (const entry of entries) {
            const rect = entry.getBoundingClientRect();
            if (rect.height > 0) return rect.top;
        }
        return Number.NaN;
    });
}

/** Reports whether the drawer carries `opened`. */
function isOpen(page: Page): Promise<boolean> {
    return page.locator("#guide").evaluate((el) => el.hasAttribute("opened"));
}

test.describe("guide drawer below the masthead", () => {
    test("float: header hidden, panel starts below the masthead, gray click closes", async ({ page }) => {
        await bootSyntheticGuide(page, "float");

        // * The drawer's own brand row is gone; the live masthead is the only top row.
        await expect(page.locator("#guide #guide-content > #header")).toHaveCSS("display", "none");
        // * Guide section headers are content, not the brand row: they must stay visible.
        await expect(page.locator("ytd-guide-collapsible-section-entry-renderer > #header")).not.toHaveCSS(
            "display",
            "none",
        );
        expect(await rendererTop(page)).toBeCloseTo(MASTHEAD_H, 0);

        // * The 112 px masthead backdrop is pinned so it cannot veil the first entry.
        await expect(page.locator("#frosted-glass")).toHaveCSS("height", `${MASTHEAD_H}px`);

        // * The host fills the viewport but passes pointer events through to the scrim.
        const hit = await page.evaluate(() => {
            const el = document.elementFromPoint(window.innerWidth - 80, Math.round(window.innerHeight / 2));
            return el?.hasAttribute("data-yt-tweaks-guide-scrim") ?? false;
        });
        expect(hit).toBe(true);

        await page.mouse.click(page.viewportSize()!.width - 80, Math.round(page.viewportSize()!.height / 2));
        await expect.poll(() => isOpen(page)).toBe(false);
    });

    test("float: a click inside the panel does not close the drawer", async ({ page }) => {
        await bootSyntheticGuide(page, "float");
        await page.mouse.click(60, 200);
        expect(await isOpen(page)).toBe(true);
    });

    test("docked: drawer sits below the masthead layer and keeps the native scrim", async ({ page }) => {
        await bootSyntheticGuide(page, "docked");

        await expect(page.locator("#guide #guide-content > #header")).toHaveCSS("display", "none");
        // * Section headers are not the brand row and stay visible on every drawer surface.
        await expect(page.locator("ytd-guide-collapsible-section-entry-renderer > #header")).not.toHaveCSS(
            "display",
            "none",
        );
        expect(await rendererTop(page)).toBeCloseTo(MASTHEAD_H, 0);
        await expect(page.locator("#guide")).toHaveCSS("z-index", "2015");
        await expect(page.locator("#frosted-glass")).toHaveCSS("height", `${MASTHEAD_H}px`);
        // * Docked keeps YouTube's own scrim (outside-click path stays native).
        await expect(page.locator("#guide #scrim")).not.toHaveCSS("display", "none");
    });
});

test.describe("first guide entry starts at the drawer top", () => {
    for (const presentation of ["docked", "float", "pinned"] as const) {
        test(`${presentation}: no empty band above the first entry`, async ({ page }) => {
            await bootSyntheticGuide(page, presentation);

            // * Only the live masthead is a brand row; the drawer's cloned header is hidden.
            await expect(page.locator("#guide #guide-content > #header")).toHaveCSS("display", "none");
            // * ...but guide section headers are content and must stay visible.
            await expect(page.locator("ytd-guide-collapsible-section-entry-renderer > #header")).not.toHaveCSS(
                "display",
                "none",
            );

            if (presentation === "pinned") {
                expect(await isOpen(page)).toBe(true);
                await expect(page.locator("ytd-masthead #guide-button")).toHaveCSS("display", "none");
            }

            const masthead = await mastheadBottom(page);
            const panel = await rendererTop(page);
            const first = await firstEntryTop(page);

            // * The panel starts at the masthead bottom: exactly one offset, never two.
            expect(masthead).toBeCloseTo(MASTHEAD_H, 0);
            expect(panel).toBeCloseTo(masthead, 0);

            // * No empty band: the first row is the panel's first row (native padding allowed).
            expect(first).not.toBeNaN();
            expect(first - masthead).toBeGreaterThanOrEqual(0);
            expect(first - masthead).toBeLessThanOrEqual(FIRST_ENTRY_MAX_GAP);
            expect(first - panel).toBeLessThanOrEqual(FIRST_ENTRY_MAX_GAP);
        });
    }
});
