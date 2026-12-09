import { test, expect } from "@playwright/test";
import { injectGmPolyfill, injectUserscriptAfterLoad } from "../helpers/userscript";

/**
 * Meta-line E2E — verifies the `metaLayout` pass against real lockups:
 * - `split`: ALWAYS one break per row (channel names line 1, views+date line 2).
 * - `mixed` (default): adaptive single line — a break only when the row's full content does
 *   not fit; width changes (resize) re-evaluate without a reload.
 *
 * Two fixtures:
 * - `home-grid-item.fixture.html` (captured 2026-11-17): CURRENT one-row structure on the
 *   live home grid — exercises the split pass on real captured markup and guards the
 *   "anchor is the first child → nothing on line 1" skip invariant.
 * - `lockup-meta-split.fixture.html` (synthetic, built from the user-reported LIVE DOM
 *   2026-10-24): CURRENT one-row structure (names + views + date mixed in ONE row) —
 *   Fall 1 (long single-channel name), Fall 2 (multi-channel, empty delimiters),
 *   Fall 3 (short reference). This is the structure the pass was built for. Tests pin the
 *   card width BEFORE boot, so the adaptive decision is deterministic on every font stack.
 *
 * Settings are seeded BEFORE boot via the GM polyfill; assertions run against the REAL
 * injected stylesheet (#yt-tweaks-css) and computed geometry in Firefox — mirrors
 * `src/lib/core/__tests__/meta-split.test.ts` with live CSSOM instead of jsdom.
 *
 * The collab channel-name delimiter join is layout-INDEPENDENT (mixed AND split) and is
 * asserted with the same computed-space probe in both layouts.
 */

const HOME_FIXTURE = "/home-grid-item.fixture.html";
const SPLIT_FIXTURE = "/lockup-meta-split.fixture.html";
const ROW_SELECTOR = ".ytLockupMetadataViewModelMetadata .ytContentMetadataViewModelMetadataRow";
const BREAK_SELECTOR = ".yt-tweaks-rowbreak";
const MARKER_ATTR = "data-yt-tweaks-metasplit";
const SPLIT_ROW_SELECTOR = `${ROW_SELECTOR}[${MARKER_ATTR}]`;

/** Wide card width: all fixture rows fit on one line. */
const WIDE_PX = 1200;
/** Narrow card width: Fall 1 + Fall 2 overflow, Fall 3 (short name) still fits. */
const NARROW_PX = 300;

/** Seeds partial settings and boots the userscript on the given fixture. */
async function openWithSeeds(
    page: import("@playwright/test").Page,
    fixture: string,
    seeds: Record<string, unknown>,
    rowWidth?: number,
): Promise<void> {
    await injectGmPolyfill(page);
    await page.goto(fixture);
    if (rowWidth !== undefined) {
        // * The fixture pins `.meta-row-item { width:600px }`; the width must be in place
        //   BEFORE the first pass, otherwise the adaptive measurement sees the default.
        await page.evaluate((px) => {
            document.querySelectorAll<HTMLElement>(".meta-row-item").forEach((el) => {
                el.style.width = `${px}px`;
            });
        }, rowWidth);
    }
    await page.evaluate((json) => {
        const w = window as any;
        w.GM_setValue("ytTweaksSettings", json);
    }, JSON.stringify(seeds));
    await injectUserscriptAfterLoad(page, false);
}

/** Changes the card width and asks the pass to re-evaluate (window resize listener). */
async function setWidthAndResize(page: import("@playwright/test").Page, px: number): Promise<void> {
    await page.evaluate((next) => {
        document.querySelectorAll<HTMLElement>(".meta-row-item").forEach((el) => {
            el.style.width = `${next}px`;
        });
        window.dispatchEvent(new Event("resize"));
    }, px);
}

