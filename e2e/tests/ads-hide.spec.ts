import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { test, expect } from "@playwright/test";
import { injectGmPolyfill, injectUserscriptAfterLoad, openFixtureWithUserscript } from "../helpers/userscript";
import { invokeGmCommand } from "../helpers/gm-polyfill";
import { selectSegmented } from "../helpers/segmented";

/**
 * Ads-hide E2E — verifies the ads feature's CSS output + the kill-switch restore path.
 *
 * The home-grid fixture contains no promo/member elements to actually hide (DOM pass is a
 * no-op here), so this test focuses on:
 * - The premium-banner CSS rule is emitted (default `hidePremiumBanner: true`).
 * - The restore contract is GLOBAL: a live-apply on a page where the feature has no behavior
 *   still restores its mutations, and the kill-switch restore works in the SAME document.
 *
 * ! No reload: both restore paths run in the live document, so a page-scoped restore regression
 *   cannot hide behind a fresh boot (the pre-S1 test reloaded and stayed green).
 *
 * ! Promo/member fixtures are gitignored (captured locally); the fixture-gated blocks skip green on
 *   a fresh clone. When adding a fixture, extend this file with a real DOM-hide assertion.
 */

const FIXTURE = "/home-grid-item.fixture.html";
const PLAYABLES_FIXTURE = "/playables-shelf.fixture.html";
const ARTIST_MIXES_FIXTURE = "/artist-mixes-shelf.fixture.html";
const RECOMMENDATION_SURVEY_FIXTURE = "/recommendation-survey.fixture.html";
const PREMIUM_SIDEBAR_FIXTURE = "/premium-sidebar-promo.fixture.html";
const TVFILM_OFFER_FIXTURE = "/tvfilm-offer-module.fixture.html";
const TVFILM_OFFER_FIXTURE_PATH = resolve(process.cwd(), "src/lib/core/__fixtures__/tvfilm-offer-module.fixture.html");
const SUGGESTED_BY_FIXTURE = "/watch-suggested-by.fixture.html";
const SUGGESTED_BY_FIXTURE_PATH = resolve(process.cwd(), "src/lib/core/__fixtures__/watch-suggested-by.fixture.html");
const TIMELY_SHELF_FIXTURE = "/watch-timely-shelf.fixture.html";
const TIMELY_SHELF_FIXTURE_PATH = resolve(process.cwd(), "src/lib/core/__fixtures__/watch-timely-shelf.fixture.html");
const PREMIUM_SIDEBAR_RULE = `ytd-watch-next-secondary-results-renderer yt-lockup-view-model:has(a[href*="/premium"])`;

