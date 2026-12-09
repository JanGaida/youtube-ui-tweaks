import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { dirname, resolve } from "node:path";
import { mkdirSync } from "node:fs";
import { injectGmPolyfill, injectUserscriptAfterLoad } from "../helpers/userscript";
import { invokeGmCommand } from "../helpers/gm-polyfill";
import { copyFor, readGuiLocale } from "../helpers/i18n";

/**
 * History headings E2E — proves the built userscript actually renders the page-title icon and
 * the day divider (fixed lead + flexible trail) on a watch-history DOM, independent of a
 * logged-in YouTube session.
 *
 * ! The live page is not a reliable verification gate: Tampermonkey can keep an older
 *   installed artifact, and the fixture server is home-only (page detection is URL-based).
 *   This test fulfills `/feed/history` with a synthetic DOM that reproduces YouTube's
 *   column-based day header, then drives the real panel (and a seeded boot variant).
 *
 * * The screenshot is deliberately written to a stable path and attached to the test so the
 *   implementation agent can read the PNG and visually verify vertical alignment/color.
 */

const HISTORY_URL = "https://www.youtube.com/feed/history";

/** Minimal synthetic history page: page title, one day header, one content block. */
const HISTORY_HTML = `<!doctype html>
<html lang="de-DE">
<head>
<meta charset="utf-8">
<title>Wiedergabeverlauf</title>
<style>
    html, body { margin: 0; background: #0f0f0f; color: #fff; font-family: Roboto, Arial, sans-serif; }
    ytd-browse { display: block; padding: 24px; }
    #page-header h1 { font-size: 32px; line-height: 40px; margin: 0 0 16px; }
    ytd-item-section-renderer { display: block; margin-top: 24px; }
    ytd-item-section-header-renderer { display: flex; flex-direction: row; align-items: center; justify-content: space-between; }
    ytd-item-section-header-renderer > #header { display: flex; flex-direction: column; }
    #title { font-size: 20px; line-height: 28px; margin: 0 0 8px; font-weight: 700; }
    #contents { display: block; height: 80px; }
</style>
</head>
<body>
<ytd-masthead><div id="container"><div id="end"></div></div></ytd-masthead>
<ytd-browse page-subtype="history">
    <div id="page-header"><h1>Wiedergabeverlauf</h1></div>
    <ytd-item-section-renderer>
        <div id="header">
            <ytd-item-section-header-renderer>
                <div id="header">
                    <h2 id="title">Heute</h2>
                    <yt-formatted-string id="subtitle" is-empty></yt-formatted-string>
                </div>
                <div id="buttons"></div>
            </ytd-item-section-header-renderer>
        </div>
        <div id="contents"></div>
    </ytd-item-section-renderer>
</ytd-browse>
</body>
</html>`;

const TITLE = 'ytd-browse[page-subtype="history"] ytd-item-section-header-renderer #title';
const PAGE_TITLE = 'ytd-browse[page-subtype="history"] #page-header h1';
const DAY_HEADER = "ytd-item-section-header-renderer";

/** Opens the synthetic history page with the GM polyfill installed. */
async function openSyntheticHistory(page: Page): Promise<void> {
    await injectGmPolyfill(page);
    await page.route("https://www.youtube.com/**", (route) => {
        if (route.request().url() === HISTORY_URL) {
            return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: HISTORY_HTML });
        }
        return route.abort();
    });
    await page.goto(HISTORY_URL);
}

/** Reads the persisted history slice from the GM polyfill. */
async function persistedHistory(page: Page): Promise<Record<string, unknown>> {
    return page.evaluate(() => {
        const raw = (window as unknown as { GM_getValue: (key: string, def: string) => string }).GM_getValue(
            "ytTweaksSettings",
            "{}",
        );
        const parsed = JSON.parse(raw) as { history?: Record<string, unknown> };
        return parsed.history ?? {};
    });
}

/** Reads the injected stylesheet text. */
async function injectedCss(page: Page): Promise<string> {
    return (await page.locator("#yt-tweaks-css").textContent()) ?? "";
}

/** Saves and attaches a screenshot at a stable, readable path. */
async function capture(page: Page, artifact: string, flow: string): Promise<void> {
    const path = resolve(process.cwd(), "test-results", "history-headings", `${artifact}-${flow}.png`);
    mkdirSync(dirname(path), { recursive: true });
    await page.locator(DAY_HEADER).first().screenshot({ path });
    console.log(`HISTORY_HEADINGS_SCREENSHOT=${path}`);
    await test.info().attach(`${artifact}-${flow}.png`, { path, contentType: "image/png" });
}

