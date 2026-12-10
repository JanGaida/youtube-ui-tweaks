import { test, expect, type Page } from "@playwright/test";
import { injectGmPolyfill, injectUserscriptAfterLoad } from "../helpers/userscript";

/**
 * Guide drawer geometry + float outside-click — synthetic shell, no captured fixture.
 *
 * ! This spec does NOT use a YouTube capture: a static capture has no YouTube JS, so the drawer
 *   could never open or close. The shell mirrors the LIVE geometry measured on 2026-12-10
 *   (drawer open, `/` and `/watch`): YouTube's native masthead reserve is LAYOUT-dependent —
 *   wide desktop reserves 56px through the drawer host `top: 56px` (`#contentContainer`
 *   `padding-top: 0`), compact reserves 0 through `top: -120px` + `padding-top: 120px`. The
 *   extension normalizes both halves and owns one 55px band on the drawer host, so the first
 *   row and the scrollbar start at the masthead bottom in both layouts.
 *
 * * Two page variants: `watch` (no content-level chip bar, `--ytd-masthead-height` defined) and
 *   `home` (112px `#frosted-glass`, sticky chip bar in the content layer, no variable).
 * * Two native layouts: `wide` (desktop reserve 56) and `compact` (the -120/120 compensation).
 */

const MASTHEAD_H = 56;
/** The extension's drawer band: 1px overlap under the masthead so no seam shows. */
const GUIDE_TOP = MASTHEAD_H - 1;

type Presentation = "docked" | "float" | "pinned";
type PageVariant = "watch" | "home";
type NativeLayout = "wide" | "compact";

/**
 * Native drawer geometry per YT responsive layout (measured 2026-12-10).
 *
 * ! The container always carries `padding-bottom: 120px`; the native host extends 120px below
 *   the viewport (`bottom: -120px`) so that padding sits off-screen. With the host normalized to
 *   the viewport the padding shortens the panel by 120px (2026-12-10 height report) unless it is
 *   zeroed too.
 */
const NATIVE = {
    wide: { top: MASTHEAD_H, height: "calc(100vh + 64px)", padTop: 0, padBottom: 120 },
    compact: { top: -120, height: "calc(100vh + 240px)", padTop: 120, padBottom: 120 },
} as const;

/** Synthetic YouTube shell; page variant owns the content band, layout owns the drawer geometry. */
function shell(pageVariant: PageVariant, layout: NativeLayout, longContent: boolean): string {
    const mastheadVar = pageVariant === "watch" ? `:root { --ytd-masthead-height: ${MASTHEAD_H}px; }` : "";
    const glass = pageVariant === "home" ? `<div id="frosted-glass"></div>` : "";
    const chipBar = pageVariant === "home" ? `<div id="chip-bar">chips</div>` : "";
    const native = NATIVE[layout];
    const filler = longContent
        ? Array.from(
              { length: 24 },
              (_, i) =>
                  `<ytd-guide-entry-renderer id="filler-${i}"><a href="/filler-${i}">Filler ${i}</a></ytd-guide-entry-renderer>`,
          ).join("\n")
        : "";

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
  /* Native reserve per layout (measured 2026-12-10). */
  tp-yt-app-drawer#guide { position: fixed; top: ${native.top}px; left: 0; right: 0; height: ${native.height}; z-index: 2000; display: block; background: #0f0f0f; }
  tp-yt-app-drawer#guide:not([opened]) { display: none; }
  #guide #contentContainer { position: absolute; top: 0; bottom: 0; left: 0; width: var(--app-drawer-width, 240px); padding-top: ${native.padTop}px; padding-bottom: ${native.padBottom}px; box-sizing: border-box; }
  #guide #guide-wrapper { display: flex; flex-direction: column; height: 100%; }
  #guide #guide-content { display: flex; flex-direction: column; flex: 1 1 1e-9px; min-height: 0; }
  /* Live 2026-12-10: the inner port is the real scroller; #guide-content only carries the surface. */
  #guide #guide-inner-content { flex: 1 1 1e-9px; min-height: 0; overflow-y: auto; }
  #guide #guide-content > #header { position: absolute; top: 0; left: 0; right: 0; display: flex; height: ${MASTHEAD_H}px; align-items: center; }
  #guide #guide-content > #header #guide-button { width: 40px; height: 40px; }
  #guide ytd-topbar-logo-renderer { display: block; height: 20px; }
  #guide ytd-guide-renderer { display: block; }
  #guide ytd-guide-entry-renderer { display: block; height: 40px; }
  ytd-guide-collapsible-section-entry-renderer { display: block; }
  ytd-guide-collapsible-section-entry-renderer > #header { display: block; }
  #guide #scrim { position: absolute; inset: 0; z-index: 1; background: rgba(0, 0, 0, 0.25); }
  /* Tall content makes scroll CHAINING observable behind the fixed drawer. */
  #page-manager { position: relative; min-height: 300vh; padding-left: 240px; }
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
      <div id="guide-wrapper">
        <div id="guide-content">
          <div id="header">
            <button id="guide-button" pressed="true" aria-label="Übersicht">menu</button>
            <ytd-topbar-logo-renderer>YouTube</ytd-topbar-logo-renderer>
          </div>
          <div id="guide-inner-content">
            <ytd-guide-renderer>
              <ytd-guide-entry-renderer id="entry-shorts"><a href="/shorts">Shorts</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="entry-home"><a href="/">Startseite</a></ytd-guide-entry-renderer>
              <ytd-guide-collapsible-section-entry-renderer>
                <div id="header">
                  <ytd-guide-entry-renderer id="header-entry"><a href="/feed/you">Mein YouTube</a></ytd-guide-entry-renderer>
                </div>
              </ytd-guide-collapsible-section-entry-renderer>
              ${filler}
            </ytd-guide-renderer>
          </div>
        </div>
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
 * @param pageVariant  - Watch or home page band.
 * @param layout       - Native YT layout: wide (reserve 56) or compact (reserve 0).
 * @param longContent  - Adds filler entries so the guide scroller overflows.
 */
async function bootSyntheticGuide(
    page: Page,
    presentation: Presentation,
    pageVariant: PageVariant = "home",
    layout: NativeLayout = "wide",
    longContent = false,
): Promise<void> {
    await injectGmPolyfill(page);
    // * `detectPage` reads the URL: serve the shell at `/watch` so the watch branch is real.
    const url = pageVariant === "watch" ? "/watch" : "/synthetic-guide.html";
    await page.route(`**${url}*`, (route) =>
        route.fulfill({ contentType: "text/html; charset=utf-8", body: shell(pageVariant, layout, longContent) }),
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

/** Returns the live scroll viewport (its top/height) and the window height. */
function scrollViewport(page: Page): Promise<{ top: number; height: number; viewport: number }> {
    return page.locator("#guide #guide-inner-content").evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return { top: rect.top, height: rect.height, viewport: window.innerHeight };
    });
}

/** Returns the viewport-relative bottom of the live masthead. */
function mastheadBottom(page: Page): Promise<number> {
    return page.locator("ytd-masthead").evaluate((el) => el.getBoundingClientRect().bottom);
}

/** Returns the viewport-relative top of the drawer host. */
function drawerTop(page: Page): Promise<number> {
    return page.locator("#guide").evaluate((el) => el.getBoundingClientRect().top);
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
        expect(await drawerTop(page)).toBeCloseTo(GUIDE_TOP, 0);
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
        expect(await drawerTop(page)).toBeCloseTo(GUIDE_TOP, 0);
        expect(await rendererTop(page)).toBeCloseTo(GUIDE_TOP, 0);
        expect(await firstEntryTop(page)).toBeCloseTo(GUIDE_TOP, 0);
        await expect(page.locator("#guide")).toHaveCSS("z-index", "2015");
        await expect(page.locator("#frosted-glass")).toHaveCSS("height", `${MASTHEAD_H}px`);
        // * Docked keeps YouTube's own scrim (outside-click path stays native).
        await expect(page.locator("#guide #scrim")).not.toHaveCSS("display", "none");
    });
});

