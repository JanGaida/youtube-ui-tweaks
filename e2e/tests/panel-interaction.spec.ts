import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { openFixtureWithUserscript, injectUserscriptAfterLoad } from "../helpers/userscript";
import { invokeGmCommand } from "../helpers/gm-polyfill";
import { copyFor, copyPattern, filled, readGuiLocale } from "../helpers/i18n";
import { selectSegmented } from "../helpers/segmented";

/**
 * Panel-interaction E2E — verifies the settings panel mounts and a live-apply cycle works.
 *
 * Opens the panel via the "Einstellungen" menu command, then mutates a setting through the
 * store (simulating a user control change) and asserts the generated CSS updates to reflect
 * the new value. This exercises the store → observer → CSS re-injection path in a real browser.
 *
 * ! Uses the store singleton directly via evaluate (not a real UI click) to keep the test
 *   robust against panel DOM churn — the integration contract is store→observer→CSS, not
 *   pixel-level UI interaction.
 */

const FIXTURE = "/home-grid-item.fixture.html";

/**
 * Persists one dotted setting path through GM storage and reloads, so the next panel boot
 * starts from a known value (dot-notation is the store's own addressing scheme).
 *
 * @param page  - The Playwright page (fixture already loaded, polyfill installed).
 * @param path  - Dot path, e.g. "autoSyncBadge.mode".
 * @param value - Persisted value.
 */
async function seedSetting(page: Page, path: string, value: unknown): Promise<void> {
    await page.evaluate(
        ({ path: dotted, value: seeded }) => {
            const w = window as any;
            const settings = JSON.parse(w.GM_getValue("ytTweaksSettings", "{}"));
            const parts = dotted.split(".");
            let node = settings;
            for (const part of parts.slice(0, -1)) node = node[part] ??= {};
            node[parts[parts.length - 1]] = seeded;
            w.GM_setValue("ytTweaksSettings", JSON.stringify(settings));
        },
        { path, value },
    );
    await page.reload();
    await injectUserscriptAfterLoad(page);
}

