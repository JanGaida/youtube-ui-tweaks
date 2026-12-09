import { test, expect } from "@playwright/test";
import { openFixtureWithUserscript } from "../helpers/userscript";
import { copyFor, openPanelViaCommand, readGuiLocale } from "../helpers/i18n";
import { waitForContentSettled } from "../helpers/waits";

/**
 * Field anatomy E2E — every Field row carries a description and renders it before
 * the control; the palette searches section, field and option descriptions (ADR 0023).
 */

const FIXTURE = "/home-grid-item.fixture.html";

const CATEGORY_IDS = [
    "video-item",
    "menubar",
    "guide-sidebar",
    "feed-chips",
    "startpage",
    "history",
    "ads-promotions",
    "watch-page",
    "custom",
    "system",
] as const;

async function openPanel(page: import("@playwright/test").Page): Promise<void> {
    await openFixtureWithUserscript(page, FIXTURE, false);
    await openPanelViaCommand(page);
    await expect(page.locator(".yt-tweaks-panel")).toBeVisible({ timeout: 5000 });
}

test.describe("field descriptions", () => {
    test("every field row shows a description before its control", async ({ page }) => {
        await openPanel(page);

        for (const catId of CATEGORY_IDS) {
            if (await page.locator('[data-act="cat-back"]').count()) {
                await page.locator('[data-act="cat-back"]').click();
                await waitForContentSettled(page);
            }
            await page.locator(`[data-act="cat-open"][data-cat="${catId}"]`).click();
            await expect(page.locator(".yt-tweaks-field").first()).toBeVisible();

            const rows = await page.locator(".yt-tweaks-field").evaluateAll((elements) =>
                elements.map((el) => {
                    const desc = el.querySelector(".yt-tweaks-field-desc");
                    const control = el.querySelector(".yt-tweaks-field-control");
                    return {
                        label: el.querySelector(".yt-tweaks-field-label")?.textContent?.trim() ?? "",
                        desc: desc?.textContent?.trim() ?? "",
                        descBeforeControl: Boolean(
                            desc && control && desc.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING,
                        ),
                    };
                }),
            );

            expect(rows.length, `${catId}: no field rows`).toBeGreaterThan(0);
            for (const row of rows) {
                expect(row.desc, `${catId}: ${row.label} has no description`).not.toBe("");
                expect(row.descBeforeControl, `${catId}: ${row.label} description is not before the control`).toBe(
                    true,
                );
            }
        }

        // * The option subtitle was removed from the control; the field description replaced it.
        await expect(page.locator(".yt-tweaks-seg-desc")).toHaveCount(0);
    });

    test("palette searches section, field and option descriptions", async ({ page }) => {
        await openPanel(page);
        await page.locator(".yt-tweaks-cat-card").first().click();

        const locale = await readGuiLocale(page);
        const copy = copyFor(locale);

        await page.keyboard.press("Control+k");
        await expect(page.locator(".yt-tweaks-palette")).toBeVisible();
        const input = page.locator(".yt-tweaks-palette-input");
        const firstItem = page.locator(".yt-tweaks-palette-item").first();

        // * Section description only.
        await input.fill(copy("sec.typography.desc"));
        await expect(firstItem).toContainText(/Typografie|Typography/);

        // * Field description only.
        await input.fill(copy("fielddesc.textShorten.views.roundMode"));
        await expect(firstItem).toContainText(/Aufrufe|Views/);

        // * Option description only (kept as search metadata).
        await input.fill(copy("optdesc.autosaveFast"));
        await expect(firstItem).toContainText(/Panel/);
    });
});