test.describe("ads-hide", () => {
    test("premium-banner CSS rule is present by default", async ({ page }) => {
        await openFixtureWithUserscript(page, FIXTURE, false);

        const css = await page.locator("#yt-tweaks-css").textContent();
        expect(css).toBeTruthy();
        expect(css!).toContain("ytd-banner-promo-renderer");
        expect(css!).toContain("ytd-mealbar-promo-renderer");
        expect(css!).toContain("ytd-tvfilm-offer-module-renderer");
        expect(css!).toContain("#always-shown");
    });

    test("products-in-video shelf rule is present by default", async ({ page }) => {
        await openFixtureWithUserscript(page, FIXTURE, false);

        const css = await page.locator("#yt-tweaks-css").textContent();
        expect(css).toBeTruthy();
        expect(css!).toContain(".ytp-timely-shelf-overlay");
    });

    test("Join-button rule follows the membership group, not the promo group", async ({ page }) => {
        await openFixtureWithUserscript(page, FIXTURE, false);

        // * Promo visible, membership hiding → the Join rule must still be emitted.
        await page.evaluate(() => {
            const w = window as any;
            const current = JSON.parse(w.GM_getValue("ytTweaksSettings", "{}"));
            current.ads = current.ads || {};
            current.ads.promo = current.ads.promo || {};
            current.ads.membership = current.ads.membership || {};
            current.ads.promo.mode = "show";
            current.ads.membership.mode = "hide";
            current.ads.membership.hideMemberButton = true;
            w.GM_setValue("ytTweaksSettings", JSON.stringify(current));
        });
        await page.reload();
        await injectUserscriptAfterLoad(page, false);

        let css = await page.locator("#yt-tweaks-css").textContent();
        expect(css!).toContain("#sponsor-button");

        // * Membership visible → the rule disappears even though promo stays "show".
        await page.evaluate(() => {
            const w = window as any;
            const current = JSON.parse(w.GM_getValue("ytTweaksSettings", "{}"));
            current.ads.membership.mode = "show";
            w.GM_setValue("ytTweaksSettings", JSON.stringify(current));
        });
        await page.reload();
        await injectUserscriptAfterLoad(page, false);

        css = await page.locator("#yt-tweaks-css").textContent();
        expect(css).not.toContain("#sponsor-button");
    });

    test("hide mode emits the premium rule even when the item flag is false", async ({ page }) => {
        await openFixtureWithUserscript(page, FIXTURE, false);

        await page.evaluate(() => {
            const w = window as any;
            const current = JSON.parse(w.GM_getValue("ytTweaksSettings", "{}"));
            current.ads = current.ads || {};
            current.ads.promo = current.ads.promo || {};
            current.ads.promo.mode = "hide";
            current.ads.promo.hidePremiumBanner = false;
            w.GM_setValue("ytTweaksSettings", JSON.stringify(current));
        });
        await page.reload();
        await injectUserscriptAfterLoad(page, false);

        const css = await page.locator("#yt-tweaks-css").textContent();
        expect(css!).toContain("ytd-banner-promo-renderer");
    });

    test("show mode suppresses the premium rule even when the item flag is true", async ({ page }) => {
        await openFixtureWithUserscript(page, FIXTURE, false);

        await page.evaluate(() => {
            const w = window as any;
            const current = JSON.parse(w.GM_getValue("ytTweaksSettings", "{}"));
            current.ads = current.ads || {};
            current.ads.promo = current.ads.promo || {};
            current.ads.promo.mode = "show";
            current.ads.promo.hidePremiumBanner = true;
            w.GM_setValue("ytTweaksSettings", JSON.stringify(current));
        });
        await page.reload();
        await injectUserscriptAfterLoad(page, false);

        const css = await page.locator("#yt-tweaks-css").textContent();
        expect(css).not.toContain("ytd-banner-promo-renderer");
    });

    test("restore contract is global and works without a reload", async ({ page }) => {
        // * Pretend to be /watch: ads-hide declares behaviors for home/subscriptions only. A
        //   live-apply on another page must still undo its mutations — the restore contract is
        //   GLOBAL (no PageCtx), not page-scoped.
        await injectGmPolyfill(page);
        await page.goto(FIXTURE);
        await page.evaluate(() => {
            document.body.appendChild(document.createElement("ytd-watch-flexy"));
        });
        await injectUserscriptAfterLoad(page, false);

        // * Simulate an ads-hide result: mark a grid item as hidden (data-yt-tweaks-hidden +
        //   display:none), as hideElement() would.
        const markItem = (): Promise<boolean> =>
            page.evaluate(() => {
                const el = document.querySelector<HTMLElement>("ytd-rich-item-renderer");
                if (!el) return false;
                el.style.display = "none";
                el.dataset.ytTweaksHidden = "1";
                return true;
            });
        const readItem = (): Promise<{ hiddenAttr?: string; display: string } | null> =>
            page.evaluate(() => {
                const el = document.querySelector<HTMLElement>("ytd-rich-item-renderer");
                if (!el) return null;
                return { hiddenAttr: el.dataset.ytTweaksHidden, display: el.style.display };
            });

        expect(await markItem()).toBe(true);

        // * Live-apply restore: changing a registered ads key on a page that has no ads-hide
        //   run/restore behavior must still clear the marker — no reload involved.
        await invokeGmCommand(page, "Einstellungen");
        await expect(page.locator(".yt-tweaks-panel")).toBeVisible({ timeout: 5000 });
        await page.locator('[data-act="cat-open"][data-cat="ads-promotions"]').click();
        const mode = page.locator('[data-section="promo-hide"] [data-field="ads.promo.mode"]');
        await selectSegmented(mode, "show");

        await expect.poll(async () => (await readItem())?.hiddenAttr).toBeUndefined();
        expect((await readItem())!.display).toBe("");

        // * Kill-switch in the SAME document: the panel checkbox restores markers without a
        //   reload (the pre-S1 test reloaded, which hid a stale-restore regression).
        expect(await markItem()).toBe(true);
        // * ESC ladder: category → start page (the category grid is only on the start view).
        await page.keyboard.press("Escape");
        await page.locator('[data-act="cat-open"][data-cat="system"]').click();
        const tweaksToggle = page.locator('[data-section="tweaks"] [data-field="system.tweaksEnabled"]');
        await selectSegmented(tweaksToggle, "false");

        await expect.poll(async () => (await readItem())?.hiddenAttr).toBeUndefined();
        expect((await readItem())!.display).toBe("");
    });

    // * Playables shelf: off keeps it visible; hidePlayablesShelf=true hides the entire
    // * outer rich-section via the :has(ytd-mini-game-card-view-model) CSS rule (real DOM effect,
    // * not just rule emission — proves the selector matches the captured shelf markup).
    test("playables shelf hidden via CSS :has() when hidePlayablesShelf is enabled", async ({ page }) => {
        await openFixtureWithUserscript(page, PLAYABLES_FIXTURE, false);

        // * Curated default (ADR 0007) is hidePlayablesShelf=true — set the off state explicitly.
        await page.evaluate(() => {
            const w = window as any;
            const current = JSON.parse(w.GM_getValue("ytTweaksSettings", "{}"));
            current.ads = current.ads || {};
            current.ads.shelves = current.ads.shelves || {};
            current.ads.shelves.mode = "granular";
            current.ads.shelves.hidePlayablesShelf = false;
            w.GM_setValue("ytTweaksSettings", JSON.stringify(current));
        });
        await page.reload();
        await injectUserscriptAfterLoad(page, false);
        expect(await page.locator("ytd-rich-section-renderer:has(ytd-mini-game-card-view-model)").isVisible()).toBe(
            true,
        );

        // * Enable the toggle via settings JSON + reload (same GM+reload pattern as above).
        await page.evaluate(() => {
            const w = window as any;
            const current = JSON.parse(w.GM_getValue("ytTweaksSettings", "{}"));
            current.ads = current.ads || {};
            current.ads.shelves = current.ads.shelves || {};
            current.ads.shelves.mode = "granular";
            current.ads.shelves.hidePlayablesShelf = true;
            w.GM_setValue("ytTweaksSettings", JSON.stringify(current));
        });
        await page.reload();
        await injectUserscriptAfterLoad(page, false);

        const css = await page.locator("#yt-tweaks-css").textContent();
        expect(css!).toContain("ytd-mini-game-card-view-model");
        expect(await page.locator("ytd-rich-section-renderer:has(ytd-mini-game-card-view-model)").isVisible()).toBe(
            false,
        );
    });

    // * Recommendation survey: it hangs INSIDE the grid card (lockup attachment). Off keeps it
    // * visible; hideRecommendationSurvey=true hides the survey + attachment wrapper while the
    // * video card itself stays visible (real DOM effect, not just rule emission).
    test("recommendation survey hidden via CSS :has() while the video card stays visible", async ({ page }) => {
        await openFixtureWithUserscript(page, RECOMMENDATION_SURVEY_FIXTURE, false);

        // * Curated default (ADR 0007) is hideRecommendationSurvey=true — set the off state first.
        await page.evaluate(() => {
            const w = window as any;
            const current = JSON.parse(w.GM_getValue("ytTweaksSettings", "{}"));
            current.ads = current.ads || {};
            current.ads.survey = current.ads.survey || {};
            current.ads.survey.mode = "granular";
            current.ads.survey.hideRecommendationSurvey = false;
            w.GM_setValue("ytTweaksSettings", JSON.stringify(current));
        });
        await page.reload();
        await injectUserscriptAfterLoad(page, false);
        expect(await page.locator("yt-slimline-survey-view-model").isVisible()).toBe(true);
        expect(await page.locator("ytd-rich-item-renderer").isVisible()).toBe(true);

        // * Enable the toggle via settings JSON + reload (same GM+reload pattern as above).
        await page.evaluate(() => {
            const w = window as any;
            const current = JSON.parse(w.GM_getValue("ytTweaksSettings", "{}"));
            current.ads = current.ads || {};
            current.ads.survey = current.ads.survey || {};
            current.ads.survey.mode = "granular";
            current.ads.survey.hideRecommendationSurvey = true;
            w.GM_setValue("ytTweaksSettings", JSON.stringify(current));
        });
        await page.reload();
        await injectUserscriptAfterLoad(page, false);

        const css = await page.locator("#yt-tweaks-css").textContent();
        expect(css!).toContain("yt-slimline-survey-view-model");
        expect(await page.locator("yt-slimline-survey-view-model").isVisible()).toBe(false);
        expect(
            await page
                .locator(".ytLockupAttachmentsViewModelAttachment:has(yt-slimline-survey-view-model)")
                .isVisible(),
        ).toBe(false);
        // * The grid card must survive — only the survey attachment disappears.
        expect(await page.locator("ytd-rich-item-renderer").isVisible()).toBe(true);
    });

    // * Live restore: switching the group to `show` must remove the hide rule and unmark the
    // * element without a reload (the mode key is registered in liveApplyKeys).
    test("switching the survey group to show restores the hidden survey live", async ({ page }) => {
        await openFixtureWithUserscript(page, RECOMMENDATION_SURVEY_FIXTURE, false);

        // * Default mode hide → the recommendation survey is CSS-hidden on boot.
        expect(await page.locator("yt-slimline-survey-view-model").isVisible()).toBe(false);

        await invokeGmCommand(page, "Einstellungen");
        await expect(page.locator(".yt-tweaks-panel")).toBeVisible({ timeout: 5000 });
        await page.locator('[data-act="cat-open"][data-cat="ads-promotions"]').click();
        const surveyMode = page.locator('[data-section="survey"] [data-field="ads.survey.mode"]');
        await selectSegmented(surveyMode, "show");

        // * Live apply is debounced (150 ms) — wait for the emitted rule to disappear before
        // * closing the panel, then assert the real DOM effect without a reload.
        await expect
            .poll(async () =>
                ((await page.locator("#yt-tweaks-css").textContent()) ?? "").includes("yt-slimline-survey-view-model"),
            )
            .toBe(false);

        // * Escape ladder: ads category → start → panel closed.
        await page.keyboard.press("Escape");
        await page.keyboard.press("Escape");

        expect(await page.locator("yt-slimline-survey-view-model").isVisible()).toBe(true);
        const css = await page.locator("#yt-tweaks-css").textContent();
        expect(css).not.toContain("yt-slimline-survey-view-model");
    });

    // * Premium suggestion card: the watch-sidebar lockup links to /premium and carries the
    // * generic ytBadgeShapePromoted badge. The rule anchors on the /premium link, so the card is
    // * hidden while the control recommendation stays visible (real DOM effect, not rule emission).
    test("premium suggestion card hidden by default while normal recommendations stay visible", async ({ page }) => {
        await openFixtureWithUserscript(page, PREMIUM_SIDEBAR_FIXTURE, false);

        const css = await page.locator("#yt-tweaks-css").textContent();
        expect(css!).toContain(PREMIUM_SIDEBAR_RULE);

        const state = await page.evaluate(() => {
            const renderer = document.querySelector("ytd-watch-next-secondary-results-renderer")!;
            const lockups = [...renderer.querySelectorAll("yt-lockup-view-model")] as HTMLElement[];
            const premium = lockups.find((lockup) => lockup.querySelector('a[href*="/premium"]'))!;
            const control = lockups.find((lockup) => !lockup.querySelector('a[href*="/premium"]'))!;
            return {
                count: lockups.length,
                premium: getComputedStyle(premium).display,
                control: getComputedStyle(control).display,
            };
        });
        expect(state.count).toBe(2);
        expect(state.premium).toBe("none");
        expect(state.control).not.toBe("none");
    });

    // * Switching the flag off (granular) must drop the rule and re-show the card.
    test("switching hidePremiumBanner off restores the premium suggestion card", async ({ page }) => {
        await openFixtureWithUserscript(page, PREMIUM_SIDEBAR_FIXTURE, false);

        await page.evaluate(() => {
            const w = window as any;
            const current = JSON.parse(w.GM_getValue("ytTweaksSettings", "{}"));
            current.ads = current.ads || {};
            current.ads.promo = current.ads.promo || {};
            current.ads.promo.mode = "granular";
            current.ads.promo.hidePremiumBanner = false;
            w.GM_setValue("ytTweaksSettings", JSON.stringify(current));
        });
        await page.reload();
        await injectUserscriptAfterLoad(page, false);

        const css = await page.locator("#yt-tweaks-css").textContent();
        expect(css).not.toContain('a[href*="/premium"]');

        const display = await page.evaluate(() => {
            const premium = [...document.querySelectorAll("yt-lockup-view-model")].find((lockup) =>
                lockup.querySelector('a[href*="/premium"]'),
            )!;
            return getComputedStyle(premium as HTMLElement).display;
        });
        expect(display).not.toBe("none");
    });

    // * Artist-mixes shelf: off keeps it visible; hideMixShelves=true hides the entire outer
    // * rich-section via the :has(a[href*="&start_radio=1"]) CSS rule (real DOM effect, not just
    // * rule emission — proves the selector matches the captured mix-shelf markup).
    test("mix shelf hidden via CSS :has() when hideMixShelves is enabled", async ({ page }) => {
        const MIX_SHELF = 'ytd-rich-section-renderer:has(ytd-rich-shelf-renderer a[href*="&start_radio=1"])';

        await openFixtureWithUserscript(page, ARTIST_MIXES_FIXTURE, false);

        // * Curated default (ADR 0007) is hideMixShelves=true — set the off state explicitly.
        await page.evaluate(() => {
            const w = window as any;
            const current = JSON.parse(w.GM_getValue("ytTweaksSettings", "{}"));
            current.ads = current.ads || {};
            current.ads.shelves = current.ads.shelves || {};
            current.ads.shelves.mode = "granular";
            current.ads.shelves.hideMixShelves = false;
            w.GM_setValue("ytTweaksSettings", JSON.stringify(current));
        });
        await page.reload();
        await injectUserscriptAfterLoad(page, false);
        expect(await page.locator(MIX_SHELF).isVisible()).toBe(true);

        // * Enable the toggle via settings JSON + reload (same GM+reload pattern as above).
        await page.evaluate(() => {
            const w = window as any;
            const current = JSON.parse(w.GM_getValue("ytTweaksSettings", "{}"));
            current.ads = current.ads || {};
            current.ads.shelves = current.ads.shelves || {};
            current.ads.shelves.mode = "granular";
            current.ads.shelves.hideMixShelves = true;
            w.GM_setValue("ytTweaksSettings", JSON.stringify(current));
        });
        await page.reload();
        await injectUserscriptAfterLoad(page, false);

        const css = await page.locator("#yt-tweaks-css").textContent();
        expect(css!).toContain("start_radio=1");
        expect(await page.locator(MIX_SHELF).isVisible()).toBe(false);
    });
});

