import { test, expect, type Page } from "@playwright/test";
import { openFixtureWithUserscript } from "../helpers/userscript";
import { invokeGmCommand } from "../helpers/gm-polyfill";

/**
 * Panel-geometry E2E — verifies the movable/resizable settings dialog.
 *
 * Covers the pointer wiring (header drag, corner resize), the hard min/max caps, and the
 * PanelUiState restore path. Uses a 1600×1200 viewport so the default 1120×760 panel has
 * room to grow in both axes (the Desktop Firefox default 1280×720 already caps the height).
 */

const FIXTURE = "/home-grid-item.fixture.html";

interface Box {
    x: number;
    y: number;
    width: number;
    height: number;
}

/** Opens the settings panel through the registered menu command. */
async function openPanel(page: Page): Promise<void> {
    await invokeGmCommand(page, "Einstellungen");
    await expect(page.locator(".yt-tweaks-panel")).toBeVisible({ timeout: 5000 });
}

/** Returns the panel's border box (non-null after the visibility assertion). */
async function panelBox(page: Page): Promise<Box> {
    const box = await page.locator(".yt-tweaks-panel").boundingBox();
    expect(box).not.toBeNull();
    return box!;
}

/** Pointer drag from an absolute start point to an absolute end point. */
async function dragTo(page: Page, from: { x: number; y: number }, toX: number, toY: number): Promise<void> {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(toX, toY, { steps: 8 });
    await page.mouse.up();
}

/** Reads the persisted panel UI state (geometry lives outside the settings JSON). */
async function panelUi(page: Page): Promise<Record<string, number | string | undefined>> {
    return page.evaluate(() => JSON.parse((window as any).GM_getValue("ytTweaksPanelUi", "{}")));
}

