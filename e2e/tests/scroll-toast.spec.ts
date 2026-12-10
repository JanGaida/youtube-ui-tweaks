import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { test, expect } from "@playwright/test";
import { injectGmPolyfill, injectUserscriptAfterLoad } from "../helpers/userscript";

/**
 * Scroll-toast E2E — the custom floating jump chips on a scrollable content page.
 *
 * The fixture is a grid-item capture, so the test appends a tall spacer to make the document
 * scrollable. Reduced motion is emulated so every jump is instant and the assertions do not
 * race a smooth-scroll animation.
 *
 * ! Requires a prior `npm run build` (the userscript is injected from `dist/`).
 */

const FIXTURE = "/home-grid-item.fixture.html";
const FIXTURE_PATH = resolve(process.cwd(), "src/lib/core/__fixtures__/home-grid-item.fixture.html");
const OVERLAY = "[data-yt-tweaks-scroll-toast]";
const TOP = `${OVERLAY} [data-dir="top"]`;
const BOTTOM = `${OVERLAY} [data-dir="bottom"]`;
const VIEWPORT = { width: 1000, height: 800 };
const SCROLL_HEIGHT = 4000;

/** Seeds settings, makes the fixture scrollable and injects the prod userscript. */
async function openScrollable(page: import("@playwright/test").Page, seeds: Record<string, unknown>): Promise<void> {
    await page.setViewportSize(VIEWPORT);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await injectGmPolyfill(page);
    await page.goto(FIXTURE);
    await page.evaluate(
        ({ json, height }) => {
            (window as unknown as { GM_setValue: (key: string, value: string) => void }).GM_setValue(
                "ytTweaksSettings",
                json,
            );
            const spacer = document.createElement("div");
            spacer.style.cssText = `height:${height}px;width:1px`;
            spacer.setAttribute("aria-hidden", "true");
            document.body.append(spacer);
        },
        { json: JSON.stringify(seeds), height: SCROLL_HEIGHT },
    );
    await injectUserscriptAfterLoad(page, false);
    await expect(page.locator(OVERLAY)).toBeAttached({ timeout: 5000 });
}

const describeFixture = existsSync(FIXTURE_PATH) ? test.describe : test.describe.skip;

/** Places a 4×4 fixed click counter underneath the overlay at one viewport point. */
async function installClickStub(page: import("@playwright/test").Page, point: { x: number; y: number }): Promise<void> {
    await page.evaluate(({ x, y }) => {
        const stub = document.createElement("div");
        stub.id = "tol-stub";
        stub.style.cssText = `position:fixed;left:${x - 2}px;top:${y - 2}px;width:4px;height:4px;z-index:100;`;
        stub.addEventListener("click", () => {
            const w = window as unknown as { __tolStubClicks?: number };
            w.__tolStubClicks = (w.__tolStubClicks ?? 0) + 1;
        });
        document.body.append(stub);
    }, point);
}

/** Viewport point 12 px right of the top chip's pill (inside a `large` tolerance ring). */
async function nearMissPoint(page: import("@playwright/test").Page): Promise<{ x: number; y: number }> {
    const box = await page.locator(TOP).boundingBox();
    expect(box).not.toBeNull();
    return { x: (box?.x ?? 0) + (box?.width ?? 0) + 12, y: (box?.y ?? 0) + (box?.height ?? 0) / 2 };
}

