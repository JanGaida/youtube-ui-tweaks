import { test, expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { openFixtureWithUserscript, injectUserscriptAfterLoad } from "../helpers/userscript";
import { invokeGmCommand } from "../helpers/gm-polyfill";
import { copyFor, readGuiLocale, type CopyFn } from "../helpers/i18n";
import { selectSegmented } from "../helpers/segmented";
import { waitForContentSettled } from "../helpers/waits";

/**
 * Watch-secondary E2E — arrangement mode + absolute width with real px/rem/vw units.
 *
 * Opens the Watch category in the panel and asserts the contract: the mode pins a native
 * arrangement (`dynamic` / `vertical` / `horizontal`) or the tab host (`tabs`), no upper width
 * limit, `0` persists as the hide value, the unit cell cycles px → rem → vw → px, and the
 * width field leaves while the column is full-width (`vertical`) or replaced by tabs.
 */

const FIXTURE = "/home-grid-item.fixture.html";

type LayoutMode = "dynamic" | "vertical" | "horizontal" | "tabs";

/**
 * Persistence polls get a wider budget than the 5 s default: the autosave debounce is ~2 s
 * and parallel workers can delay it further.
 */
const persistedExpect = expect.configure({ timeout: 10_000 });

/** Opens the panel on the watch-secondary section. */
async function openWatchSecondary(page: Page): Promise<CopyFn> {
    await openFixtureWithUserscript(page, FIXTURE, false);
    await invokeGmCommand(page, "Einstellungen");
    await expect(page.locator(".yt-tweaks-panel")).toBeVisible({ timeout: 5000 });
    await page.locator('[data-act="cat-open"][data-cat="watch-page"]').click();
    await waitForContentSettled(page);
    await page.locator('.yt-tweaks-chip[data-chip="watch-secondary"]').click();
    await waitForContentSettled(page);
    return copyFor(await readGuiLocale(page));
}

/** Resolves the width field row. */
function widthField(page: Page, label: string): Locator {
    return page.locator(".yt-tweaks-field").filter({ hasText: label }).first();
}

/**
 * Clicks an arrangement mode. Kept separate from {@link selectLayoutMode} so the persistence
 * wait is a single, documented step; callers always use the waiting variant because a rapid
 * second click can be swallowed while the segmented track reveals the first one.
 */
async function clickLayoutMode(page: Page, copy: CopyFn, mode: LayoutMode): Promise<void> {
    const modeField = page
        .locator(".yt-tweaks-field")
        .filter({ hasText: copy("field.secondaryLayoutMode") })
        .first();
    await selectSegmented(modeField, mode);
}

/** Switches the arrangement mode and waits for the debounced autosave to persist it. */
async function selectLayoutMode(page: Page, copy: CopyFn, mode: LayoutMode): Promise<void> {
    await clickLayoutMode(page, copy, mode);
    await persistedExpect.poll(async () => (await persisted(page)).layoutMode).toBe(mode);
}

/** Reads the persisted watchSecondary settings from the GM polyfill. */
async function persisted(page: Page): Promise<{
    layoutMode?: unknown;
    width?: unknown;
    widthUnit?: unknown;
    itemCount?: unknown;
    itemCountMode?: unknown;
    extrasMode?: unknown;
    enforce?: unknown;
    extraWidth?: unknown;
    extraWidthUnit?: unknown;
}> {
    return page.evaluate(() => {
        const settings = JSON.parse((window as any).GM_getValue("ytTweaksSettings", "{}"));
        return settings.watchSecondary ?? {};
    });
}

test.describe("watch-secondary width stepper", () => {
    test("starts at 402 px, has no upper limit, and persists 0", async ({ page }) => {
        const copy = await openWatchSecondary(page);
        await selectLayoutMode(page, copy, "horizontal");

        const field = widthField(page, copy("field.secondaryWidth"));
        await expect(field).toBeVisible();
        await expect(field).toHaveClass(/yt-tweaks-field--select/);

        const input = field.locator(".yt-tweaks-stepper-num");
        await expect(input).toHaveValue("402");
        await expect(input).not.toHaveAttribute("max");
        await expect(field.locator(".yt-tweaks-stepper-unit")).toHaveText("px");

        await input.fill("5000");
        await input.blur();
        await persistedExpect.poll(async () => (await persisted(page)).width).toBe(5000);
        await expect(field.locator('button.yt-tweaks-step-btn[data-dir="1"]')).toBeEnabled();

        await input.fill("0");
        await input.blur();
        await persistedExpect.poll(async () => (await persisted(page)).width).toBe(0);

        await page.reload();
        await injectUserscriptAfterLoad(page);
        await invokeGmCommand(page, "Einstellungen");
        await expect(widthField(page, copy("field.secondaryWidth"))).toBeVisible();
        await expect(widthField(page, copy("field.secondaryWidth")).locator(".yt-tweaks-stepper-num")).toHaveValue("0");
        expect((await persisted(page)).widthUnit).toBe("px");
    });

    test("cycles px → rem → vw → px and converts the number", async ({ page }) => {
        const copy = await openWatchSecondary(page);
        await selectLayoutMode(page, copy, "horizontal");

        const field = widthField(page, copy("field.secondaryWidth"));
        const input = field.locator(".yt-tweaks-stepper-num");
        const unit = field.locator("button.yt-tweaks-stepper-unit");

        // * px → rem: 402 px = 40.2 rem.
        await unit.click();
        await expect(unit).toHaveText("rem");
        await expect(input).toHaveValue("40.2");
        await persistedExpect.poll(async () => (await persisted(page)).widthUnit).toBe("rem");
        await persistedExpect.poll(async () => (await persisted(page)).width).toBe(40.2);

        // * rem → vw: 402 px converted with the current viewport width.
        const viewport = await page.evaluate(() => window.innerWidth);
        const expectedVw = Number((402 / (viewport / 100)).toFixed(4));
        await unit.click();
        await expect(unit).toHaveText("vw");
        await expect(input).toHaveValue(String(expectedVw));
        await persistedExpect.poll(async () => (await persisted(page)).widthUnit).toBe("vw");

        // * vw → px: back to the same pixel width.
        await unit.click();
        await expect(unit).toHaveText("px");
        await expect(input).toHaveValue("402");
        await persistedExpect.poll(async () => (await persisted(page)).widthUnit).toBe("px");
    });
});

test.describe("watch-secondary gutter settings", () => {
    const fieldByLabel = (page: Page, label: string) =>
        page.locator(".yt-tweaks-field").filter({ hasText: label }).first();

    test("defaults to enforced, persists extra width and cycles px → rem → px", async ({ page }) => {
        const copy = await openWatchSecondary(page);

        const enforce = fieldByLabel(page, copy("field.secondaryEnforce"));
        const extra = fieldByLabel(page, copy("field.secondaryExtraWidth"));
        await expect(enforce).toBeVisible();
        await expect(extra).toBeVisible();
        await expect(enforce.getByRole("radio", { checked: true })).toHaveAccessibleName(copy("opt.active"));

        const input = extra.locator(".yt-tweaks-stepper-num");
        const unit = extra.locator("button.yt-tweaks-stepper-unit");
        await expect(input).toHaveValue("0");
        await expect(unit).toHaveText("px");

        await input.fill("100");
        await input.blur();
        await persistedExpect.poll(async () => (await persisted(page)).extraWidth).toBe(100);
        await persistedExpect.poll(async () => (await persisted(page)).extraWidthUnit).toBe("px");
        await persistedExpect.poll(async () => (await persisted(page)).enforce).toBe(true);

        // * px → rem: the root font is 10px in the panel, so 100px = 10rem.
        await unit.click();
        await expect(unit).toHaveText("rem");
        await expect(input).toHaveValue("10");
        await persistedExpect.poll(async () => (await persisted(page)).extraWidthUnit).toBe("rem");

        // * rem → vw → px round-trips to the same pixel width.
        await unit.click();
        await expect(unit).toHaveText("vw");
        await persistedExpect.poll(async () => (await persisted(page)).extraWidthUnit).toBe("vw");
        await unit.click();
        await expect(unit).toHaveText("px");
        await expect(input).toHaveValue("100");
        await persistedExpect.poll(async () => (await persisted(page)).extraWidthUnit).toBe("px");

        await selectSegmented(enforce, "false");
        await persistedExpect.poll(async () => (await persisted(page)).enforce).toBe(false);
    });

    test("keeps both gutter fields visible in the vertical arrangement", async ({ page }) => {
        const copy = await openWatchSecondary(page);
        await selectLayoutMode(page, copy, "vertical");

        await expect(fieldByLabel(page, copy("field.secondaryEnforce"))).toBeVisible();
        await expect(fieldByLabel(page, copy("field.secondaryExtraWidth"))).toBeVisible();
    });
});

test.describe("watch-secondary arrangement mode", () => {
    // * The fixture page is detected as `home`, so the watch-only CSS is not emitted here —
    //   the rule text and the DOM pass are covered by the unit suites. This suite pins the
    //   panel contract: persistence and the width field's visibility per mode.
    test("shows the width field only in the horizontal arrangement", async ({ page }) => {
        const copy = await openWatchSecondary(page);

        const modeField = page
            .locator(".yt-tweaks-field")
            .filter({ hasText: copy("field.secondaryLayoutMode") })
            .first();
        await expect(modeField).toBeVisible();
        await expect(modeField.getByRole("radio", { checked: true })).toHaveAttribute("value", "dynamic");
        await expect(widthField(page, copy("field.secondaryWidth"))).toHaveCount(0);

        await selectLayoutMode(page, copy, "horizontal");
        await expect(widthField(page, copy("field.secondaryWidth"))).toBeVisible();

        await selectLayoutMode(page, copy, "vertical");
        await expect(widthField(page, copy("field.secondaryWidth"))).toHaveCount(0);
    });

    test("shows the width field again in the horizontal arrangement", async ({ page }) => {
        const copy = await openWatchSecondary(page);

        await selectLayoutMode(page, copy, "vertical");
        await expect(widthField(page, copy("field.secondaryWidth"))).toHaveCount(0);

        await selectLayoutMode(page, copy, "horizontal");

        const width = widthField(page, copy("field.secondaryWidth"));
        await expect(width).toBeVisible();
        await expect(width.locator(".yt-tweaks-stepper-num")).toBeEnabled();
    });

    test("keeps the stored mode across a reload", async ({ page }) => {
        const copy = await openWatchSecondary(page);
        await selectLayoutMode(page, copy, "vertical");

        await page.reload();
        await injectUserscriptAfterLoad(page);
        await invokeGmCommand(page, "Einstellungen");

        // * The panel restores the last category + section; no navigation clicks needed.
        const reloaded = page
            .locator(".yt-tweaks-field")
            .filter({ hasText: copy("field.secondaryLayoutMode") })
            .first();
        await expect(reloaded.getByRole("radio", { checked: true })).toHaveAttribute("value", "vertical");
        await expect(widthField(page, copy("field.secondaryWidth"))).toHaveCount(0);
    });

    test("replaces the width field with the extras setting in the tab view", async ({ page }) => {
        const copy = await openWatchSecondary(page);
        const fieldByLabel = (label: string) => page.locator(".yt-tweaks-field").filter({ hasText: label }).first();
        const modeField = fieldByLabel(copy("field.secondaryLayoutMode"));
        const extrasField = fieldByLabel(copy("field.secondaryExtrasMode"));

        await expect(extrasField).toHaveCount(0);

        await selectSegmented(modeField, "tabs");
        await persistedExpect.poll(async () => (await persisted(page)).layoutMode).toBe("tabs");
        await expect(widthField(page, copy("field.secondaryWidth"))).toHaveCount(0);
        await expect(extrasField).toBeVisible();
        await expect(extrasField.getByRole("radio", { checked: true })).toHaveAttribute("value", "above");

        await selectSegmented(extrasField, "tab");
        await persistedExpect.poll(async () => (await persisted(page)).extrasMode).toBe("tab");

        await page.reload();
        await injectUserscriptAfterLoad(page);
        await invokeGmCommand(page, "Einstellungen");

        const reloadedMode = page
            .locator(".yt-tweaks-field")
            .filter({ hasText: copy("field.secondaryLayoutMode") })
            .first();
        const reloadedExtras = page
            .locator(".yt-tweaks-field")
            .filter({ hasText: copy("field.secondaryExtrasMode") })
            .first();
        await expect(reloadedMode.getByRole("radio", { checked: true })).toHaveAttribute("value", "tabs");
        await expect(reloadedExtras).toBeVisible();
        await expect(reloadedExtras.getByRole("radio", { checked: true })).toHaveAttribute("value", "tab");
        await expect(widthField(page, copy("field.secondaryWidth"))).toHaveCount(0);
    });

    test("hides the extras setting again outside the tab view", async ({ page }) => {
        const copy = await openWatchSecondary(page);
        const fieldByLabel = (label: string) => page.locator(".yt-tweaks-field").filter({ hasText: label }).first();
        const extrasField = fieldByLabel(copy("field.secondaryExtrasMode"));

        await selectLayoutMode(page, copy, "tabs");
        await expect(extrasField).toBeVisible();

        await selectLayoutMode(page, copy, "vertical");
        await expect(extrasField).toHaveCount(0);
    });
});

test.describe("watch-secondary item limit panel", () => {
    /** Locates a panel field by its translated label. */
    const fieldByLabel = (page: Page, label: string) =>
        page.locator(".yt-tweaks-field").filter({ hasText: label }).first();

    test("shows the count fields only in the stacked/tab layouts", async ({ page }) => {
        const copy = await openWatchSecondary(page);
        const countField = fieldByLabel(page, copy("field.secondaryItemCount"));
        const countMode = fieldByLabel(page, copy("field.secondaryItemCountMode"));
        const refField = fieldByLabel(page, copy("field.secondaryItemBaseWidth"));

        // * dynamic: YouTube-native, no count or width controls.
        await expect(countField).toHaveCount(0);
        await expect(countMode).toHaveCount(0);
        await expect(refField).toHaveCount(0);

        // * vertical: count + mode visible; the reference width waits for dynamic mode.
        await selectLayoutMode(page, copy, "vertical");
        await expect(countField).toBeVisible();
        await expect(countMode).toBeVisible();
        await expect(refField).toHaveCount(0);

        await selectSegmented(countMode, "dynamic");
        await persistedExpect.poll(async () => (await persisted(page)).itemCountMode).toBe("dynamic");
        await expect(refField).toBeVisible();

        await expect(widthField(page, copy("field.secondaryWidth"))).toHaveCount(0);

        // * tabs: the count still controls the recommendations grid; the width stays hidden.
        await selectLayoutMode(page, copy, "tabs");
        await expect(countField).toBeVisible();
        await expect(countMode).toBeVisible();
        await expect(refField).toBeVisible();
        await expect(widthField(page, copy("field.secondaryWidth"))).toHaveCount(0);

        // * horizontal: count fields leave, the width field returns.
        await selectLayoutMode(page, copy, "horizontal");
        await expect(countField).toHaveCount(0);
        await expect(countMode).toHaveCount(0);
        await expect(refField).toHaveCount(0);
        await expect(widthField(page, copy("field.secondaryWidth"))).toBeVisible();
    });

    test("starts at 9, clamps to 1..10 and persists", async ({ page }) => {
        const copy = await openWatchSecondary(page);
        await selectLayoutMode(page, copy, "vertical");
        const field = fieldByLabel(page, copy("field.secondaryItemCount"));
        const input = field.locator(".yt-tweaks-stepper-num");

        await expect(input).toHaveValue("9");

        await input.fill("6");
        await input.blur();
        await persistedExpect.poll(async () => (await persisted(page)).itemCount).toBe(6);

        await input.fill("42");
        await input.blur();
        await persistedExpect.poll(async () => (await persisted(page)).itemCount).toBe(10);

        await page.reload();
        await injectUserscriptAfterLoad(page);
        await invokeGmCommand(page, "Einstellungen");
        await expect(
            fieldByLabel(page, copy("field.secondaryItemCount")).locator(".yt-tweaks-stepper-num"),
        ).toHaveValue("10");
    });
});
