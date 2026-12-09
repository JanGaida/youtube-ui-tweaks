import { expect, type Page } from "@playwright/test";

/**
 * Waits until the panel's navigation enter animation has finished.
 *
 * `App.svelte` flags `.yt-tweaks-content` with `.is-entering` for 160 ms on every navigation
 * (open category, back to start, chip jump). A control clicked while that animation runs can
 * lose its click under load, so specs that navigate again must settle first.
 *
 * @param page - The Playwright page with the panel already mounted.
 */
export async function waitForContentSettled(page: Page): Promise<void> {
    await expect(page.locator(".yt-tweaks-content")).not.toHaveClass(/is-entering/);
}
