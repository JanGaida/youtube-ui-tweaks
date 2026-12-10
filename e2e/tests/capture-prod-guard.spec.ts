import { test, expect } from "@playwright/test";
import { injectGmPolyfill, injectUserscriptAfterLoad } from "../helpers/userscript";

/**
 * Prod-build capture guard (2026-11-23): opening a fixture-capture launcher hash with the PROD
 * userscript installed must tell the user to install the dev build, instead of silently doing
 * nothing while `npm run fixtures:capture` waits for a batch that can never arrive.
 *
 * The E2E injects the prod artifact (`injectUserscriptAfterLoad(page, false)`), so this is the
 * real code path a user hits after a prod install.
 */

const FIXTURE = "/grid-thumbnail-row.fixture.html";
const TOKEN = "e14e0c8775fa2c9778d7ff56908ba408";
const HINT = "#yt-tweaks-capture-hint";

test("capture launcher hash + prod build shows the install hint", async ({ page }) => {
    await injectGmPolyfill(page);
    // * 4175 is an example value, not configuration — the port only has to parse from the hash.
    await page.goto(`${FIXTURE}#yt-tweaks-capture=4175.${TOKEN}`);
    await injectUserscriptAfterLoad(page, false);

    const hint = page.locator(HINT);
    await expect(hint).toBeVisible();
    await expect(hint).toContainText("Fixture capture requested");
    await expect(hint).toContainText("npm run build:dev && npm run install:dev");
});

test("a normal page load stays silent", async ({ page }) => {
    await injectGmPolyfill(page);
    await page.goto(FIXTURE);
    await injectUserscriptAfterLoad(page, false);

    await expect(page.locator(HINT)).toHaveCount(0);
});
