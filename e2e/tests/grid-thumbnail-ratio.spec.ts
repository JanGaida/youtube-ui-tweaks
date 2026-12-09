import { test, expect, type Page } from "@playwright/test";
import { injectGmPolyfill, injectUserscriptAfterLoad } from "../helpers/userscript";

/**
 * Contract E2E (2026-11-23) against `grid-thumbnail-row.fixture.html` (SYNTHETIC — the
 * fixture's `<style id="fixture-computed">` block models YouTube's rich-grid + lockup box
 * model, including a grid cell that is SHORTER than the natural card height).
 *
 * Contract: every `.ytThumbnailViewModelHost` measures `height == width × 9/16` (±1px) with
 * the userscript applied, under every `forceEqualHeight` / `titleMaxLines` combination. The
 * card image renders with `object-fit: cover`, so a box ratio below 16:9 is a hard picture
 * CUT for the user (reported 2026-11-23: cut upper thumbnail edge in the first row).
 *
 * ! Measured fact (this spec, 2026-11-23): the ratio did NOT move even with the guard rules
 *   removed and a 240px cell — an `aspect-ratio` flex item keeps its ratio through its
 *   content-based automatic minimum size. The equal-height chain therefore CANNOT be the
 *   source of a cropped thumbnail; this spec pins that so a future rule cannot change it.
 */

const FIXTURE = "/grid-thumbnail-row.fixture.html";
const THUMB = ".ytThumbnailViewModelHost";
/** Native box ratio, rounded per-box with a 1px tolerance for subpixel layout. */
const ASPECT = 9 / 16;

/** Seeds partial settings and boots the userscript on the fixture. */
async function openWithSeeds(page: Page, seeds: Record<string, unknown>): Promise<void> {
    await injectGmPolyfill(page);
    await page.goto(FIXTURE);
    await page.evaluate((json) => {
        (window as any).GM_setValue("ytTweaksSettings", json);
    }, JSON.stringify(seeds));
    await injectUserscriptAfterLoad(page, false);
}

/** Measured thumbnail boxes of every grid item. */
async function thumbnailBoxes(page: Page): Promise<Array<{ w: number; h: number }>> {
    return page.evaluate((sel) => {
        return Array.from(document.querySelectorAll<HTMLElement>(sel)).map((el) => {
            const r = el.getBoundingClientRect();
            return { w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 };
        });
    }, THUMB);
}

/** Asserts every box keeps the 16:9 ratio (a flatter box crops the cover image = user-visible cut). */
function expectSixteenByNine(boxes: Array<{ w: number; h: number }>): void {
    expect(boxes.length).toBeGreaterThan(0);
    for (const box of boxes) {
        expect(box.w).toBeGreaterThan(0);
        expect(Math.abs(box.h - box.w * ASPECT)).toBeLessThanOrEqual(1);
    }
}

test.describe("grid thumbnail aspect contract", () => {
    test("forceEqualHeight (default) keeps the thumbnail box 16:9", async ({ page }) => {
        await openWithSeeds(page, { styling: { enabled: true, forceEqualHeight: true, titleMaxLines: "3" } });
        expectSixteenByNine(await thumbnailBoxes(page));
    });

    test("forceEqualHeight off keeps the thumbnail box 16:9", async ({ page }) => {
        await openWithSeeds(page, { styling: { enabled: true, forceEqualHeight: false, titleMaxLines: "3" } });
        expectSixteenByNine(await thumbnailBoxes(page));
    });

    test('titleMaxLines "99" (no equal-height rules) keeps the thumbnail box 16:9', async ({ page }) => {
        await openWithSeeds(page, { styling: { enabled: true, forceEqualHeight: true, titleMaxLines: "99" } });
        expectSixteenByNine(await thumbnailBoxes(page));
    });

    test("no injected rule imposes a height, min-height or padding-top on the thumbnail box", async ({ page }) => {
        await openWithSeeds(page, { styling: { enabled: true, forceEqualHeight: true, titleMaxLines: "3" } });
        // * The live box is `height: 0` + `padding-top: 56.25%` (percentage ratio box). A rule
        //   that pins height, min-height or padding-top is the only way to crop it again.
        //   Scope: the userscript's own stylesheet (`#yt-tweaks-css`), not the fixture model.
        const offending = await page.evaluate(() => {
            const out: string[] = [];
            const style = document.getElementById("yt-tweaks-css");
            if (!(style instanceof HTMLStyleElement) || !style.sheet) {
                return ["#yt-tweaks-css missing"];
            }
            for (const rule of Array.from(style.sheet.cssRules)) {
                if (!(rule instanceof CSSStyleRule)) continue;
                const sel = rule.selectorText;
                if (!/ytThumbnailViewModel|ytLockupViewModelContentImage/.test(sel)) continue;
                const height = rule.style.getPropertyValue("height");
                const minHeight = rule.style.getPropertyValue("min-height");
                const paddingTop = rule.style.getPropertyValue("padding-top");
                if (height || minHeight || paddingTop)
                    out.push(
                        `${sel} { height:${height || "-"}; min-height:${minHeight || "-"}; padding-top:${paddingTop || "-"} }`,
                    );
            }
            return out;
        });
        expect(offending).toEqual([]);
    });

    test("the renderer keeps its native align-items (side gutters survive)", async ({ page }) => {
        await openWithSeeds(page, { styling: { enabled: true, forceEqualHeight: true, titleMaxLines: "3" } });
        // * The live renderer is `display:flex; flex-direction:column; align-items:center`; a
        //   `stretch` override on the cross axis made every card edge-to-edge (bug 2026-11-23).
        const align = await page.evaluate(
            () => getComputedStyle(document.querySelector("ytd-rich-grid-renderer")!).alignItems,
        );
        expect(align).toBe("center");
    });

    test("the equal-height chain reaches the item through the #contents wrapper", async ({ page }) => {
        await openWithSeeds(page, { styling: { enabled: true, forceEqualHeight: true, titleMaxLines: "3" } });
        // * Child combinators (`renderer > item`) never match the live DOM — the chain must be
        //   descendant-based, proven here through the #contents wrapper.
        const chain = await page.evaluate(() => {
            const item = document.querySelector<HTMLElement>("ytd-rich-item-renderer")!;
            const content = item.querySelector<HTMLElement>("#content")!;
            const host = item.querySelector<HTMLElement>(".ytLockupViewModelHost")!;
            const hostStyle = getComputedStyle(host);
            return {
                itemHeight: Math.round(item.getBoundingClientRect().height),
                contentHeight: Math.round(content.getBoundingClientRect().height),
                hostDisplay: hostStyle.display,
                hostDirection: hostStyle.flexDirection,
            };
        });
        expect(chain.contentHeight).toBe(chain.itemHeight);
        expect(chain.hostDisplay).toBe("flex");
        expect(chain.hostDirection).toBe("column");
    });
});
