import { test, expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { openFixtureWithUserscript, injectUserscriptAfterLoad } from "../helpers/userscript";
import { openPanelViaCommand, copyFor, readGuiLocale, type CopyFn } from "../helpers/i18n";
import { centerOf, longPress, tap, touchDrag, touchSwipe } from "../helpers/touch";

/**
 * Touch panel E2E — runs only in the `touch-chromium` project (Pixel 7 emulation).
 *
 * * Uses real CDP touch gestures instead of synthetic `PointerEvent` dispatches, so the
 *   native gesture pipeline is exercised: `touch-action`, pointer capture, compatibility
 *   click suppression, native horizontal/vertical scrolling and fling.
 * * Firefox remains the functional regression target; it has no multi-step touch gesture
 *   API, so the gesture-level suite is Chromium-only by design.
 * * Requires the local (gitignored) fixtures and a fresh `npm run build`.
 */

const FIXTURE = "/home-grid-item.fixture.html";

/**
 * Persists one dotted setting path and reloads, so the panel boots from a known value.
 *
 * @param page  - Fixture page with the GM polyfill installed.
 * @param path  - Dot path, e.g. "styling.avatar.size".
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

/**
 * Loads the fixture and installs the GM polyfill when the page is still blank.
 *
 * * Seeded tests boot the fixture themselves and then reload; this guard keeps the seed
 *   intact instead of navigating again.
 */
async function ensureFixture(page: Page): Promise<void> {
    const hasInvoker = await page.evaluate(
        () => typeof (window as unknown as { __gmInvoke?: unknown }).__gmInvoke === "function",
    );
    if (!hasInvoker) await openFixtureWithUserscript(page, FIXTURE, false);
}

/** Opens the panel through the GM menu command and waits for the mount. */
async function openPanel(page: Page): Promise<void> {
    await ensureFixture(page);
    await openPanelViaCommand(page);
    await expect(page.locator(".yt-tweaks-panel")).toBeVisible({ timeout: 5000 });
}

/**
 * Opens a category by touching its start-page card.
 *
 * @returns The copy lookup bound to the effective GUI locale.
 */
async function openCategory(page: Page, categoryId: string): Promise<CopyFn> {
    await openPanel(page);
    await tapLocator(page, page.locator(`[data-act="cat-open"][data-cat="${categoryId}"]`));
    await expect(page.locator(".yt-tweaks-catpage")).toBeVisible();
    return copyFor(await readGuiLocale(page));
}

/** Scrolls a locator into view, then taps its center. */
async function tapLocator(page: Page, locator: Locator): Promise<void> {
    await locator.scrollIntoViewIfNeeded();
    await tap(page, await centerOf(locator));
}

/** Asserts a rendered box is at least `minimum` px in both dimensions. */
async function expectBoxAtLeast(locator: Locator, minimum: number): Promise<void> {
    await expect(locator).toBeVisible();
    const box = await locator.boundingBox();
    expect(box).not.toBeNull();
    // * Chromium rounds device pixels; 43.9999 is the 44 px target.
    expect(box!.width).toBeGreaterThanOrEqual(minimum - 0.5);
    expect(box!.height).toBeGreaterThanOrEqual(minimum - 0.5);
}

/**
 * Asserts that a point offset from an element's center still hit-tests to that element.
 *
 * * Used for pseudo-element hit areas (grip, stepper cells, switch, reset) where the
 *   visible box stays smaller than 44 px by design.
 */
async function expectHitAt(locator: Locator, dx: number, dy: number): Promise<void> {
    const hit = await locator.evaluate(
        (element, offset) => {
            const node = element as HTMLElement;
            const rect = node.getBoundingClientRect();
            const target = document.elementFromPoint(
                rect.left + rect.width / 2 + offset.dx,
                rect.top + rect.height / 2 + offset.dy,
            );
            return target === node || node.contains(target);
        },
        { dx, dy },
    );
    expect(hit).toBe(true);
}

/** Reads the rendered guide group-order row ids. */
async function groupOrder(page: Page): Promise<string[]> {
    return page
        .locator('[data-section="guide-group-order"] .yt-tweaks-dnd-row')
        .evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.rowId ?? ""));
}

