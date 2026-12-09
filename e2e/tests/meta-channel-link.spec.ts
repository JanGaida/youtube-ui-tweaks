import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { test, expect } from "@playwright/test";
import { injectGmPolyfill, injectUserscriptAfterLoad } from "../helpers/userscript";

/**
 * Meta-channel-link E2E — text-only hover highlight + channel navigation/menu.
 *
 * Synthetic fixture (local/gitignored) mirrors the live 2026-11-17 shapes:
 * - `#single`: one channel, real `/@first` anchor → full behavior.
 * - `#collab`: two plain channel names + native avatar stack → opens the collab menu.
 * - `#future`: first name linked, x+1 plain → row click targets the first, x+1 is a no-op.
 *
 * ! Requires a prior `npm run build` (the userscript is injected from `dist/`).
 */

const FIXTURE = "/lockup-meta-channel-link.fixture.html";
const FIXTURE_PATH = resolve(process.cwd(), "src/lib/core/__fixtures__/lockup-meta-channel-link.fixture.html");
const ROW_MARKER = "data-yt-tweaks-meta-channel-row";
const LINK_MARKER = "data-yt-tweaks-meta-channel-link";
const COLLAB_MARKER = "data-yt-tweaks-meta-channel-collab";
const TEXT_SELECTOR = ".ytContentMetadataViewModelMetadataText";

/** Seeds partial settings before boot and injects the prod userscript. */
async function openWithSeeds(page: import("@playwright/test").Page, seeds: Record<string, unknown>): Promise<void> {
    await injectGmPolyfill(page);
    await page.goto(FIXTURE);
    await page.evaluate((json) => {
        (window as unknown as { GM_setValue: (key: string, value: string) => void }).GM_setValue(
            "ytTweaksSettings",
            json,
        );
    }, JSON.stringify(seeds));
    await injectUserscriptAfterLoad(page, false);
    await page.evaluate(() => document.documentElement.setAttribute("dark", ""));
}

const describeFixture = existsSync(FIXTURE_PATH) ? test.describe : test.describe.skip;

describeFixture("meta-channel-link", () => {
    test("marks linked and collab rows, emits text-only highlight CSS", async ({ page }) => {
        await openWithSeeds(page, { metaChannelLink: { enabled: true } });

        await expect(page.locator(`#single [${ROW_MARKER}]`)).toHaveCount(1);
        await expect(page.locator(`#single [${LINK_MARKER}]`)).toHaveCount(1);
        await expect(page.locator(`#collab [${ROW_MARKER}]`)).toHaveCount(1);
        await expect(page.locator(`#collab [${COLLAB_MARKER}]`)).toHaveCount(1);
        await expect(page.locator(`#collab [${LINK_MARKER}]`)).toHaveCount(0);
        await expect(page.locator(`#future [${ROW_MARKER}]`)).toHaveCount(1);
        await expect(page.locator(`#future [${LINK_MARKER}]`)).toHaveCount(1);

        const css = await page.locator("#yt-tweaks-css").textContent();
        const featureCss = (css ?? "")
            .split("\n")
            .filter((line) => line.includes(".ytContentMetadataViewModelMetadataRow"))
            .join("\n");
        expect(css).toContain(".ytContentMetadataViewModelMetadataRow:hover");
        expect(featureCss).toContain("var(--yt-spec-text-primary");
        expect(featureCss).not.toContain("Highlight");
        expect(featureCss).not.toContain("background");
    });

    test("hover changes only the text color", async ({ page }) => {
        await openWithSeeds(page, { metaChannelLink: { enabled: true } });

        const row = page.locator("#single .ytContentMetadataViewModelMetadataRow");
        const text = page.locator("#single a.ytAttributedStringLink");
        expect(await page.evaluate(() => document.documentElement.hasAttribute("dark"))).toBe(true);
        const before = await text.evaluate((el) => getComputedStyle(el).color);
        expect(before).toBe("rgb(96, 96, 96)");

        await row.hover();

        const after = await text.evaluate((el) => getComputedStyle(el).color);
        expect(after).toBe("rgb(241, 241, 241)");
        const viewsColor = await page.locator('#single [data-views="1"]').evaluate((el) => getComputedStyle(el).color);
        expect(viewsColor).toBe("rgb(241, 241, 241)");
        const background = await row.evaluate((el) => getComputedStyle(el).backgroundColor);
        expect(background === "rgba(0, 0, 0, 0)" || background === "transparent").toBe(true);
    });

    test("row click opens the first channel", async ({ page }) => {
        await page.route("**/@first", (route) =>
            route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>ok</title>" }),
        );
        await openWithSeeds(page, { metaChannelLink: { enabled: true } });

        await page.locator('#single [data-views="1"]').click();
        await page.waitForURL("**/@first");
        expect(page.url()).toContain("/@first");
    });

    test("collab row click opens the native avatar-stack menu", async ({ page }) => {
        await openWithSeeds(page, { metaChannelLink: { enabled: true } });
        const before = page.url();

        await page.evaluate(() => {
            const stack = document.querySelector("#collab-wrap yt-avatar-stack-view-model");
            (window as unknown as { __collabClicks: number }).__collabClicks = 0;
            stack?.addEventListener("click", () => {
                (window as unknown as { __collabClicks: number }).__collabClicks += 1;
            });
        });

        await page.locator('#collab [data-views="1"]').click();
        await expect
            .poll(() => page.evaluate(() => (window as unknown as { __collabClicks: number }).__collabClicks), {
                timeout: 2000,
            })
            .toBe(1);
        expect(page.url()).toBe(before);
    });

    test("click on plain channel x+1 is consumed without navigation", async ({ page }) => {
        await openWithSeeds(page, { metaChannelLink: { enabled: true } });
        const before = page.url();

        await page.locator("#future .ytContentMetadataViewModelMetadataText").nth(1).click();
        // * Negative assertion: the consumed click must not produce a navigation. Race the
        //   navigation event against a bounded timeout instead of sleeping a fixed 250 ms.
        const navigated = await page
            .waitForEvent("framenavigated", { timeout: 250 })
            .then(() => true)
            .catch(() => false);
        expect(navigated, "the consumed click must not navigate").toBe(false);
        expect(page.url()).toBe(before);
    });

    test("disabled: no markers, no hover color change", async ({ page }) => {
        await openWithSeeds(page, { metaChannelLink: { enabled: false } });

        await expect(page.locator(`[${ROW_MARKER}]`)).toHaveCount(0);

        const row = page.locator("#single .ytContentMetadataViewModelMetadataRow");
        const text = page.locator("#single a.ytAttributedStringLink");
        await row.hover();

        const color = await text.evaluate((el) => getComputedStyle(el).color);
        const background = await row.evaluate((el) => getComputedStyle(el).backgroundColor);
        expect(color).toBe("rgb(96, 96, 96)");
        expect(background === "rgba(0, 0, 0, 0)" || background === "transparent").toBe(true);
    });
});
