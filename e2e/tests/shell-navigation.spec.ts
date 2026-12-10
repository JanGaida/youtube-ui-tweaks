import { test, expect } from "@playwright/test";
import { openFixtureWithUserscript } from "../helpers/userscript";
import { invokeGmCommand } from "../helpers/gm-polyfill";
import { copyFor, copyPattern, filled, readGuiLocale, type CopyFn } from "../helpers/i18n";
import { selectSegmented } from "../helpers/segmented";

/**
 * v12 shell E2E — start page, category chips, palette jump, status line, refresh, session undo,
 * system card reset and the Escape ladder. Locale-tolerant (de/en dictionaries).
 */

const FIXTURE = "/home-grid-item.fixture.html";

async function openPanel(page: import("@playwright/test").Page): Promise<CopyFn> {
    await openFixtureWithUserscript(page, FIXTURE, false);
    await invokeGmCommand(page, "Einstellungen");
    await expect(page.locator(".yt-tweaks-panel")).toBeVisible({ timeout: 5000 });
    return copyFor(await readGuiLocale(page));
}

test.describe("v12 shell", () => {
    test("starts on the category cards and opens a category with chips", async ({ page }) => {
        await openPanel(page);

        await expect(page.locator(".yt-tweaks-start-title")).toBeVisible();
        await expect(page.locator(".yt-tweaks-cat-card")).toHaveCount(10);

        await page.locator(".yt-tweaks-cat-card").first().click();
        await expect(page.locator(".yt-tweaks-cat-title")).toBeVisible();
        await expect(page.locator(".yt-tweaks-chip")).toHaveCount(5);

        // * Chip jump scrolls the content and activates the chip.
        await page.locator('.yt-tweaks-chip[data-chip="meta-row"]').click();
        await expect(page.locator('.yt-tweaks-chip[data-chip="meta-row"]')).toHaveClass(/is-active/);
        expect(await page.locator(".yt-tweaks-content").evaluate((el) => el.scrollTop)).toBeGreaterThan(0);

        // * YouTube chip parity: no sliding pill; the active chip is the red fill accent.
        await expect(page.locator(".yt-tweaks-chip-pill")).toHaveCount(0);
        const activeStyle = await page.locator(".yt-tweaks-chip.is-active").evaluate((el) => {
            const style = getComputedStyle(el);
            return {
                background: style.backgroundColor,
                borderTopStyle: style.borderTopStyle,
                borderRadius: style.borderRadius,
                color: style.color,
                height: style.height,
                padding: style.padding,
                weight: style.fontWeight,
            };
        });
        expect(activeStyle.background).toBe("rgb(204, 0, 0)");
        expect(activeStyle.borderTopStyle).toBe("none");
        expect(activeStyle.borderRadius).toBe("8px");
        expect(activeStyle.color).toBe("rgb(255, 255, 255)");
        expect(activeStyle.height).toBe("32px");
        expect(activeStyle.padding).toBe("0px 12px");
        expect(activeStyle.weight).toBe("500");

        const inactiveStyle = await page
            .locator(".yt-tweaks-chip:not(.is-active)")
            .first()
            .evaluate((el) => {
                const style = getComputedStyle(el);
                return { background: style.backgroundColor, color: style.color };
            });
        expect(inactiveStyle.background).toBe("rgb(39, 39, 39)");
        expect(inactiveStyle.color).toBe("rgb(241, 241, 241)");

        // * The prototype's 1.7 stroke is part of the chip-bar CSS.
        await expect(page.locator(".yt-tweaks-secarrow svg").first()).toHaveAttribute("stroke-width", "1.7");
    });

    test("arrows scroll the chip track with the v12 step and end states", async ({ page }) => {
        // * Minimum panel (320 px): the five-chip menubar row overflows past the 120 px arrow
        //   floor, so the step itself is observable instead of the browser's max-scroll clamp.
        await page.setViewportSize({ width: 352, height: 900 });
        await openPanel(page);
        await page.locator(".yt-tweaks-cat-card").nth(1).click();

        const track = page.locator(".yt-tweaks-secindex-track");
        const prev = page.locator('[data-act="chips-prev"]');
        const next = page.locator('[data-act="chips-next"]');
        await expect(prev).toBeVisible();
        await expect(next).toBeVisible();
        await expect(prev).toBeDisabled();

        const metrics = await track.evaluate((el) => ({
            clientWidth: el.clientWidth,
            maxScroll: el.scrollWidth - el.clientWidth,
        }));
        // * Premise: enough overflow to observe the 120 px floor rather than a clamped scroll.
        expect(metrics.maxScroll).toBeGreaterThan(120);
        const expectedStep = Math.min(metrics.maxScroll, Math.max(120, metrics.clientWidth * 0.66));

        await next.click();
        await expect.poll(() => track.evaluate((el) => el.scrollLeft)).toBeGreaterThanOrEqual(expectedStep - 1);
        await expect.poll(() => track.evaluate((el) => el.scrollLeft)).toBeLessThanOrEqual(expectedStep + 1);
        await expect(prev).toBeEnabled();

        await prev.click();
        await expect.poll(() => track.evaluate((el) => el.scrollLeft)).toBeLessThanOrEqual(2);
        await expect(prev).toBeDisabled();
    });

    test("left-button drag pans the chip track without activating a chip", async ({ page }) => {
        // * Minimum panel (320 px): ≥160 px of overflow makes the full drag distance observable.
        await page.setViewportSize({ width: 352, height: 900 });
        await openPanel(page);
        await page.locator(".yt-tweaks-cat-card").nth(1).click();

        const track = page.locator(".yt-tweaks-secindex-track");
        const activeChip = page.locator(".yt-tweaks-chip.is-active");
        const activeBefore = await activeChip.getAttribute("data-chip");
        const maxScroll = await track.evaluate((el) => el.scrollWidth - el.clientWidth);
        expect(maxScroll).toBeGreaterThan(160);

        const box = (await track.boundingBox())!;
        const startX = box.x + box.width * 0.7;
        const y = box.y + box.height / 2;
        await page.mouse.move(startX, y);
        await page.mouse.down();
        await page.mouse.move(startX - 160, y, { steps: 8 });
        await expect(track).toHaveClass(/is-dragging/);
        await page.mouse.up();

        const expectedPan = Math.min(160, maxScroll);
        await expect.poll(() => track.evaluate((el) => el.scrollLeft)).toBeGreaterThanOrEqual(expectedPan - 1);
        await expect.poll(() => track.evaluate((el) => el.scrollLeft)).toBeLessThanOrEqual(expectedPan + 1);
        // * The pan swallows the following click: the active section never changes.
        await expect(activeChip).toHaveAttribute("data-chip", activeBefore!);

        // * The next plain click still activates its chip.
        const nextChip = page.locator(".yt-tweaks-chip").nth(1);
        await nextChip.click();
        await expect(nextChip).toHaveClass(/is-active/);
    });

    test("chip keyboard navigation moves the roving tab stop without activating", async ({ page }) => {
        await openPanel(page);
        await page.locator(".yt-tweaks-cat-card").first().click();

        const first = page.locator(".yt-tweaks-chip").first();
        const second = page.locator(".yt-tweaks-chip").nth(1);
        await expect(first).toHaveClass(/is-active/);
        await expect(first).toHaveAttribute("tabindex", "0");
        await expect(second).toHaveAttribute("tabindex", "-1");

        await first.focus();
        await page.keyboard.press("ArrowRight");
        await expect(second).toBeFocused();
        await expect(second).toHaveAttribute("tabindex", "0");
        await expect(first).toHaveAttribute("tabindex", "-1");
        await expect(second).not.toHaveClass(/is-active/);

        await page.keyboard.press("Enter");
        await expect(second).toHaveClass(/is-active/);
        await expect(first).not.toHaveClass(/is-active/);
    });

    test("scrolling to the bottom activates the last chip", async ({ page }) => {
        await openPanel(page);
        await page.locator(".yt-tweaks-cat-card").first().click();
        await expect(page.locator(".yt-tweaks-chip").first()).toHaveClass(/is-active/);

        // * End-of-scroll rule: short trailing sections never cross the sticky-bar threshold.
        await page.locator(".yt-tweaks-content").evaluate((el) => {
            el.scrollTop = el.scrollHeight;
        });
        await expect(page.locator(".yt-tweaks-chip").last()).toHaveClass(/is-active/);
    });

    test("header search is an icon-only palette trigger", async ({ page }) => {
        const copy = await openPanel(page);

        const trigger = page.locator(".yt-tweaks-headsearch");
        await expect(trigger).toBeVisible();
        await expect(trigger).toHaveClass(/yt-tweaks-header-chip/);
        await expect(trigger).toHaveAttribute("aria-label", copy("palette.open"));
        await expect(trigger.locator(".yt-tweaks-headsearch-label")).toHaveCount(0);
        await expect(trigger.locator("kbd")).toHaveCount(0);

        await trigger.click();
        await expect(page.locator(".yt-tweaks-palette")).toBeVisible();
    });

    test("palette searches the catalog and jumps to a section", async ({ page }) => {
        await openPanel(page);
        await page.locator(".yt-tweaks-cat-card").first().click();

        await page.keyboard.press("Control+k");
        await expect(page.locator(".yt-tweaks-palette")).toBeVisible();
        // * "panel" also appears in the watch-secondary extras copy; target the System
        //   panel section by a phrase unique to its description.
        await page.locator(".yt-tweaks-palette-input").fill("Popup-Verhalten");
        await expect(page.locator(".yt-tweaks-palette-item").first()).toBeVisible();
        await page.keyboard.press("Enter");

        await expect(page.locator(".yt-tweaks-palette")).toHaveCount(0);
        await expect(page.locator('.yt-tweaks-chip[data-chip="panel"]')).toBeVisible();
        await expect(page.locator('.yt-tweaks-chip[data-chip="panel"]')).toHaveClass(/is-active/);
    });

    test("palette jump scrolls to the matched field inside a long section", async ({ page }) => {
        const copy = await openPanel(page);
        await page.locator('[data-act="cat-open"][data-cat="menubar"]').click();
        await expect(page.locator(".yt-tweaks-cat-title")).toBeVisible();

        await page.keyboard.press("Control+k");
        await expect(page.locator(".yt-tweaks-palette")).toBeVisible();
        const input = page.locator(".yt-tweaks-palette-input");
        await input.fill(copy("field.toprowAnimSpeed"));
        await expect(page.locator(".yt-tweaks-palette-item").first()).toContainText(copy("field.toprowAnimSpeed"));
        await page.keyboard.press("Enter");

        // * The chip stays section-granular while the scroll lands on the concrete field row.
        await expect(page.locator('.yt-tweaks-chip[data-chip="masthead-styling"]')).toHaveClass(/is-active/);
        const field = page.locator('[data-field="styling.masthead.toprowAnimSpeed"]');
        await expect(field).toHaveCount(1);
        await expect(field).toBeInViewport();
    });

    test("palette resolves settings keys and unique leaves to the field row", async ({ page }) => {
        const copy = await openPanel(page);
        await page.locator('[data-act="cat-open"][data-cat="watch-page"]').click();
        await expect(page.locator(".yt-tweaks-cat-title")).toBeVisible();

        const palette = page.locator(".yt-tweaks-palette");
        const input = page.locator(".yt-tweaks-palette-input");
        const firstItem = page.locator(".yt-tweaks-palette-item").first();
        const openPalette = async (): Promise<void> => {
            await page.keyboard.press("Control+k");
            await expect(palette).toBeVisible();
        };

        // * Exact full key: detail names the field and the key, activation lands on the row.
        await openPalette();
        await input.fill("watchPage.hideLikeDislike");
        await expect(firstItem).toContainText(copy("field.hideLikeDislike"));
        await expect(firstItem).toContainText("watchPage.hideLikeDislike");
        await page.keyboard.press("Enter");
        await expect(palette).toHaveCount(0);
        await expect(page.locator('.yt-tweaks-chip[data-chip="watch-layout"]')).toHaveClass(/is-active/);
        await expect(page.locator('[data-field="watchPage.hideLikeDislike"]')).toBeInViewport();

        // * Catalog-wide unique leaf reaches the same field.
        await openPalette();
        await input.fill("hideLikeDislike");
        await expect(firstItem).toContainText(copy("field.hideLikeDislike"));
        await page.keyboard.press("Enter");
        await expect(page.locator('[data-field="watchPage.hideLikeDislike"]')).toBeInViewport();

        // * Section-owned keys stay section-granular.
        await openPalette();
        await input.fill("watchPage.enabled");
        await expect(firstItem).toContainText("watchPage.enabled");
        await page.keyboard.press("Enter");
        await expect(page.locator('.yt-tweaks-chip[data-chip="watch-layout"]')).toHaveClass(/is-active/);

        // * Namespace tokens keep section discovery (no dead end).
        await openPalette();
        await input.fill("watchpage");
        await expect(page.locator(".yt-tweaks-palette-item").first()).toBeVisible();
    });

    test("palette idle state shows static page suggestions with one action button", async ({ page }) => {
        const copy = await openPanel(page);
        await page.keyboard.press("Control+k");

        const palette = page.locator(".yt-tweaks-palette");
        const action = palette.locator('.yt-tweaks-palette-inputrow [data-act^="palette-"]');
        await expect(action).toHaveCount(1);
        await expect(action).toHaveAttribute("data-act", "palette-close");

        await expect(palette.locator(".yt-tweaks-palette-group")).toHaveCount(1);
        await expect(palette.locator(".yt-tweaks-palette-group").first()).toContainText(
            copy("palette.group.suggestions"),
        );
        await expect(palette.locator(".yt-tweaks-palette-item")).toHaveCount(3);
        await expect(palette.locator(".yt-tweaks-palette-title").first()).toHaveText(copy("cat.startpage"));
    });

    test("palette merges clear and close into one button", async ({ page }) => {
        await openPanel(page);
        await page.keyboard.press("Control+k");

        const palette = page.locator(".yt-tweaks-palette");
        const input = palette.locator(".yt-tweaks-palette-input");
        const action = palette.locator('.yt-tweaks-palette-inputrow [data-act^="palette-"]');

        await input.fill("panel");
        await expect(action).toHaveAttribute("data-act", "palette-clear");
        await action.click();
        await expect(input).toHaveValue("");
        await expect(palette).toBeVisible();
        await expect(action).toHaveAttribute("data-act", "palette-close");

        await action.click();
        await expect(page.locator(".yt-tweaks-palette")).toHaveCount(0);
    });

    test("palette page suggestion opens the category page", async ({ page }) => {
        const copy = await openPanel(page);
        await page.keyboard.press("Control+k");

        const palette = page.locator(".yt-tweaks-palette");
        await palette
            .locator(".yt-tweaks-palette-item")
            .filter({ hasText: copy("cat.startpage") })
            .first()
            .click();

        await expect(page.locator(".yt-tweaks-palette")).toHaveCount(0);
        await expect(page.locator(".yt-tweaks-cat-title")).toHaveText(copy("cat.startpage"));
        await expect(page.locator('[data-section="startpage-grid"]')).toBeVisible();
    });

    test("palette keeps recently visited and most-used sections apart", async ({ page }) => {
        const copy = await openPanel(page);
        await page.locator(".yt-tweaks-cat-card").first().click();

        // * Four distinct sections, then one revisit: recents take the newest three.
        for (const chip of ["thumbnail", "badges", "typography", "meta-row"]) {
            await page.locator(`.yt-tweaks-chip[data-chip="${chip}"]`).click();
        }
        await page.locator('.yt-tweaks-chip[data-chip="thumbnail"]').click();

        await page.keyboard.press("Control+k");
        const palette = page.locator(".yt-tweaks-palette");
        const recent = palette.locator(".yt-tweaks-palette-group").filter({ hasText: copy("palette.group.recent") });
        const used = palette.locator(".yt-tweaks-palette-group").filter({ hasText: copy("palette.group.used") });

        await expect(recent).toHaveCount(1);
        await expect(recent.locator(".yt-tweaks-palette-item")).toHaveCount(3);
        await expect(used).toHaveCount(1);

        const recentText = await recent.innerText();
        for (const label of await used.locator(".yt-tweaks-palette-title").allInnerTexts()) {
            expect(recentText).not.toContain(label);
        }
    });

    test("status line tracks pending, applied and session undo", async ({ page }) => {
        const copy = await openPanel(page);
        const APPLIED = copyPattern(copy, "autosave.applied");
        await page.locator(".yt-tweaks-cat-card").first().click();

        const state = page.locator('[data-act="autosave-state"]');
        const indicator = page.locator(".yt-tweaks-status-indicator");
        const undo = page.locator('[data-act="session-undo"]');
        await expect(state).toContainText(copy("status.saved"));
        await expect(page.locator(".yt-tweaks-status-shape")).toHaveCount(0);
        await expect(undo).toHaveCount(0);
        // * Nothing written yet this session → the save glyph stays grey.
        await expect(indicator).toHaveCSS("color", "rgb(139, 139, 139)");

        // * Toggle a section gate → pending count, then the applied timestamp.
        await page.locator('.yt-tweaks-section-head [data-act="section-toggle"]').first().click();
        await expect(state).toHaveAttribute("data-phase", "pending");
        await expect(state).toContainText(copy("autosave.pending.one"));
        await expect(state).toHaveAttribute("data-phase", "idle", { timeout: 5000 });
        await expect(state).toContainText(APPLIED);
        await expect(indicator).toHaveCSS("color", "rgb(53, 184, 107)");
        await expect(undo).toBeVisible();
        await expect(undo).toBeEnabled();

        // * Undo asks first; cancel keeps the session change.
        await undo.click();
        await expect(page.locator(".yt-tweaks-status-confirm-text")).toContainText(copy("status.undoConfirm"));
        await page.locator('[data-act="undo-cancel"]').click();
        await expect(undo).toBeVisible();
        await expect(undo).toBeEnabled();

        // * Confirmed undo restores the opening state and hides the button again.
        await undo.click();
        await page.locator('[data-act="undo-confirm"]').click();
        await expect(undo).toHaveCount(0);
        await expect(state).toContainText(APPLIED);
    });

    test("header title yields to the save text only at the narrowest width", async ({ page }) => {
        await page.setViewportSize({ width: 600, height: 900 });
        await openPanel(page);
        const title = page.locator(".yt-tweaks-panel .yt-tweaks-title");
        const state = page.locator('[data-act="autosave-state"]');
        await expect(title).toBeVisible();
        await expect(state).toBeVisible();

        // * 380 px viewport → ~348 px panel, i.e. below the 359 px title drop step.
        await page.setViewportSize({ width: 380, height: 900 });
        await expect(title).toBeHidden();
        await expect(state).toBeVisible();
    });

    test("refresh confirms while dirty and reloads the persisted state", async ({ page }) => {
        const copy = await openPanel(page);
        const APPLIED = copyPattern(copy, "autosave.applied");
        await page.locator(".yt-tweaks-cat-card").first().click();

        // * Slow autosave keeps the second edit pending long enough to hit the confirmation.
        await page.locator('[data-act="autosave-speed"]').click();
        const state = page.locator('[data-act="autosave-state"]');
        const refresh = page.locator('[data-act="refresh"]');
        await expect(refresh).toHaveClass(/yt-tweaks-util-row/);
        await expect(refresh).toContainText(copy("btn.refresh"));
        await page.locator('.yt-tweaks-section-head [data-act="section-toggle"]').first().click();
        await expect(state).toHaveAttribute("data-phase", "idle", { timeout: 6000 });
        await page.locator('.yt-tweaks-section-head [data-act="section-toggle"]').first().click();
        await expect(state).toHaveAttribute("data-phase", "pending");

        await refresh.click();
        await expect(page.locator(".yt-tweaks-status-confirm-text")).toContainText(copy("status.refreshConfirm"));
        // * The confirmation row is left-aligned like the normal footer rows.
        const cancelMargin = await page
            .locator('[data-act="refresh-cancel"]')
            .evaluate((element) => getComputedStyle(element).marginLeft);
        expect(cancelMargin).toBe("0px");
        await page.locator('[data-act="refresh-cancel"]').click();
        await expect(state).toHaveAttribute("data-phase", "pending");

        await refresh.click();
        await page.locator('[data-act="refresh-confirm"]').click();
        // * Reload feedback: busy row (hover layer + one autorenew turn) for 600 ms.
        await expect(refresh).toHaveClass(/is-refreshing/);
        await expect(refresh).toHaveAttribute("aria-busy", "true");
        await expect(refresh).not.toHaveClass(/is-refreshing/, { timeout: 2000 });
        await expect(state).toHaveAttribute("data-phase", "idle");
        await expect(state).toContainText(APPLIED);
    });

    test("system card reset restores defaults and supports undo", async ({ page }) => {
        const copy = await openPanel(page);
        await page.locator('[data-act="cat-open"][data-cat="system"]').click();
        await expect(page.locator('[data-section="tweaks"]')).toBeVisible();

        const reset = page.locator('[data-act="card-reset"][data-card="tweaks"]');
        await expect(reset).toBeDisabled();

        const tweaksGroup = page.getByRole("radiogroup", { name: copy("field.tweaksEnabled") });
        await selectSegmented(tweaksGroup, "false");
        await expect(reset).toBeEnabled();

        await reset.click();
        await expect(reset).toBeDisabled();
        const toastUndo = page.locator(".yt-tweaks-toast-action");
        await expect(toastUndo).toBeVisible();
        await toastUndo.click();
        await expect(reset).toBeEnabled();
    });

    test("system category no longer exposes the status section", async ({ page }) => {
        await openPanel(page);
        await page.locator('[data-act="cat-open"][data-cat="system"]').click();
        await expect(page.locator('[data-section="tweaks"]')).toBeVisible();

        await expect(page.locator(".yt-tweaks-chip")).toHaveCount(3);
        await expect(page.locator('[data-chip="status"]')).toHaveCount(0);
        await expect(page.locator('[data-section="status"]')).toHaveCount(0);
    });

    test("blur strength row only renders while the anonymize layer is on", async ({ page }) => {
        const copy = await openPanel(page);
        await page.locator('[data-act="cat-open"][data-cat="system"]').click();
        await expect(page.locator('[data-section="tweaks"]')).toBeVisible();

        const blur = page.locator('[data-field="system.anonymizeBlur"]');
        await expect(blur).toHaveCount(0);

        const anonymizeGroup = page.getByRole("radiogroup", { name: copy("field.anonymize") });
        // * Category open runs a smooth scroll; a coordinate click can land before it settles.
        //   Activating the radio programmatically still runs the real change handler.
        await anonymizeGroup
            .locator('[data-seg-value="true"] input')
            .evaluate((el) => (el as HTMLInputElement).click());
        await expect(blur).toBeVisible();

        await anonymizeGroup
            .locator('[data-seg-value="false"] input')
            .evaluate((el) => (el as HTMLInputElement).click());
        await expect(blur).toHaveCount(0);
    });

    test("debug report is debug-only and reports the copy via toast", async ({ page }) => {
        const copy = await openPanel(page);
        await page.locator('[data-act="cat-open"][data-cat="system"]').click();
        await expect(page.locator('[data-section="logging"]')).toBeVisible();

        const report = page.locator('[data-field="debug.report"]');
        await expect(report).toHaveCount(0);

        const levelGroup = page.getByRole("radiogroup", { name: copy("field.verbosityLevel") });
        await levelGroup.locator('[data-seg-value="debug"] input').evaluate((el) => (el as HTMLInputElement).click());
        await expect(report).toBeVisible();
        await expect(report).toHaveClass(/yt-tweaks-btn--sm/);
        await expect(report.locator(".yt-tweaks-ic")).toHaveCount(1);

        // * Firefox has no Playwright clipboard permissions — stub the write, not the toast path.
        await page.evaluate(() => {
            Object.defineProperty(navigator, "clipboard", {
                value: { writeText: async () => undefined },
                configurable: true,
            });
        });
        await report.click();
        await expect(page.locator(".yt-tweaks-toast")).toContainText(copy("msg.copyDebugReportOk"));

        await levelGroup.locator('[data-seg-value="silent"] input').evaluate((el) => (el as HTMLInputElement).click());
        await expect(report).toHaveCount(0);
    });

    test("info surface shows details, live status and folded release cards", async ({ page }) => {
        const copy = await openPanel(page);
        await page.locator(".yt-tweaks-status-link").nth(1).click();
        await expect(page.locator(".yt-tweaks-surface-title")).toBeVisible();

        const rows = page.locator(".yt-tweaks-info-row");
        await expect(rows).toHaveCount(6);
        await expect(rows.nth(2)).toContainText(copy("about.repository"));
        await expect(rows.nth(3)).toContainText(copy("about.license"));
        await expect(rows.nth(4)).toContainText(copy("about.build"));
        await expect(rows.nth(5)).toContainText(copy("about.buildDate"));

        // * Status card sits between the details card and the changelog card.
        const stackSections = page.locator(".yt-tweaks-info-stack > section");
        await expect(stackSections.nth(1)).toHaveClass(/yt-tweaks-stat-card/);
        await expect(stackSections.nth(2)).toHaveClass(/yt-tweaks-cl-card/);
        await expect(page.locator(".yt-tweaks-stat-card")).toBeVisible();
        await expect(page.locator(".yt-tweaks-stat-livedot")).toBeVisible();
        await expect(page.locator(".yt-tweaks-stat-kpi")).toHaveCount(3);
        await expect(page.locator(".yt-tweaks-stat-value--hero")).toHaveText(/^\d+$/);
        await expect(page.locator(".yt-tweaks-stat-signal")).toHaveCount(4);
        await expect(page.locator(".yt-tweaks-stat-contextitem")).toHaveCount(3);

        const cards = page.locator(".yt-tweaks-cl-release");
        await expect(cards.first()).toBeVisible();
        await expect(page.locator(".yt-tweaks-cl-release[open]")).toHaveCount(0);
        await expect(page.locator(".yt-tweaks-cl-current")).toBeVisible();

        const first = cards.first();
        await first.locator("summary").click();
        await expect(first).toHaveJSProperty("open", true);
        await expect(first.locator(".yt-tweaks-cl-group").first()).toBeVisible();
        await expect(first.locator(".yt-tweaks-cl-link").first()).toBeVisible();

        await page.locator('[data-act="surface-back"]').click();
        await expect(page.locator(".yt-tweaks-surface-title")).toHaveCount(0);
    });

    test("status card does not overflow at the minimum panel width", async ({ page }) => {
        await page.setViewportSize({ width: 352, height: 800 });
        await openPanel(page);
        await page.locator(".yt-tweaks-status-link").nth(1).click();
        await expect(page.locator(".yt-tweaks-stat-card")).toBeVisible();

        const overflow = await page.locator(".yt-tweaks-content").evaluate((el) => el.scrollWidth - el.clientWidth);
        expect(overflow).toBeLessThanOrEqual(1);
    });

    test("data surface previews and applies a file import", async ({ page }) => {
        const copy = await openPanel(page);
        await page.locator(".yt-tweaks-status-link").first().click();
        await expect(page.locator(".yt-tweaks-surface-title")).toBeVisible();

        // * The prototype opens in text mode; the file path stays reachable via the local switch.
        await page.locator('[data-act="import-mode-file"]').click();
        await page.locator('input[type="file"]').setInputFiles({
            name: "settings.json",
            mimeType: "application/json",
            buffer: Buffer.from(JSON.stringify({ styling: { titleSize: "large" } })),
        });
        await expect(page.locator(".yt-tweaks-data-summary")).toBeVisible();
        await expect(page.locator(".yt-tweaks-data-summary")).toContainText(
            filled(copy, "data.preview.validChip", { n: 1 }),
        );
        await expect(page.locator(".yt-tweaks-data-preview-source")).toContainText("settings.json");

        await page.getByRole("button", { name: copy("data.import.confirm") }).click();
        await expect(page.locator(".yt-tweaks-data-success")).toBeVisible();
        await expect(page.locator(".yt-tweaks-data-success .is-ok")).toContainText(
            filled(copy, "data.success.appliedChip", { n: 1 }),
        );
        await expect(page.locator(".yt-tweaks-data-success .is-warn")).toHaveCount(0);
    });

    test("data surface previews and applies a pasted text import", async ({ page }) => {
        const copy = await openPanel(page);
        await page.locator(".yt-tweaks-status-link").first().click();
        await expect(page.locator(".yt-tweaks-surface-title")).toBeVisible();
        await expect(page.locator('[data-act="import-mode-text"] input')).toBeChecked();

        await page.locator(".yt-tweaks-data-textarea").fill(JSON.stringify({ styling: { titleSize: "large" } }));
        await page.locator('[data-act="import-check-text"]').click();
        await expect(page.locator(".yt-tweaks-data-summary")).toContainText(
            filled(copy, "data.preview.validChip", { n: 1 }),
        );
        await expect(page.locator(".yt-tweaks-data-preview-source")).toHaveText(copy("data.preview.source.text"));

        await page.getByRole("button", { name: copy("data.import.confirm") }).click();
        await expect(page.locator(".yt-tweaks-data-success .is-ok")).toContainText(
            filled(copy, "data.success.appliedChip", { n: 1 }),
        );
    });

    test("data surface rejects invalid pasted JSON and clears the error on mode switch", async ({ page }) => {
        const copy = await openPanel(page);
        await page.locator(".yt-tweaks-status-link").first().click();
        await expect(page.locator(".yt-tweaks-surface-title")).toBeVisible();

        await page.locator(".yt-tweaks-data-textarea").fill("{");
        await page.locator('[data-act="import-check-text"]').click();
        await expect(page.locator(".yt-tweaks-data")).toHaveAttribute("data-state", "error");
        await expect(page.locator(".yt-tweaks-pill.is-error")).toContainText(copy("data.error.invalidJson"));

        await page.locator('[data-act="import-mode-file"]').click();
        await expect(page.locator(".yt-tweaks-data")).toHaveAttribute("data-state", "idle");
        await expect(page.locator(".yt-tweaks-pill.is-error")).toHaveCount(0);
    });

    test("data surface downloads a backup and shows the chip without a file name", async ({ page }) => {
        const copy = await openPanel(page);
        await page.locator(".yt-tweaks-status-link").first().click();
        await expect(page.locator(".yt-tweaks-surface-title")).toBeVisible();

        const [download] = await Promise.all([
            page.waitForEvent("download"),
            page.locator('[data-act="export"]').click(),
        ]);
        expect(download.suggestedFilename()).toMatch(/^youtube-ui-tweaks-settings-v.+\.json$/);
        await expect(page.locator(".yt-tweaks-data-export-status")).toContainText(copy("data.export.status"));
        await expect(page.locator(".yt-tweaks-data-export-status")).not.toContainText("youtube-ui-tweaks-settings");
    });

    test("data surface does not overflow at the minimum panel width", async ({ page }) => {
        await page.setViewportSize({ width: 352, height: 800 });
        await openPanel(page);
        await page.locator(".yt-tweaks-status-link").first().click();
        await expect(page.locator(".yt-tweaks-data")).toBeVisible();

        const overflow = await page.locator(".yt-tweaks-content").evaluate((el) => el.scrollWidth - el.clientWidth);
        expect(overflow).toBeLessThanOrEqual(1);
    });

    test("escape ladder: category → start → panel closed; data surface opens", async ({ page }) => {
        await openPanel(page);
        await page.locator(".yt-tweaks-cat-card").first().click();

        await page.keyboard.press("Escape");
        await expect(page.locator(".yt-tweaks-start-title")).toBeVisible();

        await page.keyboard.press("Escape");
        await expect(page.locator(".yt-tweaks-panel")).not.toBeVisible();

        await invokeGmCommand(page, "Einstellungen");
        await expect(page.locator(".yt-tweaks-panel")).toBeVisible();
        await page.locator(".yt-tweaks-status-link").first().click();
        await expect(page.locator(".yt-tweaks-surface-title")).toBeVisible();
        await expect(page.locator(".yt-tweaks-data-btn").first()).toBeVisible();
        await expect(page.locator('input[type="file"]')).toHaveCount(1);

        // * Panel keeps the dialog contract and exposes the version chip after returning.
        await expect(page.locator(".yt-tweaks-panel")).toHaveAttribute("role", "dialog");
        await expect(page.locator(".yt-tweaks-panel")).toHaveAttribute("aria-modal", "true");
    });
});
