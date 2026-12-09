import { test, expect } from "@playwright/test";
import { openFixtureWithUserscript } from "../helpers/userscript";
import { invokeGmCommand } from "../helpers/gm-polyfill";
import { selectSegmented } from "../helpers/segmented";

/**
 * Chip color E2E — the eight Filter-Chips color controls render one decorative swatch per
 * option, and the "custom" swatch follows the live hex value.
 */

const FIXTURE = "/home-grid-item.fixture.html";

async function openFeedChips(page: import("@playwright/test").Page): Promise<void> {
    await openFixtureWithUserscript(page, FIXTURE, false);
    await invokeGmCommand(page, "Einstellungen");
    await expect(page.locator(".yt-tweaks-panel")).toBeVisible({ timeout: 5000 });
    await page.locator('[data-act="cat-open"][data-cat="feed-chips"]').click();
}

test.describe("chip color swatches", () => {
    test("every option of the eight color controls carries a swatch", async ({ page }) => {
        await openFeedChips(page);

        const controls = page.locator(".yt-tweaks-segfield").filter({ has: page.locator(".yt-tweaks-segopt-swatch") });
        await expect(controls).toHaveCount(8);

        const counts = await controls.evaluateAll((elements) =>
            elements.map((el) => ({
                options: el.querySelectorAll(".yt-tweaks-segopt").length,
                swatches: el.querySelectorAll(".yt-tweaks-segopt-swatch").length,
                striped: el.querySelectorAll('[data-swatch="striped"]').length,
                custom: el.querySelectorAll('[data-swatch="custom"]').length,
            })),
        );

        for (const count of counts) {
            expect(count.options).toBe(10);
            expect(count.swatches).toBe(10);
            expect(count.striped).toBe(1);
            expect(count.custom).toBe(1);
        }
    });

    test("custom swatch follows the live hex value", async ({ page }) => {
        await openFeedChips(page);

        const control = page
            .locator(".yt-tweaks-segfield")
            .filter({ has: page.locator(".yt-tweaks-segopt-swatch") })
            .first();
        await selectSegmented(control, "custom");

        const customSwatch = control.locator('[data-seg-value="custom"] .yt-tweaks-segopt-swatch');
        await expect(customSwatch).toHaveAttribute("data-swatch", "custom");
        // * Default custom hex is #cc0000.
        await expect(customSwatch).toHaveCSS("background-color", "rgb(204, 0, 0)");

        await page.locator(".yt-tweaks-input:visible").first().fill("#ff0033");
        await expect(customSwatch).toHaveCSS("background-color", "rgb(255, 0, 51)");
    });
});