test.describe("panel geometry", () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: 1600, height: 1200 });
        await openFixtureWithUserscript(page, FIXTURE, false);
        await openPanel(page);
    });

    test("moves via the header drag and persists the position", async ({ page }) => {
        const before = await panelBox(page);
        await dragTo(page, { x: before.x + 120, y: before.y + 20 }, before.x + 220, before.y + 100);

        const after = await panelBox(page);
        expect(Math.abs(after.x - (before.x + 100))).toBeLessThanOrEqual(2);
        expect(Math.abs(after.y - (before.y + 80))).toBeLessThanOrEqual(2);

        // * A drag must not produce a stray backdrop click.
        await expect(page.locator(".yt-tweaks-panel")).toBeVisible();

        const ui = await panelUi(page);
        expect(Math.abs(Number(ui.left) - after.x)).toBeLessThanOrEqual(2);
        expect(Math.abs(Number(ui.top) - after.y)).toBeLessThanOrEqual(2);
    });

    test("shows the bottom-right resize grip", async ({ page }) => {
        const background = await page
            .locator(".yt-tweaks-statusbar")
            .evaluate((element) => getComputedStyle(element, "::after").backgroundImage);
        expect(background).toContain("linear-gradient");
    });

    test("resizes from the south-east corner and restores the geometry", async ({ page }) => {
        const before = await panelBox(page);
        const handle = await page.locator(".yt-tweaks-rh.se").boundingBox();
        expect(handle).not.toBeNull();

        await dragTo(
            page,
            { x: handle!.x + handle!.width / 2, y: handle!.y + handle!.height / 2 },
            handle!.x + handle!.width / 2 + 80,
            handle!.y + handle!.height / 2 + 50,
        );

        const after = await panelBox(page);
        expect(after.width).toBeGreaterThan(before.width + 60);
        expect(after.height).toBeGreaterThan(before.height + 30);

        // * Close + reopen: geometry comes from PanelUiState, not the settings JSON.
        await page.locator(".yt-tweaks-close").click();
        await expect(page.locator(".yt-tweaks-panel")).toHaveCount(0);
        await openPanel(page);

        const restored = await panelBox(page);
        expect(Math.abs(restored.x - after.x)).toBeLessThanOrEqual(2);
        expect(Math.abs(restored.y - after.y)).toBeLessThanOrEqual(2);
        expect(Math.abs(restored.width - after.width)).toBeLessThanOrEqual(2);
        expect(Math.abs(restored.height - after.height)).toBeLessThanOrEqual(2);
    });

    test("stops hard at the viewport maximum", async ({ page }) => {
        const viewport = page.viewportSize()!;
        const handle = await page.locator(".yt-tweaks-rh.se").boundingBox();
        expect(handle).not.toBeNull();

        await dragTo(
            page,
            { x: handle!.x + handle!.width / 2, y: handle!.y + handle!.height / 2 },
            viewport.width - 1,
            viewport.height - 1,
        );

        const maxed = await panelBox(page);
        expect(maxed.x + maxed.width).toBeLessThanOrEqual(viewport.width - 15);
        expect(maxed.y + maxed.height).toBeLessThanOrEqual(viewport.height - 15);

        // * A second drag past the cap cannot change the size.
        const handleAgain = await page.locator(".yt-tweaks-rh.se").boundingBox();
        expect(handleAgain).not.toBeNull();
        await dragTo(
            page,
            { x: handleAgain!.x + handleAgain!.width / 2, y: handleAgain!.y + handleAgain!.height / 2 },
            viewport.width - 1,
            viewport.height - 1,
        );
        const capped = await panelBox(page);
        expect(Math.abs(capped.width - maxed.width)).toBeLessThanOrEqual(1);
        expect(Math.abs(capped.height - maxed.height)).toBeLessThanOrEqual(1);
    });

    test("stops hard at the minimum size", async ({ page }) => {
        const handle = await page.locator(".yt-tweaks-rh.se").boundingBox();
        expect(handle).not.toBeNull();

        await dragTo(page, { x: handle!.x + handle!.width / 2, y: handle!.y + handle!.height / 2 }, 1, 1);

        const mined = await panelBox(page);
        expect(Math.abs(mined.width - 320)).toBeLessThanOrEqual(1);
        expect(Math.abs(mined.height - 360)).toBeLessThanOrEqual(1);

        // * A second drag toward the top-left cannot shrink further.
        const handleAgain = await page.locator(".yt-tweaks-rh.se").boundingBox();
        expect(handleAgain).not.toBeNull();
        await dragTo(
            page,
            { x: handleAgain!.x + handleAgain!.width / 2, y: handleAgain!.y + handleAgain!.height / 2 },
            1,
            1,
        );
        const capped = await panelBox(page);
        expect(Math.abs(capped.width - mined.width)).toBeLessThanOrEqual(1);
        expect(Math.abs(capped.height - mined.height)).toBeLessThanOrEqual(1);
    });

    test("cycles the panel width through the breakpoint presets", async ({ page }) => {
        const chip = page.locator('[data-act="panel-size"]');
        await expect(chip).toBeEnabled();

        for (const width of [360, 420, 600, 1120]) {
            await chip.click();
            await expect.poll(async () => Math.round((await panelBox(page)).width)).toBe(width);
            await expect(chip).toHaveAttribute("aria-label", new RegExp(`${width}px`));

            const ui = await panelUi(page);
            expect(Math.abs(Number(ui.width) - width)).toBeLessThanOrEqual(1);

            const overflow = await page.locator(".yt-tweaks-header").evaluate((el) => el.scrollWidth - el.clientWidth);
            expect(overflow).toBeLessThanOrEqual(1);
        }
    });

    test("keeps the panel position and clamps it when the width grows", async ({ page }) => {
        const chip = page.locator('[data-act="panel-size"]');
        await chip.click();
        await expect.poll(async () => Math.round((await panelBox(page)).width)).toBe(360);

        const before = await panelBox(page);
        await dragTo(page, { x: before.x + 120, y: before.y + 20 }, page.viewportSize()!.width - 80, before.y + 20);
        const dragged = await panelBox(page);
        expect(dragged.x).toBeGreaterThan(before.x);

        await chip.click();
        const grown = await panelBox(page);
        expect(Math.round(grown.width)).toBe(420);
        expect(Math.abs(grown.height - dragged.height)).toBeLessThanOrEqual(1);
        expect(grown.x + grown.width).toBeLessThanOrEqual(page.viewportSize()!.width - 15);
    });

    test("skips presets that the viewport clamps to the current width", async ({ page }) => {
        await page.setViewportSize({ width: 1000, height: 900 });
        await expect.poll(async () => Math.round((await panelBox(page)).width)).toBe(968);

        const chip = page.locator('[data-act="panel-size"]');
        await chip.click();
        await expect.poll(async () => Math.round((await panelBox(page)).width)).toBe(360);
    });

    test("disables the size chip when every preset clamps to the same width", async ({ page }) => {
        await page.setViewportSize({ width: 380, height: 800 });
        await expect.poll(async () => Math.round((await panelBox(page)).width)).toBe(348);

        await expect(page.locator(".yt-tweaks-header-actions button")).toHaveCount(3);
        await expect(page.locator('[data-act="panel-size"]')).toBeDisabled();

        const overflow = await page.locator(".yt-tweaks-header").evaluate((el) => el.scrollWidth - el.clientWidth);
        expect(overflow).toBeLessThanOrEqual(1);
    });
});