// * Film/series purchase & rental offer module (`ytd-tvfilm-offer-module-renderer`): curated
// * default `hideFilmOffers: true` hides the module and its `#offer-module` wrapper; switching the
// * flag off in granular mode re-shows it while regular recommendations stay visible.
const describeTvFilmOffer = existsSync(TVFILM_OFFER_FIXTURE_PATH) ? test.describe : test.describe.skip;

describeTvFilmOffer("ads-hide film offers", () => {
    test("hides the offer module by default and restores it when the flag is off", async ({ page }) => {
        await openFixtureWithUserscript(page, TVFILM_OFFER_FIXTURE, false);

        // * Default mode "hide" → wrapper and module are hidden.
        expect(await page.locator("#offer-module").isVisible()).toBe(false);
        expect(await page.locator("ytd-tvfilm-offer-module-renderer").first().isVisible()).toBe(false);

        // * Granular + flag off → module is visible, regular recommendations stay visible.
        await page.evaluate(() => {
            const w = window as any;
            const current = JSON.parse(w.GM_getValue("ytTweaksSettings", "{}"));
            current.ads = current.ads || {};
            current.ads.promo = current.ads.promo || {};
            current.ads.promo.mode = "granular";
            current.ads.promo.hideFilmOffers = false;
            w.GM_setValue("ytTweaksSettings", JSON.stringify(current));
        });
        await page.reload();
        await injectUserscriptAfterLoad(page, false);

        expect(await page.locator("#offer-module").isVisible()).toBe(true);
        expect(await page.locator("ytd-tvfilm-offer-module-renderer").first().isVisible()).toBe(true);
        expect(
            await page.locator("ytd-watch-next-secondary-results-renderer yt-lockup-view-model").first().isVisible(),
        ).toBe(true);

        // * Flag on → hidden again.
        await page.evaluate(() => {
            const w = window as any;
            const current = JSON.parse(w.GM_getValue("ytTweaksSettings", "{}"));
            current.ads = current.ads || {};
            current.ads.promo = current.ads.promo || {};
            current.ads.promo.hideFilmOffers = true;
            w.GM_setValue("ytTweaksSettings", JSON.stringify(current));
        });
        await page.reload();
        await injectUserscriptAfterLoad(page, false);

        const css = await page.locator("#yt-tweaks-css").textContent();
        expect(css!).toContain("ytd-tvfilm-offer-module-renderer");
        expect(await page.locator("#offer-module").isVisible()).toBe(false);
        expect(await page.locator("ytd-tvfilm-offer-module-renderer").first().isVisible()).toBe(false);
    });
});

