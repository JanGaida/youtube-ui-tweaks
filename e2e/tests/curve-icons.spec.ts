import { test, expect } from "@playwright/test";
import { openFixtureWithUserscript } from "../helpers/userscript";
import { invokeGmCommand } from "../helpers/gm-polyfill";
import { copyFor, readGuiLocale } from "../helpers/i18n";

/**
 * Curve-icon E2E — the "Verlauf" (dim-watched step intensity) options render one decorative
 * axes glyph each; the three paths differ and the labels stay visible on a single row.
 */

const FIXTURE = "/home-grid-item.fixture.html";

async function openVideoItem(page: import("@playwright/test").Page): Promise<void> {
    await openFixtureWithUserscript(page, FIXTURE, false);
    await invokeGmCommand(page, "Einstellungen");
    await expect(page.locator(".yt-tweaks-panel")).toBeVisible({ timeout: 5000 });
    await page.locator('[data-act="cat-open"][data-cat="video-item"]').click();
}

test.describe("step intensity curve icons", () => {
    test("every option carries a distinct axes glyph next to its label", async ({ page }) => {
        await openVideoItem(page);
        const copy = copyFor(await readGuiLocale(page));

        const control = page.locator(".yt-tweaks-segfield").filter({ has: page.locator(".yt-tweaks-segopt-icon") });
        await expect(control).toHaveCount(1);

        const icons = control.locator(".yt-tweaks-segopt-icon");
        await expect(icons).toHaveCount(3);
        await expect(icons.first()).toHaveAttribute("aria-hidden", "true");

        const paths = await icons
            .locator("path")
            .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("d") ?? ""));
        expect(paths).toHaveLength(3);
        expect(new Set(paths).size).toBe(3);

        for (const key of ["opt.stepIntSubtle", "opt.stepIntMedium", "opt.stepIntStrong"] as const) {
            await expect(control.getByText(copy(key), { exact: true })).toBeVisible();
        }

        const tops = await control
            .locator(".yt-tweaks-segopt")
            .evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().top)));
        expect(new Set(tops).size).toBe(1);

        const box = await control.boundingBox();
        expect(box?.height ?? 0).toBeLessThanOrEqual(48);
    });
});
