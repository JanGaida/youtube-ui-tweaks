import type { Feature, ValidationError } from "../feature.types";
import type { PageCtx } from "../page";
import type { FeedChipsSettings, Settings } from "../settings";
import { chipPresetTextColor, resolveChipColor } from "./chip-colors";
import {
    CHIP_BAR_HEIGHT_PROP,
    CHIP_BAR_NATIVE_HEIGHT_PX,
    chipColorCss,
    GLASS_HEIGHT_PROP,
    stackLayoutCss,
} from "./chip-layout";
import { resolveChipSlice, validateChipSlice } from "./chip-settings";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: feed-chips feature — homepage filter-chip color + layout override
// ─────────────────────────────────────────────────────────────────────────────
// * Overrides the background color of active (selected) and inactive (non-selected) homepage
//   filter chips, plus optional chip size and layout. Colors/size/layout are CSS rules emitted
//   via the registry; `stack` additionally needs one measured pass (see below). Applies only to
//   the home page (the chip bar is home-only).
//
// * Each color setting is an enum (preset) + a custom-hex fallback: when the mode is "custom",
//   the accompanying `*Hex` field supplies the CSS color (validated by the feature validator).
//   "default" = no override (YT-native).
//
// * Selectors verified via live probe + live DOM dump (2026-08-23/26):
//   - Chip:      yt-chip-cloud-chip-renderer (11-13 matches) — the legacy
//                ytd-feed-filter-chip-renderer no longer exists (YT DOM changed).
//   - Selected:  [selected] + .iron-selected + button[aria-selected="true"].
//   - Visible background area = the inner <div class="ytChipShapeChip ytChipShapeActive">
//     (active chip) / ytChipShapeInactive (inactive chip) — NOT the outer button.
//
// * Home bar box model (measured 2026-11-23, viewport 1061px): the bar host
//   (`ytd-feed-filter-chip-bar-renderer`, static flex, native height 56px) contains
//   `#chips-wrapper` with `position:fixed; top:56px; z-index:2019` — the visible chips are OUT of
//   flow. The bar's native height is therefore the ONLY grid reservation (`div#header` grows with
//   it). `stack` must not use `height:auto` (it collapses the bar to 0 and the grid slides under
//   the fixed bar); instead the measured wrapper height is mirrored into the inline custom
//   property `--yt-tweaks-chip-bar-h`, which the stack CSS consumes (`chip-layout.ts`
//   "fixed-overlay" variant). The wrapper stays fixed → chips stay sticky below the masthead.
//
// * Masthead backdrop: `ytd-masthead #frosted-glass` is native 112px (56px masthead + one chip
//   row). A two-row sticky bar (56…144) therefore leaves 32px without a backdrop, so grid cards
//   scroll through behind the second row. `stack` sticky writes the wrapper's viewport bottom
//   into `--yt-tweaks-glass-h`, which the glass rule consumes. `scroll` unfixes the wrapper and
//   shrinks the backdrop to the masthead. The value is a custom property (not an inline height)
//   so the float-guide `:has()` rule can keep winning by specificity.
//
// * `scroll` (`chipSettings.homeScroll`): the visible wrapper returns to flow (`flow-unfixed`
//   stack variant or a wrapper `position:static` rule for collapse); the bar scrolls away.
//
// * `hide`: `display:none` on the bar (the fixed wrapper is its descendant) + an explicit
//   `#header` collapse (the box that reserves the bar height) + pinning the masthead backdrop
//   (`ytd-masthead #frosted-glass`, fixed and natively sized masthead+chip bar → measured 112px)
//   to the masthead height. The glass pin is an inline `!important` because YouTube's own
//   `frosted-glass-mode` rule can out-specify a stylesheet selector; without it the glass keeps
//   painting over the first grid row.
//
// ~ DECISION-LOG (history — pin/reorder abandoned, see plan):
//   * Pin/move icons + DOM reordering were implemented in an earlier round, then
//     abandoned — too fragile (CustomEvent bridge, session-bound tokens, clone non-functional).
//   * Own filter chips / cross-session replay: not feasible (probe-verified).
//   * Current model: CSS color + layout override, plus one measured height pass for home `stack`.

/**
 * Marker attribute mirroring the measured home chip-bar height in px.
 *
 * * Debug/restore anchor only — the value itself travels in {@link CHIP_BAR_HEIGHT_PROP}
 *   (ADR 0001 deviation for measured lengths, same as `title-inset`).
 */
