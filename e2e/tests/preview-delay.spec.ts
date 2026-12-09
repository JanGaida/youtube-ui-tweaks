import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { test, expect } from "@playwright/test";
import { injectGmPolyfill, injectUserscriptAfterLoad } from "../helpers/userscript";

/**
 * Preview-delay E2E — the hover delay must survive an overlay → same-card re-entry (thumbnail ↔
 * title/metadata) on the SAME video card.
 *
 * YouTube's inline preview is a body-level overlay (`#video-preview`) that intercepts pointer
 * events. The fixture carries no preview element, so the test injects a stand-in exactly over the
 * first thumbnail: the feature's gate (`visibility: hidden`) hides it during the delay, and it
 * intercepts the pointer once the gate lifts — reproducing the boundary events of the real site.
 *
 * ! Requires a prior `npm run build` (the userscript is injected from `dist/`).
 * ! One-shot `count()`/`getAttribute()` assertions: the buggy behavior re-arms the delay, so a
 *   retrying assertion would pass again once the restarted timer fires.
 */

const FIXTURE = "/home-grid-item.fixture.html";
const FIXTURE_PATH = resolve(process.cwd(), "src/lib/core/__fixtures__/home-grid-item.fixture.html");
const ITEM = "ytd-rich-item-renderer";
const TITLE = ".ytLockupMetadataViewModelTitle";
const GATE = "html[data-yt-tweaks-preview-gate]";
const MARKER = "data-yt-tweaks-preview";
const DELAY_MS = 1000;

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
}

const describeFixture = existsSync(FIXTURE_PATH) ? test.describe : test.describe.skip;

describeFixture("preview-delay hover", () => {
    test("overlay re-entry onto the same card keeps the visible preview", async ({ page }) => {
        await openWithSeeds(page, { previewDelay: { preset: "custom", customMs: DELAY_MS } });

        const item = page
            .locator(ITEM)
            .filter({ has: page.locator(TITLE) })
            .first();
        await item.scrollIntoViewIfNeeded();
        const thumb = item.locator("yt-thumbnail-view-model").first();
        const title = item.locator(TITLE).first();

        const thumbBox = await thumb.boundingBox();
        const titleBox = await title.boundingBox();
        expect(thumbBox, "thumbnail has no layout box").not.toBeNull();
        expect(titleBox, "title has no layout box").not.toBeNull();
        if (!thumbBox || !titleBox) return;

        // * Body-level preview stand-in over the thumbnail (YouTube's #video-preview shape).
        await page.evaluate(
            ({ x, y, width, height }) => {
                const preview = document.createElement("div");
                preview.id = "video-preview";
                preview.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:${width}px;height:${height}px;z-index:2147483647;background:rgba(0,0,0,0.01);pointer-events:auto`;
                preview.appendChild(document.createElement("video"));
                document.body.appendChild(preview);
            },
            { x: thumbBox.x, y: thumbBox.y, width: thumbBox.width, height: thumbBox.height },
        );

        // * Armed at boot without gating: the attribute appears only while a delay is pending.
        expect(await item.getAttribute(MARKER)).toBe("armed");
        expect(await page.locator(GATE).count()).toBe(0);

        // * Hover the title: the preview stand-in covers the thumbnail and is visible from boot
        //   (the gate only exists while a delay is pending), so a thumbnail-first move would be
        //   swallowed by the overlay. The timer runs and marks the item "shown".
        // ! The gate attribute itself is transient — its set/remove transition is pinned by the
        //   jsdom tests; here the marker proves the enter → gate → timer path ran.
        const titleCenter = { x: titleBox.x + titleBox.width / 2, y: titleBox.y + titleBox.height / 2 };
        const thumbCenter = { x: thumbBox.x + thumbBox.width / 2, y: thumbBox.y + thumbBox.height / 2 };
        await page.mouse.move(titleCenter.x, titleCenter.y);
        await expect(item).toHaveAttribute(MARKER, "shown", { timeout: 4000 });
        await expect(page.locator(GATE)).toHaveCount(0);

        // * Move onto the thumbnail (the visible overlay grabs the pointer) and back to the title.
        //   This overlay → same-card re-entry must neither re-arm the gate nor restart the delay.
        await page.mouse.move(thumbCenter.x, thumbCenter.y, { steps: 8 });
        await page.waitForTimeout(80);
        await page.mouse.move(titleCenter.x, titleCenter.y, { steps: 8 });
        await page.waitForTimeout(80);
        expect(await page.locator(GATE).count(), "gate re-armed on overlay → title").toBe(0);
        expect(await item.getAttribute(MARKER)).toBe("shown");

        // * Genuine leave (gutter at title height, away from the overlay) + re-entry onto the
        //   title must restart the delay — the guard must not swallow real card hovers.
        const itemBox = await item.boundingBox();
        expect(itemBox, "item has no layout box").not.toBeNull();
        if (!itemBox) return;
        const titleY = titleBox.y + titleBox.height / 2;
        await page.mouse.move(itemBox.x + itemBox.width + 4, titleY, { steps: 4 });
        await page.waitForTimeout(40);
        await page.mouse.move(titleCenter.x, titleY, { steps: 4 });
        await expect(item).toHaveAttribute(MARKER, "pending");
        await expect(item).toHaveAttribute(MARKER, "shown", { timeout: 4000 });
        await expect(page.locator(GATE)).toHaveCount(0);
    });
});
