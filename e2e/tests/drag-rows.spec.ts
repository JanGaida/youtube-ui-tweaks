import { test, expect } from "@playwright/test";
import { openFixtureWithUserscript } from "../helpers/userscript";
import { invokeGmCommand } from "../helpers/gm-polyfill";
import { copyFor, readGuiLocale, type CopyFn } from "../helpers/i18n";

/**
 * Drag-row cards — one card anatomy for every reorderable row, now reordered through the
 * shared pointer path (ADR 0047): mouse/pen drag from the grip+label zone, touch drag from
 * the grip only, no HTML5 drag-and-drop.
 *
 * Covers the card surface, the drag zone that excludes the segmented control, the new
 * Sichtbar/Verborgen controls on guide rows, and the two-way store sync between the
 * group-order row and the group card's header switch. Locale-tolerant: state is asserted
 * through checked radios and `aria-checked`, copy through the existing DE/EN alternatives.
 */

const FIXTURE = "/home-grid-item.fixture.html";

async function openGuidePage(page: import("@playwright/test").Page): Promise<CopyFn> {
    await openFixtureWithUserscript(page, FIXTURE, false);
    await invokeGmCommand(page, "Einstellungen");
    await expect(page.locator(".yt-tweaks-panel")).toBeVisible({ timeout: 5000 });
    await page.locator('[data-act="cat-open"][data-cat="guide-sidebar"]').click();
    return copyFor(await readGuiLocale(page));
}

/** Reads the rendered group-order row ids. */
async function groupOrder(page: import("@playwright/test").Page): Promise<string[]> {
    return page
        .locator('[data-section="guide-group-order"] .yt-tweaks-dnd-row')
        .evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.rowId ?? ""));
}

/** Reads the persisted group order from the GM store. */
async function storedGroupOrder(page: import("@playwright/test").Page): Promise<string[] | undefined> {
    return page.evaluate(() => {
        const w = window as unknown as { GM_getValue: (key: string, def: string) => string };
        return JSON.parse(w.GM_getValue("ytTweaksSettings", "{}")).guide?.entries?.groups?.order;
    });
}

