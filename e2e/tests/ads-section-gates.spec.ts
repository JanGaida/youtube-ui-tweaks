import { test, expect } from "@playwright/test";
import { openFixtureWithUserscript } from "../helpers/userscript";
import { invokeGmCommand } from "../helpers/gm-polyfill";
import { selectSegmented } from "../helpers/segmented";

/**
 * Ads & Promotions group mode — no header super-switch.
 *
 * The first row of each ads card is the three-state mode control. `show`/`hide` render only that
 * row (no disabled state); `granular` reveals the per-item rows. Switching back to `granular`
 * restores the stored item flags (virtual overwrite, no backup object).
 */

const FIXTURE = "/home-grid-item.fixture.html";

const GROUPS = [
    {
        id: "promo-hide",
        path: "promo",
        items: [
            "hidePremiumBanner",
            "hideBrandVideoPromo",
            "hideBigScreenAds",
            "hideFilmOffers",
            "hideSuggestedBy",
            "hideVideoProducts",
        ],
    },
    {
        id: "shelves",
        path: "shelves",
        items: [
            "hideDiscoverSection",
            "hideShortsShelf",
            "hideGameShelves",
            "hideDynamicGameShelves",
            "hidePlayablesShelf",
            "hideContinueWatchingShelf",
            "hideMixShelves",
        ],
    },
    { id: "survey", path: "survey", items: ["hideInlineSurvey", "hideRecommendationSurvey"] },
    { id: "membership", path: "membership", items: ["hideMemberOnly", "hideMemberButton"] },
] as const;

async function openAdsPage(page: import("@playwright/test").Page): Promise<void> {
    await openFixtureWithUserscript(page, FIXTURE, false);
    await invokeGmCommand(page, "Einstellungen");
    await expect(page.locator(".yt-tweaks-panel")).toBeVisible({ timeout: 5000 });
    await page.locator('[data-act="cat-open"][data-cat="ads-promotions"]').click();
}

test.describe("ads group mode", () => {
    test("default: only the mode row, hide selected, no header switch", async ({ page }) => {
        await openAdsPage(page);

        for (const group of GROUPS) {
            const card = page.locator(`[data-section="${group.id}"]`);
            const body = card.locator(".yt-tweaks-section-body");
            await expect(body, group.id).not.toHaveAttribute("inert", "");
            await expect(card.locator('[data-act="section-toggle"]'), group.id).toHaveCount(0);
            await expect(card.locator(".yt-tweaks-field"), group.id).toHaveCount(1);

            const mode = card.locator(`[data-field="ads.${group.path}.mode"]`);
            await expect(mode, group.id).toBeVisible();
            await expect(mode.locator('input[type="radio"]'), group.id).toHaveCount(3);
            await expect(mode.locator('[data-seg-value="hide"] input'), group.id).toBeChecked();
        }
    });

    test("granular reveals every item row and stays interactive", async ({ page }) => {
        await openAdsPage(page);

        for (const group of GROUPS) {
            const card = page.locator(`[data-section="${group.id}"]`);
            const mode = card.locator(`[data-field="ads.${group.path}.mode"]`);
            await selectSegmented(mode, "granular");

            await expect(card.locator(".yt-tweaks-field"), group.id).toHaveCount(1 + group.items.length);
            await expect(mode.locator('[data-seg-value="granular"] input'), group.id).toBeChecked();
            for (const item of group.items) {
                await expect(card.locator(`[data-field="ads.${group.path}.${item}"]`), item).toBeVisible();
            }
        }
    });

    test("granular → hide/show → granular restores the stored item choice", async ({ page }) => {
        await openAdsPage(page);

        const card = page.locator('[data-section="promo-hide"]');
        const mode = card.locator('[data-field="ads.promo.mode"]');
        const item = card.locator('[data-field="ads.promo.hidePremiumBanner"]');

        await selectSegmented(mode, "granular");
        await expect(item).toBeVisible();
        await selectSegmented(item, "false");
        await expect(item.locator('[data-seg-value="false"] input')).toBeChecked();

        await selectSegmented(mode, "hide");
        await expect(card.locator(".yt-tweaks-field")).toHaveCount(1);

        await selectSegmented(mode, "granular");
        await expect(item).toBeVisible();
        await expect(item.locator('[data-seg-value="false"] input')).toBeChecked();

        await selectSegmented(mode, "show");
        await expect(card.locator(".yt-tweaks-field")).toHaveCount(1);
        await expect(mode.locator('[data-seg-value="show"] input')).toBeChecked();
    });

    test("membership mode stays independent of promo mode", async ({ page }) => {
        await openAdsPage(page);

        const promo = page.locator('[data-section="promo-hide"] [data-field="ads.promo.mode"]');
        const membership = page.locator('[data-section="membership"] [data-field="ads.membership.mode"]');

        await selectSegmented(promo, "hide");
        await selectSegmented(membership, "show");

        await expect(promo.locator('[data-seg-value="hide"] input')).toBeChecked();
        await expect(membership.locator('[data-seg-value="show"] input')).toBeChecked();
        await expect(page.locator('[data-section="promo-hide"] .yt-tweaks-field')).toHaveCount(1);
        await expect(page.locator('[data-section="membership"] .yt-tweaks-field')).toHaveCount(1);
    });
});