test.describe("meta-split", () => {
    test("captured home grid: never breaks a row whose anchor is the first child", async ({ page }) => {
        // * The 2026-11-17 home capture uses the CURRENT one-row structure. In split mode every
        //   eligible row gets a break; degenerate rows (anchor = first child, nothing on line 1)
        //   and badge rows must stay untouched.
        await openWithSeeds(page, HOME_FIXTURE, { styling: { metaLayout: "split" } });

        const invariant = await page.evaluate(
            ({ rowSel, brk }) => {
                const rows = Array.from(document.querySelectorAll<HTMLElement>(rowSel));
                let broken = 0;
                let bad = 0;
                for (const row of rows) {
                    const anchor = row.querySelector<HTMLElement>(
                        ".ytContentMetadataViewModelLeadingIcon, [data-yt-tweaks-views]",
                    );
                    if (!anchor) continue;
                    const hasBreak = row.querySelector<HTMLElement>(brk) !== null;
                    if (anchor === row.firstElementChild) {
                        if (hasBreak) bad++;
                    } else if (hasBreak) {
                        broken++;
                    }
                }
                return { total: rows.length, broken, bad };
            },
            { rowSel: ROW_SELECTOR, brk: BREAK_SELECTOR },
        );
        expect(invariant.total).toBeGreaterThan(0);
        expect(invariant.broken, "eligible rows must be split in split mode").toBeGreaterThan(0);
        expect(invariant.bad, "anchor-first rows must never receive a break").toBe(0);
    });

    test("split (current one-row structure): one break per row, before the leading icon", async ({ page }) => {
        await openWithSeeds(page, SPLIT_FIXTURE, { styling: { metaLayout: "split" } });

        const rows = page.locator(ROW_SELECTOR);
        expect(await rows.count()).toBe(3);

        for (let i = 0; i < 3; i++) {
            const row = rows.nth(i);
            await expect(row.locator(`> ${BREAK_SELECTOR}`)).toHaveCount(1);
            await expect(row).toHaveAttribute(MARKER_ATTR, "1");
            const nextCls = await row
                .locator(`> ${BREAK_SELECTOR} + *`)
                .evaluate((el) => (el.className || "").toString());
            expect(
                nextCls.includes("ytContentMetadataViewModelLeadingIcon"),
                `break must precede the views unit, got "${nextCls}"`,
            ).toBe(true);
        }
    });

    test("split: line-2 companion CSS is live (break box, gap, delimiter displacement)", async ({ page }) => {
        await openWithSeeds(page, SPLIT_FIXTURE, { styling: { metaLayout: "split" } });

        const css = await page.evaluate(() => document.getElementById("yt-tweaks-css")?.textContent ?? "");
        expect(css).toContain(
            `${SPLIT_ROW_SELECTOR} .yt-tweaks-rowbreak { display: block !important; height: 0 !important; }`,
        );
        expect(css).toContain(`${SPLIT_ROW_SELECTOR} [data-yt-tweaks-views] { margin-inline-end: 16px !important; }`);
        expect(css).toContain(
            `${SPLIT_ROW_SELECTOR} [data-yt-tweaks-views] + .ytContentMetadataViewModelDelimiter { display: none !important; }`,
        );
        // * Delimiter normalization: YT margin 4px/4px per delimiter → empty multi-channel
        // delimiters rendered a ~8px double-space between the channel names (measured live).
        expect(css).toContain(
            `${SPLIT_ROW_SELECTOR} .ytContentMetadataViewModelDelimiter { margin: 0 !important; padding: 0 !important; }`,
        );
        expect(css).toContain(
            `${SPLIT_ROW_SELECTOR} .ytContentMetadataViewModelDelimiter:empty::before { content: " " !important; }`,
        );
    });

    test("split: multi-channel join renders like a single space (computed, Fall 2)", async ({ page }) => {
        await openWithSeeds(page, SPLIT_FIXTURE, { styling: { metaLayout: "split" } });

        const join = await page.evaluate(() => {
            const rows = Array.from(
                document.querySelectorAll<HTMLElement>(
                    ".ytLockupMetadataViewModelMetadata .ytContentMetadataViewModelMetadataRow",
                ),
            );
            const multi = rows.find((r) => {
                const texts = r.querySelectorAll<HTMLElement>(".ytContentMetadataViewModelMetadataText");
                return texts.length >= 4 && r.querySelector(".yt-tweaks-rowbreak"); // * 2 names + views + date
            });
            if (!multi) return { ok: false as const, gap: 0, spaceWidth: 0 };
            const texts = Array.from(multi.querySelectorAll<HTMLElement>(".ytContentMetadataViewModelMetadataText"));
            const name1 = texts[0];
            const name2 = texts[1];
            // * The join between the two channel names: a normal space at this font
            //   is measured via a probe text node with identical typography.
            const probe = document.createElement("span");
            probe.style.whiteSpace = "pre";
            probe.textContent = " ";
            name1.parentElement!.appendChild(probe);
            const spaceWidth = probe.getBoundingClientRect().width;
            probe.remove();
            return {
                ok: true as const,
                gap: Math.round((name2.getBoundingClientRect().x - name1.getBoundingClientRect().right) * 10) / 10,
                spaceWidth: Math.round(spaceWidth * 10) / 10,
            };
        });
        expect(join.ok, "fixture must contain a multi-channel row with 2 names").toBe(true);
        // * Normalized: the join is ONE space (±1.5px tolerance for font rounding), not the
        //   previous ~8px double-space (delimiter margin 4px/4px).
        expect(Math.abs(join.gap - join.spaceWidth)).toBeLessThanOrEqual(1.5);
    });

    test("mixed: multi-channel channel join renders like a single space (computed)", async ({ page }) => {
        // * Wide card: the adaptive mode keeps all rows on one line, so the join is measurable.
        await openWithSeeds(page, SPLIT_FIXTURE, { styling: { metaLayout: "mixed" } }, WIDE_PX);

        expect(await page.locator(BREAK_SELECTOR).count()).toBe(0);

        const join = await page.evaluate(() => {
            const rows = Array.from(
                document.querySelectorAll<HTMLElement>(
                    ".ytLockupMetadataViewModelMetadata .ytContentMetadataViewModelMetadataRow",
                ),
            );
            for (const row of rows) {
                const texts = Array.from(
                    row.querySelectorAll<HTMLElement>(".ytContentMetadataViewModelMetadataText"),
                ).filter((el) => !el.hasAttribute("data-yt-tweaks-views") && !el.hasAttribute("data-yt-tweaks-date"));
                if (texts.length < 2) continue;
                const name1 = texts[0];
                const name2 = texts[1];
                // * Mixed rows may wrap — only a same-line pair is measurable.
                if (Math.abs(name1.getBoundingClientRect().top - name2.getBoundingClientRect().top) > 2) continue;
                const probe = document.createElement("span");
                probe.style.whiteSpace = "pre";
                probe.textContent = " ";
                name1.parentElement!.appendChild(probe);
                const spaceWidth = probe.getBoundingClientRect().width;
                probe.remove();
                return {
                    ok: true as const,
                    gap: Math.round((name2.getBoundingClientRect().x - name1.getBoundingClientRect().right) * 10) / 10,
                    spaceWidth: Math.round(spaceWidth * 10) / 10,
                };
            }
            return { ok: false as const, gap: 0, spaceWidth: 0 };
        });
        expect(join.ok, "fixture must contain a same-line multi-channel row").toBe(true);
        // * Scoped join rule (layout-independent): ONE space (±1.5px), not the native ~8px
        //   delimiter margin pair that pushed "und <channel>" to the right.
        expect(Math.abs(join.gap - join.spaceWidth)).toBeLessThanOrEqual(1.5);
    });

    test("split: gap preset (relaxed → 24px) flows into the CSS", async ({ page }) => {
        await openWithSeeds(page, SPLIT_FIXTURE, { styling: { metaLayout: "split", metaStatsGap: "relaxed" } });
        const css = await page.evaluate(() => document.getElementById("yt-tweaks-css")?.textContent ?? "");
        expect(css).toContain(`${SPLIT_ROW_SELECTOR} [data-yt-tweaks-views] { margin-inline-end: 24px !important; }`);
    });

    test("split: views + date really sit BELOW the channel name (computed geometry)", async ({ page }) => {
        await openWithSeeds(page, SPLIT_FIXTURE, { styling: { metaLayout: "split" } });

        const geometry = await page.evaluate((rowSel) => {
            const rows = Array.from(document.querySelectorAll<HTMLElement>(rowSel));
            type Geo = {
                ok: boolean;
                nameBottom: number;
                viewsTop: number;
                dateTop: number;
                brkTop: number;
                viewsRight: number;
                dateLeft: number;
            };
            return rows.map((row): Geo => {
                const name = row.querySelector<HTMLElement>(".ytContentMetadataViewModelMetadataText");
                const views = row.querySelector<HTMLElement>("[data-yt-tweaks-views]");
                const date = row.querySelector<HTMLElement>("[data-yt-tweaks-date]");
                const brk = row.querySelector<HTMLElement>(".yt-tweaks-rowbreak");
                if (!name || !views || !date || !brk) {
                    return { ok: false, nameBottom: 0, viewsTop: 0, dateTop: 0, brkTop: 0, viewsRight: 0, dateLeft: 0 };
                }
                return {
                    ok: true,
                    nameBottom: Math.round(name.getBoundingClientRect().bottom),
                    viewsTop: Math.round(views.getBoundingClientRect().top),
                    dateTop: Math.round(date.getBoundingClientRect().top),
                    brkTop: Math.round(brk.getBoundingClientRect().top),
                    viewsRight: Math.round(views.getBoundingClientRect().right),
                    dateLeft: Math.round(date.getBoundingClientRect().left),
                };
            });
        }, ROW_SELECTOR);

        expect(geometry).toHaveLength(3);
        for (const g of geometry) {
            expect(g.ok, "each row must contain name + views marker + date marker + break").toBe(true);
            // * Line 2 starts strictly below the channel name's line 1. The break is a
            //   zero-height block — subpixel rounding can place its top a fraction
            //   above the name's descender edge (measured: 464 vs 465) → 1px tolerance.
            expect(g.viewsTop).toBeGreaterThanOrEqual(g.nameBottom - 1);
            expect(g.dateTop).toBeGreaterThanOrEqual(g.nameBottom - 1);
            expect(g.brkTop).toBeGreaterThanOrEqual(g.nameBottom - 1);
            // * Views precede the date on line 2 (constant gap in between).
            expect(g.dateLeft).toBeGreaterThanOrEqual(g.viewsRight);
        }
    });

    test("mixed (adaptive): narrow cards split only the overflowing rows", async ({ page }) => {
        await openWithSeeds(page, SPLIT_FIXTURE, { styling: { metaLayout: "mixed" } }, NARROW_PX);

        const rows = page.locator(ROW_SELECTOR);
        await expect(rows).toHaveCount(3);

        // * Fall 1 + Fall 2 overflow the narrow card; Fall 3 (short name) stays one line.
        await expect(page.locator(BREAK_SELECTOR)).toHaveCount(2);
        await expect(page.locator(`[${MARKER_ATTR}]`)).toHaveCount(2);
        await expect(rows.nth(0)).toHaveAttribute(MARKER_ATTR, "1");
        await expect(rows.nth(1)).toHaveAttribute(MARKER_ATTR, "1");
        expect(await rows.nth(2).getAttribute(MARKER_ATTR)).toBeNull();

        // * Geometry: line 2 of a split row really starts below the channel name.
        const splitGeo = await rows.nth(0).evaluate((row) => {
            const name = row.querySelector<HTMLElement>(".ytContentMetadataViewModelMetadataText")!;
            const views = row.querySelector<HTMLElement>("[data-yt-tweaks-views]")!;
            const date = row.querySelector<HTMLElement>("[data-yt-tweaks-date]")!;
            return {
                nameBottom: Math.round(name.getBoundingClientRect().bottom),
                viewsTop: Math.round(views.getBoundingClientRect().top),
                dateTop: Math.round(date.getBoundingClientRect().top),
            };
        });
        expect(splitGeo.viewsTop).toBeGreaterThanOrEqual(splitGeo.nameBottom - 1);
        expect(splitGeo.dateTop).toBeGreaterThanOrEqual(splitGeo.nameBottom - 1);

        // * The short row keeps views + date on the channel-name line.
        const shortGeo = await rows.nth(2).evaluate((row) => {
            const name = row.querySelector<HTMLElement>(".ytContentMetadataViewModelMetadataText")!;
            const views = row.querySelector<HTMLElement>("[data-yt-tweaks-views]")!;
            return {
                nameTop: Math.round(name.getBoundingClientRect().top),
                viewsTop: Math.round(views.getBoundingClientRect().top),
            };
        });
        expect(Math.abs(shortGeo.viewsTop - shortGeo.nameTop)).toBeLessThanOrEqual(2);
    });

    test("mixed (adaptive): resizing the card re-evaluates without a reload", async ({ page }) => {
        await openWithSeeds(page, SPLIT_FIXTURE, { styling: { metaLayout: "mixed" } }, WIDE_PX);
        await expect(page.locator(BREAK_SELECTOR)).toHaveCount(0);

        await setWidthAndResize(page, NARROW_PX);
        await expect.poll(() => page.locator(BREAK_SELECTOR).count()).toBe(2);

        await setWidthAndResize(page, WIDE_PX);
        await expect.poll(() => page.locator(BREAK_SELECTOR).count()).toBe(0);
    });
});
