import { test, expect, type Page } from "@playwright/test";
import { injectGmPolyfill, injectUserscriptAfterLoad } from "../helpers/userscript";

/**
 * Bug-fix E2E (2026-11-16, extended 2026-11-18) against `lockup-title-clamp-menu.fixture.html`
 * (SYNTHETIC — the fixture's `<style id="fixture-computed">` block simulates YouTube's native grid
 * CSS, including the LIVE title rule `…HasMenuButton .ytLockupMetadataViewModelTitle
 * { padding-right: 24px }` and a native clamp on the inner attributed string).
 *
 * - Bug #1: YouTube clamps the title ABOVE the anchor (h3.ytLockupMetadataViewModelHeadingReset,
 *   ≈ 2 lines) and inside it (span). The userscript must release every level and keep the title
 *   anchor as the ONLY clamp owner (titleMaxLines).
 * - Bug #2 (centering): the axis is narrowed by the avatar (left) and, on non-centered layouts, by
 *   YouTube's 24px title right padding. The measured inset pass publishes symmetric padding on the
 *   h3/row; the anchor carries no horizontal inset and no competing max-height. The menu wrapper is
 *   ABSOLUTE and therefore NOT an in-flow side inset (kevlar_base, verified 2026-12-07).
 * - Bug #2 (clamp): the clamp count owns the height — the ellipsis can only land on line N and a
 *   title that fits is never truncated.
 *
 * Assertions run against the REAL injected stylesheet + Firefox computed geometry.
 */

const FIXTURE = "/lockup-title-clamp-menu.fixture.html";
const ITEM = "ytd-rich-item-renderer";
const H3 = ".ytLockupMetadataViewModelHeadingReset";
const TITLE = ".ytLockupMetadataViewModelTitle";
const ROW = ".ytContentMetadataViewModelMetadataRow";
/** Second fixture card: short title that must fit without truncation. */
const SHORT_ITEM_INDEX = 1;
/** Third fixture card: the REOPENED bug #2 case — needs 2-3 lines, must render completely. */
const REOPENED_ITEM_INDEX = 2;

/** Seeds partial settings, boots the userscript on the fixture. */
async function openWithSeeds(page: Page, seeds: Record<string, unknown>): Promise<void> {
    await injectGmPolyfill(page);
    await page.goto(FIXTURE);
    await page.evaluate((json) => {
        (window as any).GM_setValue("ytTweaksSettings", json);
    }, JSON.stringify(seeds));
    await injectUserscriptAfterLoad(page, false);
}

/** Computed box/clamp values of one element (`index` picks the Nth match). */
async function computed(page: Page, selector: string, index = 0) {
    return page.evaluate(
        ({ sel, idx }) => {
            const el = document.querySelectorAll<HTMLElement>(sel)[idx];
            if (!el) return null;
            const cs = getComputedStyle(el);
            return {
                display: cs.display,
                clamp: cs.webkitLineClamp,
                maxHeight: cs.maxHeight,
                overflow: cs.overflow,
                paddingLeft: cs.paddingLeft,
                paddingRight: cs.paddingRight,
                width: cs.width,
                lineHeight: cs.lineHeight,
                clientHeight: el.clientHeight,
                scrollHeight: el.scrollHeight,
            };
        },
        { sel: selector, idx: index },
    );
}

/** Left/right inset of an element's CONTENT box relative to the card (`index` picks the Nth match). */
async function contentInsets(page: Page, selector: string, index = 0) {
    return page.evaluate(
        ({ sel, itemSel, idx }) => {
            const el = document.querySelectorAll<HTMLElement>(sel)[idx];
            const item = document.querySelectorAll<HTMLElement>(itemSel)[idx];
            if (!el || !item) return null;
            const r = el.getBoundingClientRect();
            const c = item.getBoundingClientRect();
            const pl = parseFloat(getComputedStyle(el).paddingLeft) || 0;
            const pr = parseFloat(getComputedStyle(el).paddingRight) || 0;
            const round = (n: number) => Math.round(n * 10) / 10;
            return { left: round(r.left + pl - c.left), right: round(c.right - (r.right - pr)) };
        },
        { sel: selector, itemSel: ITEM, idx: index },
    );
}

