import { test, expect, type Page } from "@playwright/test";
import { openFixtureWithUserscript } from "../helpers/userscript";
import { openPanelViaCommand } from "../helpers/i18n";
import { waitForContentSettled } from "../helpers/waits";

/**
 * Panel navigation / keyboard E2E — the guide chip order follows the rendered group cards,
 * stepper buttons step exactly once per activation, and Tab stays inside the palette.
 */

const FIXTURE = "/home-grid-item.fixture.html";

const GUIDE_PREFIX = ["guide-verhalten", "guide-ausgeklappt", "guide-eingeklappt", "guide-group-order"];
const GUIDE_SUFFIX = ["guide-showmore"];

async function openPanel(page: Page): Promise<void> {
    await openFixtureWithUserscript(page, FIXTURE, false);
    await openPanelViaCommand(page);
    await expect(page.locator(".yt-tweaks-panel")).toBeVisible({ timeout: 5000 });
}

async function chipIds(page: Page): Promise<string[]> {
    return page
        .locator(".yt-tweaks-chip[data-chip]")
        .evaluateAll((elements) => elements.map((element) => element.getAttribute("data-chip") ?? ""));
}

async function sectionIds(page: Page): Promise<string[]> {
    return page
        .locator(".yt-tweaks-sections [data-section]")
        .evaluateAll((elements) => elements.map((element) => element.getAttribute("data-section") ?? ""));
}

test.describe("panel navigation", () => {
    test("guide chips follow the rendered group-card order and track reordering", async ({ page }) => {
        await openPanel(page);
        await page.locator('[data-act="cat-open"][data-cat="guide-sidebar"]').click();
        await expect(page.locator(".yt-tweaks-cat-title")).toBeVisible();

        const defaultOrder = [
            ...GUIDE_PREFIX,
            "guide-group-main",
            "guide-group-myYouTube",
            "guide-group-subscriptions",
            "guide-group-discover",
            "guide-group-moreFromYT",
            "guide-group-system",
            ...GUIDE_SUFFIX,
        ];
        await expect.poll(() => chipIds(page)).toEqual(defaultOrder);
        expect(await sectionIds(page)).toEqual(defaultOrder);

        // * Keyboard reorder of the group cards must move chips and scroll-spy scope with them.
        const handle = page.locator('[data-section="guide-group-order"] [data-row-id="main"] .yt-tweaks-dnd-handle');
        await handle.focus();
        await page.keyboard.press("ArrowDown");

        const reordered = [
            ...GUIDE_PREFIX,
            "guide-group-myYouTube",
            "guide-group-main",
            "guide-group-subscriptions",
            "guide-group-discover",
            "guide-group-moreFromYT",
            "guide-group-system",
            ...GUIDE_SUFFIX,
        ];
        await expect.poll(() => chipIds(page)).toEqual(reordered);
        expect(await sectionIds(page)).toEqual(reordered);
    });

    test("chip arrows re-attach after a single-chip category recreates the track", async ({ page }) => {
        await page.setViewportSize({ width: 352, height: 900 });
        await openPanel(page);

        // * startpage renders exactly one section, so the chip track (and its listeners) is absent.
        await page.locator('[data-act="cat-open"][data-cat="startpage"]').click();
        await expect(page.locator('[data-section="startpage-grid"]')).toBeVisible();
        await expect(page.locator(".yt-tweaks-chip")).toHaveCount(0);

        // * video-item rebuilds the track; the scroll listener must move the arrow states.
        await page.locator('[data-act="cat-back"]').click();
        await waitForContentSettled(page);
        await page.locator('[data-act="cat-open"][data-cat="video-item"]').click();
        await expect(page.locator(".yt-tweaks-chip")).toHaveCount(5);

        const prev = page.locator('[data-act="chips-prev"]');
        const next = page.locator('[data-act="chips-next"]');
        await expect(next).toBeVisible();
        await expect(prev).toBeDisabled();

        await next.click();
        await expect(prev).toBeEnabled();
        await prev.click();
        await expect(prev).toBeDisabled();
    });

    test("stepper buttons step exactly once per keyboard and pointer activation", async ({ page }) => {
        await openPanel(page);
        await page.locator('[data-act="cat-open"][data-cat="menubar"]').click();

        const stepper = page.locator('[data-field="styling.masthead.logoSpacing"]');
        const input = stepper.locator(".yt-tweaks-stepper-num");
        const plus = stepper.locator('[data-dir="1"]');

        const read = async (): Promise<number> => Number(await input.inputValue());
        const step = Number(await input.getAttribute("step"));
        expect(step).toBeGreaterThan(0);

        const before = await read();

        // * Keyboard activation produces only a click → one step.
        await plus.focus();
        await page.keyboard.press("Enter");
        await expect.poll(read).toBeCloseTo(before + step, 5);

        // * Pointer activation steps on pointerdown; the follow-up click must not double-step.
        await plus.click();
        await expect.poll(read).toBeCloseTo(before + step * 2, 5);
    });

    test("Tab from the last palette control wraps to the search input", async ({ page }) => {
        await openPanel(page);
        await page.keyboard.press("Control+k");
        await expect(page.locator(".yt-tweaks-palette")).toBeVisible();

        const input = page.locator(".yt-tweaks-palette-input");
        const close = page.locator(".yt-tweaks-palette-inputrow button");
        await close.focus();
        await expect(close).toBeFocused();

        await page.keyboard.press("Tab");
        await expect(input).toBeFocused();
    });
});
