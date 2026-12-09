import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { test, expect } from "@playwright/test";
import { injectGmPolyfill, injectUserscriptAfterLoad } from "../helpers/userscript";

/**
 * Watch-secondary tab-view E2E against the captured narrow watch page.
 *
 * Pins the parts that jsdom cannot verify: the host sits in `#below` after the metadata,
 * the viewport leaves room for both edge rails, panes and track share the expected widths,
 * and the rail click translates the track by exactly one pane.
 *
 * ! The fixture is captured manually and gitignored, so this test skips on a fresh clone/CI.
 */
const FIXTURE = "/watch-flexy--narrow.fixture.html";
const FIXTURE_PATH = resolve(process.cwd(), "src/lib/core/__fixtures__/watch-flexy--narrow.fixture.html");

/**
 * Seeds the tab mode, reloads, optionally injects styles, then boots the userscript.
 *
 * @param page   - Playwright page.
 * @param prepare - Optional callback after reload, before the userscript runs.
 */
async function openTabsFixture(page: import("@playwright/test").Page, prepare?: () => Promise<void>): Promise<void> {
    await injectGmPolyfill(page);
    await page.goto(FIXTURE);
    await page.evaluate(() => {
        const key = "ytTweaksSettings";
        const settings = JSON.parse(
            (window as unknown as { GM_getValue: (k: string, d: string) => string }).GM_getValue(key, "{}"),
        );
        settings.watchSecondary = { ...(settings.watchSecondary ?? {}), enabled: true, layoutMode: "tabs" };
        (window as unknown as { GM_setValue: (k: string, v: string) => void }).GM_setValue(
            key,
            JSON.stringify(settings),
        );
    });
    await page.reload();
    if (prepare) await prepare();
    await injectUserscriptAfterLoad(page);
    await expect(page.locator("[data-yt-tweaks-watch-tabs]")).toBeVisible({ timeout: 5000 });
}

