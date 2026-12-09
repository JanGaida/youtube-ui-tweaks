import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { test, expect } from "@playwright/test";
import { injectGmPolyfill, injectUserscriptAfterLoad } from "../helpers/userscript";

/**
 * Watch-secondary playlist split E2E against the captured wide playlist watch page.
 *
 * Pins the parts jsdom cannot verify: the metadata block and the playlist panel really share
 * one row (description left, playlist right), recommendations/comments start below both, and
 * the native sidebar geometry is restored when the mode switches back to `dynamic`.
 *
 * ! The fixture is captured manually and gitignored, so this test skips on a fresh clone/CI.
 */
const FIXTURE = "/watch-flexy-playlist.fixture.html";
const FIXTURE_PATH = resolve(process.cwd(), "src/lib/core/__fixtures__/watch-flexy-playlist.fixture.html");

/** Seeds a layout mode, reloads and boots the userscript on the playlist fixture. */
async function reloadWithMode(
    page: import("@playwright/test").Page,
    layoutMode: "vertical" | "dynamic",
): Promise<void> {
    await page.evaluate((mode) => {
        const key = "ytTweaksSettings";
        const host = window as unknown as {
            GM_getValue: (k: string, d: string) => string;
            GM_setValue: (k: string, v: string) => void;
        };
        const settings = JSON.parse(host.GM_getValue(key, "{}"));
        settings.watchSecondary = { ...(settings.watchSecondary ?? {}), enabled: true, layoutMode: mode };
        host.GM_setValue(key, JSON.stringify(settings));
    }, layoutMode);
    await page.reload();
    await injectUserscriptAfterLoad(page);
}

test.describe("watch-secondary playlist split", () => {
    test.skip(!existsSync(FIXTURE_PATH), "wide playlist watch fixture not captured");

    test("places the playlist beside the metadata and restores the native sidebar", async ({ page }) => {
        await injectGmPolyfill(page);
        await page.goto(FIXTURE);
        await reloadWithMode(page, "vertical");
        await expect(page.locator("[data-yt-tweaks-secondary-split-playlist]")).toBeVisible({ timeout: 5000 });

        const geometry = await page.evaluate(() => {
            const container = document.querySelector<HTMLElement>("[data-yt-tweaks-secondary-split]")!;
            const metadata = container.querySelector<HTMLElement>("[data-yt-tweaks-secondary-split-meta]")!;
            const playlist = container.querySelector<HTMLElement>("[data-yt-tweaks-secondary-split-playlist]")!;
            const related = document.querySelector<HTMLElement>("#related")!;
            const comments = document.querySelector<HTMLElement>("ytd-comments#comments")!;
            const secondary = document.querySelector<HTMLElement>("#secondary")!;
            const metaRect = metadata.getBoundingClientRect();
            const playlistRect = playlist.getBoundingClientRect();
            const relatedRect = related.getBoundingClientRect();
            const commentsRect = comments.getBoundingClientRect();
            const containerRect = container.getBoundingClientRect();
            return {
                metadataTop: metaRect.top,
                playlistTop: playlistRect.top,
                metadataRight: metaRect.right,
                playlistLeft: playlistRect.left,
                playlistWidth: playlistRect.width,
                metadataBottom: metaRect.bottom,
                playlistBottom: playlistRect.bottom,
                relatedTop: relatedRect.top,
                commentsTop: commentsRect.top,
                relatedWidth: relatedRect.width,
                containerWidth: containerRect.width,
                secondaryDisplay: getComputedStyle(secondary).display,
                overflow: document.documentElement.scrollWidth - window.innerWidth,
            };
        });

        // * Same row: top-aligned and side by side (description left, playlist right).
        expect(Math.abs(geometry.metadataTop - geometry.playlistTop)).toBeLessThanOrEqual(2);
        expect(geometry.metadataRight).toBeLessThanOrEqual(geometry.playlistLeft + 1);
        expect(geometry.playlistWidth).toBeGreaterThanOrEqual(280);

        // * Media blocks start below the split and span the full container width.
        expect(geometry.relatedTop).toBeGreaterThanOrEqual(
            Math.max(geometry.metadataBottom, geometry.playlistBottom) - 2,
        );
        expect(geometry.commentsTop).toBeGreaterThanOrEqual(geometry.relatedTop - 2);
        expect(geometry.relatedWidth).toBeGreaterThanOrEqual(geometry.containerWidth - 24);
        expect(geometry.secondaryDisplay).toBe("none");
        expect(geometry.overflow).toBeLessThanOrEqual(1);

        // * Switching back to dynamic restores YouTube's own sidebar + playlist position.
        await reloadWithMode(page, "dynamic");
        await expect(page.locator("#secondary-inner ytd-playlist-panel-renderer")).toBeVisible({ timeout: 5000 });

        const restored = await page.evaluate(() => ({
            playlistInSecondary: Boolean(document.querySelector("#secondary-inner ytd-playlist-panel-renderer")),
            secondaryDisplay: getComputedStyle(document.querySelector<HTMLElement>("#secondary")!).display,
            splitMarkers: document.querySelectorAll("[data-yt-tweaks-secondary-split]").length,
        }));
        expect(restored.playlistInSecondary).toBe(true);
        expect(restored.secondaryDisplay).not.toBe("none");
        expect(restored.splitMarkers).toBe(0);
    });
});