/** Reads the persisted guide group order from the GM store. */
async function storedGroupOrder(page: Page): Promise<string[] | undefined> {
    return page.evaluate(() => {
        const w = window as unknown as { GM_getValue: (key: string, def: string) => string };
        return JSON.parse(w.GM_getValue("ytTweaksSettings", "{}")).guide?.entries?.groups?.order;
    });
}

/** Opens the guide category and centers the group-order section. */
async function openGuideOrder(page: Page): Promise<CopyFn> {
    const copy = await openCategory(page, "guide-sidebar");
    await page
        .locator('[data-section="guide-group-order"]')
        .evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
    return copy;
}

test.describe("touch panel", () => {
    // * The captured fixtures are desktop HTML and carry no viewport meta. Without it,
    //   Chromium's mobile emulation lays the page out at 980 px and the panel clamps to
    //   950 px instead of the phone width. Inject the meta into the served fixture.
    test.beforeEach(async ({ page }) => {
        await page.route("**/*.fixture.html", async (route) => {
            const response = await route.fetch();
            const body = await response.text();
            const withViewport = body.includes('name="viewport"')
                ? body
                : body.replace(
                      /<head([^>]*)>/i,
                      '<head$1><meta name="viewport" content="width=device-width, initial-scale=1">',
                  );
            await route.fulfill({ response, body: withViewport });
        });
    });

    test("emulated touch context exposes coarse-pointer media and opens the panel", async ({ page }) => {
        await openFixtureWithUserscript(page, FIXTURE, false);
        const media = await page.evaluate(() => ({
            coarse: matchMedia("(pointer: coarse)").matches,
            hoverNone: matchMedia("(hover: none)").matches,
            touchPoints: navigator.maxTouchPoints,
        }));
        expect(media.coarse).toBe(true);
        expect(media.hoverNone).toBe(true);
        expect(media.touchPoints).toBeGreaterThan(0);

        await openPanel(page);
    });

    test("critical controls expose >= 44 px targets without header overflow", async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 800 });
        await openCategory(page, "video-item");

        for (const chip of await page.locator(".yt-tweaks-header-chip").all()) {
            await expectBoxAtLeast(chip, 44);
        }

        const headerOverflow = await page
            .locator(".yt-tweaks-header")
            .evaluate((element) => (element as HTMLElement).scrollWidth - (element as HTMLElement).clientWidth);
        expect(headerOverflow).toBeLessThanOrEqual(1);

        await expectBoxAtLeast(page.locator(".yt-tweaks-cat-back"), 44);
        await expectBoxAtLeast(page.locator(".yt-tweaks-nextcat"), 44);
        await expectBoxAtLeast(page.locator(".yt-tweaks-secarrow").first(), 44);
        await expectBoxAtLeast(page.locator(".yt-tweaks-segarrow").first(), 44);
        await expectBoxAtLeast(page.locator(".yt-tweaks-statusbar .yt-tweaks-util-row").first(), 44);

        // * The backdrop slider lives in the System category and keeps a 44 px input height.
        await tapLocator(page, page.locator('[data-act="cat-back"]'));
        await tapLocator(page, page.locator('[data-act="cat-open"][data-cat="system"]'));
        const slider = page.locator(".yt-tweaks-slider-input").first();
        await slider.scrollIntoViewIfNeeded();
        await expectBoxAtLeast(slider, 44);
    });

    test("pseudo hit areas extend the grip, stepper cells, switch and reset", async ({ page }) => {
        const copy = await openGuideOrder(page);
        const handle = page.locator('[data-section="guide-group-order"] .yt-tweaks-dnd-handle').first();
        await expectBoxAtLeast(handle, 24);
        await expectHitAt(handle, 13, 0);
        await expectHitAt(handle, -13, 0);
        await expectHitAt(handle, 0, 13);
        await expectHitAt(handle, 0, -13);

        await tapLocator(page, page.locator('[data-act="cat-back"]'));
        await tapLocator(page, page.locator('[data-act="cat-open"][data-cat="menubar"]'));
        const stepperField = page
            .locator(".yt-tweaks-field")
            .filter({ hasText: copy("fielddesc.styling.masthead.logoSpacing") })
            .first();
        const plus = stepperField.locator('[data-dir="1"]');
        await plus.scrollIntoViewIfNeeded();
        await expectBoxAtLeast(plus, 40);
        await expectHitAt(plus, 21, 0);
        await expectHitAt(plus, -21, 0);
        await expectHitAt(plus, 0, 21);
        await expectHitAt(plus, 0, -21);

        const toggle = page.locator(".yt-tweaks-section-toggle").first();
        await toggle.scrollIntoViewIfNeeded();
        await expectHitAt(toggle, 0, 19);
        await expectHitAt(toggle, 0, -19);

        await tapLocator(page, page.locator('[data-act="cat-back"]'));
        await tapLocator(page, page.locator('[data-act="cat-open"][data-cat="system"]'));
        const reset = page.locator(".yt-tweaks-section-reset").first();
        await reset.scrollIntoViewIfNeeded();
        await expectHitAt(reset, 0, 19);
        await expectHitAt(reset, 0, -19);
    });

    test("segmented pill selects on tap; a horizontal swipe only pans the track", async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 800 });
        await openFixtureWithUserscript(page, FIXTURE, false);
        await seedSetting(page, "styling.avatar.size", "xsmall");
        const copy = await openCategory(page, "video-item");

        const section = page.getByRole("region", { name: copy("sec.meta-row") });
        const group = section.getByRole("radiogroup", { name: copy("field.avatarSize") });
        await expect(group).toBeVisible();
        const large = group.locator('label[data-seg-value="large"]');
        await tapLocator(page, large);
        await expect(large.locator("input")).toBeChecked();

        const checkedBefore = await group.getByRole("radio", { checked: true }).getAttribute("value");
        await group.evaluate((element) => {
            (element as HTMLElement).scrollLeft = 0;
        });
        const box = (await group.boundingBox())!;
        await touchSwipe(
            page,
            { x: box.x + box.width * 0.75, y: box.y + box.height / 2 },
            { x: box.x + box.width * 0.2, y: box.y + box.height / 2 },
            { steps: 10 },
        );
        await expect.poll(() => group.evaluate((element) => (element as HTMLElement).scrollLeft)).toBeGreaterThan(0);
        await expect(group.getByRole("radio", { checked: true })).toHaveAttribute("value", checkedBefore!);
    });

    test("stepper taps exactly once and long-press repeats on touch", async ({ page }) => {
        const copy = await openCategory(page, "menubar");
        const field = page
            .locator(".yt-tweaks-field")
            .filter({ hasText: copy("fielddesc.styling.masthead.logoSpacing") })
            .first();
        const input = field.locator(".yt-tweaks-stepper-num");
        const plus = field.locator('[data-dir="1"]');
        await input.scrollIntoViewIfNeeded();
        const step = Number(await input.getAttribute("step"));
        const point = await centerOf(plus);

        const beforeTap = Number(await input.inputValue());
        await tap(page, point);
        await expect.poll(async () => Number(await input.inputValue())).toBeCloseTo(beforeTap + step, 5);

        // * Let the suppression window lapse before the next press.
        await page.waitForTimeout(550);
        const beforeHold = Number(await input.inputValue());
        await longPress(page, point, 900);
        await expect.poll(async () => Number(await input.inputValue())).toBeGreaterThan(beforeHold + step);
        await page.waitForTimeout(550);

        const beforeSecondTap = Number(await input.inputValue());
        await tap(page, point);
        await expect.poll(async () => Number(await input.inputValue())).toBeCloseTo(beforeSecondTap + step, 5);
    });

    test("grip touch drag reorders rows and persists", async ({ page }) => {
        await openGuideOrder(page);
        const before = await groupOrder(page);
        const handle = page.locator(
            `[data-section="guide-group-order"] [data-row-id="${before[0]}"] .yt-tweaks-dnd-handle`,
        );
        const target = page.locator(`[data-section="guide-group-order"] [data-row-id="${before[1]}"]`);
        const from = await centerOf(handle);
        const targetBox = (await target.boundingBox())!;
        await touchDrag(page, from, { x: from.x, y: targetBox.y + targetBox.height - 2 }, { steps: 8 });

        const expected = [before[1], before[0], ...before.slice(2)];
        await expect.poll(() => groupOrder(page)).toEqual(expected);
        await expect.poll(() => storedGroupOrder(page), { timeout: 8000 }).toEqual(expected);
    });

    test("touch drag on the label scrolls natively and never reorders", async ({ page }) => {
        await openGuideOrder(page);
        const before = await groupOrder(page);
        const zone = page.locator(`[data-row-id="${before[0]}"] .yt-tweaks-dnd-zone`);
        const zoneBox = (await zone.boundingBox())!;
        const content = page.locator(".yt-tweaks-content");
        const scrollBefore = await content.evaluate((element) => (element as HTMLElement).scrollTop);
        const from = { x: zoneBox.x + zoneBox.width * 0.7, y: zoneBox.y + zoneBox.height / 2 };

        await touchSwipe(page, from, { x: from.x, y: from.y - 140 }, { steps: 10 });

        await expect
            .poll(() => content.evaluate((element) => (element as HTMLElement).scrollTop))
            .toBeGreaterThan(scrollBefore);
        expect(await groupOrder(page)).toEqual(before);
        await expect(page.locator(".yt-tweaks-drag-ghost")).toHaveCount(0);
    });

    test("vertical swipe scrolls the panel content", async ({ page }) => {
        await openCategory(page, "video-item");
        const content = page.locator(".yt-tweaks-content");
        const box = (await content.boundingBox())!;
        const before = await content.evaluate((element) => (element as HTMLElement).scrollTop);
        // * Starts on a segmented pill: the nested horizontal track used to swallow the
        //   vertical gesture entirely; pan-scroll.ts now forwards it to the content.
        const from = { x: box.x + box.width / 2, y: box.y + box.height * 0.75 };

        await touchSwipe(page, from, { x: from.x, y: from.y - 220 }, { steps: 10 });

        await expect
            .poll(() => content.evaluate((element) => (element as HTMLElement).scrollTop))
            .toBeGreaterThan(before);
    });

    test("header touch drag moves the panel", async ({ page }) => {
        await openPanel(page);
        const panel = page.locator(".yt-tweaks-panel");
        const header = page.locator(".yt-tweaks-header");
        const before = (await panel.boundingBox())!;
        const headerBox = (await header.boundingBox())!;
        const from = { x: headerBox.x + 70, y: headerBox.y + headerBox.height / 2 };

        await touchDrag(page, from, { x: from.x + 36, y: from.y + 28 }, { steps: 12 });

        await expect
            .poll(async () => {
                const box = await panel.boundingBox();
                return box ? { x: Math.round(box.x), y: Math.round(box.y) } : null;
            })
            .not.toEqual({ x: Math.round(before.x), y: Math.round(before.y) });
    });

    test("SE corner touch drag resizes the panel", async ({ page }) => {
        await openPanel(page);
        const panel = page.locator(".yt-tweaks-panel");
        const before = (await panel.boundingBox())!;
        const corner = page.locator(".yt-tweaks-rh.se");
        const point = await centerOf(corner);

        await touchDrag(page, point, { x: point.x - 60, y: point.y - 50 }, { steps: 12 });

        await expect
            .poll(async () => {
                const box = await panel.boundingBox();
                return box ? Math.round(box.height) : null;
            })
            .toBeLessThan(Math.round(before.height));
    });

    test("edge resize handles extend the coarse target outward past the border", async ({ page }) => {
        await openPanel(page);
        const panel = page.locator(".yt-tweaks-panel");
        const west = page.locator(".yt-tweaks-rh.w");
        const box = (await panel.boundingBox())!;

        // * The 6 px edge strip grows ~44 px outward through its pseudo-element; the panel
        //   content keeps its full surface, so the target must not reach inward.
        const probe = await west.evaluate((element, left) => {
            const rect = (element as HTMLElement).getBoundingClientRect();
            const y = rect.top + rect.height / 2;
            return {
                outward: document.elementFromPoint(left - 8, y) === element,
                inward: document.elementFromPoint(left + 8, y) === element,
            };
        }, box.x);
        expect(probe.outward).toBe(true);
        expect(probe.inward).toBe(false);
    });

    test("backdrop tap closes the panel", async ({ page }) => {
        await openPanel(page);
        await tap(page, { x: 4, y: 4 });
        await expect(page.locator(".yt-tweaks-panel")).toHaveCount(0);
    });

    test("palette opens and a result is tappable", async ({ page }) => {
        await openPanel(page);
        await tapLocator(page, page.locator(".yt-tweaks-headsearch"));
        await expect(page.locator(".yt-tweaks-palette")).toBeVisible();
        await page.locator(".yt-tweaks-palette-input").fill("guide");
        const first = page.locator(".yt-tweaks-palette-item").first();
        await expect(first).toBeVisible();
        await tapLocator(page, first);
        await expect(page.locator(".yt-tweaks-palette")).toHaveCount(0);
    });

    test("card-reset toast action is tappable and undoes the reset", async ({ page }) => {
        const copy = await openCategory(page, "system");
        const anonymize = page.getByRole("radiogroup", { name: copy("field.anonymize") });
        const checked = anonymize.getByRole("radio", { checked: true });
        const checkedValue = await checked.getAttribute("value");
        const other = anonymize.locator(`label[data-seg-value="${checkedValue === "true" ? "false" : "true"}"]`);
        await tapLocator(page, other);
        await expect(other.locator("input")).toBeChecked();

        const reset = page.locator('[data-act="card-reset"][data-card="tweaks"]');
        await expect(reset).toBeEnabled();
        await tapLocator(page, reset);
        await expect(page.locator(".yt-tweaks-toast")).toBeVisible();
        const action = page.locator(".yt-tweaks-toast-action");
        await expectBoxAtLeast(action, 44);

        await tapLocator(page, action);
        await expect(anonymize.getByRole("radio", { checked: true })).toHaveAttribute(
            "value",
            (await other.locator("input").getAttribute("value"))!,
        );
    });

    test("masthead custom buttons expose a 44 px target and the idle row stays opaque without hover", async ({
        page,
    }) => {
        await openFixtureWithUserscript(page, "/masthead.fixture.html", false);
        // * Idle-dim would stick forever on a no-hover device without the media override.
        await seedSetting(page, "styling.masthead.toprowOpacityIdle", 40);

        const opacity = await page
            .locator("ytd-masthead #container")
            .evaluate((element) => getComputedStyle(element).opacity);
        expect(opacity).toBe("1");

        const button = page.locator("#yt-tweaks-rightbar .yt-tweaks-masthead-btn").first();
        await expect(button).toBeVisible();
        // * 40 px visual box + the 2 px coarse ring => a 44 px finger target.
        await expectHitAt(button, 21, 0);
        await expectHitAt(button, 0, 21);

        await tapLocator(page, button);
        await expect(page.locator(".yt-tweaks-panel")).toBeVisible({ timeout: 5000 });
    });

    test("scroll toast chips are tappable through the 44 px coarse target", async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 640 });
        await openFixtureWithUserscript(page, FIXTURE, false);
        await seedSetting(page, "scrollToast.behaviour", "always");

        // * Keep the fixture scrollable even when it is shorter than the viewport.
        await page.evaluate(() => {
            const root = document.scrollingElement;
            if (!root || root.scrollHeight <= window.innerHeight + 10) {
                const spacer = document.createElement("div");
                spacer.style.height = "3000px";
                document.body.appendChild(spacer);
            }
            window.scrollTo(0, 300);
            window.dispatchEvent(new Event("scroll"));
        });

        const bottom = page.locator('.yt-tweaks-scroll-toast-btn[data-dir="bottom"]');
        await expect(bottom).toHaveAttribute("data-visible", "true");
        // * 32 px chip + the 6 px coarse ring => a 44 px finger target.
        await expectHitAt(bottom, 0, 21);

        const before = await page.evaluate(() => window.scrollY);
        await tapLocator(page, bottom);
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before + 100);

        const top = page.locator('.yt-tweaks-scroll-toast-btn[data-dir="top"]');
        await expect(top).toHaveAttribute("data-visible", "true");
        await tapLocator(page, top);
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    });
});