export const CHIP_BAR_HEIGHT_MARKER = "data-yt-tweaks-chip-bar-h";

/**
 * Marker attribute mirroring the pinned masthead-backdrop height in px.
 *
 * * Debug/restore anchor only — the value travels either in the glass element's inline
 *   `height` (`hide`; `!important` is required because YouTube's own `frosted-glass-mode` rule
 *   can out-specify any stylesheet selector) or in {@link GLASS_HEIGHT_PROP} (`stack` sticky and
 *   `scroll`; a custom property keeps the float-guide `:has()` rule able to win by specificity).
 */
export const GLASS_HEIGHT_MARKER = "data-yt-tweaks-glass-h";

/** Backdrop selector pair: attribute mirror plus plain-id fallback (same shape as the hide rule). */
const GLASS_SELECTOR = "ytd-app ytd-masthead[frosted-glass-mode] #frosted-glass, ytd-app #frosted-glass";

/**
 * Builds the masthead-backdrop height rule consumed by {@link GLASS_HEIGHT_PROP}.
 *
 * @param fallback - CSS length used until the run pass writes the measured value.
 * @returns One CSS rule string.
 */
function glassHeightCss(fallback: string): string {
    const h = `var(${GLASS_HEIGHT_PROP}, ${fallback})`;
    return `${GLASS_SELECTOR} { height:${h} !important; min-height:0 !important; max-height:${h} !important; }`;
}

/**
 * Builds the chip-bar CSS: active + inactive chip background-color overrides, optional chip
 * size, and the layout modes `collapse` (native) / `stack` (wrapping list) / `hide`.
 *
 * @param slice - The feed-chips settings slice.
 * @returns CSS rule strings (empty when disabled).
 */
function chipsCss(slice: unknown, ctx: PageCtx): string[] {
    const c = resolveChipSlice(slice as FeedChipsSettings, ctx.settings).slice;
    if (!c.enabled) return [];
    // * Active (selected) chip: target the inner .ytChipShapeChip (verified via live-DOM dump
    //   2026-08-26 — the visible background is on the inner div, not the outer button).
    //   The shared builder also emits the size rule and keeps the active→inactive→size order.
    const rules = chipColorCss({
        active: resolveChipColor(c.activeColor, c.activeColorHex, "active"),
        activeText: chipPresetTextColor(c.activeColor, "active"),
        inactive: resolveChipColor(c.inactiveColor, c.inactiveColorHex, "inactive"),
        inactiveText: chipPresetTextColor(c.inactiveColor, "inactive"),
        size: c.chipSize,
        sizePx: c.chipSizeCustom,
    });
    // * Layout: `hide` removes the bar and collapses the header that reserved its space.
    //   `collapse` (default) = YT-native carousel. `stack` uses the "fixed-overlay" variant
    //   (sticky: wrapper stays `position:fixed`, bar height comes from the measured
    //   `--yt-tweaks-chip-bar-h`) or "flow-unfixed" (scroll: the wrapper returns to flow and the
    //   whole bar scrolls away). Both stack variants and the scroll modes extend/pin the
    //   masthead backdrop so content never shows through behind the bar.
    const scroll = ctx.settings.chipSettings.homeScroll;
    if (c.layout === "hide") {
        rules.push("ytd-feed-filter-chip-bar-renderer { display:none !important; }");
        // * `div#header` is the box that reserves the bar height (native h = bar.h). Collapse it
        //   explicitly so freeing the space never depends on YouTube's implicit `height:auto`.
        rules.push(
            "ytd-rich-grid-renderer #header:has(> ytd-feed-filter-chip-bar-renderer)" +
                " { height:auto !important; min-height:0 !important;" +
                " margin:0 !important; padding:0 !important; }",
        );
        // * The masthead backdrop (`#frosted-glass`, position:fixed) is sized for masthead + chip
        //   bar (measured 2026-11-23: 112px with a 56px masthead) and paints OVER the first grid
        //   row once the bar is gone. YouTube's own rule hangs on the masthead's
        //   `frosted-glass-mode` attribute, so the selector mirrors that attribute for equal-or-
        //   higher specificity and pins min/max too. The run pass additionally sets an inline
        //   `!important` height (authoritative — no stylesheet can beat it).
        const glassH = "var(--ytd-masthead-height-accounting-for-hidden, 56px)";
        rules.push(
            `${GLASS_SELECTOR} { height:${glassH} !important; min-height:0 !important;` +
                ` max-height:${glassH} !important; }`,
        );
    } else if (c.layout === "stack") {
        rules.push(
            ...stackLayoutCss({
                bar: "ytd-feed-filter-chip-bar-renderer",
                row: "#chips-content",
                align: c.align,
                variant: scroll === "scroll" ? "flow-unfixed" : "fixed-overlay",
            }),
        );
        // * Sticky stack: the measured wrapper bottom (= masthead + every wrapped row) masks the
        //   content behind the whole bar; fallback = masthead + one native chip row (112px).
        //   Scroll stack: only the masthead keeps a backdrop once the bar leaves the viewport.
        rules.push(
            scroll === "scroll"
                ? glassHeightCss("var(--ytd-masthead-height, 56px)")
                : glassHeightCss(`calc(var(--ytd-masthead-height, 56px) + ${CHIP_BAR_NATIVE_HEIGHT_PX}px)`),
        );
    } else if (scroll === "scroll") {
        // * Collapse + scroll: the native carousel stays, but its fixed wrapper returns to flow so
        //   the bar scrolls away. The backdrop shrinks to the masthead for the same reason.
        rules.push(
            "ytd-feed-filter-chip-bar-renderer #chips-wrapper" +
                " { position:static !important; height:auto !important; min-height:0 !important; }",
        );
        rules.push(glassHeightCss("var(--ytd-masthead-height, 56px)"));
    }
    return rules;
}