test.describe("first guide entry starts at the drawer top", () => {
    for (const pageVariant of ["watch", "home"] as const) {
        for (const layout of ["wide", "compact"] as const) {
            for (const presentation of ["docked", "float", "pinned"] as const) {
                test(`${pageVariant}/${layout}/${presentation}: no empty band above the first entry`, async ({
                    page,
                }) => {
                    await bootSyntheticGuide(page, presentation, pageVariant, layout);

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
                    const host = await drawerTop(page);
                    const panel = await rendererTop(page);
                    const first = await firstEntryTop(page);
                    const scroll = await scrollViewport(page);

                    // * The extension normalizes the native layout band and owns the drawer host
                    //   band (55px, 1px overlap); the scroller's box and its scrollbar follow.
                    expect(masthead).toBeCloseTo(MASTHEAD_H, 0);
                    expect(host).toBeCloseTo(GUIDE_TOP, 0);
                    expect(scroll.top).toBeCloseTo(GUIDE_TOP, 0);
                    expect(scroll.height).toBeCloseTo(scroll.viewport - GUIDE_TOP, 0);
                    expect(panel).toBeCloseTo(GUIDE_TOP, 0);
                    expect(first).toBeCloseTo(GUIDE_TOP, 0);
                    expect(Math.abs(first - masthead)).toBeLessThanOrEqual(1);
                    // * The former scroller margin must never come back (it doubled the band).
                    expect(await nextCss(page)).not.toContain("margin-top: 55px");
                });
            }
        }
    }
});

test.describe("float surface stays put while the guide scrolls", () => {
    for (const layout of ["wide", "compact"] as const) {
        test(`${layout}: surface lives on the scroll port and does not chain`, async ({ page }) => {
            await bootSyntheticGuide(page, "float", "home", layout, true);

            // * The milky surface + blur belong to the non-scrolling scroll port, not to the
            //   renderer content (which moves with vertical drag/scroll).
            const surface = await page.locator("#guide #guide-content").evaluate((el) => {
                const style = getComputedStyle(el);
                return {
                    background: style.backgroundColor,
                    blur: style.backdropFilter || style.getPropertyValue("-webkit-backdrop-filter"),
                };
            });
            expect(surface.background).not.toBe("rgba(0, 0, 0, 0)");
            expect(surface.background).not.toBe("transparent");
            expect(surface.blur).toContain("blur(12px)");
            await expect(page.locator("#guide #guide-inner-content")).toHaveCSS("overscroll-behavior-y", "contain");
            await expect(page.locator("#guide ytd-guide-renderer")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

            await page.mouse.move(120, 240);
            await page.mouse.wheel(0, 900);
            await expect
                .poll(() => page.locator("#guide #guide-inner-content").evaluate((el) => el.scrollTop))
                .toBeGreaterThan(0);
            // * The page behind (300vh tall) must not scroll and the surface box must not move.
            expect(await page.evaluate(() => window.scrollY)).toBe(0);
            expect((await scrollViewport(page)).top).toBeCloseTo(GUIDE_TOP, 0);
        });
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