describeFixture("scroll toasts", () => {
    test("scrolling down reveals the bottom chip and the click jumps to the page end", async ({ page }) => {
        await openScrollable(page, {
            scrollToast: {
                enabled: true,
                top: true,
                bottom: true,
                behaviour: "scroll",
                timeout: "normal",
            },
        });

        await page.evaluate(() => window.scrollTo(0, 1000));
        await expect(page.locator(BOTTOM)).toHaveAttribute("data-visible", "true");
        await expect(page.locator(TOP)).toHaveAttribute("data-visible", "false");

        const expected = await page.evaluate(() => {
            const root = document.scrollingElement ?? document.documentElement;
            return Math.max(0, root.scrollHeight - window.innerHeight);
        });
        await page.locator(BOTTOM).click();
        await expect
            .poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - expected))
            .toBeLessThanOrEqual(2);
    });

    test("always mode keeps the top chip visible while the page is scrolled", async ({ page }) => {
        await openScrollable(page, {
            scrollToast: { enabled: true, top: true, bottom: true, behaviour: "always" },
        });

        await page.evaluate(() => window.scrollTo(0, 100));
        await expect(page.locator(TOP)).toHaveAttribute("data-visible", "true");
        await expect(page.locator(BOTTOM)).toHaveAttribute("data-visible", "true");
    });

    test("the top chip hides when the page returns to the very top", async ({ page }) => {
        await openScrollable(page, {
            scrollToast: { enabled: true, top: true, bottom: true, behaviour: "scroll", timeout: "never" },
        });

        // * Reveal the top chip with a large upward scroll first.
        await page.evaluate(() => window.scrollTo(0, 1000));
        await expect(page.locator(BOTTOM)).toHaveAttribute("data-visible", "true");
        await page.evaluate(() => window.scrollTo(0, 5));
        await expect(page.locator(TOP)).toHaveAttribute("data-visible", "true");

        // * 1 px steps: every delta is below the direction threshold, yet the chip must
        //   still be re-evaluated and hidden at the top.
        for (const y of [4, 3, 2, 1, 0]) {
            await page.evaluate((top) => window.scrollTo(0, top), y);
            await page.evaluate(() => new Promise(requestAnimationFrame));
        }
        await expect(page.locator(TOP)).toHaveAttribute("data-visible", "false");
    });

    test("text style hides the glyph and the shared color palette is applied", async ({ page }) => {
        await openScrollable(page, {
            scrollToast: {
                enabled: true,
                top: true,
                bottom: true,
                behaviour: "always",
                style: "text",
                color: "blue",
            },
        });

        await page.evaluate(() => window.scrollTo(0, 100));
        await expect(page.locator(TOP)).toHaveAttribute("data-visible", "true");

        const css = await page.locator("#yt-tweaks-css").textContent();
        expect(css).toContain('[data-style="text"]');
        expect(css).toContain("background-color:#0047b3");

        const labelDisplay = await page
            .locator(`${TOP} .yt-tweaks-scroll-toast-label`)
            .evaluate((el) => getComputedStyle(el).display);
        const glyphDisplay = await page.locator(`${TOP} svg`).evaluate((el) => getComputedStyle(el).display);
        expect(labelDisplay).not.toBe("none");
        expect(glyphDisplay).toBe("none");
    });

    test("surface and shadow settings drive the chip CSS and data attributes", async ({ page }) => {
        await openScrollable(page, {
            scrollToast: {
                enabled: true,
                top: true,
                bottom: true,
                behaviour: "always",
                surface: "off",
                shadow: "strong",
                shadowSize: "normal",
                color: "blue",
            },
        });

        await page.evaluate(() => window.scrollTo(0, 100));
        await expect(page.locator(OVERLAY)).toHaveAttribute("data-surface", "off");

        const css = await page.locator("#yt-tweaks-css").textContent();
        expect(css).toContain("background: transparent;");
        expect(css).not.toContain("background-color:#0047b3");
        expect(css).toContain("0 0 12px 6px rgba(0, 0, 0, 0.68)");
        expect(css).toContain("0 0 24px 12px rgba(0, 0, 0, 0.46)");

        const background = await page.locator(TOP).evaluate((el) => getComputedStyle(el).backgroundColor);
        expect(background).toBe("rgba(0, 0, 0, 0)");
    });

    test("position left anchors the chip to the left edge", async ({ page }) => {
        await openScrollable(page, {
            scrollToast: { enabled: true, top: true, bottom: true, behaviour: "always", position: "left" },
        });
        await page.evaluate(() => window.scrollTo(0, 100));
        await expect(page.locator(OVERLAY)).toHaveAttribute("data-position", "left");
        const box = await page.locator(TOP).boundingBox();
        expect(box).not.toBeNull();
        expect(Math.abs((box?.x ?? 0) - 16)).toBeLessThanOrEqual(1);
    });

    test("position center centers the chip in the viewport", async ({ page }) => {
        await openScrollable(page, {
            scrollToast: { enabled: true, top: true, bottom: true, behaviour: "always", position: "center" },
        });
        await page.evaluate(() => window.scrollTo(0, 100));
        await expect(page.locator(OVERLAY)).toHaveAttribute("data-position", "center");
        const box = await page.locator(TOP).boundingBox();
        expect(box).not.toBeNull();
        expect(Math.abs((box?.x ?? 0) + (box?.width ?? 0) / 2 - VIEWPORT.width / 2)).toBeLessThanOrEqual(1);
    });

    test("edge offset places the chip flush to the viewport edge", async ({ page }) => {
        await openScrollable(page, {
            scrollToast: { enabled: true, top: true, bottom: true, behaviour: "always", edgeOffset: 0 },
        });
        await page.evaluate(() => window.scrollTo(0, 100));
        const box = await page.locator(TOP).boundingBox();
        expect(box).not.toBeNull();
        const rightInset = VIEWPORT.width - ((box?.x ?? 0) + (box?.width ?? 0));
        expect(Math.abs(rightInset)).toBeLessThanOrEqual(1);
        expect(Math.abs(box?.y ?? -1)).toBeLessThanOrEqual(1);
    });

    test("custom size drives the rendered chip height", async ({ page }) => {
        await openScrollable(page, {
            scrollToast: {
                enabled: true,
                top: true,
                bottom: true,
                behaviour: "always",
                style: "text",
                size: "custom",
                sizeCustom: 48,
                sizeCustomUnit: "px",
            },
        });
        await page.evaluate(() => window.scrollTo(0, 100));
        const textBox = await page.locator(TOP).boundingBox();
        expect(textBox).not.toBeNull();
        expect(Math.abs((textBox?.height ?? 0) - 48)).toBeLessThanOrEqual(1);

        const css = await page.locator("#yt-tweaks-css").textContent();
        expect(css).toContain("--st-size: 48px");
        expect(css).toContain("calc(var(--st-size) * 1.25)");
    });

    test("the bottom jump reaches the document end and swaps the actionable chip", async ({ page }) => {
        await openScrollable(page, {
            scrollToast: { enabled: true, top: true, bottom: true, behaviour: "always" },
        });

        const max = await page.evaluate(() => {
            const root = document.scrollingElement ?? document.documentElement;
            return Math.max(0, root.scrollHeight - window.innerHeight);
        });
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.locator(BOTTOM).click();
        await expect
            .poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - max))
            .toBeLessThanOrEqual(2);

        await expect(page.locator(BOTTOM)).toHaveAttribute("data-visible", "false");
        await expect(page.locator(TOP)).toHaveAttribute("data-visible", "true");
    });

    test("the hover band follows the configured position", async ({ page }) => {
        await openScrollable(page, {
            scrollToast: {
                enabled: true,
                top: true,
                bottom: true,
                behaviour: "hover",
                hoverRange: "normal",
                position: "left",
            },
        });
        await page.evaluate(() => window.scrollTo(0, 1000));

        // * Headless Firefox reports no pointer unless the project sets the pointer prefs; fail
        //   loudly instead of silently asserting the no-hover fallback.
        expect(await page.evaluate(() => matchMedia("(hover: hover)").matches)).toBe(true);
        await page.mouse.move(10, 40);
        await expect(page.locator(TOP)).toHaveAttribute("data-visible", "true");
        await page.mouse.move(VIEWPORT.width / 2, VIEWPORT.height / 2);
        await expect(page.locator(TOP)).toHaveAttribute("data-visible", "false");
    });

    test("hover reveals only the chip of the matching right-corner zone", async ({ page }) => {
        await openScrollable(page, {
            scrollToast: { enabled: true, top: true, bottom: true, behaviour: "hover", hoverRange: "normal" },
        });

        // * The top chip is available as soon as the page can scroll up; leave the page top first.
        await page.evaluate(() => window.scrollTo(0, 1000));

        expect(await page.evaluate(() => matchMedia("(hover: hover)").matches)).toBe(true);
        await page.mouse.move(VIEWPORT.width - 10, 40);
        await expect(page.locator(TOP)).toHaveAttribute("data-visible", "true");
        await expect(page.locator(BOTTOM)).toHaveAttribute("data-visible", "false");

        await page.mouse.move(VIEWPORT.width / 2, VIEWPORT.height / 2);
        await expect(page.locator(TOP)).toHaveAttribute("data-visible", "false");
        await expect(page.locator(BOTTOM)).toHaveAttribute("data-visible", "false");

        await page.mouse.move(VIEWPORT.width - 10, VIEWPORT.height - 10);
        await expect(page.locator(TOP)).toHaveAttribute("data-visible", "false");
        await expect(page.locator(BOTTOM)).toHaveAttribute("data-visible", "true");
    });

    test("the tolerance ring turns a near-miss click into a jump", async ({ page }) => {
        await openScrollable(page, {
            scrollToast: { enabled: true, top: true, bottom: true, behaviour: "always", tolerance: "large" },
        });
        await page.evaluate(() => window.scrollTo(0, 100));
        await expect(page.locator(TOP)).toHaveAttribute("data-visible", "true");

        const point = await nearMissPoint(page);
        await installClickStub(page, point);
        await page.mouse.click(point.x, point.y);

        await expect.poll(async () => page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(2);
        expect(
            await page.evaluate(() => (window as unknown as { __tolStubClicks?: number }).__tolStubClicks ?? 0),
        ).toBe(0);
    });

    test("with the tolerance off the same near-miss click reaches the page", async ({ page }) => {
        await openScrollable(page, {
            scrollToast: { enabled: true, top: true, bottom: true, behaviour: "always", tolerance: "off" },
        });
        await page.evaluate(() => window.scrollTo(0, 100));
        await expect(page.locator(TOP)).toHaveAttribute("data-visible", "true");

        const point = await nearMissPoint(page);
        await installClickStub(page, point);
        await page.mouse.click(point.x, point.y);

        await expect
            .poll(async () =>
                page.evaluate(() => (window as unknown as { __tolStubClicks?: number }).__tolStubClicks ?? 0),
            )
            .toBe(1);
        expect(await page.evaluate(() => window.scrollY)).toBeGreaterThanOrEqual(98);
    });

    test("the chip highlights while the pointer is in the tolerance area", async ({ page }) => {
        await openScrollable(page, {
            scrollToast: { enabled: true, top: true, bottom: true, behaviour: "always", tolerance: "large" },
        });
        await page.evaluate(() => window.scrollTo(0, 100));
        await expect(page.locator(TOP)).toHaveAttribute("data-visible", "true");

        // * Surface regression guard: the chip must not blend into the #0f0f0f page.
        const surface = await page.locator(TOP).evaluate((el) => ({
            background: getComputedStyle(el).backgroundColor,
            borderWidth: getComputedStyle(el).borderTopWidth,
        }));
        expect(surface.background).toBe("rgb(39, 39, 39)");
        // * No border at all — the UA default border would reappear if `border` were only omitted.
        expect(surface.borderWidth).toBe("0px");

        const point = await nearMissPoint(page);
        await page.mouse.move(point.x, point.y);
        const near = await page.locator(TOP).evaluate((el) => ({
            background: getComputedStyle(el).backgroundColor,
            ringWidth: getComputedStyle(el, "::before").borderTopWidth,
            shadow: getComputedStyle(el).boxShadow,
        }));
        // * The hit ring is paint-free: the gradient shadow is the only thing drawn around the chip.
        expect(near.ringWidth).toBe("0px");
        // * The wide spread gradient shadow is present and identical in every state.
        expect(near.shadow).toContain("16px 8px");

        await page.mouse.move(VIEWPORT.width / 2, VIEWPORT.height / 2);
        const resting = await page.locator(TOP).evaluate((el) => ({
            background: getComputedStyle(el).backgroundColor,
            shadow: getComputedStyle(el).boxShadow,
        }));
        // * Approaching the ring brightens only the surface; the chip has no border and no glow.
        expect(near.background).not.toBe(resting.background);
        expect(near.shadow).toBe(resting.shadow);
    });

    test("a press inside the tolerance ring pulses the chip", async ({ page }) => {
        await openScrollable(page, {
            scrollToast: { enabled: true, top: true, bottom: true, behaviour: "always", tolerance: "large" },
        });
        // * The pulse is part of the motion budget: it is skipped under reduced motion.
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await page.evaluate(() => window.scrollTo(0, 100));
        await expect(page.locator(TOP)).toHaveAttribute("data-visible", "true");

        const point = await nearMissPoint(page);
        await page.mouse.move(point.x, point.y);
        await page.mouse.down();
        const hit = await page.locator(TOP).evaluate((el) => ({
            attr: el.dataset.tolHit ?? null,
            filter: getComputedStyle(el).filter,
        }));
        await page.mouse.up();
        expect(hit.attr).toBe("true");
        expect(hit.filter).not.toBe("none");
    });
});