/**
 * Reserves the real height of the fixed home chip bar and returns its viewport bottom.
 *
 * * The wrapper is `position:fixed` (sticky) and contributes no flow height; the bar's native
 *   height is the only grid reservation. Writing the measured height into
 *   {@link CHIP_BAR_HEIGHT_PROP} lets the "fixed-overlay" stack CSS reserve the real height, so
 *   the grid starts below the wrapped rows instead of sliding under them.
 * * The returned bottom feeds the masthead-backdrop pin so the glass covers every wrapped row.
 *
 * @param bar - A home chip-bar element.
 * @returns The wrapper's viewport bottom in px, or 0 when the bar is not rendered.
 */
function syncChipBarHeight(bar: HTMLElement): number {
    // * Attribute form (not `#chips-wrapper`): an id lookup inside an element may resolve via the
    //   document id map when two bars coexist during SPA transitions, which breaks the scope root;
    //   `[id="…"]` always searches only the bar's subtree.
    const wrapper = bar.querySelector<HTMLElement>('[id="chips-wrapper"]');
    if (!wrapper) return 0;
    const rect = wrapper.getBoundingClientRect();
    const height = Math.ceil(rect.height);
    // * 0 = not rendered / hidden — keep the native fallback instead of reserving nothing.
    if (height <= 0) return 0;
    const px = `${height}px`;
    const marker = String(height);
    if (
        bar.style.getPropertyValue(CHIP_BAR_HEIGHT_PROP) !== px ||
        bar.getAttribute(CHIP_BAR_HEIGHT_MARKER) !== marker
    ) {
        bar.style.setProperty(CHIP_BAR_HEIGHT_PROP, px);
        bar.setAttribute(CHIP_BAR_HEIGHT_MARKER, marker);
    }
    return Math.ceil(rect.bottom);
}

/**
 * Writes the measured home masthead height (px).
 *
 * * 0 = masthead not rendered yet; callers keep the native fallback instead of pinning 0.
 *
 * @returns The visible masthead height in px.
 */
function measureMastheadHeight(): number {
    const glass = document.querySelector<HTMLElement>("#frosted-glass");
    const masthead = glass?.closest<HTMLElement>("ytd-masthead") ?? document.querySelector<HTMLElement>("ytd-masthead");
    return Math.ceil(masthead?.getBoundingClientRect().height ?? 0);
}

/**
 * Pins the masthead backdrop (`#frosted-glass`) to the visible masthead height for `hide`.
 *
 * ! YouTube sizes the glass for masthead + chip bar (measured 2026-11-23: 112 px with a 56 px
 *   masthead) via its own attribute-scoped rule (`frosted-glass-mode="with-chipbar"`), which can
 *   out-specify a plain stylesheet rule. It is `position:fixed` and paints OVER the first grid
 *   row once the bar is gone, so the height is forced as an INLINE `!important` — no selector
 *   specificity can beat that. The marker mirrors the value (ADR 0001 measured-length pattern).
 */
