import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { injectGmPolyfill, injectUserscriptAfterLoad } from "../helpers/userscript";
import { injectNativeLockupCss } from "../helpers/native-lockup-css";

/**
 * E2E for the Drei-Punkte-Anpassung axes against the REAL native lockup layout (kevlar_base,
 * verified 2026-12-07): the menu wrapper is ABSOLUTE, the host is its containing block and
 * reservation is TextContainer padding.
 *
 * - size: `default` keeps YouTube's native 36px, presets scale;
 * - arrangement: horizontal rotates the kebab icon 90°;
 * - position: top/bottom moves the absolute wrapper via top/right/bottom offsets;
 * - reserve: TextContainer padding (independent of visibility) keeps the button footprint free;
 * - visibility: visible forces opacity 1 (beats native show-on-hover), hidden removes the button,
 *   hover rests at opacity 0 and reveals on card hover / keyboard focus;
 * - captured fixtures (home/watch/premium) receive the native CSS via
 *   `e2e/helpers/native-lockup-css.ts` — they carry no lockup layout rules themselves.
 *
 * Synthetic fixture: `lockup-title-clamp-menu.fixture.html` (now simulated with the native
 * absolute layout). Captured: `home-grid-item`, `watch-recommendations` (off-grid dispatch) and
 * `premium-sidebar-promo` (native `MoveLockupOverflowMenuToBottomRight` +
 * `ShowMenuButtonOnHover`).
 */

const FIXTURES_DIR = resolve(process.cwd(), "src/lib/core/__fixtures__");
const HOME_FIXTURE = "/lockup-title-clamp-menu.fixture.html";
const CAPTURED_HOME_FIXTURE = "/home-grid-item.fixture.html";
const WATCH_FIXTURE = "/watch-recommendations.fixture.html";
const PREMIUM_FIXTURE = "/premium-sidebar-promo.fixture.html";

const HOST = ".ytLockupMetadataViewModelHost";
const MENU = ".ytLockupMetadataViewModelMenuButton";
const MENU_BTN = "button.ytSpecButtonShapeNextIconButton";
const MENU_ICON = ".ytSpecButtonShapeNextIcon";
const TEXT = ".ytLockupMetadataViewModelTextContainer";
const TITLE = ".ytLockupMetadataViewModelTitle";
const ITEM = "ytd-rich-item-renderer";

const hasHome = existsSync(resolve(FIXTURES_DIR, "lockup-title-clamp-menu.fixture.html"));
const hasCapturedHome = existsSync(resolve(FIXTURES_DIR, "home-grid-item.fixture.html"));
const hasWatch = existsSync(resolve(FIXTURES_DIR, "watch-recommendations.fixture.html"));
const hasPremium = existsSync(resolve(FIXTURES_DIR, "premium-sidebar-promo.fixture.html"));

/** Seeds partial settings, navigates to a fixture, optionally injects the native lockup CSS. */
async function open(page: Page, fixture: string, seeds: Record<string, unknown>, native = false): Promise<void> {
    await page.goto(fixture);
    if (native) await injectNativeLockupCss(page);
    await page.evaluate((json) => (window as any).GM_setValue("ytTweaksSettings", json), JSON.stringify(seeds));
    await injectUserscriptAfterLoad(page, false);
    await page.waitForFunction(
        (needle) => document.getElementById("yt-tweaks-css")?.textContent?.includes(needle) ?? false,
        MENU,
    );
}

