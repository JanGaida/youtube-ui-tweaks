import { registerFeature } from "../registry";
import { registerNextFeature } from "../next";
import { gridStylingFeature } from "./grid-styling";
import { autoSyncBadgeFeature } from "./auto-sync-badge";
import { hypeBadgeFeature } from "./hype-badge";
import { dimWatchedFeature } from "./dim-watched";
import { previewDelayFeature } from "./preview-delay";
import { textShortenFeature } from "./text-shorten";
import { streamedFeature } from "./streamed";
import { metaSplitFeature } from "./meta-split";
import { metaChannelLinkFeature } from "./meta-channel-link";
import { hideElementsFeature } from "./hide-elements";
import { adsHideFeature } from "./ads-hide";
import { mastheadCssFeature } from "./masthead-css";
import { mastheadButtonsFeature } from "./masthead-buttons";
import { guideFeature } from "./guide";
import { feedChipsFeature } from "./feed-chips";
import { historyChipsFeature } from "./history-chips";
import { watchChipsFeature } from "./watch-chips";
import { channelChipsFeature } from "./channel-chips";
import { startpageGridFeature } from "./startpage-grid";
import { historyGridFeature } from "./history-grid";
import { watchPageFeature } from "./watch-page";
import { watchSecondaryFeature } from "./watch-secondary";
import { scrollToastFeature } from "./scroll-toast";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Feature registration — registers all built-in features with the registry.
// ─────────────────────────────────────────────────────────────────────────────
// * Called once at boot, before initPageContext and the first CSS injection. Order matters only
//   for run-order within a page; CSS aggregation order is cosmetic (all rules join into one
//   stylesheet).

/**
 * Registers all built-in features with the registry. Call once at boot.
 */
export function registerAllFeatures(): void {
    registerFeature(gridStylingFeature);
    registerFeature(autoSyncBadgeFeature);
    registerFeature(hypeBadgeFeature);
    registerFeature(dimWatchedFeature);
    registerFeature(previewDelayFeature);
    registerFeature(textShortenFeature);
    registerFeature(streamedFeature);
    // * meta-split MUST run after text-shorten (marker-fallback anchor — see meta-split.ts).
    registerFeature(metaSplitFeature);
    registerFeature(metaChannelLinkFeature);
    registerFeature(hideElementsFeature);
    registerFeature(adsHideFeature);
    registerFeature(mastheadCssFeature);
    registerFeature(mastheadButtonsFeature);
    registerNextFeature(guideFeature);
    registerFeature(feedChipsFeature);
    registerFeature(historyChipsFeature);
    registerFeature(watchChipsFeature);
    registerFeature(channelChipsFeature);
    registerFeature(startpageGridFeature);
    registerFeature(historyGridFeature);
    registerFeature(watchPageFeature);
    registerFeature(watchSecondaryFeature);
    registerFeature(scrollToastFeature);
}