/** Asserts the CSS is emitted, the DOM matches, and both divider segments have real geometry. */
async function assertRendered(page: Page): Promise<void> {
    await expect
        .poll(async () => injectedCss(page), { timeout: 5000 })
        .toContain("ytd-item-section-header-renderer #title::before");
    await expect
        .poll(async () => injectedCss(page), { timeout: 5000 })
        .toContain("ytd-item-section-header-renderer #title::after");
    await expect.poll(async () => injectedCss(page), { timeout: 5000 }).toContain("#ff0000");

    const title = page.locator(TITLE).first();
    await expect(title).toHaveCount(1);

    const metrics = await title.evaluate((el) => {
        const cs = getComputedStyle(el);
        const before = getComputedStyle(el, "::before");
        const after = getComputedStyle(el, "::after");
        const range = document.createRange();
        range.selectNodeContents(el);
        return {
            flexDirection: cs.flexDirection,
            flexGrow: cs.flexGrow,
            alignSelf: cs.alignSelf,
            width: el.getBoundingClientRect().width,
            textWidth: range.getBoundingClientRect().width,
            beforeContent: before.content,
            beforeWidth: before.width,
            beforeHeight: before.height,
            beforeBackground: before.backgroundColor,
            beforeMaskImage: before.maskImage,
            afterContent: after.content,
            afterHeight: after.height,
            afterBackground: after.backgroundColor,
        };
    });

    expect(metrics.flexDirection).toBe("row");
    expect(Number(metrics.flexGrow)).toBeGreaterThan(0);
    expect(metrics.alignSelf).toBe("stretch");
    expect(metrics.beforeContent).not.toBe("none");
    expect(metrics.beforeContent).not.toBe("normal");
    expect(Number.parseFloat(metrics.beforeWidth)).toBeGreaterThan(0);
    expect(metrics.beforeHeight).toBe("2px");
    expect(metrics.beforeBackground).toMatch(/rgb\(255,\s*0,\s*0\)|#ff0000/i);
    expect(metrics.beforeMaskImage).toBe("none");
    expect(metrics.afterContent).not.toBe("none");
    expect(metrics.afterContent).not.toBe("normal");
    expect(metrics.afterHeight).toBe("2px");
    expect(metrics.afterBackground).toMatch(/rgb\(255,\s*0,\s*0\)|#ff0000/i);
    expect(metrics.width).toBeGreaterThan(metrics.textWidth + 50);

    const pageTitleIcon = await page
        .locator(PAGE_TITLE)
        .first()
        .evaluate((el) => {
            return getComputedStyle(el, "::before").maskImage;
        });
    expect(pageTitleIcon).not.toBe("none");
}

const ARTIFACTS = [
    { dev: false, label: "prod" },
    { dev: true, label: "dev" },
] as const;

for (const artifact of ARTIFACTS) {
    test.describe(`history headings (${artifact.label})`, () => {
        test("real panel toggles persist and render the red line", async ({ page }) => {
            await openSyntheticHistory(page);
            await injectUserscriptAfterLoad(page, artifact.dev);

            await invokeGmCommand(page, "Einstellungen");
            await expect(page.locator(".yt-tweaks-panel")).toBeVisible({ timeout: 5000 });
            await page.locator('[data-act="cat-open"][data-cat="history"]').click();
            await page.locator('.yt-tweaks-chip[data-chip="history-headings"]').click();

            const copy = copyFor(await readGuiLocale(page));
            const region = page.getByRole("region", { name: copy("sec.history-headings") });

            const iconGroup = region.getByRole("radiogroup", { name: copy("field.historyTitleIcon") });
            await iconGroup.getByText(copy("opt.active"), { exact: true }).click();

            const dividerGroup = region.getByRole("radiogroup", { name: copy("field.historyDayDivider") });
            await dividerGroup.getByText(copy("opt.active"), { exact: true }).click();

            const colorGroup = region.getByRole("radiogroup", { name: copy("field.historyDayDividerColor") });
            await expect(colorGroup).toBeVisible();
            await colorGroup.getByText(copy("opt.youtubeRed"), { exact: true }).click();

            await expect
                .poll(async () => persistedHistory(page), { timeout: 8000 })
                .toMatchObject({ showTitleIcon: true, showDayDivider: true, dayDividerColor: "red" });

            await page.locator(".yt-tweaks-close").click();
            await expect(page.locator(".yt-tweaks-panel")).toBeHidden();

            await assertRendered(page);
            await capture(page, artifact.label, "panel");
        });

        test("seeded settings render the red line at boot", async ({ page }) => {
            await openSyntheticHistory(page);
            await page.evaluate(() => {
                const w = window as unknown as { GM_setValue: (key: string, value: string) => void };
                w.GM_setValue(
                    "ytTweaksSettings",
                    JSON.stringify({
                        history: {
                            showTitleIcon: true,
                            showDayDivider: true,
                            dayDividerColor: "red",
                        },
                    }),
                );
            });
            await injectUserscriptAfterLoad(page, artifact.dev);

            await assertRendered(page);
            await capture(page, artifact.label, "seeded");
        });
    });
}