test.describe("panel interaction", () => {
    test("panel mounts and is visible", async ({ page }) => {
        await openFixtureWithUserscript(page, FIXTURE, false);
        await invokeGmCommand(page, "Einstellungen");
        await expect(page.locator(".yt-tweaks-panel")).toBeVisible({ timeout: 5000 });
    });

    test("changing styling.titleSize re-injects CSS with the derived line height", async ({ page }) => {
        await openFixtureWithUserscript(page, FIXTURE, false);

        // * Read the default title size (1.35rem, derived line-height 1.85rem) as the baseline.
        const before = await page.locator("#yt-tweaks-css").textContent();
        expect(before).toContain("1.35rem");

        // * Mutate the setting via GM storage (persist + reload picks it up at boot).
        await page.evaluate(() => {
            const w = window as any;
            const current = JSON.parse(w.GM_getValue("ytTweaksSettings", "{}"));
            current.styling = current.styling || {};
            current.styling.titleSize = 1.65;
            w.GM_setValue("ytTweaksSettings", JSON.stringify(current));
        });

        // * Reload to pick up the persisted setting — the script reads GM_getValue at boot.
        await page.reload();
        await injectUserscriptAfterLoad(page, false);

        const after = await page.locator("#yt-tweaks-css").textContent();
        // * 1.65rem font-size derives the legacy xlarge line-height (2.25rem).
        expect(after).toContain("1.65rem");
        expect(after).toContain("2.25rem");
        expect(after).not.toContain("1.35rem");
    });

    test("segmented control applies a choice and stays keyboard reachable", async ({ page }) => {
        await openFixtureWithUserscript(page, FIXTURE, false);
        await invokeGmCommand(page, "Einstellungen");
        await page.locator('[data-act="cat-open"][data-cat="video-item"]').click();

        const copy = copyFor(await readGuiLocale(page));
        const avatarSection = page.getByRole("region", { name: copy("sec.meta-row") });
        const group = avatarSection.getByRole("radiogroup", { name: copy("field.avatarSize") });
        await expect(group).toBeVisible();
        await expect(group.getByRole("radio")).toHaveCount(5);
        await expect(group.getByRole("radio", { checked: true })).toHaveAccessibleName(copyPattern(copy, "opt.medium"));

        // * Wide panel: the five options fit one row, so no arrow pair is rendered.
        const sizeField = avatarSection.locator(".yt-tweaks-segfield").filter({ has: group });
        await expect(sizeField.locator('[data-act="seg-next"]')).toHaveCount(0);

        // * Equal control height: the suffix control (avatar size) and the plain one
        //   (title lines) must line up despite the second label line.
        const linesGroup = page.getByRole("radiogroup", { name: copy("field.titleMaxLines") });
        const sizeBox = await group.boundingBox();
        const linesBox = await linesGroup.boundingBox();
        expect(sizeBox).not.toBeNull();
        expect(linesBox).not.toBeNull();
        expect(Math.abs(sizeBox!.height - linesBox!.height)).toBeLessThanOrEqual(1);

        // * The radio input is pointer-events:none — the pill label is the hit target.
        await group.locator("label", { hasText: copy("opt.xlarge") }).click();
        await expect(group.getByRole("radio", { checked: true })).toHaveAccessibleName(copyPattern(copy, "opt.xlarge"));
        // * The store write re-injects the CSS; the style element's textContent is the signal.
        await expect
            .poll(() => page.locator("#yt-tweaks-css").evaluate((el) => el.textContent ?? ""))
            .toContain("64px");
    });

    test("boolean element fields render as two-state segmented controls", async ({ page }) => {
        await openFixtureWithUserscript(page, FIXTURE, false);
        await invokeGmCommand(page, "Einstellungen");
        await page.locator('[data-act="cat-open"][data-cat="video-item"]').click();

        const copy = copyFor(await readGuiLocale(page));
        const group = page.getByRole("radiogroup", { name: copy("field.avatarHide") });
        await expect(group).toBeVisible();
        await expect(group.getByRole("radio")).toHaveCount(2);
        await expect(group.getByRole("radio", { checked: true })).toHaveAccessibleName(copy("opt.hidden"));

        await group.locator("label", { hasText: copy("opt.visible") }).click();
        await expect(group.getByRole("radio", { checked: true })).toHaveAccessibleName(copy("opt.visible"));
        await expect
            .poll(() =>
                page.evaluate(() => {
                    const w = window as unknown as { GM_getValue: (key: string, def: string) => string };
                    return JSON.parse(w.GM_getValue("ytTweaksSettings", "{}")).styling?.avatar?.hide;
                }),
            )
            .toBe(false);
    });

    test("segmented rows stay on one line and scroll with the arrow pair", async ({ page }) => {
        // * 420 px viewport → the panel clamps to ~388 px, so the five long avatar-size labels
        //   cannot fit the single row and the scroller kicks in.
        await page.setViewportSize({ width: 420, height: 820 });
        await openFixtureWithUserscript(page, FIXTURE, false);
        // * Start at the first option so the track rests at scrollLeft 0 (deterministic arrows).
        await seedSetting(page, "styling.avatar.size", "xsmall");
        await invokeGmCommand(page, "Einstellungen");
        await page.locator('[data-act="cat-open"][data-cat="video-item"]').click();

        const copy = copyFor(await readGuiLocale(page));
        const avatarSection = page.getByRole("region", { name: copy("sec.meta-row") });
        const group = avatarSection.getByRole("radiogroup", { name: copy("field.avatarSize") });
        await expect(group).toBeVisible();
        const field = group.locator(
            "xpath=ancestor::*[contains(concat(' ', normalize-space(@class), ' '), ' yt-tweaks-segfield ')]",
        );
        const prev = field.locator('[data-act="seg-prev"]');
        const next = field.locator('[data-act="seg-next"]');

        // * Single row: every option shares one top edge and the control keeps one 40 px row.
        const tops = await group
            .locator(".yt-tweaks-segopt")
            .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
        expect(tops.length).toBe(5);
        expect(new Set(tops).size).toBe(1);
        const box = await group.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.height).toBeLessThanOrEqual(48);

        // * Overflow + arrow states: the row scrolls instead of wrapping.
        const metrics = await group.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
        expect(metrics.scroll).toBeGreaterThan(metrics.client + 1);
        await expect(prev).toBeVisible();
        await expect(next).toBeVisible();
        await expect(prev).toBeDisabled();
        await expect(next).toBeEnabled();

        // * Next pages the row; prev appears once the track left the start.
        const startX = (await group.locator(".yt-tweaks-segopt").first().boundingBox())!.x;
        await next.click();
        await expect.poll(() => group.evaluate((el) => el.scrollLeft)).toBeGreaterThan(1);
        await expect
            .poll(async () => (await group.locator(".yt-tweaks-segopt").first().boundingBox())!.x)
            .toBeLessThan(startX);
        await expect(prev).toBeEnabled();

        // * End of the row disables next (1 px threshold) and enables prev.
        await group.evaluate((el) => {
            el.scrollLeft = el.scrollWidth;
        });
        await expect(next).toBeDisabled();
        await expect(prev).toBeEnabled();

        await prev.click();
        await expect.poll(() => group.evaluate((el) => el.scrollLeft)).toBeLessThan(metrics.scroll - metrics.client);

        // * Left-button drag pans the row and must not select the pill under the cursor.
        await group.evaluate((el) => {
            el.scrollLeft = 0;
        });
        const checkedBeforeDrag = await group.getByRole("radio", { checked: true }).getAttribute("value");
        const dragBox = (await group.boundingBox())!;
        const dragY = dragBox.y + dragBox.height / 2;
        const dragFrom = dragBox.x + dragBox.width * 0.6;
        await page.mouse.move(dragFrom, dragY);
        await page.mouse.down();
        await page.mouse.move(dragFrom - 120, dragY, { steps: 6 });
        await page.mouse.up();
        await expect.poll(() => group.evaluate((el) => el.scrollLeft)).toBeGreaterThan(40);
        await expect(group.getByRole("radio", { checked: true })).toHaveAttribute("value", checkedBeforeDrag!);

        // * Suppression is one-shot: a plain click afterwards still selects.
        await selectSegmented(group, "small");
        await expect(group.getByRole("radio", { checked: true })).toHaveAttribute("value", "small");
    });

    test("segmented control reveals the checked option on open and on keyboard change", async ({ page }) => {
        await page.setViewportSize({ width: 420, height: 820 });
        await openFixtureWithUserscript(page, FIXTURE, false);
        // * Persist the last option before the panel boots.
        await seedSetting(page, "styling.avatar.size", "xlarge");
        await invokeGmCommand(page, "Einstellungen");
        await page.locator('[data-act="cat-open"][data-cat="video-item"]').click();

        const copy = copyFor(await readGuiLocale(page));
        const avatarSection = page.getByRole("region", { name: copy("sec.meta-row") });
        const group = avatarSection.getByRole("radiogroup", { name: copy("field.avatarSize") });
        await expect(group.getByRole("radio", { checked: true })).toHaveAccessibleName(copyPattern(copy, "opt.xlarge"));

        // * The checked option is inside the track viewport (revealed, not clipped).
        const checkedVisible = (track: HTMLElement): boolean => {
            const options = Array.from(track.querySelectorAll<HTMLElement>(".yt-tweaks-segopt"));
            const checked = options.find((option) => option.querySelector<HTMLInputElement>("input")?.checked);
            if (!checked) return false;
            const viewport = track.getBoundingClientRect();
            const box = checked.getBoundingClientRect();
            return box.left >= viewport.left - 1 && box.right <= viewport.right + 1;
        };
        await expect.poll(() => group.evaluate(checkedVisible)).toBe(true);
        expect(await group.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);

        // * Native radio arrow keys move the selection; the track follows into view.
        await group.locator('input[value="xlarge"]').evaluate((el) => (el as HTMLInputElement).focus());
        await page.keyboard.press("ArrowLeft");
        await expect(group.getByRole("radio", { checked: true })).toHaveAccessibleName(copyPattern(copy, "opt.large"));
        await expect.poll(() => group.evaluate(checkedVisible)).toBe(true);
    });

    test("autosave persists without closing the panel", async ({ page }) => {
        await openFixtureWithUserscript(page, FIXTURE, false);
        await invokeGmCommand(page, "Einstellungen");

        const copy = copyFor(await readGuiLocale(page));
        const autosave = page.locator('[data-act="autosave-speed"]');
        await expect(autosave).toBeVisible();
        const state = page.locator('[data-act="autosave-state"]');
        const footer = page.locator(".yt-tweaks-footnav");
        const rows = footer.locator(".yt-tweaks-util-row");

        // * Shared footer anatomy: one row per utility, no icon-only autosave control.
        await expect(rows).toHaveCount(4);
        await expect(rows.first()).toHaveAttribute("data-act", "refresh");
        await expect(autosave).toHaveClass(/yt-tweaks-util-row/);
        await expect(autosave).not.toHaveAttribute("title");

        // * Equal row heights, identical icon color and left alignment.
        const rowHeights = await rows.evaluateAll((elements) =>
            elements.map((element) => element.getBoundingClientRect().height),
        );
        expect(new Set(rowHeights).size).toBe(1);
        const iconColors = await footer
            .locator(".yt-tweaks-util-icon")
            .evaluateAll((elements) => elements.map((element) => getComputedStyle(element).color));
        expect(new Set(iconColors).size).toBe(1);
        const barLeft = await page
            .locator(".yt-tweaks-statusbar")
            .evaluate((element) => element.getBoundingClientRect().left);
        const navLeft = await footer.evaluate((element) => element.getBoundingClientRect().left);
        expect(navLeft - barLeft).toBeCloseTo(12, 0);

        // * The visible label mirrors the accessible name — no hover tooltip required.
        const label = await autosave.locator(".yt-tweaks-util-name").innerText();
        const ariaLabel = await autosave.getAttribute("aria-label");
        expect(label.length).toBeGreaterThan(0);
        expect(ariaLabel).toContain(label);
        // * Footer-only short label: the delay in seconds lives in the System segmented control.
        expect([copy("autosave.speed.fast"), copy("autosave.speed.normal"), copy("autosave.speed.slow")]).toContain(
            label,
        );

        // * 2000 → 5000 → 1000: two clicks leave the fastest step, keeping the wait short.
        await autosave.click();
        await autosave.click();
        await expect(autosave).toHaveAttribute("data-speed", "fast");
        await expect(state).toHaveAttribute("data-phase", "pending");

        await expect
            .poll(
                () =>
                    page.evaluate(() => {
                        const w = window as any;
                        return JSON.parse(w.GM_getValue("ytTweaksSettings", "{}")).gui?.autosaveDelayMs;
                    }),
                { timeout: 4000 },
            )
            .toBe(1000);

        // * Success feedback appears without any save/close action.
        await expect(state).toHaveAttribute("data-phase", "idle");
        await expect(state).toContainText(copyPattern(copy, "autosave.applied"));

        // * The panel is still open — persistence never depended on closing it.
        await expect(page.locator(".yt-tweaks-panel")).toBeVisible();
    });

    test("custom-columns stepper is hidden unless the preset is custom", async ({ page }) => {
        await openFixtureWithUserscript(page, FIXTURE, false);
        // * Deterministic baseline: a numeric preset (stepper must be absent).
        await seedSetting(page, "startpage.columnsPreset", "8");
        await invokeGmCommand(page, "Einstellungen");
        await page.locator('[data-act="cat-open"][data-cat="startpage"]').click();

        const copy = copyFor(await readGuiLocale(page));
        const presetGroup = page.getByRole("radiogroup", { name: copy("field.gridColumnsPreset") });
        const stepper = page.getByRole("textbox", { name: copy("field.gridCustomColumns") });
        await expect(presetGroup).toBeVisible();
        await expect(stepper).toHaveCount(0);

        await presetGroup.locator("label", { hasText: copy("opt.gridCustom") }).click();
        await expect(stepper).toHaveCount(1);

        await presetGroup.locator("label", { hasText: filled(copy, "opt.gridColumns", { n: 8 }) }).click();
        await expect(stepper).toHaveCount(0);
    });

    test("dynamic column mode injects media stairs (static does not)", async ({ page }) => {
        await openFixtureWithUserscript(page, FIXTURE, false);
        await seedSetting(page, "startpage.columnsPreset", "8");
        await seedSetting(page, "startpage.columnMode", "dynamic");

        // * 8 columns @ 1920 px → one @media range per stair (0..10 below the reference).
        const dynamicCss = await page.locator("#yt-tweaks-css").textContent();
        expect(dynamicCss).toContain("@media (max-width: 359px)");
        expect(dynamicCss).toContain("@media (min-width: 1800px)");
        expect(dynamicCss).toContain("--ytd-rich-grid-items-per-row: 5");

        // * Static mode drops the stairs and pins the configured count.
        await seedSetting(page, "startpage.columnMode", "static");
        const staticCss = await page.locator("#yt-tweaks-css").textContent();
        expect(staticCss).not.toContain("@media (max-width: 359px)");
        expect(staticCss).toContain("--ytd-rich-grid-items-per-row: 8");
    });
});
