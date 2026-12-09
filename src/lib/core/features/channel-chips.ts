import type { Feature, ValidationError } from "../feature.types";
import type { PageCtx } from "../page";
import type { ChannelChipsSettings, Settings } from "../settings";
import { chipPresetTextColor, resolveChipColor } from "./chip-colors";
import { chipColorCss, stackLayoutCss } from "./chip-layout";
import { resolveChipSlice, validateChipSlice } from "./chip-settings";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: channel-chips feature — channel-page filter-chip color override (pure CSS)
// ─────────────────────────────────────────────────────────────────────────────
// * Pure CSS: overrides the background color of active (selected) and inactive (non-selected)
//   filter chips on the channel page, plus optional chip size and layout. No DOM mutation, no JS
//   handlers — only CSS rules emitted via the registry. Applies only to the channel page.
//
// ! Scope: the color rules are deliberately PAGE-WIDE (no outer renderer prefix) — exactly like
//   the home chip feature. The feature is dispatched only for `ctx.page === "channel"`, and the
//   channel tab bar is `yt-tab-shape`, which never matches `yt-chip-cloud-chip-renderer`. The
//   previous `yt-chip-cloud-renderer` prefix did not match the live channel DOM (nothing was
//   styled — reported 2026-11-18); the outer renderer name is still unverified because the
//   `channel-chips` fixture capture is manual.
// ? A live fixture capture (`channel-chips` scene) is the remaining gate: it pins the real outer
//   wrapper + the layout `bar`/`row` selectors. Until then `hide` targets every documented bar
//   wrapper and `stack` emits both documented structures (see below) — dead rules are harmless,
//   the fixture test prunes them.
//
// * `hide` removes the channel filter-chip bar entirely (`display:none`); it never touches the
//   channel tab bar (`yt-tab-shape`).
// * `stack` wraps the chips via the shared helper; `align` aligns each wrapped line.

/** Documented chip-bar wrappers that can host the channel sort/filter chips. */
const CHANNEL_BARS = ["ytd-feed-filter-chip-bar-renderer", "yt-chip-cloud-renderer"] as const;

/**
 * Candidate bar/row structures for the stack layout.
 *
 * * Home-verified structure (`ytd-feed-filter-chip-bar-renderer` + `#chips-content`) and the
 *   watch-verified chip-cloud structure (`yt-chip-cloud-renderer` + `#container`). One of them
 *   is the channel bar; the fixture capture decides which, then this list shrinks to one entry.
 */
const CHANNEL_STACK_TARGETS = [
    { bar: "ytd-feed-filter-chip-bar-renderer", row: "#chips-content" },
    { bar: "yt-chip-cloud-renderer", row: "#container" },
] as const;

/**
 * Builds the channel-page filter-chip CSS: active + inactive background overrides, optional
 * chip size and the layout modes `collapse` (native) / `stack` (wrapping list) / `hide`.
 *
 * @param slice - The channel-chips settings slice (ignored in uniform mode).
 * @param ctx   - The current page context (carries the full settings for scope resolution).
 * @returns CSS rule strings (empty when disabled).
 */
function channelChipsCss(slice: unknown, ctx: PageCtx): string[] {
    const c = resolveChipSlice(slice as ChannelChipsSettings, ctx.settings).slice;
    if (!c.enabled) return [];
    const rules = chipColorCss({
        active: resolveChipColor(c.activeColor, c.activeColorHex, "active"),
        activeText: chipPresetTextColor(c.activeColor, "active"),
        inactive: resolveChipColor(c.inactiveColor, c.inactiveColorHex, "inactive"),
        inactiveText: chipPresetTextColor(c.inactiveColor, "inactive"),
        size: c.chipSize,
        sizePx: c.chipSizeCustom,
    });
    if (c.layout === "stack") {
        for (const target of CHANNEL_STACK_TARGETS) {
            rules.push(...stackLayoutCss({ bar: target.bar, row: target.row, align: c.align }));
        }
    } else if (c.layout === "hide") {
        rules.push(`${CHANNEL_BARS.join(", ")} { display:none !important; }`);
    }
    return rules;
}

/**
 * Validates the channel-chips slice: custom-hex fields must match the hex regex when their mode
 * is "custom" (also when the shared uniform slice is in effect).
 *
 * @param slice    - The channel-chips settings slice.
 * @param settings - The full settings (scope-mode resolution).
 * @returns Validation errors (empty when all valid).
 */
function validateChannelChips(slice: unknown, settings?: Settings): ValidationError[] {
    const resolved = resolveChipSlice(slice as ChannelChipsSettings, settings);
    return validateChipSlice(resolved.slice, resolved.prefix || "channelChips");
}

/**
 * Channel-chips feature: channel-page filter-chip active + inactive color override, chip size,
 * and layout modes `collapse` (native) / `stack` (wrapping list) / `hide` (pure CSS).
 *
 * * DOM-Fixture: `channel-chips` scene exists in the dev catalog; the capture is manual (no SPA
 *   anchor for channel pages). Pure CSS, no DOM mutation → no run/restore behaviors.
 * ~ DECISION-LOG: mirrors feed-chips/watch-chips (shared `chipColorCss` builder) but scoped to
 *   the channel page. Independent settings (own toggle + own colors) so all three surfaces can
 *   be styled separately; `chipSettings.mode === "uniform"` routes all three features through
 *   one shared slice instead. `hide` only removes the filter-chip bar, never the channel tabs.
 */
export const channelChipsFeature: Feature = {
    id: "channel-chips",
    settingsPath: "channelChips",
    pages: {
        channel: { css: channelChipsCss },
    },
    liveApplyKeys: [
        "channelChips.enabled",
        "channelChips.activeColor",
        "channelChips.activeColorHex",
        "channelChips.inactiveColor",
        "channelChips.inactiveColorHex",
        "channelChips.layout",
        "channelChips.chipSize",
        "channelChips.chipSizeCustom",
        "channelChips.align",
        "chipSettings.mode",
        "chipSettings.uniform",
    ],
    validate: validateChannelChips,
};