/** The measured inset properties published by the pass on the first card's host. */
async function measuredInsets(page: Page, index = 0) {
    return page.evaluate((idx) => {
        const host = document.querySelectorAll<HTMLElement>(".ytLockupMetadataViewModelHost")[idx];
        if (!host) return null;
        return {
            left: host.style.getPropertyValue("--yt-tweaks-inset-left"),
            right: host.style.getPropertyValue("--yt-tweaks-inset-right"),
            marker: host.getAttribute("data-yt-tweaks-title-inset"),
        };
    }, index);
}

/**
 * Reconstructs the text that is actually LAID OUT inside an element, character by character.
 *
 * A clamp/truncation that DROPS characters (the 2026-11-18 artifact: `Boost…` + `Pack Heroes`
 * instead of `Booster Pack Heroes`) removes them from layout — they get no client rect. Comparing
 * this reconstruction against the source title therefore detects mid-title truncation even when the
 * box height still matches the configured line count.
 */
async function laidOutText(page: Page, selector: string, index = 0): Promise<string> {
    return page.evaluate(
        ({ sel, idx }) => {
            const el = document.querySelectorAll<HTMLElement>(sel)[idx];
            if (!el) return "";
            const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            let out = "";
            for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
                for (let i = 0; i < node.data.length; i++) {
                    const range = document.createRange();
                    range.setStart(node, i);
                    range.setEnd(node, i + 1);
                    const rect = range.getClientRects()[0];
                    if (rect && rect.width > 0) out += node.data[i];
                }
            }
            return out;
        },
        { sel: selector, idx: index },
    );
}

test.describe("title clamp ownership (bug #1)", () => {
    test("releases the native h3 clamp and clamps the anchor at the setting (3)", async ({ page }) => {
        await openWithSeeds(page, { styling: { titleMaxLines: "3" } });

        const h3 = await computed(page, H3);
        expect(h3).not.toBeNull();
        // * Native simulated clamp (2 lines) must be fully released.
        expect(h3!.clamp).toBe("none");
        expect(h3!.maxHeight).toBe("none");
        expect(h3!.overflow).toBe("visible");
        expect(h3!.display).toBe("block");

        const title = await computed(page, TITLE);
        // * The anchor is the SINGLE clamp owner — and the only height authority.
        //   ! Firefox computes `display: -webkit-box` as "flow-root" (its legacy clamp impl) —
        //     the clamp value + the suppressed max-height prove ownership, not the display keyword.
        expect(title!.clamp).toBe("3");
        expect(title!.overflow).toBe("hidden");
        expect(title!.maxHeight).toBe("none");
    });

    test("titleMaxLines 99: no clamp at all (block flow, no clipping)", async ({ page }) => {
        await openWithSeeds(page, { styling: { titleMaxLines: "99" } });

        const title = await computed(page, TITLE);
        expect(title!.clamp).toBe("none");
        expect(title!.maxHeight).toBe("none");
        expect(title!.overflow).toBe("visible");
        expect(title!.display).toBe("block");

        const h3 = await computed(page, H3);
        expect(h3!.clamp).toBe("none");
        expect(h3!.display).toBe("block");
    });

    test("clamps exactly N lines and never truncates a title that fits (no mid-title ellipsis)", async ({ page }) => {
        await openWithSeeds(page, { styling: { titleMaxLines: "3" } });

        const title = await computed(page, TITLE);
        const lineHeight = parseFloat(title!.lineHeight);
        expect(Number.isFinite(lineHeight)).toBe(true);
        // * The box is exactly N line boxes tall — an ellipsis can only be placed on the last one.
        expect(Math.abs(title!.clientHeight - lineHeight * 3)).toBeLessThanOrEqual(2);
        // * The long title IS truncated (scroll content exceeds the clamped box).
        expect(title!.scrollHeight).toBeGreaterThan(title!.clientHeight);

        const short = await computed(page, TITLE, SHORT_ITEM_INDEX);
        expect(short!.scrollHeight).toBeLessThanOrEqual(short!.clientHeight + 1);
    });

    test("a title that needs 2-3 of the allowed lines renders COMPLETELY (reopened bug #2)", async ({ page }) => {
        await openWithSeeds(page, { styling: { titleMaxLines: "3" } });

        // * Reported 2026-11-18: "Ich muss mehr PACKS ÖFFNEN! | Booster Pack Heroes" rendered as
        //   "…| Boost…" + "Pack Heroes" — a character-level truncation with the rest flowing below.
        //   Every laid-out character must be present; dropped characters have no client rect.
        const expected = "Ich muss mehr PACKS ÖFFNEN! | Booster Pack Heroes";
        expect(await laidOutText(page, TITLE, REOPENED_ITEM_INDEX)).toBe(expected);

        const box = await computed(page, TITLE, REOPENED_ITEM_INDEX);
        const lineHeight = parseFloat(box!.lineHeight);
        expect(box!.scrollHeight).toBeLessThanOrEqual(box!.clientHeight + 1);
        // * Multi-line (otherwise the case would be vacuous) but within the allowed count.
        expect(box!.clientHeight).toBeGreaterThanOrEqual(lineHeight * 2 - 2);
        expect(box!.clientHeight).toBeLessThanOrEqual(lineHeight * 3 + 2);
    });
});