function pinFrostedGlass(): void {
    const glass = document.querySelector<HTMLElement>("#frosted-glass");
    if (!glass) return;
    const measured = measureMastheadHeight();
    const height = measured > 0 ? measured : CHIP_BAR_NATIVE_HEIGHT_PX;
    const px = `${height}px`;
    const marker = String(height);
    const pinned =
        glass.style.getPropertyValue("height") === px &&
        glass.style.getPropertyPriority("height") === "important" &&
        glass.getAttribute(GLASS_HEIGHT_MARKER) === marker &&
        glass.style.getPropertyValue(GLASS_HEIGHT_PROP) === "";
    if (pinned) return;
    glass.style.setProperty("height", px, "important");
    glass.style.removeProperty(GLASS_HEIGHT_PROP);
    glass.setAttribute(GLASS_HEIGHT_MARKER, marker);
}

/**
 * Writes the masthead-backdrop height as an inline custom property (stylesheet rule consumes it).
 *
 * * Used by `stack` sticky (wrapper bottom = masthead + wrapped rows) and `scroll` (masthead only).
 * * No inline `height` is written here on purpose: the float-guide rule
 *   `ytd-app:has(tp-yt-app-drawer#guide[opened]) #frosted-glass` must stay able to win by
 *   specificity while the drawer is open.
 *
 * @param px - The measured backdrop height in px.
 */
function setGlassHeightProp(px: number): void {
    const glass = document.querySelector<HTMLElement>("#frosted-glass");
    if (!glass) return;
    const value = `${px}px`;
    const marker = String(px);
    const pinned =
        glass.style.getPropertyValue(GLASS_HEIGHT_PROP) === value &&
        glass.getAttribute(GLASS_HEIGHT_MARKER) === marker &&
        glass.style.getPropertyValue("height") === "" &&
        glass.style.getPropertyPriority("height") === "";
    if (pinned) return;
    glass.style.setProperty(GLASS_HEIGHT_PROP, value);
    glass.style.removeProperty("height");
    glass.setAttribute(GLASS_HEIGHT_MARKER, marker);
}

/** Clears both glass artifacts (inline height pin and custom-property pin; marker-based, null-safe). */
function restoreFrostedGlass(): void {
    for (const glass of document.querySelectorAll<HTMLElement>(`[${GLASS_HEIGHT_MARKER}]`)) {
        glass.style.removeProperty("height");
        glass.style.removeProperty(GLASS_HEIGHT_PROP);
        glass.removeAttribute(GLASS_HEIGHT_MARKER);
    }
}

/** Clears the measured chip-bar height property + marker (marker-based, null-safe). */
function restoreChipBarHeight(): void {
    for (const bar of document.querySelectorAll<HTMLElement>(`[${CHIP_BAR_HEIGHT_MARKER}]`)) {
        bar.style.removeProperty(CHIP_BAR_HEIGHT_PROP);
        bar.removeAttribute(CHIP_BAR_HEIGHT_MARKER);
    }
}

/**
 * Runs the home chip layout pass for the layout + scroll combinations.
 *
 * * `stack` + `sticky`: mirrors the fixed wrapper height into {@link CHIP_BAR_HEIGHT_PROP} (grid
 *   reservation) and pins the masthead backdrop to the wrapper bottom (covers every wrapped row).
 * * `scroll` (collapse or stack): clears the measured property and pins the backdrop to the
 *   masthead only (the bar scrolls away; a taller glass would veil content).
 * * `hide`: clears the measured property and pins the backdrop to the masthead height.
 * * `collapse` + `sticky`: YouTube-native, all artifacts cleared.
 * * Runs on every observer pass (cheap: ≤2 rect reads, writes only on change). Resize already
 *   triggers a pass via `observer.ts` (`onViewportResize`), so no separate listener is needed.
 * * Idempotent and self-healing: an inactive layout / disabled feature clears all artifacts.
 *
 * @param ctx - The page context (settings slice decides the active layout and scroll behaviour).
 */