test.describe("watch-secondary tab view", () => {
    test.skip(!existsSync(FIXTURE_PATH), "narrow watch fixture not captured");

    test("lays out the host, panes, rails and the sliding switch", async ({ page }) => {
        await openTabsFixture(page);

        const before = await page.evaluate(() => {
            const host = document.querySelector<HTMLElement>("[data-yt-tweaks-watch-tabs]")!;
            const viewport = host.querySelector<HTMLElement>(".yt-tweaks-watch-tabs-viewport")!;
            const track = host.querySelector<HTMLElement>(".yt-tweaks-watch-tabs-track")!;
            const pane = host.querySelector<HTMLElement>('[data-yt-tweaks-tab="comments"]')!;
            const rail = host.querySelector<HTMLElement>('[data-yt-tweaks-tab-dir="next"]')!;
            const metadata = document.querySelector<HTMLElement>("ytd-watch-metadata")!;
            const hostRect = host.getBoundingClientRect();
            const viewportRect = viewport.getBoundingClientRect();
            const paneRect = pane.getBoundingClientRect();
            const trackRect = track.getBoundingClientRect();
            const railRect = rail.getBoundingClientRect();
            return {
                height: hostRect.height,
                hostWidth: hostRect.width,
                viewportWidth: viewportRect.width,
                paneWidth: paneRect.width,
                trackWidth: trackRect.width,
                railWidth: railRect.width,
                transition: getComputedStyle(track).transitionDuration,
                viewportHeight: window.innerHeight,
                hostParent: host.parentElement?.id ?? "",
                metadataBeforeHost: Boolean(metadata.compareDocumentPosition(host) & Node.DOCUMENT_POSITION_FOLLOWING),
                active: host.getAttribute("data-active-tab"),
                paneCount: host.querySelectorAll("[data-yt-tweaks-tab]").length,
                hasComments: Boolean(host.querySelector('[data-yt-tweaks-tab="comments"] ytd-comments#comments')),
                hasRelated: Boolean(host.querySelector('[data-yt-tweaks-tab="recommendations"] #related')),
            };
        });

        expect(before.paneCount).toBe(2);
        expect(before.hasComments).toBe(true);
        expect(before.hasRelated).toBe(true);
        expect(before.hostParent).toBe("below");
        expect(before.metadataBeforeHost).toBe(true);
        expect(before.height).toBeGreaterThanOrEqual(420);
        expect(before.height).toBeLessThanOrEqual(Math.max(420, before.viewportHeight * 0.6) + 2);
        expect(before.viewportWidth).toBeLessThan(before.hostWidth);
        expect(Math.abs(before.paneWidth - before.viewportWidth)).toBeLessThan(2);
        expect(Math.abs(before.trackWidth - 2 * before.viewportWidth)).toBeLessThan(4);
        expect(before.railWidth).toBeGreaterThanOrEqual(40);
        expect(before.transition).toContain("0.26s");
        expect(before.active).toBe("comments");

        await page.locator('[data-yt-tweaks-tab-dir="next"]').click();
        // * The active tab flips synchronously; the track itself animates over 260 ms. Wait for
        //   the transform to reach the next pane instead of sleeping a fixed 350 ms.
        await expect
            .poll(
                () =>
                    page
                        .locator(".yt-tweaks-watch-tabs-track")
                        .evaluate((el) => Number(getComputedStyle(el).transform.split(",")[4] ?? 0)),
                { timeout: 2000 },
            )
            .toBeLessThan(-100);

        const after = await page.evaluate(() => {
            const host = document.querySelector<HTMLElement>("[data-yt-tweaks-watch-tabs]")!;
            const track = host.querySelector<HTMLElement>(".yt-tweaks-watch-tabs-track")!;
            const prev = host.querySelector<HTMLButtonElement>('[data-yt-tweaks-tab-dir="prev"]')!;
            const next = host.querySelector<HTMLButtonElement>('[data-yt-tweaks-tab-dir="next"]')!;
            return {
                active: host.getAttribute("data-active-tab"),
                transform: getComputedStyle(track).transform,
                prevHidden: prev.hidden,
                nextHidden: next.hidden,
                commentsInert: host.querySelector('[data-yt-tweaks-tab="comments"]')!.hasAttribute("inert"),
            };
        });

        expect(after.active).toBe("recommendations");
        expect(after.prevHidden).toBe(false);
        expect(after.nextHidden).toBe(true);
        expect(after.commentsInert).toBe(true);
        const tx = Number(after.transform.split(",")[4]);
        expect(tx).toBeLessThan(-100);
    });

    test("keeps the rail hit-testable under hostile button CSS and falls back to the edge strip", async ({ page }) => {
        await openTabsFixture(page, async () => {
            await page.addStyleTag({
                // * A generic YouTube button reset must not be able to hide/move our rails.
                content: "ytd-watch-flexy button { position: static !important; display: block !important; }",
            });
        });

        const host = page.locator("[data-yt-tweaks-watch-tabs]");
        await host.scrollIntoViewIfNeeded();

        const rail = await page.evaluate(() => {
            const host = document.querySelector<HTMLElement>("[data-yt-tweaks-watch-tabs]")!;
            const rail = host.querySelector<HTMLElement>('[data-yt-tweaks-tab-dir="next"]')!;
            const rect = rail.getBoundingClientRect();
            const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
            return {
                width: rect.width,
                height: rect.height,
                position: getComputedStyle(rail).position,
                display: getComputedStyle(rail).display,
                hitIsRail: Boolean(hit && (hit === rail || rail.contains(hit))),
            };
        });
        expect(rail.width).toBeGreaterThanOrEqual(40);
        expect(rail.height).toBeGreaterThan(100);
        expect(rail.position).toBe("absolute");
        expect(rail.display).not.toBe("none");
        expect(rail.hitIsRail).toBe(true);

        await page.locator('[data-yt-tweaks-tab-dir="next"]').click();
        await expect(host).toHaveAttribute("data-active-tab", "recommendations");

        // * Simulate YouTube stripping the injected buttons: the reserved edge strips still
        //   belong to the host and must keep switching.
        await page.evaluate(() => {
            document.querySelectorAll("[data-yt-tweaks-tab-dir]").forEach((node) => node.remove());
        });
        const hostRect = await host.evaluate((el) => {
            const rect = el.getBoundingClientRect();
            return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
        });

        await page.mouse.click(hostRect.left + 10, hostRect.top + Math.min(120, hostRect.height / 2));
        await expect(host).toHaveAttribute("data-active-tab", "comments");

        await page.mouse.click(hostRect.left + hostRect.width - 10, hostRect.top + Math.min(120, hostRect.height / 2));
        await expect(host).toHaveAttribute("data-active-tab", "recommendations");
    });
});