// * Partner attribution row ("Vorschlag von …" / "Suggested by …"): curated default
// * `hideSuggestedBy: true` hides the always-shown metadata row; switching the flag off in
// * granular mode re-shows it while the watch description stays visible.
const describeSuggestedBy = existsSync(SUGGESTED_BY_FIXTURE_PATH) ? test.describe : test.describe.skip;

describeSuggestedBy("ads-hide suggested-by row", () => {
    test("hides the attribution row by default and restores it when the flag is off", async ({ page }) => {
        await openFixtureWithUserscript(page, SUGGESTED_BY_FIXTURE, false);

        const row = page.locator("#always-shown ytd-metadata-row-renderer").first();
        const alwaysShown = page.locator("#always-shown").last();
        expect(await row.isVisible()).toBe(false);
        expect(await alwaysShown.isVisible()).toBe(false);
        expect(await page.locator("ytd-watch-metadata #description").first().isVisible()).toBe(true);

        // * Granular + flag off → row and its block are visible, description stays visible.
        await page.evaluate(() => {
            const w = window as any;
            const current = JSON.parse(w.GM_getValue("ytTweaksSettings", "{}"));
            current.ads = current.ads || {};
            current.ads.promo = current.ads.promo || {};
            current.ads.promo.mode = "granular";
            current.ads.promo.hideSuggestedBy = false;
            w.GM_setValue("ytTweaksSettings", JSON.stringify(current));
        });
        await page.reload();
        await injectUserscriptAfterLoad(page, false);

        expect(await alwaysShown.isVisible()).toBe(true);
        expect(await row.isVisible()).toBe(true);
        expect(await page.locator("ytd-watch-metadata #description").first().isVisible()).toBe(true);

        // * Flag on → row and block hidden again; the description is never touched.
        await page.evaluate(() => {
            const w = window as any;
            const current = JSON.parse(w.GM_getValue("ytTweaksSettings", "{}"));
            current.ads = current.ads || {};
            current.ads.promo = current.ads.promo || {};
            current.ads.promo.hideSuggestedBy = true;
            w.GM_setValue("ytTweaksSettings", JSON.stringify(current));
        });
        await page.reload();
        await injectUserscriptAfterLoad(page, false);

        const css = await page.locator("#yt-tweaks-css").textContent();
        expect(css!).toContain("#always-shown");
        expect(await row.isVisible()).toBe(false);
        expect(await alwaysShown.isVisible()).toBe(false);
        expect(await page.locator("ytd-watch-metadata #description").first().isVisible()).toBe(true);
    });
});

