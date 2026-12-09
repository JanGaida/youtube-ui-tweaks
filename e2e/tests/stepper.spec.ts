import { test, expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { openFixtureWithUserscript, injectUserscriptAfterLoad } from "../helpers/userscript";
import { invokeGmCommand } from "../helpers/gm-polyfill";
import { copyFor, readGuiLocale, type CopyFn } from "../helpers/i18n";

/**
 * Stepper E2E — the segmented material, the value-cell focus ring and the rem/px unit
 * toggle (ADR 0044).
 *
 * Opens the Masthead category (its spacing fields share the stepper with the avatar margin) and
 * asserts geometry, focus and the canonical-storage contract: switching the display unit
 * never changes the stored rem number.
 */

const FIXTURE = "/home-grid-item.fixture.html";

/** Opens the panel on the Masthead category. */
async function openMenubar(page: Page): Promise<CopyFn> {
    await openFixtureWithUserscript(page, FIXTURE, false);
    await invokeGmCommand(page, "Einstellungen");
    await expect(page.locator(".yt-tweaks-panel")).toBeVisible({ timeout: 5000 });
    await page.locator('[data-act="cat-open"][data-cat="menubar"]').click();
    return copyFor(await readGuiLocale(page));
}

/** Resolves a field row by its label or description text. */
function fieldByLabel(page: Page, label: string | RegExp): Locator {
    return page.locator(".yt-tweaks-field").filter({ hasText: label }).first();
}

/** Reads the persisted settings JSON from the GM polyfill. */
async function persistedSettings(page: Page): Promise<Record<string, any>> {
    return page.evaluate(() => JSON.parse((window as any).GM_getValue("ytTweaksSettings", "{}")));
}

test.describe("stepper material and units", () => {
    test("stepper rows carry the segmented material on their own field row", async ({ page }) => {
        const copy = await openMenubar(page);

        const field = fieldByLabel(page, copy("fielddesc.styling.masthead.logoSpacing"));
        await expect(field).toBeVisible();
        await expect(field).toHaveClass(/yt-tweaks-field--select/);

        const stepper = field.locator(".yt-tweaks-stepper");
        const stepperBox = await stepper.boundingBox();
        expect(stepperBox).not.toBeNull();
        expect(stepperBox!.width).toBeLessThanOrEqual(281);

        const style = await stepper.evaluate((element) => {
            const computed = getComputedStyle(element);
            return { radius: computed.borderTopLeftRadius, background: computed.backgroundColor };
        });
        expect(style.radius).toBe("9px");
        expect(style.background).toBe("rgb(24, 24, 24)");

        // * One control height: a stepper row and a segmented row in the same category line up.
        const segmentedBox = await page.locator(".yt-tweaks-segfield").first().boundingBox();
        expect(segmentedBox).not.toBeNull();
        expect(Math.abs(stepperBox!.height - segmentedBox!.height)).toBeLessThanOrEqual(1);
    });

    test("the focus ring spans the whole value cell, not the number input", async ({ page }) => {
        const copy = await openMenubar(page);

        const field = fieldByLabel(page, copy("fielddesc.styling.masthead.logoSpacing"));
        const input = field.locator(".yt-tweaks-stepper-num");
        await input.focus();

        const cell = await field.locator(".yt-tweaks-stepper-val").evaluate((element) => {
            const computed = getComputedStyle(element);
            return {
                outlineStyle: computed.outlineStyle,
                outlineWidth: computed.outlineWidth,
                width: element.getBoundingClientRect().width,
            };
        });
        expect(cell.outlineStyle).toBe("solid");
        expect(cell.outlineWidth).toBe("2px");
        expect(cell.width).toBeGreaterThan(80);

        // * The old mini ring around the 5ch input is gone.
        expect(await input.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe("none");
    });

    test("the rem/px toggle keeps the stored value canonical", async ({ page }) => {
        const copy = await openMenubar(page);

        const field = fieldByLabel(page, copy("fielddesc.styling.masthead.logoSpacing"));
        const input = field.locator(".yt-tweaks-stepper-num");
        const unitButton = field.locator("button.yt-tweaks-stepper-unit");

        await expect(unitButton).toHaveText("rem");
        await expect(input).toHaveValue("1.3");

        await unitButton.click();
        await expect(unitButton).toHaveText("px");
        await expect(input).toHaveValue("13");

        await expect.poll(async () => (await persistedSettings(page)).styling?.masthead?.logoSpacingUnit).toBe("px");
        // * Canonical storage is untouched by the display switch.
        expect((await persistedSettings(page)).styling.masthead.logoSpacing).toBe(1.3);

        // * The choice survives a reload.
        await page.reload();
        await injectUserscriptAfterLoad(page);
        await invokeGmCommand(page, "Einstellungen");
        const reloaded = fieldByLabel(page, copy("fielddesc.styling.masthead.logoSpacing"));
        await expect(reloaded.locator("button.yt-tweaks-stepper-unit")).toHaveText("px");
        await expect(reloaded.locator(".yt-tweaks-stepper-num")).toHaveValue("13");

        // * Toggling back restores the canonical notation.
        await reloaded.locator("button.yt-tweaks-stepper-unit").click();
        await expect(reloaded.locator("button.yt-tweaks-stepper-unit")).toHaveText("rem");
        await expect(reloaded.locator(".yt-tweaks-stepper-num")).toHaveValue("1.3");
    });

    test("single-unit steppers render a decorative unit cell", async ({ page }) => {
        const copy = await openMenubar(page);

        const field = fieldByLabel(page, copy("field.searchWidth"));
        const unit = field.locator(".yt-tweaks-stepper-unit");
        await expect(unit).toHaveCount(1);
        await expect(unit).toHaveText("vw");
        expect(await unit.evaluate((element) => element.tagName)).toBe("SPAN");
        await expect(field.locator("button.yt-tweaks-stepper-unit")).toHaveCount(0);
        expect(await unit.evaluate((element) => getComputedStyle(element).cursor)).toBe("default");
    });

    test("typography sizes are unit steppers (rem ↔ px, storage stays rem)", async ({ page }) => {
        await openFixtureWithUserscript(page, FIXTURE, false);
        await invokeGmCommand(page, "Einstellungen");
        await page.locator('[data-act="cat-open"][data-cat="video-item"]').click();

        const copy = copyFor(await readGuiLocale(page));
        const field = fieldByLabel(page, copy("field.titleSize"));
        const input = field.locator(".yt-tweaks-stepper-num");
        const unitButton = field.locator("button.yt-tweaks-stepper-unit");
        await expect(input).toHaveValue("1.35");
        await expect(unitButton).toHaveText("rem");

        await unitButton.click();
        await expect(unitButton).toHaveText("px");
        await expect(input).toHaveValue("13.5");
        await expect.poll(async () => (await persistedSettings(page)).styling?.titleSizeUnit).toBe("px");
        // * Canonical storage is untouched by the display switch.
        expect((await persistedSettings(page)).styling.titleSize).toBe(1.35);
    });

    test("the custom unit gap reveals a dedicated px stepper", async ({ page }) => {
        await openFixtureWithUserscript(page, FIXTURE, false);
        await invokeGmCommand(page, "Einstellungen");
        await page.locator('[data-act="cat-open"][data-cat="video-item"]').click();

        // * The views gap is the first "Gap between value and unit" segmented row.
        const copy = copyFor(await readGuiLocale(page));
        const gapField = page
            .locator(".yt-tweaks-field")
            .filter({ hasText: copy("field.viewsGapLabel") })
            .first();
        await gapField.locator("label", { hasText: copy("opt.gapCustom") }).click();

        const pxField = fieldByLabel(page, copy("field.viewsGapPx"));
        await expect(pxField).toBeVisible();
        const input = pxField.locator(".yt-tweaks-stepper-num");
        await expect(input).toHaveValue("4");

        await input.fill("7");
        await input.blur();
        await expect.poll(async () => (await persistedSettings(page)).textShorten?.viewsGap).toBe("custom");
        expect((await persistedSettings(page)).textShorten.viewsGapPx).toBe(7);
        await expect.poll(() => page.locator("#yt-tweaks-css").evaluate((el) => el.textContent ?? "")).toContain("7px");
    });
});
