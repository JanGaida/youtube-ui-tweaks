import { test, expect } from "@playwright/test";
import { openFixtureWithUserscript, injectGmPolyfill, injectUserscriptAfterLoad } from "../helpers/userscript";

/**
 * Text-shorten E2E — verifies view-count + date shortening runs against the captured grid.
 *
 * The injected userscript processes the fixture at boot (shortenText sets
 * `data-yt-tweaks-original` + the shortened text on matched nodes at RUNTIME — the
 * fixture file itself holds original YouTube text). To prove the transform re-runs in
 * a real browser, this test resets a node's markers, restores its original text, then
 * waits for the MutationObserver's THROTTLED re-run and asserts the node is re-shortened.
 *
 * ! 2026 lockups render the views count as a BARE number ("1625") — the word "Aufrufe"
 *   exists only in `aria-label`, never in the visible text. Views nodes are therefore
 *   identified by `aria-label*="Aufrufe"` PLUS a numeric visible text (>= 1000), not by
 *   looking for the word in `data-yt-tweaks-original`.
 *
 * ! Mirrors `src/lib/core/__tests__/text-shorten.fixture.test.ts` but in Firefox (real
 *   MutationObserver, real getComputedStyle) rather than jsdom.
 */

const FIXTURE = "/home-grid-item.fixture.html";
const META_SELECTOR = ".ytContentMetadataViewModelMetadataText";

/** Upper bound for the MutationObserver's throttled (200 ms) re-run. */
const REPROCESS_TIMEOUT = 5000;

/**
 * Waits until the reset views node has been re-processed by the observer.
 *
 * @param page  - Playwright page.
 * @param index - Index of the views node inside {@link META_SELECTOR}.
 */
async function waitForReprocess(page: import("@playwright/test").Page, index: number): Promise<void> {
    await expect
        .poll(
            () =>
                page.evaluate(
                    ({ sel, i }) => document.querySelectorAll<HTMLElement>(sel)[i]?.dataset.ytTweaksProcessed ?? null,
                    { sel: META_SELECTOR, i: index },
                ),
            { timeout: REPROCESS_TIMEOUT },
        )
        .toBe("1");
}

test.describe("text-shorten", () => {
    test("a views text node is shortened (Aufrufe → k suffix)", async ({ page }) => {
        await openFixtureWithUserscript(page, FIXTURE, false);

        // * Reset one views node (restore original text + clear markers) so the observer re-runs
        //   shortenText on it. The index pins the SAME node for the later read; the marker keeps
        //   the original VISIBLE text (a bare number), which is what restore must replay.
        const target = await page.evaluate((sel) => {
            const nodes = Array.from(document.querySelectorAll<HTMLElement>(sel));
            const index = nodes.findIndex((n) => {
                const original = n.dataset.ytTweaksOriginal ?? n.textContent ?? "";
                const digits = original.replace(/[.,\s]/g, "");
                return (
                    (n.getAttribute("aria-label") ?? "").includes("Aufrufe") &&
                    /^\d+$/.test(digits) &&
                    Number(digits) >= 1000
                );
            });
            if (index < 0) return { index: -1, original: "" };
            const viewsNode = nodes[index];
            const original = viewsNode.dataset.ytTweaksOriginal ?? viewsNode.textContent ?? "";
            viewsNode.textContent = original;
            delete viewsNode.dataset.ytTweaksOriginal;
            delete viewsNode.dataset.ytTweaksProcessed;
            return { index, original };
        }, META_SELECTOR);
        expect(
            target.index,
            "fixture must contain a views node (aria-label Aufrufe + numeric text)",
        ).toBeGreaterThanOrEqual(0);

        // * Wait for the MutationObserver's throttled re-run (observer on documentElement when
        //   no #content exists — see observer.ts).
        await waitForReprocess(page, target.index);

        // * The node should now be re-shortened: data-yt-tweaks-processed="1" and text ending with "k".
        const shortened = await page.evaluate(
            ({ sel, index }) => {
                const viewsNode = document.querySelectorAll<HTMLElement>(sel)[index];
                if (!viewsNode) return { found: false } as const;
                return {
                    found: true as const,
                    text: viewsNode.textContent ?? "",
                    tweaked: viewsNode.dataset.ytTweaksProcessed,
                    marker: viewsNode.dataset.ytTweaksOriginal,
                };
            },
            { sel: META_SELECTOR, index: target.index },
        );

        expect(shortened.found).toBe(true);
        expect(shortened.tweaked).toBe("1");
        expect(shortened.text).toMatch(/k$/);
        // * The marker must keep the ORIGINAL VISIBLE text (not the aria-label) for restore.
        expect(shortened.marker).toBe(target.original);
    });

    test("viewsWordMode=locale appends the de word (Aufrufe)", async ({ page }) => {
        // * Seed viewsWordMode=locale BEFORE boot, then verify shortened views texts carry the
        //   locale word (de "Aufrufe") — the ADR 0006 replacement for the viewsText free-form field.
        await injectGmPolyfill(page);
        await page.goto(FIXTURE);
        await page.evaluate(() => {
            const w = window as any;
            w.GM_setValue("ytTweaksSettings", JSON.stringify({ textShorten: { viewsWordMode: "locale" } }));
        });
        await injectUserscriptAfterLoad(page, false);

        // * Reset one views node so the observer re-runs shortenText with the seeded setting.
        //   Same aria-label-based selection as the first test (the word is not visible text).
        const target = await page.evaluate((sel) => {
            const nodes = Array.from(document.querySelectorAll<HTMLElement>(sel));
            const index = nodes.findIndex((n) => {
                const original = n.dataset.ytTweaksOriginal ?? n.textContent ?? "";
                const digits = original.replace(/[.,\s]/g, "");
                return (
                    (n.getAttribute("aria-label") ?? "").includes("Aufrufe") &&
                    /^\d+$/.test(digits) &&
                    Number(digits) >= 1000
                );
            });
            if (index < 0) return { index: -1, original: "" };
            const viewsNode = nodes[index];
            const original = viewsNode.dataset.ytTweaksOriginal ?? viewsNode.textContent ?? "";
            viewsNode.textContent = original;
            delete viewsNode.dataset.ytTweaksOriginal;
            delete viewsNode.dataset.ytTweaksProcessed;
            return { index, original };
        }, META_SELECTOR);
        expect(
            target.index,
            "fixture must contain a views node (aria-label Aufrufe + numeric text)",
        ).toBeGreaterThanOrEqual(0);

        await waitForReprocess(page, target.index);

        const shortened = await page.evaluate(
            ({ sel, index }) => {
                const viewsNode = document.querySelectorAll<HTMLElement>(sel)[index];
                if (!viewsNode) return { found: false } as const;
                return {
                    found: true as const,
                    text: viewsNode.textContent ?? "",
                    marker: viewsNode.dataset.ytTweaksOriginal,
                };
            },
            { sel: META_SELECTOR, index: target.index },
        );

        expect(shortened.found).toBe(true);
        // * e.g. "450.552 Aufrufe" → "450,6k Aufrufe" (number + locale word; de decimal comma).
        expect(shortened.text).toMatch(/ Aufrufe$/);
        // * The marker must keep the ORIGINAL VISIBLE text (the bare number) for restore.
        expect(shortened.marker).toBe(target.original);
    });
});