// * In-player "products in video" shopping shelf (`.ytp-timely-shelf-overlay`): curated default
// * `hideVideoProducts: true` hides the banner inside `#movie_player`; switching the promo group
// * to `show` removes the rule and re-shows it. User-reported live DOM.
const describeTimelyShelf = existsSync(TIMELY_SHELF_FIXTURE_PATH) ? test.describe : test.describe.skip;

describeTimelyShelf("ads-hide products in video", () => {
    test("hides the timely shelf by default and restores it in show mode", async ({ page }) => {
        await openFixtureWithUserscript(page, TIMELY_SHELF_FIXTURE, false);

        // * Default mode "hide" → the shelf wrapper is CSS-hidden.
        expect(await page.locator(".ytp-timely-shelf-overlay").isVisible()).toBe(false);

        // * Promo group "show" → the rule is dropped and the shelf is visible again.
        await page.evaluate(() => {
            const w = window as any;
            const current = JSON.parse(w.GM_getValue("ytTweaksSettings", "{}"));
            current.ads = current.ads || {};
            current.ads.promo = current.ads.promo || {};
            current.ads.promo.mode = "show";
            w.GM_setValue("ytTweaksSettings", JSON.stringify(current));
        });
        await page.reload();
        await injectUserscriptAfterLoad(page, false);

        const css = await page.locator("#yt-tweaks-css").textContent();
        expect(css).not.toContain(".ytp-timely-shelf-overlay");
        expect(await page.locator(".ytp-timely-shelf-overlay").isVisible()).toBe(true);
    });
});
