import type { Feature } from "../feature.types";
import type { PageCtx } from "../page";
import { runTextShorten, restoreText } from "../text";
import { metaIconsCss } from "./meta-icons";
import { unitGapCss } from "./unit-gap";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: text-shorten feature — view-count + date shortening (DOM pass) + meta icons (CSS)
// ─────────────────────────────────────────────────────────────────────────────
// * Runs the text-shortening DOM pass on grid-bearing pages (home, subscriptions, channel,
//   search) AND on watch (the recommendation sidebar uses the same yt-lockup-view-model /
//   .ytContentMetadataViewModelMetadataText structure). CSS-free — pure DOM textContent edit.
// * Additionally emits the meta-icons CSS (eye before views, clock before date — pure
//   ::before + mask-image, no DOM pass; see meta-icons.ts).

/**
 * Runs the text-shorten pass (delegates to text.ts).
 *
 * @param ctx - The page context.
 */
function textRun(ctx: PageCtx): void {
    runTextShorten(ctx.settings, ctx.locale);
}

/**
 * Aggregates the meta-icons and pixel-gap CSS for the textShorten slice.
 *
 * ! The views/date zone gate (`zones.stats`) is NOT a registry `areaKey`: this feature
 *   also owns the streamed treatment, which belongs to the BADGES zone. Skipping the whole
 *   feature would disable both (design-contracts.md).
 *
 * @param slice - The textShorten settings slice.
 * @param ctx   - The page context (zone gates read from `ctx.settings`).
 * @returns CSS rule strings.
 */
function textCss(slice: unknown, ctx?: PageCtx): string[] {
    const statsOn = ctx?.settings?.zones?.stats ?? true;
    return [...metaIconsCss(slice, statsOn), ...unitGapCss(slice, statsOn)];
}

/**
 * Text-shorten feature: shortens view counts and relative dates in grid metadata.
 *
 * * DOM-Fixture: __fixtures__/home-grid-item.fixture.html (captured 2026-08-09, locale=de)
 *   Selector .ytContentMetadataViewModelMetadataText → light DOM, 2 matches per grid item.
 *   __fixtures__/watch-recommendations.fixture.html (captured 2026-08-10, locale=de) covers
 *   the watch-page recommendation sidebar (same selector, same structure).
 * ~ DECISION-LOG: pure textContent replace (no DOM structure change). Idempotent via
 *   data-yt-tweaks-processed marker; original preserved in data-yt-tweaks-original for restore.
 *   watch was initially excluded ("no grid metadata rows there") but the recommendation
 *   sidebar reuses the grid-item lockup structure → now included.
 */
export const textShortenFeature: Feature = {
    id: "text-shorten",
    settingsPath: "textShorten",
    pages: {
        home: { css: textCss, run: textRun, restore: restoreText },
        subscriptions: { css: textCss, run: textRun, restore: restoreText },
        channel: { css: textCss, run: textRun, restore: restoreText },
        search: { css: textCss, run: textRun, restore: restoreText },
        // * The history page renders the same metadata text classes; keep the shortening there
        //   after it became its own PageType (was implicitly dispatched as "home" before).
        history: { css: textCss, run: textRun, restore: restoreText },
        watch: { css: textCss, run: textRun, restore: restoreText },
    },
    liveApplyKeys: [
        // * Zone gates: the views/date zone and the badges zone both rewrite these texts.
        "zones.stats",
        "zones.badges",
        "textShorten.shortenDate",
        "textShorten.viewsWordMode",
        "textShorten.viewsGap",
        "textShorten.viewsGapPx",
        "textShorten.icons.viewsIcon",
        "textShorten.icons.dateIcon",
        "textShorten.icons.sizeEm",
        "textShorten.views.roundMode",
        "textShorten.views.decimals",
        "textShorten.views.suffixes.k",
        "textShorten.views.suffixes.M",
        "textShorten.views.suffixes.B",
        "textShorten.views.suffixes.T",
        "textShorten.dateGap",
        "textShorten.dateGapPx",
        // * Prefix match covers the singular and `*Plural` keys of every date unit.
        "textShorten.dateFormats",
    ],
};
