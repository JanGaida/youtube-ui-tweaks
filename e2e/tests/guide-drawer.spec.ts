import { test, expect, type Page } from "@playwright/test";
import { injectGmPolyfill, injectUserscriptAfterLoad } from "../helpers/userscript";

/**
 * Guide drawer geometry + float outside-click — synthetic shell, no captured fixture.
 *
 * ! This spec does NOT use a YouTube capture: a static capture has no YouTube JS, so the drawer
 *   could never open or close. The shell mirrors the LIVE geometry measured on 2026-12-09
 *   (`/` and `/watch`, drawer open): the drawer is shifted `-120px`, `#contentContainer`
 *   compensates with `padding-top: 120px`, so the first entry sits at viewport 0 — behind the
 *   56px masthead. YouTube's net reserve is 0 on that build, not 56. The extension owns exactly
 *   one band on the content scroller (`#guide-content`, 1px overlap under the masthead), so the
 *   first row and the scrollbar start at the masthead bottom.
 *
 * * Two page variants: `watch` (no content-level chip bar, `--ytd-masthead-height` defined) and
 *   `home` (112px `#frosted-glass`, sticky chip bar in the content layer, no variable).
 */

const MASTHEAD_H = 56;
/** The panel starts 1px higher so the surfaces touch without a seam. */
const GUIDE_TOP = MASTHEAD_H - 1;

type Presentation = "docked" | "float" | "pinned";
type Variant = "watch" | "home";