/** Computed menu-wrapper/button/icon/text geometry for one card. */
async function menuStyle(page: Page, index = 0) {
    return page.evaluate(
        ({ hostSel, menuSel, btnSel, iconSel, textSel, titleSel, idx }) => {
            const wrapper = document.querySelectorAll<HTMLElement>(menuSel)[idx];
            if (!wrapper) return null;
            const host = wrapper.closest<HTMLElement>(hostSel);
            const button = wrapper.querySelector<HTMLElement>(btnSel);
            const icon = wrapper.querySelector<HTMLElement>(iconSel);
            const text = host ? host.querySelector<HTMLElement>(textSel) : null;
            const title = host ? host.querySelector<HTMLElement>(titleSel) : null;
            if (!host) return null;

            const wrap = getComputedStyle(wrapper);
            const textStyle = text ? getComputedStyle(text) : null;
            const titleStyle = title ? getComputedStyle(title) : null;
            const rect = (el: HTMLElement | null): DOMRectLike =>
                el
                    ? (() => {
                          const r = el.getBoundingClientRect();
                          return {
                              top: r.top,
                              right: r.right,
                              bottom: r.bottom,
                              left: r.left,
                              width: r.width,
                              height: r.height,
                          };
                      })()
                    : { top: 0, right: 0, bottom: 0, left: 0, width: 0, height: 0 };

            const transform = icon ? getComputedStyle(icon).transform : "";
            let rotation: number | null = null;
            if (transform && transform !== "none") {
                const matrix = new DOMMatrix(transform);
                rotation = Math.round((Math.atan2(matrix.b, matrix.a) * 180) / Math.PI);
            }

            return {
                display: wrap.display,
                opacity: wrap.opacity,
                pointerEvents: wrap.pointerEvents,
                position: wrap.position,
                top: wrap.top,
                bottom: wrap.bottom,
                right: wrap.right,
                left: wrap.left,
                transform: wrap.transform,
                wrapper: rect(wrapper),
                host: rect(host),
                text: rect(text),
                title: rect(title),
                textPaddingRight: textStyle ? parseFloat(textStyle.paddingRight) || 0 : 0,
                titlePaddingRight: titleStyle ? parseFloat(titleStyle.paddingRight) || 0 : 0,
                buttonWidth: rect(button).width,
                rotation,
            };
        },
        {
            hostSel: HOST,
            menuSel: MENU,
            btnSel: MENU_BTN,
            iconSel: MENU_ICON,
            textSel: TEXT,
            titleSel: TITLE,
            idx: index,
        },
    );
}

interface DOMRectLike {
    top: number;
    right: number;
    bottom: number;
    left: number;
    width: number;
    height: number;
}

test.beforeEach(async ({ page }) => {
    await injectGmPolyfill(page);
});