export function runHomeChips(ctx: PageCtx): void {
    const c = resolveChipSlice(ctx.settings.feedChips, ctx.settings).slice;
    const scroll = ctx.settings.chipSettings.homeScroll;
    if (!c.enabled) {
        restoreHomeChips();
        return;
    }
    if (c.layout === "hide") {
        restoreChipBarHeight();
        pinFrostedGlass();
        return;
    }
    if (c.layout === "collapse" && scroll === "sticky") {
        // * Native carousel + native sticky bar: 112 px backdrop (masthead + one chip row) is exact.
        restoreHomeChips();
        return;
    }
    if (scroll === "scroll") {
        // * Bar scrolls with the page: no measured bar height, backdrop only behind the masthead.
        restoreChipBarHeight();
        const mastheadH = measureMastheadHeight();
        if (mastheadH > 0) setGlassHeightProp(mastheadH);
        else restoreFrostedGlass();
        return;
    }
    // * Sticky stack: reserve the wrapped rows and mask them with the backdrop. The wrapper's
    //   viewport bottom already includes the masthead offset (56 px native `top`).
    let glassBottom = 0;
    for (const bar of document.querySelectorAll<HTMLElement>("ytd-feed-filter-chip-bar-renderer")) {
        glassBottom = Math.max(glassBottom, syncChipBarHeight(bar));
    }
    if (glassBottom > 0) setGlassHeightProp(glassBottom);
    else restoreFrostedGlass();
}

/**
 * Removes every home chip-layout artifact (measured bar height + glass pin).
 *
 * * Marker-based (ADR 0001): attribute queries, null-safe when elements were removed by an SPA
 *   navigation. Called by the feature's `restore` and by {@link runHomeChips} itself whenever the
 *   layout is no longer active / the feature is disabled.
 */
export function restoreHomeChips(): void {
    restoreChipBarHeight();
    restoreFrostedGlass();
}

/**
 * Feed-chips feature: homepage filter-chip active + inactive color override, chip size, and
 * layout modes `collapse` (native) / `stack` (wrapping list) / `hide`.
 *
 * * DOM-Fixture: `home-chips` scene captured 2026-11-23 (gitignored; the fixture test skips
 *   without it). CSS selectors verified via live probe + live-DOM dump (2026-08-23/26).
 * * `stack` mirrors the fixed wrapper height into `--yt-tweaks-chip-bar-h` and extends the
 *   masthead backdrop to the wrapper bottom; `scroll` unfixes the wrapper and shrinks the
 *   backdrop to the masthead; `hide` pins `#frosted-glass` to the masthead height (inline
 *   `!important` — YouTube's own `frosted-glass-mode` rule can out-specify a stylesheet).
 *   ADR 0001 measured-length pattern.
 * ~ DECISION-LOG: CSS color override (pin/reorder/own chips abandoned — see module header).
 *   Custom-hex validated via feature validator (regex) so invalid values never reach the
 *   generated CSS. All presets emit a contrast-safe text color (active: #fff, white preset:
 *   dark, inactive red: #fff on the dark-red surface); `default`/`custom` inactive keep YT's
 *   native text color.
 */
export const feedChipsFeature: Feature = {
    id: "feed-chips",
    settingsPath: "feedChips",
    pages: {
        home: { css: chipsCss, run: runHomeChips, restore: restoreHomeChips },
    },
    liveApplyKeys: [
        "feedChips.enabled",
        "feedChips.activeColor",
        "feedChips.activeColorHex",
        "feedChips.inactiveColor",
        "feedChips.inactiveColorHex",
        "feedChips.layout",
        "feedChips.chipSize",
        "feedChips.chipSizeCustom",
        "feedChips.align",
        "chipSettings.mode",
        "chipSettings.uniform",
        "chipSettings.homeScroll",
    ],
    validate: validateFeedChips,
};

/**
 * Validates the feed-chips slice: custom-hex fields must match the hex regex when their mode
 * is "custom" (also when the shared uniform slice is in effect).
 *
 * @param slice    - The feed-chips settings slice.
 * @param settings - The full settings (scope-mode resolution).
 * @returns Validation errors (empty when all valid).
 */
function validateFeedChips(slice: unknown, settings?: Settings): ValidationError[] {
    const resolved = resolveChipSlice(slice as FeedChipsSettings, settings);
    return validateChipSlice(resolved.slice, resolved.prefix || "feedChips");
}
