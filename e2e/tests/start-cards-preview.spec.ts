import { test, expect, type Locator } from "@playwright/test";
import { openFixtureWithUserscript } from "../helpers/userscript";
import { invokeGmCommand } from "../helpers/gm-polyfill";

/**
 * Start-page category cards carry a schematic scene (ADR 0031): one decorative SVG per
 * navigable category, a localized tag, a 16:9 frame, and no horizontal overflow at
 * the minimum panel width. While the grid has two or more columns the frame sits above the
 * text; in the single-column stage it moves left of it (ADR 0046) and the round category
 * icon in the body is suppressed, since the scene already carries the identity.
 * The cards carry no section count and the category header has no count pill.
 */

const FIXTURE = "/home-grid-item.fixture.html";

async function openPanel(page: import("@playwright/test").Page): Promise<void> {
    await openFixtureWithUserscript(page, FIXTURE, false);
    await invokeGmCommand(page, "Einstellungen");
    await expect(page.locator(".yt-tweaks-panel")).toBeVisible({ timeout: 5000 });
}

/** Measures the scene wrapper against the media padding box (borders excluded). */
async function safeArea(card: Locator) {
    return card.evaluate((el) => {
        const media = el.querySelector<HTMLElement>(".yt-tweaks-cat-media");
        const scene = el.querySelector<HTMLElement>(".yt-tweaks-cat-scene");
        if (!media || !scene) return null;
        const m = media.getBoundingClientRect();
        const s = scene.getBoundingClientRect();
        return {
            x: m.left + media.clientLeft,
            y: m.top + media.clientTop,
            w: media.clientWidth,
            h: media.clientHeight,
            sx: s.left,
            sy: s.top,
            sw: s.width,
            sh: s.height,
        };
    });
}