test.describe("menu button (synthetic fixture, native absolute layout)", () => {
    test.skip(!hasHome, "lockup-title-clamp-menu fixture missing");

    test("native default size is 36px and xlarge is 40px", async ({ page }) => {
        await open(page, HOME_FIXTURE, { styling: { menuButton: { size: "default", visibility: "visible" } } });
        expect((await menuStyle(page))!.buttonWidth).toBeCloseTo(36, 0);

        await open(page, HOME_FIXTURE, { styling: { menuButton: { size: "xlarge", visibility: "visible" } } });
        expect((await menuStyle(page))!.buttonWidth).toBeCloseTo(40, 0);
    });

    test("horizontal arrangement rotates the kebab icon by 90 degrees", async ({ page }) => {
        await open(page, HOME_FIXTURE, { styling: { menuButton: { arrangement: "horizontal" } } });
        expect(Math.abs((await menuStyle(page))!.rotation!)).toBeCloseTo(90, 0);

        await open(page, HOME_FIXTURE, { styling: { menuButton: { arrangement: "vertical" } } });
        expect((await menuStyle(page))!.rotation).toBeNull();
    });

    test("position top uses absolute offsets (host top -6, host right +10)", async ({ page }) => {
        await open(page, HOME_FIXTURE, { styling: { menuButton: { position: "top" } } });
        const style = (await menuStyle(page))!;
        expect(style.position).toBe("absolute");
        expect(style.transform).toBe("none");
        expect(Math.abs(style.wrapper.top - (style.host.top - 6))).toBeLessThanOrEqual(1);
        expect(Math.abs(style.wrapper.right - (style.host.right + 10))).toBeLessThanOrEqual(1);
    });

    test("position bottom uses absolute offsets (host bottom/right)", async ({ page }) => {
        await open(page, HOME_FIXTURE, { styling: { menuButton: { position: "bottom" } } });
        const style = (await menuStyle(page))!;
        expect(style.position).toBe("absolute");
        // * Firefox resolves `top:auto` to its used px value — geometry is the assertion.
        expect(Math.abs(style.wrapper.bottom - style.host.bottom)).toBeLessThanOrEqual(1);
        expect(Math.abs(style.wrapper.right - style.host.right)).toBeLessThanOrEqual(1);
    });

    test("reserve visible + top creates a 28px text gutter with no title padding", async ({ page }) => {
        await open(page, HOME_FIXTURE, {
            styling: { menuButton: { visibility: "visible", position: "top", reserveSpace: true } },
        });
        const style = (await menuStyle(page))!;
        expect(style.textPaddingRight).toBeCloseTo(28, 0);
        expect(style.titlePaddingRight).toBeCloseTo(0, 0);
        expect(style.title.right).toBeLessThanOrEqual(style.wrapper.left);
    });

    test("reserve visible + bottom creates a 38px gutter and the title clears the button", async ({ page }) => {
        await open(page, HOME_FIXTURE, {
            styling: { menuButton: { visibility: "visible", position: "bottom", reserveSpace: true } },
        });
        const style = (await menuStyle(page))!;
        expect(style.textPaddingRight).toBeCloseTo(38, 0);
        expect(style.titlePaddingRight).toBeCloseTo(0, 0);
        expect(style.title.right).toBeLessThanOrEqual(style.wrapper.left);
    });

    test("reserve scales with the preset size", async ({ page }) => {
        await open(page, HOME_FIXTURE, {
            styling: { menuButton: { visibility: "visible", position: "top", size: "xlarge", reserveSpace: true } },
        });
        expect((await menuStyle(page))!.textPaddingRight).toBeCloseTo(32, 0);
    });

    test("reserve off keeps YouTube's native title padding (non-centered)", async ({ page }) => {
        await open(page, HOME_FIXTURE, {
            styling: {
                menuButton: { visibility: "visible", position: "top", reserveSpace: false },
                titleAlign: "start",
                metaAlign: "left",
            },
        });
        const style = (await menuStyle(page))!;
        expect(style.textPaddingRight).toBeCloseTo(0, 0);
        expect(style.titlePaddingRight).toBeCloseTo(24, 0);
    });

    test("reserve works while the button is hidden (display none + gutter)", async ({ page }) => {
        await open(page, HOME_FIXTURE, {
            styling: { menuButton: { visibility: "hidden", position: "top", reserveSpace: true } },
        });
        const style = (await menuStyle(page))!;
        expect(style.display).toBe("none");
        expect(style.textPaddingRight).toBeCloseTo(28, 0);
        expect(style.titlePaddingRight).toBeCloseTo(0, 0);
    });

    test("hover-only rests at opacity 0 and reveals on card hover and keyboard focus", async ({ page }) => {
        await open(page, HOME_FIXTURE, {
            styling: { menuButton: { visibility: "hover", reserveSpace: true } },
        });
        // * Headless Firefox reports no pointer unless the project sets the pointer prefs; fail
        //   loudly instead of silently asserting the no-hover fallback.
        expect(await page.evaluate(() => matchMedia("(hover: hover)").matches)).toBe(true);
        // * Park the cursor away from the card — the fixture starts at the top-left corner.
        await page.mouse.move(1000, 700);
        await expect.poll(async () => (await menuStyle(page))!.opacity).toBe("0");
        const resting = (await menuStyle(page))!;
        expect(resting.pointerEvents).toBe("none");
        expect(resting.display).not.toBe("none");
        expect(resting.textPaddingRight).toBeCloseTo(28, 0);

        await page.hover(ITEM);
        await expect.poll(async () => (await menuStyle(page))!.opacity).toBe("1");

        await page.mouse.move(1000, 700);
        await expect.poll(async () => (await menuStyle(page))!.opacity).toBe("0");

        await page.locator(TITLE).first().focus();
        await expect.poll(async () => (await menuStyle(page))!.opacity).toBe("1");
    });
});