test.describe("centered alignment (bug #2)", () => {
    test("title + meta sit symmetrically on the card axis (absolute menu, avatar hidden)", async ({ page }) => {
        await openWithSeeds(page, { styling: { titleMaxLines: "3", titleAlign: "center", metaAlign: "center" } });

        // * With the avatar hidden and the menu wrapper ABSOLUTE, both text-column sides are flush:
        //   the button is an overlay, not a flow inset — the pass must measure exactly 0/0.
        const inset = await measuredInsets(page);
        expect(inset).not.toBeNull();
        const left = parseFloat(inset!.left);
        const right = parseFloat(inset!.right);
        expect(left).toBe(0);
        expect(right).toBe(0);

        // * The clamp owner carries NO horizontal inset; the h3 carries the measured padding.
        const title = await computed(page, TITLE);
        expect(parseFloat(title!.paddingLeft)).toBe(0);
        expect(parseFloat(title!.paddingRight)).toBe(0);
        const h3 = await computed(page, H3);
        expect(parseFloat(h3!.paddingLeft)).toBeCloseTo(left, 1);
        expect(parseFloat(h3!.paddingRight)).toBeCloseTo(right, 1);

        const titleInsets = await contentInsets(page, TITLE);
        const metaInsets = await contentInsets(page, ROW);
        expect(Math.abs(titleInsets!.left - titleInsets!.right)).toBeLessThanOrEqual(1);
        expect(Math.abs(metaInsets!.left - metaInsets!.right)).toBeLessThanOrEqual(1);
    });

    test("still centered with a VISIBLE avatar (side widths are measured, not assumed)", async ({ page }) => {
        await openWithSeeds(page, {
            styling: { titleMaxLines: "3", titleAlign: "center", metaAlign: "center", avatar: { hide: false } },
        });

        const titleInsets = await contentInsets(page, TITLE);
        const metaInsets = await contentInsets(page, ROW);
        expect(Math.abs(titleInsets!.left - titleInsets!.right)).toBeLessThanOrEqual(1);
        expect(Math.abs(metaInsets!.left - metaInsets!.right)).toBeLessThanOrEqual(1);
    });

    test("still centered with the menu button hidden (no stale preset inset)", async ({ page }) => {
        await openWithSeeds(page, {
            styling: {
                titleMaxLines: "3",
                titleAlign: "center",
                metaAlign: "center",
                avatar: { hide: false },
                menuButton: { visibility: "hidden", reserveSpace: false },
            },
        });

        const titleInsets = await contentInsets(page, TITLE);
        const metaInsets = await contentInsets(page, ROW);
        expect(Math.abs(titleInsets!.left - titleInsets!.right)).toBeLessThanOrEqual(1);
        expect(Math.abs(metaInsets!.left - metaInsets!.right)).toBeLessThanOrEqual(1);
    });

    test("non-centered alignment gets no compensation (native layout + native right padding)", async ({ page }) => {
        await openWithSeeds(page, { styling: { titleAlign: "start", metaAlign: "left" } });

        const title = await computed(page, TITLE);
        expect(parseFloat(title!.paddingLeft)).toBe(0);
        // * YouTube's native 24px right padding stays (protects the title from the menu button).
        expect(parseFloat(title!.paddingRight)).toBeCloseTo(24, 1);
        expect(await measuredInsets(page)).toMatchObject({ left: "", right: "" });
    });
});
