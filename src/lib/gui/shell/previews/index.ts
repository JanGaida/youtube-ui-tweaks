import type { Component } from "svelte";
import AdsPromotionsPv from "./AdsPromotionsPv.svelte";
import CustomPv from "./CustomPv.svelte";
import FeedChipsPv from "./FeedChipsPv.svelte";
import GuideSidebarPv from "./GuideSidebarPv.svelte";
import HistoryPv from "./HistoryPv.svelte";
import MenubarPv from "./MenubarPv.svelte";
import StartpagePv from "./StartpagePv.svelte";
import SystemPv from "./SystemPv.svelte";
import VideoItemPv from "./VideoItemPv.svelte";
import WatchPagePv from "./WatchPagePv.svelte";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Category card previews — scene registry
// ─────────────────────────────────────────────────────────────────────────────
// * One schematic SVG scene per navigable category (`about` is the info surface and has
//   no card). Scenes are decorative: they show the affected YouTube region in its after
//   state, one outlined change per scene, no text. See design-contracts.md.

/** Category ids that own a preview scene (the info surface is not navigable). */
export type PreviewCategoryId =
    | "video-item"
    | "menubar"
    | "guide-sidebar"
    | "feed-chips"
    | "startpage"
    | "history"
    | "watch-page"
    | "ads-promotions"
    | "custom"
    | "system";

/** Scene component per navigable category. */
export const PREVIEWS: Record<PreviewCategoryId, Component> = {
    "video-item": VideoItemPv,
    menubar: MenubarPv,
    "guide-sidebar": GuideSidebarPv,
    "feed-chips": FeedChipsPv,
    startpage: StartpagePv,
    history: HistoryPv,
    "watch-page": WatchPagePv,
    "ads-promotions": AdsPromotionsPv,
    custom: CustomPv,
    system: SystemPv,
};