test.describe("menu button (captured home fixture — native CSS injected)", () => {
    test.skip(!hasCapturedHome, "home-grid-item fixture missing");

    test("absolute position and reserve apply to the real lockup DOM", async ({ page }) => {
        await open(
            page,
            CAPTURED_HOME_FIXTURE,
            { styling: { menuButton: { visibility: "visible", position: "top", reserveSpace: true } } },
            true,
        );
        const style = (await menuStyle(page))!;
        expect(style.position).toBe("absolute");
        expect(Math.abs(style.wrapper.top - (style.host.top - 6))).toBeLessThanOrEqual(1);
        expect(Math.abs(style.wrapper.right - (style.host.right + 10))).toBeLessThanOrEqual(1);
        expect(style.textPaddingRight).toBeCloseTo(28, 0);
        expect(style.titlePaddingRight).toBeCloseTo(0, 0);
    });
});

test.describe("menu button (native bottom-right + show-on-hover card)", () => {
    test.skip(!hasPremium, "premium-sidebar-promo fixture missing");

    test("position top + reserve visible override the native modifier classes", async ({ page }) => {
        await open(
            page,
            PREMIUM_FIXTURE,
            {
                // * The default ads.promo mode hides this Premium lockup; keep it rendered.
                ads: { promo: { mode: "show" } },
                styling: { menuButton: { visibility: "visible", position: "top", reserveSpace: true } },
            },
            true,
        );
        const style = (await menuStyle(page))!;
        expect(style.position).toBe("absolute");
        // * Native MoveLockupOverflowMenuToBottomRight pinned bottom:0 — top must win.
        expect(Math.abs(style.wrapper.top - (style.host.top - 6))).toBeLessThanOrEqual(1);
        expect(Math.abs(style.wrapper.right - (style.host.right + 10))).toBeLessThanOrEqual(1);
        // * Native ShowMenuButtonOnHover rests at opacity 0 and transitions — visible must
        //   settle at 1 (poll because the native transition animates the forced change).
        await expect.poll(async () => (await menuStyle(page))!.opacity).toBe("1");
        expect(style.textPaddingRight).toBeCloseTo(28, 0);
        expect(style.titlePaddingRight).toBeCloseTo(0, 0);
    });
});

test.describe("menu button (watch fixture — off-grid dispatch + native CSS)", () => {
    test.skip(!hasWatch, "watch-recommendations fixture missing");

    test("menu axes apply to watch recommendations even when grid styling is off", async ({ page }) => {
        await open(
            page,
            WATCH_FIXTURE,
            {
                styling: {
                    enabled: false,
                    menuButton: {
                        enabled: true,
                        visibility: "hidden",
                        size: "default",
                        arrangement: "horizontal",
                        position: "bottom",
                        reserveSpace: true,
                    },
                },
            },
            true,
        );

        const style = (await menuStyle(page))!;
        expect(style.display).toBe("none");
        expect(style.position).toBe("absolute");
        expect(style.textPaddingRight).toBeCloseTo(38, 0);
        expect(style.titlePaddingRight).toBeCloseTo(0, 0);
        expect(Math.abs(style.rotation!)).toBeCloseTo(90, 0);
    });

    test("visible + top + reserve works on watch recommendations", async ({ page }) => {
        await open(
            page,
            WATCH_FIXTURE,
            { styling: { enabled: false, menuButton: { visibility: "visible", position: "top", reserveSpace: true } } },
            true,
        );

        const style = (await menuStyle(page))!;
        expect(style.position).toBe("absolute");
        expect(style.opacity).toBe("1");
        expect(Math.abs(style.wrapper.top - (style.host.top - 6))).toBeLessThanOrEqual(1);
        expect(style.textPaddingRight).toBeCloseTo(28, 0);
        expect(style.titlePaddingRight).toBeCloseTo(0, 0);
    });
});