test.describe("drag-row cards", () => {
    test("row is one card and only the grip/label zone is draggable", async ({ page }) => {
        await openGuidePage(page);

        const row = page.locator('[data-section="guide-group-order"] .yt-tweaks-dnd-row').first();
        await expect(row).toBeVisible();
        await expect(page.locator('[data-section="guide-group-order"] .yt-tweaks-dnd-row')).toHaveCount(6);

        const card = await row.evaluate((el) => {
            const cs = getComputedStyle(el);
            return { background: cs.backgroundColor, radius: cs.borderRadius, border: cs.borderTopWidth };
        });
        expect(card.background).toBe("rgb(33, 33, 33)");
        expect(card.radius).toBe("8px");
        expect(card.border).toBe("1px");

        await expect(row).not.toHaveAttribute("draggable");
        await expect(row.locator(".yt-tweaks-dnd-zone")).not.toHaveAttribute("draggable");
        await expect(row).toHaveAttribute("data-drag-type", "group");
        await expect(row.locator(".yt-tweaks-field-control")).toHaveCount(1);
        // * The control column must sit outside the drag zone.
        await expect(row.locator(".yt-tweaks-dnd-zone .yt-tweaks-field-control")).toHaveCount(0);

        // * Material drag_indicator glyph on the handle (ADR 0045).
        const handleIcon = row.locator(".yt-tweaks-dnd-handle svg");
        await expect(handleIcon).toHaveAttribute("viewBox", "0 -960 960 960");
        await expect(handleIcon).toHaveAttribute("width", "20");
    });

    test("mouse drag reorders rows through the pointer path and persists", async ({ page }) => {
        await openGuidePage(page);
        const section = page.locator('[data-section="guide-group-order"]');
        await section.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
        const rows = page.locator('[data-section="guide-group-order"] .yt-tweaks-dnd-row');
        const before = await groupOrder(page);

        const fromBox = (await rows.nth(0).locator(".yt-tweaks-dnd-zone").boundingBox())!;
        const toBox = (await rows.nth(1).boundingBox())!;
        const startX = fromBox.x + fromBox.width / 2;
        const startY = fromBox.y + fromBox.height / 2;

        await page.mouse.move(startX, startY);
        await page.mouse.down();
        await page.mouse.move(startX, toBox.y + toBox.height - 2, { steps: 12 });

        // * The source card owns the session; the full-row ghost follows the pointer.
        const dragged = section.locator(`[data-row-id="${before[0]}"]`);
        await expect(dragged).toHaveClass(/is-dragging/);
        await expect(page.locator(".yt-tweaks-drag-ghost")).toHaveCount(1);
        await expect(page.locator(".yt-tweaks-drag-ghost .yt-tweaks-field-control")).toHaveCount(1);
        const veil = await dragged.evaluate((el) => Number(getComputedStyle(el).opacity));
        expect(veil).toBeLessThan(0.6);

        // * The list already shows the post-drop order (slot wrapper + preview row).
        const expected = [before[1], before[0], ...before.slice(2)];
        await expect.poll(() => groupOrder(page)).toEqual(expected);
        // * No line indicator remains; the 40 % slot carries the position.
        await expect(section.locator(".is-drop-before, .is-drop-after")).toHaveCount(0);
        await expect(section.locator(".yt-tweaks-dnd-slot")).toHaveCount(6);

        await page.mouse.up();

        await expect(page.locator(".yt-tweaks-drag-ghost")).toHaveCount(0);
        await expect(dragged).not.toHaveClass(/is-dragging/);
        await expect.poll(() => groupOrder(page)).toEqual(expected);
        // * The store write is the same path as the keyboard reorder — autosave persists it.
        await expect.poll(() => storedGroupOrder(page), { timeout: 8000 }).toEqual(expected);
    });

    test("Escape cancels the live preview and restores the order", async ({ page }) => {
        await openGuidePage(page);
        const section = page.locator('[data-section="guide-group-order"]');
        await section.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
        const rows = section.locator(".yt-tweaks-dnd-row");
        const before = await groupOrder(page);

        const fromBox = (await rows.nth(0).locator(".yt-tweaks-dnd-zone").boundingBox())!;
        const toBox = (await rows.nth(1).boundingBox())!;
        const startX = fromBox.x + fromBox.width / 2;
        const startY = fromBox.y + fromBox.height / 2;

        await page.mouse.move(startX, startY);
        await page.mouse.down();
        await page.mouse.move(startX, toBox.y + toBox.height - 2, { steps: 12 });

        await expect(page.locator(".yt-tweaks-drag-ghost")).toHaveCount(1);
        await expect.poll(() => groupOrder(page)).toEqual([before[1], before[0], ...before.slice(2)]);

        await page.keyboard.press("Escape");

        await expect(page.locator(".yt-tweaks-drag-ghost")).toHaveCount(0);
        await expect.poll(() => groupOrder(page)).toEqual(before);
        await expect(page.locator(".yt-tweaks-panel")).toBeVisible();
    });

    test("touch drag starts on the grip only", async ({ page }) => {
        await openGuidePage(page);
        await page
            .locator('[data-section="guide-group-order"]')
            .evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
        const before = await groupOrder(page);

        await page.evaluate(
            ({ draggedId, targetId }) => {
                const handle = document.querySelector<HTMLElement>(
                    `[data-row-id="${draggedId}"] .yt-tweaks-dnd-handle`,
                )!;
                const target = document.querySelector<HTMLElement>(`[data-row-id="${targetId}"]`)!;
                const source = handle.getBoundingClientRect();
                const destination = target.getBoundingClientRect();
                const make = (type: string, x: number, y: number): PointerEvent =>
                    new PointerEvent(type, {
                        bubbles: true,
                        cancelable: true,
                        pointerId: 11,
                        pointerType: "touch",
                        button: 0,
                        clientX: x,
                        clientY: y,
                    });
                handle.dispatchEvent(make("pointerdown", source.left + 12, source.top + 12));
                window.dispatchEvent(make("pointermove", source.left + 12, destination.bottom - 2));
                window.dispatchEvent(make("pointerup", source.left + 12, destination.bottom - 2));
            },
            { draggedId: before[0], targetId: before[1] },
        );

        await expect.poll(() => groupOrder(page)).toEqual([before[1], before[0], ...before.slice(2)]);
    });

    test("touch drag on the label keeps native scrolling (no reorder)", async ({ page }) => {
        await openGuidePage(page);
        await page
            .locator('[data-section="guide-group-order"]')
            .evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
        const before = await groupOrder(page);

        await page.evaluate(
            ({ draggedId, targetId }) => {
                const zone = document.querySelector<HTMLElement>(`[data-row-id="${draggedId}"] .yt-tweaks-dnd-zone`)!;
                const target = document.querySelector<HTMLElement>(`[data-row-id="${targetId}"]`)!;
                const source = zone.getBoundingClientRect();
                const destination = target.getBoundingClientRect();
                const make = (type: string, x: number, y: number): PointerEvent =>
                    new PointerEvent(type, {
                        bubbles: true,
                        cancelable: true,
                        pointerId: 12,
                        pointerType: "touch",
                        button: 0,
                        clientX: x,
                        clientY: y,
                    });
                zone.dispatchEvent(make("pointerdown", source.left + 40, source.top + source.height / 2));
                window.dispatchEvent(make("pointermove", source.left + 40, destination.bottom - 2));
                window.dispatchEvent(make("pointerup", source.left + 40, destination.bottom - 2));
            },
            { draggedId: before[0], targetId: before[1] },
        );

        expect(await groupOrder(page)).toEqual(before);
    });

    test("a drag stays inside its own entry list", async ({ page }) => {
        await openGuidePage(page);
        const main = page.locator('[data-section="guide-group-main"]');
        const other = page.locator('[data-section="guide-group-myYouTube"]');
        const mainSlots = main.locator(".yt-tweaks-dnd-slot");
        const otherSlots = other.locator(".yt-tweaks-dnd-slot");
        const mainRows = main.locator(".yt-tweaks-dnd-row");

        await main.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
        await expect(mainSlots).toHaveCount(2);
        const otherBefore = await otherSlots.evaluateAll((slots) =>
            slots.map((slot) => slot.querySelector<HTMLElement>(".yt-tweaks-dnd-row")?.dataset.rowId),
        );
        const firstBefore = await mainSlots.evaluateAll((slots) =>
            slots.map((slot) => slot.querySelector<HTMLElement>(".yt-tweaks-dnd-row")?.dataset.rowId),
        );

        const fromBox = (await mainRows.nth(0).locator(".yt-tweaks-dnd-zone").boundingBox())!;
        const toBox = (await mainRows.nth(1).boundingBox())!;
        const startX = fromBox.x + fromBox.width / 2;
        const startY = fromBox.y + fromBox.height / 2;

        await page.mouse.move(startX, startY);
        await page.mouse.down();
        await page.mouse.move(startX, toBox.y + toBox.height - 2, { steps: 10 });

        await expect
            .poll(() =>
                mainSlots.evaluateAll((slots) =>
                    slots.map((slot) => slot.querySelector<HTMLElement>(".yt-tweaks-dnd-row")?.dataset.rowId),
                ),
            )
            .not.toEqual(firstBefore);
        // * The other group list has its own DragList boundary and must not react.
        expect(
            await otherSlots.evaluateAll((slots) =>
                slots.map((slot) => slot.querySelector<HTMLElement>(".yt-tweaks-dnd-row")?.dataset.rowId),
            ),
        ).toEqual(otherBefore);

        await page.keyboard.press("Escape");
    });

    test("drag row stays single-line at a narrow panel width", async ({ page }) => {
        // * 420 px viewport → panel clamps to ~388 px, i.e. inside the old 419 px
        //   container query that used to stack the row. The card must stay one line.
        await page.setViewportSize({ width: 420, height: 820 });
        await openGuidePage(page);

        const row = page.locator('[data-section="guide-group-order"] .yt-tweaks-dnd-row').first();
        await expect(row).toBeVisible();

        const geo = await row.evaluate((el) => {
            const zoneRect = el.querySelector(".yt-tweaks-dnd-zone")!.getBoundingClientRect();
            const controlRect = el.querySelector(".yt-tweaks-field-control")!.getBoundingClientRect();
            return {
                rowHeight: el.getBoundingClientRect().height,
                zoneRight: zoneRect.right,
                zoneCenterY: zoneRect.top + zoneRect.height / 2,
                controlLeft: controlRect.left,
                controlWidth: controlRect.width,
                controlCenterY: controlRect.top + controlRect.height / 2,
            };
        });

        // * Side by side, not stacked: the control starts at the zone's right edge and
        //   both columns share the row's vertical center.
        expect(geo.controlLeft).toBeGreaterThanOrEqual(geo.zoneRight - 1);
        expect(Math.abs(geo.zoneCenterY - geo.controlCenterY)).toBeLessThanOrEqual(2);
        // * Half of the row is still wide enough for the pills at 388 px panel width.
        expect(geo.controlWidth).toBeGreaterThanOrEqual(150);
        // * One compact line (46 px control + 8 px padding top/bottom).
        expect(geo.rowHeight).toBeLessThanOrEqual(72);
    });

    test("drag row splits label zone and control 50:50 and keeps the list gap", async ({ page }) => {
        await openGuidePage(page);

        const section = page.locator('[data-section="guide-group-order"]');
        const body = section.locator(".yt-tweaks-section-body");
        const rows = section.locator(".yt-tweaks-dnd-row");
        await expect(rows.first()).toBeVisible();

        const geo = await rows.first().evaluate((el) => {
            const zone = el.querySelector(".yt-tweaks-dnd-zone")!.getBoundingClientRect();
            const control = el.querySelector(".yt-tweaks-field-control")!.getBoundingClientRect();
            const segfield = el.querySelector(".yt-tweaks-segfield")!.getBoundingClientRect();
            return {
                clientWidth: (el as HTMLElement).clientWidth,
                zoneWidth: zone.width,
                controlWidth: control.width,
                segfieldWidth: segfield.width,
            };
        });

        // * 50 : 50 — the control column is exactly half of the row's content box.
        expect(Math.abs(geo.controlWidth - geo.clientWidth / 2)).toBeLessThanOrEqual(2);
        expect(Math.abs(geo.zoneWidth - geo.controlWidth)).toBeLessThanOrEqual(2);
        // * The segmented control fills that half minus the column's 10 px right padding.
        expect(Math.abs(geo.segfieldWidth - (geo.controlWidth - 10))).toBeLessThanOrEqual(2);

        // * List rhythm: the first card sits 6 px below the section body top, and cards
        //   keep the same 6 px between them (shared `--yt-tweaks-dnd-gap`).
        const gaps = await body.evaluate((el) => {
            const slotEls = Array.from(el.querySelectorAll<HTMLElement>(":scope > .yt-tweaks-dnd-slot"));
            const bodyTop = el.getBoundingClientRect().top;
            const first = slotEls[0]!.getBoundingClientRect();
            const second = slotEls[1]!.getBoundingClientRect();
            return { top: first.top - bodyTop, between: second.top - first.bottom };
        });
        expect(Math.abs(gaps.top - 6)).toBeLessThanOrEqual(1);
        expect(Math.abs(gaps.between - 6)).toBeLessThanOrEqual(1);
    });

    test("group-order pills and the group header switch stay in sync", async ({ page }) => {
        const copy = await openGuidePage(page);

        const orderGroup = page.locator('[data-row-id="main"]').getByRole("radiogroup");
        await expect(orderGroup).toBeVisible();
        await expect(orderGroup.getByRole("radio")).toHaveCount(2);
        // * Empty dynamic map → stored `undefined` renders as the visible state.
        await expect(orderGroup.getByRole("radio", { checked: true })).toHaveAccessibleName(copy("opt.visible"));

        const mainSection = page.locator('[data-section="guide-group-main"]');
        const headerToggle = mainSection.locator('[data-act="section-toggle"]');
        await expect(headerToggle).toHaveAttribute("aria-checked", "true");

        // * Header switch → row pill (inverted gate: OFF = group hidden).
        await headerToggle.click();
        await expect(headerToggle).toHaveAttribute("aria-checked", "false");
        await expect(mainSection).toHaveClass(/is-off/);
        await expect(orderGroup.getByRole("radio", { checked: true })).toHaveAccessibleName(copy("opt.hidden"));

        // * Row pill → header switch (same store path, no separate state).
        await orderGroup.locator("label", { hasText: copy("opt.visible") }).click();
        await expect(headerToggle).toHaveAttribute("aria-checked", "true");
        await expect(mainSection).not.toHaveClass(/is-off/);

        await expect(page.locator('[data-act="autosave-state"]')).toHaveAttribute("data-phase", "idle", {
            timeout: 6000,
        });
    });

    test("guide entry rows use visibility segments instead of a switch", async ({ page }) => {
        const copy = await openGuidePage(page);

        const mainSection = page.locator('[data-section="guide-group-main"]');
        await expect(mainSection.locator(".yt-tweaks-dnd-row")).toHaveCount(2);
        await expect(mainSection.locator(".yt-tweaks-switch")).toHaveCount(0);

        const firstRow = mainSection.locator('[data-row-id="home"]');
        const group = firstRow.getByRole("radiogroup");
        await expect(group.getByRole("radio")).toHaveCount(2);
        await expect(group.getByRole("radio", { checked: true })).toHaveAccessibleName(copy("opt.visible"));

        await group.locator("label", { hasText: copy("opt.hidden") }).click();
        await expect(group.getByRole("radio", { checked: true })).toHaveAccessibleName(copy("opt.hidden"));
        await expect
            .poll(() =>
                page.evaluate(() => {
                    const w = window as unknown as { GM_getValue: (key: string, def: string) => string };
                    return JSON.parse(w.GM_getValue("ytTweaksSettings", "{}")).guide?.entries?.hidden?.home;
                }),
            )
            .toBe(true);

        await expect(page.locator('[data-act="autosave-state"]')).toHaveAttribute("data-phase", "idle", {
            timeout: 6000,
        });
    });
});