/** Synthetic YouTube shell; `variant` only changes the page band, not the drawer. */
function shell(variant: Variant): string {
    const mastheadVar = variant === "watch" ? `:root { --ytd-masthead-height: ${MASTHEAD_H}px; }` : "";
    const glass = variant === "home" ? `<div id="frosted-glass"></div>` : "";
    const chipBar = variant === "home" ? `<div id="chip-bar">chips</div>` : "";

    return `<!DOCTYPE html>
<html lang="de-DE">
<head>
<meta charset="utf-8">
<title>synthetic guide</title>
<style>
  ${mastheadVar}
  html, body { margin: 0; height: 100%; background: #0f0f0f; color: #f1f1f1; }
  ytd-app { display: block; height: 100%; }
  ytd-masthead { position: fixed; top: 0; left: 0; right: 0; height: ${MASTHEAD_H}px; z-index: 2020; background: #0f0f0f; }
  ytd-masthead #frosted-glass { position: absolute; inset: 0 0 auto 0; height: 112px; background: #0f0f0f; }
  ytd-masthead #guide-button { position: relative; z-index: 1; width: 40px; height: 40px; margin: 8px 16px; }
  /* Measured 2026-12-09: drawer shifted -120px, container compensates with 120px padding. */
  tp-yt-app-drawer#guide { position: fixed; top: -120px; left: 0; right: 0; height: calc(100vh + 240px); z-index: 2000; display: block; background: #0f0f0f; }
  tp-yt-app-drawer#guide:not([opened]) { display: none; }
  #guide #contentContainer { position: absolute; inset: 0; padding-top: 120px; box-sizing: border-box; }
  #guide #guide-content { display: flex; flex-direction: column; height: 100%; overflow-y: auto; }
  #guide #guide-content > #header { position: absolute; top: 0; left: 0; right: 0; display: flex; height: ${MASTHEAD_H}px; align-items: center; }
  #guide #guide-content > #header #guide-button { width: 40px; height: 40px; }
  #guide ytd-topbar-logo-renderer { display: block; height: 20px; }
  #guide ytd-guide-renderer { display: block; }
  #guide ytd-guide-entry-renderer { display: block; height: 40px; }
  ytd-guide-collapsible-section-entry-renderer { display: block; }
  ytd-guide-collapsible-section-entry-renderer > #header { display: block; }
  #guide #scrim { position: absolute; inset: 0; z-index: 1; background: rgba(0, 0, 0, 0.25); }
  #page-manager { position: relative; min-height: 100%; padding-left: 240px; }
  /* Outranks the drawer (2015) in the root stacking context unless #page-manager is isolated. */
  #chip-bar { position: fixed; top: ${MASTHEAD_H}px; left: 0; right: 0; height: 56px; z-index: 2050; background: #222; }
</style>
</head>
<body>
<ytd-app>
  <ytd-masthead guide-persistent-and-visible="">
    ${glass}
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
  <div id="page-manager">${chipBar}content</div>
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
 * @param variant      - Watch or home page band.
 */
async function bootSyntheticGuide(page: Page, presentation: Presentation, variant: Variant = "home"): Promise<void> {
    await injectGmPolyfill(page);
    // * `detectPage` reads the URL: serve the shell at `/watch` so the watch branch is real.
    const url = variant === "watch" ? "/watch" : "/synthetic-guide.html";
    await page.route(`**${url}*`, (route) =>
        route.fulfill({ contentType: "text/html; charset=utf-8", body: shell(variant) }),
    );
    await page.goto(url);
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

/** Returns the scroll viewport (its top/height) and the window height. */
function scrollViewport(page: Page): Promise<{ top: number; height: number; viewport: number }> {
    return page.locator("#guide #guide-content").evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return { top: rect.top, height: rect.height, viewport: window.innerHeight };
    });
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

/** Returns the emitted next-core CSS. */
function nextCss(page: Page): Promise<string | null> {
    return page.locator("#yt-tweaks-next-css").textContent();
}

test.describe("guide drawer below the masthead", () => {
    test("float: header hidden, first entry flush, gray click closes", async ({ page }) => {
        await bootSyntheticGuide(page, "float");

        // * The drawer's own brand row is gone; the live masthead is the only top row.
        await expect(page.locator("#guide #guide-content > #header")).toHaveCSS("display", "none");
        // * Guide section headers are content, not the brand row: they must stay visible.
        await expect(page.locator("ytd-guide-collapsible-section-entry-renderer > #header")).not.toHaveCSS(
            "display",
            "none",
        );
        expect(await rendererTop(page)).toBeCloseTo(GUIDE_TOP, 0);
        expect(await firstEntryTop(page)).toBeCloseTo(GUIDE_TOP, 0);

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
        await page.mouse.click(60, MASTHEAD_H + 20);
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
        expect(await rendererTop(page)).toBeCloseTo(GUIDE_TOP, 0);
        expect(await firstEntryTop(page)).toBeCloseTo(GUIDE_TOP, 0);
        await expect(page.locator("#guide")).toHaveCSS("z-index", "2015");
        await expect(page.locator("#frosted-glass")).toHaveCSS("height", `${MASTHEAD_H}px`);
        // * Docked keeps YouTube's own scrim (outside-click path stays native).
        await expect(page.locator("#guide #scrim")).not.toHaveCSS("display", "none");
    });
});

test.describe("first guide entry starts at the drawer top", () => {
    for (const variant of ["watch", "home"] as const) {
        for (const presentation of ["docked", "float", "pinned"] as const) {
            test(`${variant}/${presentation}: no empty band above the first entry`, async ({ page }) => {
                await bootSyntheticGuide(page, presentation, variant);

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
                const scroll = await scrollViewport(page);

                // * The scroll viewport (first row + its scrollbar) starts at the masthead
                //   bottom (1px overlap) and ends at the viewport bottom; the renderer moves
                //   with it.
                expect(masthead).toBeCloseTo(MASTHEAD_H, 0);
                expect(scroll.top).toBeCloseTo(GUIDE_TOP, 0);
                expect(scroll.height).toBeCloseTo(scroll.viewport - GUIDE_TOP, 0);
                expect(panel).toBeCloseTo(GUIDE_TOP, 0);
                expect(first).not.toBeNaN();
                expect(Math.abs(first - masthead)).toBeLessThanOrEqual(1);
            });
        }
    }
});

test.describe("non-watch chip bar cannot cover the first entry", () => {
    for (const presentation of ["docked", "float", "pinned"] as const) {
        test(`${presentation}: home caps the content stack, watch does not need it`, async ({ page }) => {
            await bootSyntheticGuide(page, presentation, "home");
            expect(await nextCss(page)).toContain("isolation: isolate !important");
            // * The chip bar sits at 56–112 with z 2050; the cap keeps it below the drawer.
            const homeHit = await page.evaluate(() => {
                const el = document.elementFromPoint(100, 60);
                return el?.closest("#guide") !== null;
            });
            expect(homeHit).toBe(true);
        });
    }

    test("watch emits no cap rule", async ({ page }) => {
        await bootSyntheticGuide(page, "docked", "watch");
        expect(await nextCss(page)).not.toContain("isolation: isolate");
        const hit = await page.evaluate(() => {
            const el = document.elementFromPoint(100, 60);
            return el?.closest("#guide") !== null;
        });
        expect(hit).toBe(true);
    });
});
