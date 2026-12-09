import { test, expect } from "@playwright/test";
import { openFixtureWithUserscript } from "../helpers/userscript";
import { invokeGmCommand } from "../helpers/gm-polyfill";

/**
 * Guide section toggles (toggle-1) — only real gates get a header toggle switch (ADR 0025).
 *
 * `guide.enabled` is the guide master (verhalten card) and disables the dependent guide
 * sections; each group card toggles `guide.entries.groups.hidden.<id>` with inverted
 * semantics (ON = group visible). Locale-tolerant: asserts state classes/attributes, not copy.
 */

const FIXTURE = "/home-grid-item.fixture.html";

async function openGuidePage(page: import("@playwright/test").Page): Promise<void> {
    await openFixtureWithUserscript(page, FIXTURE, false);
    await invokeGmCommand(page, "Einstellungen");
    await expect(page.locator(".yt-tweaks-panel")).toBeVisible({ timeout: 5000 });
    await page.locator('[data-act="cat-open"][data-cat="guide-sidebar"]').click();
}

test.describe("guide section toggles", () => {
    test("guide master toggle disables the dependent sections", async ({ page }) => {
        await openGuidePage(page);

        const verhalten = page.locator('[data-section="guide-verhalten"]');
        const showmore = page.locator('[data-section="guide-showmore"]');
        await expect(verhalten).not.toHaveClass(/is-off/);
        await expect(showmore).not.toHaveClass(/is-dep-disabled/);

        await verhalten.locator('[data-act="section-toggle"]').click();

        await expect(verhalten).toHaveClass(/is-off/);
        await expect(verhalten.locator('[data-act="section-toggle"]')).toHaveAttribute("aria-checked", "false");
        await expect(verhalten.locator(".yt-tweaks-section-body")).toHaveAttribute("inert", "");

        // * No own gate: dependents are dimmed + inert, but carry no header toggle.
        await expect(showmore).toHaveClass(/is-dep-disabled/);
        await expect(showmore).not.toHaveClass(/is-off/);
        await expect(showmore.locator('[data-act="section-toggle"]')).toHaveCount(0);
        await expect(showmore.locator(".yt-tweaks-section-body")).toHaveAttribute("inert", "");

        await expect(page.locator('[data-act="autosave-state"]')).toHaveAttribute("data-phase", "idle", {
            timeout: 6000,
        });
    });

    test("group header toggle is inverted and toggles only that group", async ({ page }) => {
        await openGuidePage(page);

        const main = page.locator('[data-section="guide-group-main"]');
        const subscriptions = page.locator('[data-section="guide-group-subscriptions"]');
        const mainToggle = main.locator('[data-act="section-toggle"]');

        // * Inverted gate: stored `false` (group visible) renders as an ON toggle.
        await expect(mainToggle).toHaveAttribute("aria-checked", "true");
        await expect(main).not.toHaveClass(/is-off/);

        await mainToggle.click();

        await expect(mainToggle).toHaveAttribute("aria-checked", "false");
        await expect(main).toHaveClass(/is-off/);
        await expect(main.locator(".yt-tweaks-section-body")).toHaveAttribute("inert", "");
        await expect(subscriptions).not.toHaveClass(/is-off/);

        await expect(page.locator('[data-act="autosave-state"]')).toHaveAttribute("data-phase", "idle", {
            timeout: 6000,
        });
    });

    test("ON state uses the M3 primaryContainer tone pair", async ({ page }) => {
        await openGuidePage(page);

        const mainToggle = page.locator('[data-section="guide-group-main"] [data-act="section-toggle"]');
        await expect(mainToggle).toHaveAttribute("aria-checked", "true");

        // * ON = primaryContainer track + primary handle/label (ADR 0058).
        await expect(mainToggle.locator(".yt-tweaks-section-toggle-track")).toHaveCSS(
            "background-color",
            "rgb(147, 0, 10)",
        );
        await expect(mainToggle.locator(".yt-tweaks-section-toggle-thumb")).toHaveCSS(
            "background-color",
            "rgb(255, 180, 171)",
        );
        await expect(mainToggle.locator(".yt-tweaks-section-toggle-label")).toHaveCSS("color", "rgb(255, 218, 214)");
    });
});
