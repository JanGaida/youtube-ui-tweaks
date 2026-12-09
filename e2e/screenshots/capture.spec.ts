import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { injectGmPolyfill, injectUserscriptAfterLoad } from "../helpers/userscript";
import { openPanelViaCommand } from "../helpers/i18n";
import { PANEL_UI_KEY, SETTINGS_KEY } from "../../src/lib/core/settings";

/**
 * README screenshot capture — run with `npm run screenshots` after a build.
 *
 * * Deterministic seed: English GUI, start page (all ten category cards), fixed panel
 *   width; the height is measured from the rendered content so no card is clipped and
 *   no vertical scrollbar appears.
 * * Only the panel is captured (locator screenshot): the synthetic YouTube shell behind
 *   it is never part of the committed image.
 * * No captured fixtures: the page is route-fulfilled, so a fresh clone can regenerate
 *   the asset without the gitignored personal DOM.
 * * Output: `assets/screenshots/settings-start.png` (committed README asset).
 */

const SCREENSHOT_DIR = resolve(process.cwd(), "assets", "screenshots");
const HOME_URL = "https://www.youtube.com/";
const PANEL_WIDTH = 940;
const VIEWPORT_HEIGHT = 1300;
const INITIAL_PANEL_HEIGHT = 760;

/** Real package version — the GM polyfill otherwise renders its 0.0.0 marker. */
const PACKAGE_VERSION = (
    JSON.parse(readFileSync(resolve(process.cwd(), "package.json"), "utf-8")) as { version: string }
).version;

/** Minimal YouTube shell: enough document structure for the boot, never screenshotted. */
function shell(): string {
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>YouTube</title>
<style>
  html, body { margin: 0; height: 100%; background: #0f0f0f; color: #f1f1f1; }
  ytd-app { display: block; height: 100%; }
  ytd-masthead { display: block; height: 56px; background: #0f0f0f; }
  #page-manager { display: block; padding: 24px; }
</style>
</head>
<body>
<ytd-app>
  <ytd-masthead></ytd-masthead>
  <div id="page-manager"></div>
</ytd-app>
</body>
</html>`;
}

/** Persisted panel UI state that opens on the start page with a fixed width. */
function panelUi(height: number): Record<string, string | number> {
    return { view: "start", activeCategory: "video-item", scrollTop: 0, width: PANEL_WIDTH, height };
}

/**
 * Boots the prod userscript on the synthetic home page and opens the settings panel.
 *
 * ! GM values are stored as JSON strings (the polyfill JSON-encodes once); the persisted
 *   panel state is only honored when `activeCategory` and `scrollTop` are present.
 */
async function bootPanel(page: Page): Promise<void> {
    await injectGmPolyfill(page);
    await page.route("https://www.youtube.com/**", (route) =>
        route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: shell() }),
    );
    await page.goto(HOME_URL);
    // * Motion off for the shot (the config-level `reducedMotion` option is not in this
    //   Playwright version's test options; the page API is).
    await page.emulateMedia({ reducedMotion: "reduce" });

    // * Set the version before the userscript reads it (status-bar version pill).
    await page.evaluate((version) => {
        const w = window as unknown as { GM_info?: { script?: { version?: string } } };
        if (w.GM_info?.script) w.GM_info.script.version = version;
    }, PACKAGE_VERSION);

    await page.evaluate(
        ({ settingsKey, panelKey, settings, panel }) => {
            const w = window as unknown as { GM_setValue: (key: string, value: string) => void };
            w.GM_setValue(settingsKey, JSON.stringify(settings));
            w.GM_setValue(panelKey, JSON.stringify(panel));
        },
        {
            settingsKey: SETTINGS_KEY,
            panelKey: PANEL_UI_KEY,
            settings: { gui: { locale: "en" } },
            panel: panelUi(INITIAL_PANEL_HEIGHT),
        },
    );

    await injectUserscriptAfterLoad(page, false);
    await openPanelViaCommand(page);
    await expect(page.locator(".yt-tweaks-panel")).toBeVisible({ timeout: 5000 });
}

/** Height the panel needs to show the full start page without scrolling. */
function measurePanelHeight(page: Page): Promise<number> {
    return page.evaluate(() => {
        const header = document.querySelector<HTMLElement>(".yt-tweaks-header");
        const status = document.querySelector<HTMLElement>(".yt-tweaks-statusbar");
        const content = document.querySelector<HTMLElement>(".yt-tweaks-content");
        if (!header || !status || !content) throw new Error("panel shell not mounted");
        return Math.ceil(
            header.getBoundingClientRect().height + status.getBoundingClientRect().height + content.scrollHeight + 2,
        );
    });
}

/** Closes the panel, re-seeds the measured height, and opens it again. */
async function reopenWithHeight(page: Page, height: number): Promise<void> {
    await page.locator(".yt-tweaks-close").click();
    await expect(page.locator(".yt-tweaks-panel")).toHaveCount(0);

    await page.evaluate(
        ({ panelKey, panel }) => {
            const w = window as unknown as { GM_setValue: (key: string, value: string) => void };
            w.GM_setValue(panelKey, JSON.stringify(panel));
        },
        { panelKey: PANEL_UI_KEY, panel: panelUi(height) },
    );

    await openPanelViaCommand(page);
    await expect(page.locator(".yt-tweaks-panel")).toBeVisible({ timeout: 5000 });
}

test("capture the settings start page", async ({ page }) => {
    mkdirSync(SCREENSHOT_DIR, { recursive: true });
    await bootPanel(page);

    const height = await measurePanelHeight(page);
    expect(height).toBeLessThanOrEqual(VIEWPORT_HEIGHT - 32);
    await reopenWithHeight(page, height);

    // * All ten cards fit: no vertical scroll inside the panel content.
    const content = page.locator(".yt-tweaks-content");
    const overflow = await content.evaluate((el) => el.scrollHeight - el.clientHeight);
    expect(overflow).toBeLessThanOrEqual(1);

    const panel = page.locator(".yt-tweaks-panel");
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    expect(Math.round(box!.width)).toBe(PANEL_WIDTH);
    expect(Math.round(box!.height)).toBe(height);

    // * The header icon is a build-inlined data URI; a failed request leaves naturalWidth 0.
    const icon = page.locator(".yt-tweaks-title-icon img");
    await expect(icon).toHaveJSProperty("complete", true);
    expect(await icon.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);

    // * The panel focuses its close button on mount; blur it so no focus ring is captured.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());

    // * True alpha outside the panel's 12 px rounded corners: the page and the modal
    //   backdrop are only visible inside the element screenshot's corner cut-outs. The
    //   outer box-shadow would bleed semi-transparent black into those corners, so it is
    //   dropped for the crop (it lies outside the panel box anyway).
    await page.addStyleTag({
        content:
            "html, body, ytd-app, ytd-masthead, #page-manager, .yt-tweaks-backdrop { background: transparent !important; }" +
            " .yt-tweaks-panel { box-shadow: none !important; }",
    });

    // * Let the 120 ms page-enter animation settle before the shot.
    await page.waitForTimeout(200);

    const path = resolve(SCREENSHOT_DIR, "settings-start.png");
    await panel.screenshot({ path, animations: "disabled", caret: "hide", omitBackground: true });
    console.log(`SETTINGS_SCREENSHOT=${path}`);
});