test.describe("start cards — category scenes", () => {
    test("every card renders one scene and one tag", async ({ page }) => {
        await openPanel(page);

        const cards = page.locator(".yt-tweaks-cat-card");
        await expect(cards).toHaveCount(10);
        await expect(page.locator(".yt-tweaks-cat-media svg")).toHaveCount(10);
        await expect(page.locator(".yt-tweaks-cat-tag")).toHaveCount(10);
        await expect(page.locator(".yt-tweaks-cat-count")).toHaveCount(0);

        // * Multi-column stage (default panel): the body keeps its round category icon.
        await expect(page.locator(".yt-tweaks-cat-icon").first()).toBeVisible();

        const tags = await page
            .locator(".yt-tweaks-cat-tag")
            .evaluateAll((elements) => elements.map((el) => el.textContent?.trim() ?? ""));
        for (const tag of tags) expect(tag).not.toBe("");
    });

    test("the scene frame is 16:9 and sits above the text row", async ({ page }) => {
        await openPanel(page);

        const first = page.locator(".yt-tweaks-cat-card").first();
        const media = first.locator(".yt-tweaks-cat-media");
        const box = await media.boundingBox();
        expect(box).not.toBeNull();
        const ratio = (box?.width ?? 0) / (box?.height ?? 1);
        expect(Math.abs(ratio - 16 / 9)).toBeLessThan(0.02);

        // * Media is the first child, the icon/text row follows it.
        const order = await first.evaluate((el) => {
            const mediaEl = el.querySelector(".yt-tweaks-cat-media");
            const bodyEl = el.querySelector(".yt-tweaks-cat-body");
            if (!mediaEl || !bodyEl) return false;
            return Boolean(mediaEl.compareDocumentPosition(bodyEl) & Node.DOCUMENT_POSITION_FOLLOWING);
        });
        expect(order).toBe(true);

        // * Stacked: the frame ends before the text row starts.
        const bodyBox = await first.locator(".yt-tweaks-cat-body").boundingBox();
        expect(bodyBox).not.toBeNull();
        expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual((bodyBox?.y ?? 0) + 1);
    });

    test("the scene keeps a 2 % safe area inside the media", async ({ page }) => {
        await openPanel(page);

        const cards = page.locator(".yt-tweaks-cat-card");
        await expect(cards).toHaveCount(10);

        for (let i = 0; i < 10; i++) {
            const g = await safeArea(cards.nth(i));
            expect(g).not.toBeNull();
            if (!g) continue;
            expect(Math.abs((g.sx - g.x) / g.w - 0.02)).toBeLessThan(0.006);
            expect(Math.abs((g.sy - g.y) / g.h - 0.02)).toBeLessThan(0.006);
            expect(Math.abs(g.sw / g.w - 0.96)).toBeLessThan(0.01);
            expect(Math.abs(g.sh / g.h - 0.96)).toBeLessThan(0.01);
            expect(Math.abs(g.sw / g.sh - 16 / 9)).toBeLessThan(0.02);
        }
    });

    test("the safe area holds in the single-column stage", async ({ page }) => {
        await page.setViewportSize({ width: 352, height: 900 });
        await openPanel(page);

        const g = await safeArea(page.locator(".yt-tweaks-cat-card").first());
        expect(g).not.toBeNull();
        if (!g) return;
        expect(Math.abs((g.sx - g.x) / g.w - 0.02)).toBeLessThan(0.006);
        expect(Math.abs((g.sy - g.y) / g.h - 0.02)).toBeLessThan(0.006);
        expect(Math.abs(g.sw / g.w - 0.96)).toBeLessThan(0.01);
        expect(Math.abs(g.sh / g.h - 0.96)).toBeLessThan(0.01);
        expect(Math.abs(g.sw / g.sh - 16 / 9)).toBeLessThan(0.02);
    });

    test("scenes are fitted to the common optical box", async ({ page }) => {
        await openPanel(page);

        const cards = page.locator(".yt-tweaks-cat-card");
        await expect(cards).toHaveCount(10);

        for (let i = 0; i < 10; i++) {
            const metrics = await cards.nth(i).evaluate((el) => {
                const media = el.querySelector<HTMLElement>(".yt-tweaks-cat-media");
                const svg = el.querySelector<SVGSVGElement>(".yt-tweaks-cat-media svg");
                if (!media || !svg) return null;

                const box = svg.getBBox();
                const view = svg.viewBox.baseVal;
                return {
                    mediaWidth: media.clientWidth,
                    svgWidth: svg.clientWidth,
                    box: { x: box.x, y: box.y, width: box.width, height: box.height },
                    view: { x: view.x, y: view.y, width: view.width, height: view.height },
                };
            });

            expect(metrics).not.toBeNull();
            if (!metrics) continue;

            // * The runtime viewBox is 16:9 and contains the whole scene (no crop).
            expect(Math.abs(metrics.view.width / metrics.view.height - 16 / 9)).toBeLessThan(0.01);
            expect(metrics.box.x).toBeGreaterThanOrEqual(metrics.view.x - 0.5);
            expect(metrics.box.y).toBeGreaterThanOrEqual(metrics.view.y - 0.5);
            expect(metrics.box.x + metrics.box.width).toBeLessThanOrEqual(metrics.view.x + metrics.view.width + 0.5);
            expect(metrics.box.y + metrics.box.height).toBeLessThanOrEqual(metrics.view.y + metrics.view.height + 0.5);

            // * The tighter content axis covers 96 % of the media; the content is centered.
            const svgToMedia = metrics.svgWidth / metrics.mediaWidth;
            const coverage = Math.max(
                (metrics.box.width / metrics.view.width) * svgToMedia,
                (metrics.box.height / metrics.view.height) * svgToMedia,
            );
            expect(coverage).toBeCloseTo(0.96, 2);
            expect(metrics.box.x + metrics.box.width / 2).toBeCloseTo(metrics.view.x + metrics.view.width / 2, 1);
            expect(metrics.box.y + metrics.box.height / 2).toBeCloseTo(metrics.view.y + metrics.view.height / 2, 1);
        }
    });

    test("single-column cards put the scene left of the text", async ({ page }) => {
        await page.setViewportSize({ width: 352, height: 900 });
        await openPanel(page);

        const card = page.locator(".yt-tweaks-cat-card").first();
        const media = card.locator(".yt-tweaks-cat-media");
        await expect(media).toBeVisible();

        // * Vertical list: the scene replaces the round body icon, the chevron stays.
        await expect(card.locator(".yt-tweaks-cat-icon")).toBeHidden();
        await expect(card.locator(".yt-tweaks-cat-chev")).toBeVisible();

        const mediaBox = await media.boundingBox();
        const bodyBox = await card.locator(".yt-tweaks-cat-body").boundingBox();
        expect(mediaBox).not.toBeNull();
        expect(bodyBox).not.toBeNull();
        if (!mediaBox || !bodyBox) return;

        // * Side by side: the frame ends where the text row begins.
        expect(mediaBox.x + mediaBox.width).toBeLessThanOrEqual(bodyBox.x + 1);
        // * The frame owns the card height, so the text block centers beside it (ADR 0046).
        expect(mediaBox.height).toBeGreaterThan(bodyBox.height);
        expect(Math.abs(mediaBox.width / mediaBox.height - 16 / 9)).toBeLessThan(0.02);
        const mediaCenter = mediaBox.y + mediaBox.height / 2;
        const bodyCenter = bodyBox.y + bodyBox.height / 2;
        expect(Math.abs(mediaCenter - bodyCenter)).toBeLessThanOrEqual(1);
    });

    test("no horizontal overflow at the minimum panel width", async ({ page }) => {
        await page.setViewportSize({ width: 352, height: 800 });
        await openPanel(page);

        await expect(page.locator(".yt-tweaks-cat-card")).toHaveCount(10);
        const overflow = await page.locator(".yt-tweaks-content").evaluate((el) => el.scrollWidth - el.clientWidth);
        expect(overflow).toBeLessThanOrEqual(1);
    });

    test("clicking a card still opens its category", async ({ page }) => {
        await openPanel(page);
        await page.locator(".yt-tweaks-cat-card").first().click();
        await expect(page.locator(".yt-tweaks-cat-title")).toBeVisible();
        await expect(page.locator(".yt-tweaks-cat-meta-pill")).toHaveCount(0);
    });
});
