import type { Feature, ValidationError } from "../feature.types";
import type { PageCtx, PageType } from "../page";
import {
    DEFAULT_SETTINGS,
    SCROLL_TOAST_EDGE_OFFSET_MAX,
    SCROLL_TOAST_EDGE_OFFSET_MIN,
    SCROLL_TOAST_HOVER_FRACTIONS,
    SCROLL_TOAST_HOVER_ZONE_WIDTH_PX,
    SCROLL_TOAST_POSITIONS,
    SCROLL_TOAST_SHADOWS,
    SCROLL_TOAST_SHADOW_ALPHA,
    SCROLL_TOAST_SHADOW_GEOMETRY,
    SCROLL_TOAST_SHADOW_SIZES,
    SCROLL_TOAST_SURFACES,
    SCROLL_TOAST_SIZE_CUSTOM_DEFAULT,
    SCROLL_TOAST_SIZE_CUSTOM_MAX,
    SCROLL_TOAST_SIZE_CUSTOM_MIN,
    SCROLL_TOAST_SIZE_MAP,
    SCROLL_TOAST_SIZE_UNITS,
    SCROLL_TOAST_SIZES,
    SCROLL_TOAST_TIMEOUT_MS,
    SCROLL_TOAST_TOLERANCE_CUSTOM_DEFAULT,
    SCROLL_TOAST_TOLERANCE_CUSTOM_MAX,
    SCROLL_TOAST_TOLERANCE_CUSTOM_MIN,
    SCROLL_TOAST_TOLERANCE_PX,
    SCROLL_TOAST_TOLERANCES,
    type ChipColorMode,
    type ScrollToastBehaviour,
    type ScrollToastPosition,
    type ScrollToastRange,
    type ScrollToastSettings,
    type ScrollToastShadow,
    type ScrollToastShadowSize,
    type ScrollToastStyle,
    type ScrollToastSurface,
    type ScrollToastTimeout,
    type ScrollToastTolerance,
} from "../settings";
import { chipPresetTextColor, isValidChipHex, resolveChipColor } from "./chip-colors";
import log, { SCOPES } from "../log";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: scroll-toast feature — floating jump chips at the configured viewport edge
// ─────────────────────────────────────────────────────────────────────────────
// * Two fixed buttons inside the visible viewport: the top chip jumps to the page top (the
//   player stays visible on /watch), the bottom chip jumps to the document end. Position, chip
//   size, edge offset and the opt-in click tolerance are settings.
// * Behaviour decides when a chip is revealed:
//     always   → permanently while its target is reachable
//     hover    → pointer inside the zone anchored at `position`
//     scroll   → the direction chip after a scroll, for the configured timeout
//     combined → hover OR scroll
// * Hover zones are evaluated from pointer coordinates — never an invisible hit-area
//   element that would swallow YouTube clicks. The band follows the chip position and is
//   widened to the measured chip so a chip never falls outside its own zone.
//   Pointermove is bound in the CAPTURE phase so the player cannot swallow the reveal while
//   the pointer is over the video.
// * Click tolerance (opt-in, `off` by default) is the deliberate exception: a configurable
//   ring around a VISIBLE chip enlarges its clickable box, so a near-miss clicks the jump
//   instead of the video thumbnail underneath. The ring is a paint-free pseudo-element on the
//   button (inherits `pointer-events`, so hidden chips keep zero hit area); the chip surface
//   brightens on approach and pulses on a ring press.
// * The chip is borderless. `surface` owns the fill (default `minimal` = the shipped opaque
//   elevated `#272727` / color palette; `off` removes it and suppresses the color override);
//   `normal`/`strong` add a `currentColor` inset contour. The outer elevation is
//   `shadow` intensity × `shadowSize` extent (two 0-offset gradient layers); `minimal` in
//   both reproduces the shipped 16 px wide-spread shadow.
// * The overlay is a marker-attributed body child (ADR 0001 spirit): CSS lives in the
//   aggregated stylesheet; `run` only toggles attributes and one CSS custom property.

const BEHAVIOURS: readonly ScrollToastBehaviour[] = ["always", "hover", "scroll", "combined"];
const RANGES: readonly ScrollToastRange[] = ["small", "normal", "wide", "large"];
const TIMEOUTS: readonly ScrollToastTimeout[] = ["never", "fast", "normal", "slow"];
const STYLES: readonly ScrollToastStyle[] = ["icon", "text", "icon+text"];
const COLORS: readonly ChipColorMode[] = [
    "default",
    "red",
    "blue",
    "green",
    "purple",
    "orange",
    "white",
    "gray",
    "dark",
    "custom",
];

/** Baseline hover-zone height; the real floor is `edgeOffset + measured chip height`. */
const HOVER_ZONE_MIN_PX = 56;

/** Marks the overlay container (restore + debugging). */
const OVERLAY_ATTR = "data-yt-tweaks-scroll-toast";

/** Fallback clear delay for the programmatic-scroll guard when `scrollend` is unavailable. */
const PROGRAMMATIC_SETTLE_MS = 600;

/** Top chevron (Feather `chevron-up`). */
const CHEVRON_UP = "M6 15l6-6 6 6";
/** Bottom chevron (Feather `chevron-down`). */
const CHEVRON_DOWN = "M6 9l6 6 6-6";

/** Content-page chip labels (the overlay is not part of the GUI i18n module). */
export interface ScrollToastLabels {
    top: string;
    bottom: string;
    ariaTop: string;
    ariaBottom: string;
}

const LABELS: Record<"de" | "en", ScrollToastLabels> = {
    de: { top: "Oben", bottom: "Unten", ariaTop: "Nach oben springen", ariaBottom: "Nach unten springen" },
    en: { top: "Top", bottom: "Bottom", ariaTop: "Jump to top", ariaBottom: "Jump to bottom" },
};

/** Inputs of the pure chip-visibility decision. */
export interface ChipVisibilityInput {
    settings: ScrollToastSettings;
    topActionable: boolean;
    bottomActionable: boolean;
    hoverChip: "top" | "bottom" | null;
    scrollChip: "top" | "bottom" | null;
    scrollActive: boolean;
    panelOpen: boolean;
}

/** Picks a boolean or falls back to the shipped default. */
function pickBoolean(value: unknown, fallback: boolean): boolean {
    return typeof value === "boolean" ? value : fallback;
}

/** Picks a whitelisted enum value or falls back to the shipped default. */
function pickEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
    return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

/** Clamps a numeric leaf into [min, max]; non-finite values fall back to the default. */
function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
    if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
    return Number(Math.min(max, Math.max(min, value)).toFixed(2));
}

/**
 * Normalizes a persisted settings slice to a complete, valid ScrollToastSettings.
 *
 * * Unknown enum values and non-boolean leaves fall back to the shipped defaults. The
 *   schema-driven merge already fills missing keys; this guard covers hand-edited JSON
 *   and imports.
 *
 * @param slice - The `settings.scrollToast` value.
 * @returns A fully populated settings slice.
 */
export function normalizeScrollToast(slice: unknown): ScrollToastSettings {
    const s = slice && typeof slice === "object" ? (slice as Partial<ScrollToastSettings>) : {};
    const d = DEFAULT_SETTINGS.scrollToast;
    // * Legacy persisted `chip` keeps its rendered anatomy (chip showed icon + label).
    const rawStyle: unknown = s.style;
    const style = rawStyle === "chip" ? "icon+text" : pickEnum(rawStyle, STYLES, d.style);
    return {
        enabled: pickBoolean(s.enabled, d.enabled),
        top: pickBoolean(s.top, d.top),
        bottom: pickBoolean(s.bottom, d.bottom),
        behaviour: pickEnum(s.behaviour, BEHAVIOURS, d.behaviour),
        hoverRange: pickEnum(s.hoverRange, RANGES, d.hoverRange),
        timeout: pickEnum(s.timeout, TIMEOUTS, d.timeout),
        style,
        surface: pickEnum(s.surface, SCROLL_TOAST_SURFACES, d.surface),
        shadow: pickEnum(s.shadow, SCROLL_TOAST_SHADOWS, d.shadow),
        shadowSize: pickEnum(s.shadowSize, SCROLL_TOAST_SHADOW_SIZES, d.shadowSize),
        color: pickEnum(s.color, COLORS, d.color),
        colorHex: typeof s.colorHex === "string" ? s.colorHex : d.colorHex,
        position: pickEnum(s.position, SCROLL_TOAST_POSITIONS, d.position),
        size: pickEnum(s.size, SCROLL_TOAST_SIZES, d.size),
        sizeCustom: clampNumber(
            s.sizeCustom,
            SCROLL_TOAST_SIZE_CUSTOM_MIN,
            SCROLL_TOAST_SIZE_CUSTOM_MAX,
            SCROLL_TOAST_SIZE_CUSTOM_DEFAULT,
        ),
        sizeCustomUnit: pickEnum(s.sizeCustomUnit, SCROLL_TOAST_SIZE_UNITS, "px"),
        edgeOffset: Math.round(
            clampNumber(s.edgeOffset, SCROLL_TOAST_EDGE_OFFSET_MIN, SCROLL_TOAST_EDGE_OFFSET_MAX, d.edgeOffset),
        ),
        tolerance: pickEnum(s.tolerance, SCROLL_TOAST_TOLERANCES, d.tolerance),
        toleranceCustom: clampNumber(
            s.toleranceCustom,
            SCROLL_TOAST_TOLERANCE_CUSTOM_MIN,
            SCROLL_TOAST_TOLERANCE_CUSTOM_MAX,
            SCROLL_TOAST_TOLERANCE_CUSTOM_DEFAULT,
        ),
    };
}

/**
 * Applies the touch/no-hover fallback.
 *
 * * A device without hover would never reveal a `hover` chip; `always` keeps the feature
 *   usable. `combined` degrades to `scroll`, which is the only trigger left.
 *
 * @param settings - The normalized settings.
 * @param noHover  - True when `matchMedia("(hover: none)")` matches.
 * @returns The effective settings (same object when no fallback applies).
 */
export function applyTouchFallback(settings: ScrollToastSettings, noHover: boolean): ScrollToastSettings {
    if (!noHover) return settings;
    if (settings.behaviour === "hover") return { ...settings, behaviour: "always" };
    if (settings.behaviour === "combined") return { ...settings, behaviour: "scroll" };
    return settings;
}

/**
 * Resolves the auto-hide delay for a timeout preset.
 *
 * @param timeout - The timeout preset (invalid runtime values use `normal`).
 * @returns Delay in milliseconds; `0` means "never".
 */
export function resolveTimeoutMs(timeout: ScrollToastTimeout): number {
    return SCROLL_TOAST_TIMEOUT_MS[timeout] ?? SCROLL_TOAST_TIMEOUT_MS.normal;
}

/**
 * Resolves the hover-zone height in CSS px.
 *
 * @param range          - The range preset (invalid runtime values use `normal`).
 * @param viewportHeight - Current viewport height in px.
 * @param minPx          - Derived floor (`edgeOffset + measured chip height`); never below
 *                         {@link HOVER_ZONE_MIN_PX} so a chip always sits inside its zone.
 * @returns Zone height.
 */
export function resolveHoverRangePx(
    range: ScrollToastRange,
    viewportHeight: number,
    minPx: number = HOVER_ZONE_MIN_PX,
): number {
    const fraction = SCROLL_TOAST_HOVER_FRACTIONS[range] ?? SCROLL_TOAST_HOVER_FRACTIONS.normal;
    const height = Number.isFinite(viewportHeight) ? Math.max(0, viewportHeight) : 0;
    const floor = Number.isFinite(minPx) ? Math.max(HOVER_ZONE_MIN_PX, Math.round(minPx)) : HOVER_ZONE_MIN_PX;
    return Math.max(floor, Math.round(height * fraction));
}

/**
 * Resolves the click-tolerance ring size in CSS px.
 *
 * * The ring enlarges the clickable box of a *visible* chip, so a near-miss click jumps
 *   instead of reaching the YouTube node underneath. `off` resolves to `0` (exact chip box),
 *   `custom` reads the clamped `toleranceCustom` leaf.
 *
 * @param tolerance - The tolerance preset (invalid runtime values fall back to `off`).
 * @param custom    - The custom tolerance in px (only used when `tolerance === "custom"`).
 * @returns Ring size in px; `0` disables the ring and its visual.
 */
export function resolveTolerancePx(tolerance: ScrollToastTolerance, custom: number): number {
    if (tolerance === "custom") {
        return Number.isFinite(custom)
            ? Math.min(
                  SCROLL_TOAST_TOLERANCE_CUSTOM_MAX,
                  Math.max(SCROLL_TOAST_TOLERANCE_CUSTOM_MIN, Math.round(custom)),
              )
            : SCROLL_TOAST_TOLERANCE_CUSTOM_DEFAULT;
    }
    return SCROLL_TOAST_TOLERANCE_PX[tolerance] ?? 0;
}

/**
 * Builds the outer elevation-shadow layers for an intensity/extent pair.
 *
 * * `off` emits no layers. Unknown runtime values fall back to the shipped `minimal`
 *   alpha/geometry, so a hand-edited settings object can never produce a broken shadow.
 *
 * @param shadow - Shadow intensity preset.
 * @param size   - Shadow extent preset.
 * @returns CSS `box-shadow` layer strings (empty when the shadow is off).
 */
export function resolveShadowLayers(shadow: ScrollToastShadow, size: ScrollToastShadowSize): string[] {
    if (shadow === "off") return [];
    const [tightAlpha, ambientAlpha] = SCROLL_TOAST_SHADOW_ALPHA[shadow] ?? SCROLL_TOAST_SHADOW_ALPHA.minimal;
    const [tight, ambient] = SCROLL_TOAST_SHADOW_GEOMETRY[size] ?? SCROLL_TOAST_SHADOW_GEOMETRY.minimal;
    return [
        `0 0 ${tight.blur}px ${tight.spread}px rgba(0, 0, 0, ${tightAlpha})`,
        `0 0 ${ambient.blur}px ${ambient.spread}px rgba(0, 0, 0, ${ambientAlpha})`,
    ];
}

/**
 * Builds the inset contour layers of the surface treatment.
 *
 * * `minimal` (and `off`) emit no contour; `normal` / `strong` add a `currentColor` hairline
 *   that follows the contrast-safe text color, so the contour stays visible on light presets.
 *
 * @param surface - Surface preset.
 * @returns CSS `box-shadow` inset layer strings.
 */
export function resolveSurfaceInset(surface: ScrollToastSurface): string[] {
    if (surface === "normal") {
        return ["inset 0 0 0 1px color-mix(in srgb, currentColor 22%, transparent)"];
    }
    if (surface === "strong") {
        return [
            "inset 0 0 0 1px color-mix(in srgb, currentColor 38%, transparent)",
            "inset 0 1px 0 color-mix(in srgb, currentColor 16%, transparent)",
        ];
    }
    return [];
}

/**
 * Reports which anchored hover zone contains a pointer.
 *
 * * Both zones share one X band anchored at `position` (left / center / right) with the
 *   configured `zoneWidthPx`. On very short viewports the bands can overlap; the pointer
 *   then belongs to the nearer band center.
 *
 * @param x              - Pointer X in viewport coordinates.
 * @param y              - Pointer Y in viewport coordinates.
 * @param viewportWidth  - Current viewport width in px.
 * @param viewportHeight - Current viewport height in px.
 * @param topOffset      - Y coordinate where the top band starts (below the masthead).
 * @param rangePx        - Band height in px.
 * @param position       - Horizontal anchor of the band.
 * @param zoneWidthPx    - Band width in px (measured chip width + 2 × edge offset).
 * @returns `"top"`, `"bottom"`, or `null` when the pointer is outside both zones.
 */
export function isInsideHoverZone(
    x: number,
    y: number,
    viewportWidth: number,
    viewportHeight: number,
    topOffset: number,
    rangePx: number,
    position: ScrollToastPosition = "right",
    zoneWidthPx: number = SCROLL_TOAST_HOVER_ZONE_WIDTH_PX,
): "top" | "bottom" | null {
    const width = Number.isFinite(zoneWidthPx) ? Math.max(0, zoneWidthPx) : SCROLL_TOAST_HOVER_ZONE_WIDTH_PX;
    const inBand =
        position === "left"
            ? x <= width
            : position === "center"
              ? Math.abs(x - viewportWidth / 2) <= width / 2
              : x >= viewportWidth - width;
    if (!inBand) return null;
    if (rangePx <= 0 || viewportHeight <= 0) return null;
    const topStart = topOffset;
    const topEnd = topOffset + rangePx;
    const bottomStart = viewportHeight - rangePx;
    const inTop = y >= topStart && y <= topEnd;
    const inBottom = y >= bottomStart && y <= viewportHeight;
    if (inTop && inBottom) {
        const topCenter = (topStart + topEnd) / 2;
        const bottomCenter = (bottomStart + viewportHeight) / 2;
        return Math.abs(y - topCenter) <= Math.abs(y - bottomCenter) ? "top" : "bottom";
    }
    if (inTop) return "top";
    if (inBottom) return "bottom";
    return null;
}

/**
 * Resolves the top-jump target.
 *
 * * The top chip always returns to the page top so the player stays visible on /watch.
 *
 * @param maxScroll - Maximum scroll offset.
 * @returns Clamped target scroll offset.
 */
export function resolveTopTarget(maxScroll: number): number {
    return Math.max(0, Math.min(maxScroll, 0));
}

/**
 * Resolves the bottom-jump target.
 *
 * * Symmetric to {@link resolveTopTarget}: the bottom chip targets the document end
 *   (`maxScroll`), so a single press reaches the end from anywhere on the page.
 *
 * @param maxScroll - Maximum scroll offset.
 * @returns Clamped target scroll offset.
 */
export function resolveBottomTarget(maxScroll: number): number {
    return Math.max(0, Number.isFinite(maxScroll) ? Math.round(maxScroll) : 0);
}

/**
 * Reports whether the top chip would move the page upward.
 *
 * * The top chip is actionable whenever the page is scrolled down at all — independent of
 *   the page type or a content-section anchor, so it stays visible over the player.
 *
 * @param scrollY - Current scroll offset.
 * @returns True when the top chip is actionable.
 */
export function isTopActionable(scrollY: number): boolean {
    return scrollY > 2;
}

/**
 * Reports whether the bottom chip would move the page downward.
 *
 * @param scrollY   - Current scroll offset.
 * @param maxScroll - Maximum scroll offset.
 * @returns True when the bottom chip is actionable.
 */
export function isBottomActionable(scrollY: number, maxScroll: number): boolean {
    return scrollY < maxScroll - 2;
}

/**
 * Decides which chips are visible for the current triggers.
 *
 * @param input - Settings plus trigger/actionability state.
 * @returns Visibility flags for the top and bottom chip.
 */
export function resolveVisibleChips(input: ChipVisibilityInput): { top: boolean; bottom: boolean } {
    const { settings: s, topActionable, bottomActionable, hoverChip, scrollChip, scrollActive, panelOpen } = input;
    if (!s.enabled || panelOpen) return { top: false, bottom: false };
    const always = s.behaviour === "always";
    const hover = s.behaviour === "hover" || s.behaviour === "combined";
    const scroll = s.behaviour === "scroll" || s.behaviour === "combined";
    const top =
        s.top &&
        topActionable &&
        (always || (hover && hoverChip === "top") || (scroll && scrollActive && scrollChip === "top"));
    const bottom =
        s.bottom &&
        bottomActionable &&
        (always || (hover && hoverChip === "bottom") || (scroll && scrollActive && scrollChip === "bottom"));
    return { top, bottom };
}

/**
 * Resolves the content-chip labels for a locale.
 *
 * @param locale - GUI or content locale code.
 * @returns Localized chip and aria labels (English for every non-German locale).
 */
export function resolveChipLabels(locale: string): ScrollToastLabels {
    return locale.toLowerCase().startsWith("de") ? LABELS.de : LABELS.en;
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: DOM controller
// ─────────────────────────────────────────────────────────────────────────────

let container: HTMLDivElement | null = null;
let topButton: HTMLButtonElement | null = null;
let bottomButton: HTMLButtonElement | null = null;
let listenersBound = false;
let lastPage: PageType | null = null;
let activeSettings: ScrollToastSettings | null = null;
let labels: ScrollToastLabels | null = null;
let lastScrollY = 0;
let hoverChip: "top" | "bottom" | null = null;
let scrollChip: "top" | "bottom" | null = null;
/** Measured chip box in px; keeps the hover band around a large/custom chip. */
let chipWidthPx = 0;
let chipHeightPx = 0;
let scrollUntil = 0;
let timeoutTimer: ReturnType<typeof setTimeout> | null = null;
let programmatic = false;
let programmaticTimer: ReturnType<typeof setTimeout> | null = null;
let rafId: number | null = null;
/** Cached masthead height — invalidated by resize / SPA navigation only (see onResize). */
let mastheadHeightPx = 0;
let mastheadHeightValid = false;
/** Last applied variant state — a change forces one post-write measurement. */
let appliedStyle: ScrollToastStyle | null = null;
let appliedPosition: ScrollToastPosition | null = null;
let appliedSurface: ScrollToastSurface | null = null;
let appliedTop = false;
let appliedBottom = false;

/** Current scroll offset (window scrolling is the only supported container). */
function currentScrollY(): number {
    const root = document.scrollingElement as HTMLElement | null;
    return window.scrollY || root?.scrollTop || 0;
}

/** Maximum scroll offset (0 on pages that do not scroll). */
function maxScroll(): number {
    const root = document.scrollingElement as HTMLElement | null;
    if (!root) return 0;
    return Math.max(0, root.scrollHeight - window.innerHeight);
}

/** Reads the current `ytd-masthead` height, or 0 when the page has no masthead. */
function measureMastheadHeight(): number {
    const masthead = document.querySelector<HTMLElement>("ytd-masthead");
    if (!masthead) return 0;
    return Math.max(0, masthead.getBoundingClientRect().height);
}

/**
 * Cached masthead height.
 *
 * * `onPointerMove` runs on every pointer event — measuring the masthead there would force a
 *   style/layout flush per event. The cache is invalidated on resize and SPA navigation, the
 *   only events that change the masthead geometry.
 */
function getMastheadHeight(): number {
    if (!mastheadHeightValid) {
        mastheadHeightPx = measureMastheadHeight();
        mastheadHeightValid = true;
    }
    return mastheadHeightPx;
}

/** Invalidates the cached masthead height (next read measures again). */
function invalidateMastheadHeight(): void {
    mastheadHeightValid = false;
}

/** Measures both chips' rendered box (0 when a chip is disabled/hidden). */
function measureChips(): { width: number; height: number } {
    if (!topButton || !bottomButton) return { width: 0, height: 0 };
    return {
        width: Math.max(topButton.offsetWidth, bottomButton.offsetWidth),
        height: Math.max(topButton.offsetHeight, bottomButton.offsetHeight),
    };
}

/** True when the settings panel is mounted (chips stay behind the backdrop). */
function isPanelOpen(): boolean {
    return document.querySelector(".yt-tweaks-panel") !== null;
}

/** True when the environment asks for reduced motion. */
function prefersReducedMotion(): boolean {
    return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** True when the primary pointer cannot hover (touch/pen-only). */
function hasNoHover(): boolean {
    return typeof window.matchMedia === "function" && window.matchMedia("(hover: none)").matches;
}

/** Creates the SVG chevron for a button. */
function createChevron(direction: "top" | "bottom"): SVGSVGElement {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", direction === "top" ? CHEVRON_UP : CHEVRON_DOWN);
    svg.append(path);
    return svg;
}

/** Creates one chip button. */
function createButton(direction: "top" | "bottom"): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "yt-tweaks-scroll-toast-btn";
    button.dataset.dir = direction;
    button.dataset.visible = "false";
    button.append(createChevron(direction));
    const label = document.createElement("span");
    label.className = "yt-tweaks-scroll-toast-label";
    button.append(label);
    // * Tolerance feedback: a press inside the enlarged ring but outside the pill pulses the
    //   boundary so the near-miss reads as a hit. Reduced motion skips the pulse entirely.
    button.addEventListener("pointerdown", (event) => {
        const s = activeSettings;
        if (!s || prefersReducedMotion()) return;
        if (resolveTolerancePx(s.tolerance, s.toleranceCustom) <= 0) return;
        const rect = button.getBoundingClientRect();
        const outside =
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom;
        if (!outside) return;
        delete button.dataset.tolHit;
        void button.offsetWidth;
        button.dataset.tolHit = "true";
    });
    button.addEventListener("animationend", () => {
        delete button.dataset.tolHit;
    });
    button.addEventListener("click", () => {
        if (direction === "top") {
            jumpTo(resolveTopTarget(maxScroll()));
            return;
        }
        jumpTo(resolveBottomTarget(maxScroll()));
    });
    return button;
}

/** Ensures the overlay DOM exists and is connected. */
function ensureDom(): void {
    if (!document.body) return;
    if (!container || !topButton || !bottomButton) {
        container = document.createElement("div");
        container.className = "yt-tweaks-scroll-toast";
        container.setAttribute(OVERLAY_ATTR, "");
        container.dataset.style = "icon+text";
        container.dataset.position = "right";
        container.dataset.surface = "minimal";
        topButton = createButton("top");
        bottomButton = createButton("bottom");
        container.append(topButton, bottomButton);
    }
    if (!container.isConnected) document.body.append(container);
}

/** Binds the shared window/document listeners once. */
function bindListeners(): void {
    if (listenersBound) return;
    window.addEventListener("scroll", onScroll, { passive: true });
    // * Capture phase: the player may stop pointermove propagation while the pointer is
    //   over the video; capture still reaches the reveal handler.
    window.addEventListener("pointermove", onPointerMove, { capture: true, passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("yt-navigate-finish", onNavigateFinish);
    document.addEventListener("pointerleave", onPointerLeave);
    window.addEventListener("scrollend", onScrollEnd);
    listenersBound = true;
}

/** Removes the shared listeners (idempotent). */
function unbindListeners(): void {
    if (!listenersBound) return;
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("pointermove", onPointerMove, true);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("yt-navigate-finish", onNavigateFinish);
    document.removeEventListener("pointerleave", onPointerLeave);
    window.removeEventListener("scrollend", onScrollEnd);
    listenersBound = false;
}

/** Clears the pending scroll-timeout timer. */
function clearTimeoutTimer(): void {
    if (timeoutTimer !== null) {
        clearTimeout(timeoutTimer);
        timeoutTimer = null;
    }
}

/** Clears the pending programmatic-scroll guard timer. */
function clearProgrammaticTimer(): void {
    if (programmaticTimer !== null) {
        clearTimeout(programmaticTimer);
        programmaticTimer = null;
    }
}

/** Schedules one coalesced render on the next animation frame. */
function scheduleRender(): void {
    if (rafId !== null) return;
    if (typeof requestAnimationFrame !== "function") {
        render();
        return;
    }
    rafId = requestAnimationFrame(() => {
        rafId = null;
        render();
    });
}

/** Applies the enabled/visible state to one chip button. */
function setButtonState(button: HTMLButtonElement | null, enabled: boolean, visible: boolean): void {
    if (!button) return;
    button.hidden = !enabled;
    button.tabIndex = enabled ? 0 : -1;
    button.dataset.visible = String(visible);
}

/** Updates chip labels and aria names from the active locale. */
function updateLabels(ctx: PageCtx): void {
    if (!topButton || !bottomButton) return;
    const guiLocale = ctx.settings.gui.locale;
    const locale = guiLocale === "de" || guiLocale === "en" ? guiLocale : ctx.locale;
    const next = resolveChipLabels(locale);
    if (
        labels &&
        labels.top === next.top &&
        labels.bottom === next.bottom &&
        labels.ariaTop === next.ariaTop &&
        labels.ariaBottom === next.ariaBottom
    ) {
        return;
    }
    labels = next;
    const topLabel = topButton.querySelector<HTMLSpanElement>(".yt-tweaks-scroll-toast-label");
    const bottomLabel = bottomButton.querySelector<HTMLSpanElement>(".yt-tweaks-scroll-toast-label");
    if (topLabel) topLabel.textContent = next.top;
    if (bottomLabel) bottomLabel.textContent = next.bottom;
    topButton.setAttribute("aria-label", next.ariaTop);
    bottomButton.setAttribute("aria-label", next.ariaBottom);
}

/** Renders the overlay state (visibility, style, top offset, labels). */
function render(): void {
    if (!container || !activeSettings || !topButton || !bottomButton) return;
    const s = activeSettings;
    const willShow = s.top || s.bottom;
    // * A variant/enable change alters the chip's own box. Measure AFTER those writes once;
    //   in the steady state (scroll/pointer frames) all reads happen before any write.
    const stateChanged =
        appliedStyle !== s.style ||
        appliedPosition !== s.position ||
        appliedSurface !== s.surface ||
        appliedTop !== s.top ||
        appliedBottom !== s.bottom;

    // * Read phase: masthead (cached), scroll geometry, panel state and — when our own writes
    //   cannot have invalidated it — the rendered chip box.
    const masthead = getMastheadHeight();
    const max = maxScroll();
    const y = currentScrollY();
    const panelOpen = isPanelOpen();
    const preMeasure = !stateChanged && willShow && !container.hidden ? measureChips() : null;

    const topActionable = max > 0 && isTopActionable(y);
    const bottomActionable = max > 0 && isBottomActionable(y, max);

    if (scrollUntil > 0 && Date.now() >= scrollUntil) {
        scrollChip = null;
        scrollUntil = 0;
    }
    if (scrollChip === "top" && !topActionable) scrollChip = null;
    if (scrollChip === "bottom" && !bottomActionable) scrollChip = null;
    const scrollActive = scrollChip !== null && (scrollUntil === 0 || Date.now() < scrollUntil);

    const visible = resolveVisibleChips({
        settings: s,
        topActionable,
        bottomActionable,
        hoverChip,
        scrollChip,
        scrollActive,
        panelOpen,
    });

    // * Write phase: no layout read follows except the one-time post-write measure on a
    //   variant/enable transition.
    container.dataset.style = s.style;
    container.dataset.position = s.position;
    container.dataset.surface = s.surface;
    container.dataset.panelOpen = String(panelOpen);
    container.style.setProperty("--yt-tweaks-scroll-toast-top", `${Math.round(masthead) + s.edgeOffset}px`);
    setButtonState(topButton, s.top, visible.top);
    setButtonState(bottomButton, s.bottom, visible.bottom);
    container.hidden = !willShow;

    // * Keep the hover band around the rendered chip (custom sizes in px/rem/vw, localized
    //   labels widening the pill). Hidden buttons report 0, so keep the last known value.
    if (willShow) {
        const measured =
            preMeasure !== null && preMeasure.width > 0 && preMeasure.height > 0 ? preMeasure : measureChips();
        if (measured.width > 0) chipWidthPx = measured.width;
        if (measured.height > 0) chipHeightPx = measured.height;
    }

    appliedStyle = s.style;
    appliedPosition = s.position;
    appliedSurface = s.surface;
    appliedTop = s.top;
    appliedBottom = s.bottom;
}

/**
 * Scroll handler: schedules a render and selects the direction chip.
 *
 * * A render is always scheduled — the final approach to the page top can be a series of
 *   < 2 px deltas, and the top chip must hide at the edge regardless of the direction
 *   gate or the timeout preset. Only the direction chip keeps the `>= 2 px` gate (and
 *   ignores programmatic scrolls), so tiny jitter never flips the revealed chip.
 */
function onScroll(): void {
    const y = currentScrollY();
    const previous = lastScrollY;
    lastScrollY = y;
    const s = activeSettings;
    if (!programmatic && s && (s.behaviour === "scroll" || s.behaviour === "combined")) {
        const delta = y - previous;
        if (Math.abs(delta) >= 2) setScrollChip(delta > 0 ? "bottom" : "top");
    }
    scheduleRender();
}

/** Pointer handler: updates the anchored-zone hover state. */
function onPointerMove(event: PointerEvent): void {
    const s = activeSettings;
    if (!s) return;
    if (s.behaviour !== "hover" && s.behaviour !== "combined") return;
    const zoneWidth = Math.max(SCROLL_TOAST_HOVER_ZONE_WIDTH_PX, chipWidthPx + 2 * s.edgeOffset);
    const minPx = Math.max(HOVER_ZONE_MIN_PX, s.edgeOffset + chipHeightPx);
    const next = isInsideHoverZone(
        event.clientX,
        event.clientY,
        window.innerWidth,
        window.innerHeight,
        getMastheadHeight(),
        resolveHoverRangePx(s.hoverRange, window.innerHeight, minPx),
        s.position,
        zoneWidth,
    );
    if (next === hoverChip) return;
    hoverChip = next;
    scheduleRender();
}

/** Pointer-leave handler: leaves both hover zones. */
function onPointerLeave(): void {
    if (hoverChip === null) return;
    hoverChip = null;
    scheduleRender();
}

/** Resize handler: invalidates the masthead cache and re-renders on the next frame. */
function onResize(): void {
    invalidateMastheadHeight();
    scheduleRender();
}

/** SPA navigation can swap the masthead → invalidate the cached height. */
function onNavigateFinish(): void {
    invalidateMastheadHeight();
    scheduleRender();
}

/** Scroll-end handler: releases the programmatic guard and re-renders once. */
function onScrollEnd(): void {
    if (programmatic) {
        programmatic = false;
        clearProgrammaticTimer();
    }
    scheduleRender();
}

/** Sets/refreshes the scroll-triggered chip and its timeout. */
function setScrollChip(direction: "top" | "bottom"): void {
    const s = activeSettings;
    if (!s) return;
    if (direction === "top" ? !s.top : !s.bottom) {
        scrollChip = null;
        scrollUntil = 0;
        clearTimeoutTimer();
        return;
    }
    scrollChip = direction;
    const ms = resolveTimeoutMs(s.timeout);
    clearTimeoutTimer();
    if (ms <= 0) {
        scrollUntil = 0;
        return;
    }
    scrollUntil = Date.now() + ms;
    timeoutTimer = setTimeout(() => {
        timeoutTimer = null;
        scrollChip = null;
        scrollUntil = 0;
        scheduleRender();
    }, ms);
}

/** Scrolls to a clamped target; suppresses the trigger caused by our own scroll. */
function jumpTo(target: number): void {
    const max = maxScroll();
    const top = Math.max(0, Math.min(max, Number.isFinite(target) ? Math.round(target) : 0));
    programmatic = true;
    clearProgrammaticTimer();
    programmaticTimer = setTimeout(() => {
        programmaticTimer = null;
        programmatic = false;
        scheduleRender();
    }, PROGRAMMATIC_SETTLE_MS);
    window.scrollTo({ top, behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

/**
 * Run: ensures the overlay/listeners and renders the effective state.
 *
 * @param ctx - The current page context.
 */
function scrollToastRun(ctx: PageCtx): void {
    const normalized = normalizeScrollToast(ctx.settings.scrollToast);
    activeSettings = applyTouchFallback(normalized, hasNoHover());
    if (!activeSettings.enabled || ctx.page === "shorts" || !document.body) {
        scrollToastRestore();
        return;
    }
    if (lastPage !== ctx.page) {
        lastPage = ctx.page;
        lastScrollY = currentScrollY();
        hoverChip = null;
        scrollChip = null;
        scrollUntil = 0;
        clearTimeoutTimer();
        // * A page swap replaces the masthead → the cached height may belong to the old page.
        invalidateMastheadHeight();
    }
    if (activeSettings.behaviour !== "hover" && activeSettings.behaviour !== "combined") hoverChip = null;
    if (activeSettings.behaviour !== "scroll" && activeSettings.behaviour !== "combined") {
        scrollChip = null;
        scrollUntil = 0;
        clearTimeoutTimer();
    }
    ensureDom();
    bindListeners();
    updateLabels(ctx);
    scheduleRender();
    log.debug(SCOPES.SCROLL_TOAST, "overlay active", {
        page: ctx.page,
        behaviour: activeSettings.behaviour,
        style: activeSettings.style,
        color: activeSettings.color,
    });
}

/**
 * Restore: removes the overlay, listeners, timers and transient state.
 *
 * * Called before a live re-run and by the global kill-switch (`restoreAll`). Idempotent.
 */
function scrollToastRestore(): void {
    unbindListeners();
    clearTimeoutTimer();
    clearProgrammaticTimer();
    if (rafId !== null && typeof cancelAnimationFrame === "function") cancelAnimationFrame(rafId);
    rafId = null;
    container?.remove();
    container = null;
    topButton = null;
    bottomButton = null;
    activeSettings = null;
    labels = null;
    lastPage = null;
    hoverChip = null;
    scrollChip = null;
    chipWidthPx = 0;
    chipHeightPx = 0;
    scrollUntil = 0;
    programmatic = false;
    invalidateMastheadHeight();
    appliedStyle = null;
    appliedPosition = null;
    appliedSurface = null;
    appliedTop = false;
    appliedBottom = false;
}

/**
 * Resolves the `--st-size` value: a preset height in px or the custom length.
 *
 * @param s - Normalized settings slice.
 * @returns A CSS length (e.g. `32px`, `2.5rem`, `4vw`).
 */
function chipSizeCssValue(s: ScrollToastSettings): string {
    return s.size === "custom" ? `${s.sizeCustom}${s.sizeCustomUnit}` : `${SCROLL_TOAST_SIZE_MAP[s.size]}px`;
}

/**
 * Builds the overlay CSS — state is expressed through data attributes + custom properties.
 *
 * * One height (`--st-size`) drives the whole chip anatomy: font size, glyph, padding, gap
 *   and radius derive from it in `calc()`; the icon anatomy is a 1.25× circle. At the default
 *   `medium` (32 px) every ratio reproduces the shipped geometry exactly.
 * * The container is a fixed flex column; `align-items` carries the configured position and
 *   the bottom chip is pushed down with `margin-top:auto`, so centering needs no transform
 *   and the reveal animation stays a pure `translateY`.
 * * The chip is borderless. `surface` owns the fill; the outer shadow (`shadow` intensity ×
 *   `shadowSize` extent) and an optional `currentColor` inset contour (`surface` normal/
 *   strong) carry the lift. `minimal`/`minimal` reproduces the shipped look; `surface:off`
 *   removes the fill and suppresses the color override.
 * * Click tolerance (only when > 0) adds a paint-free pseudo-element hit ring around each
 *   button. It inherits the button's `pointer-events`, so a hidden chip keeps zero hit area,
 *   and `border-radius: inherit` follows the pill/circle anatomy. The ring draws nothing: the
 *   chip surface brightens on approach and pulses on a ring press.
 *
 * @param s - Normalized settings slice.
 * @returns The overlay rule strings.
 */
function overlayCss(s: ScrollToastSettings): string[] {
    const tolerancePx = resolveTolerancePx(s.tolerance, s.toleranceCustom);
    const surfaceBackground = s.surface === "off" ? "transparent" : "#272727";
    const shadowLayers = [...resolveShadowLayers(s.shadow, s.shadowSize), ...resolveSurfaceInset(s.surface)];
    const boxShadow = shadowLayers.length > 0 ? shadowLayers.join(", ") : "none";
    const rules = [
        `.yt-tweaks-scroll-toast { position: fixed; inset: 0; z-index: 2147483000; pointer-events: none; display: flex; flex-direction: column; align-items: flex-end; padding: var(--yt-tweaks-scroll-toast-top, 72px) var(--st-edge, 16px) var(--st-edge, 16px); --st-size: ${chipSizeCssValue(s)}; --st-edge: ${s.edgeOffset}px; --st-tol: ${tolerancePx}px; }`,
        `.yt-tweaks-scroll-toast[data-position="left"] { align-items: flex-start; }`,
        `.yt-tweaks-scroll-toast[data-position="center"] { align-items: center; }`,
        `.yt-tweaks-scroll-toast[hidden], .yt-tweaks-scroll-toast[data-panel-open="true"] { display: none !important; }`,
        `.yt-tweaks-scroll-toast-btn { box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; gap: calc(var(--st-size) * 0.1875); height: var(--st-size); padding: 0 calc(var(--st-size) * 0.375 + 1px); border: 0; border-radius: calc(var(--st-size) * 0.5); background: ${surfaceBackground}; color: #fff; box-shadow: ${boxShadow}; font-family: Roboto, Arial, Helvetica, sans-serif; font-weight: 500; font-size: calc(var(--st-size) * 0.40625); line-height: 1; cursor: pointer; opacity: 0; transform: translateY(-6px); transition: opacity 140ms ease, transform 140ms ease, background-color 120ms ease; pointer-events: none; }`,
        `.yt-tweaks-scroll-toast-btn[hidden] { display: none !important; }`,
        `.yt-tweaks-scroll-toast-btn[data-dir="bottom"] { margin-top: auto; transform: translateY(6px); }`,
        `.yt-tweaks-scroll-toast-btn[data-visible="true"], .yt-tweaks-scroll-toast-btn:focus-visible { opacity: 1; transform: translateY(0); pointer-events: auto; }`,
        `.yt-tweaks-scroll-toast-btn[data-visible="true"]:hover, .yt-tweaks-scroll-toast-btn[data-visible="true"]:focus-visible { background: #3f3f3f; }`,
        `.yt-tweaks-scroll-toast-btn[data-visible="true"]:active { background: #4a4a4a; }`,
        // * `surface:off` removes the fill entirely; the overrides also neutralise the base
        //   hover/active shade. Label/SVG shadows keep the bare icon+text legible on bright content.
        `.yt-tweaks-scroll-toast[data-surface="off"] .yt-tweaks-scroll-toast-btn { background: transparent; }`,
        `.yt-tweaks-scroll-toast[data-surface="off"] .yt-tweaks-scroll-toast-btn[data-visible="true"]:hover, .yt-tweaks-scroll-toast[data-surface="off"] .yt-tweaks-scroll-toast-btn[data-visible="true"]:focus-visible { background: transparent; }`,
        `.yt-tweaks-scroll-toast[data-surface="off"] .yt-tweaks-scroll-toast-btn[data-visible="true"]:active { background: transparent; }`,
        `.yt-tweaks-scroll-toast[data-surface="off"] .yt-tweaks-scroll-toast-label { text-shadow: 0 1px 2px rgba(0, 0, 0, 0.85); }`,
        `.yt-tweaks-scroll-toast[data-surface="off"] .yt-tweaks-scroll-toast-btn svg { filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.85)); }`,
        `.yt-tweaks-scroll-toast-btn:focus-visible { outline: 2px solid #f1f1f1; outline-offset: 2px; }`,
        `.yt-tweaks-scroll-toast-btn svg { display: block; width: calc(var(--st-size) * 0.5625); height: calc(var(--st-size) * 0.5625); }`,
        `.yt-tweaks-scroll-toast-label { display: none; white-space: nowrap; }`,
        `.yt-tweaks-scroll-toast[data-style="text"] .yt-tweaks-scroll-toast-label, .yt-tweaks-scroll-toast[data-style="icon+text"] .yt-tweaks-scroll-toast-label { display: inline; }`,
        `.yt-tweaks-scroll-toast[data-style="text"] .yt-tweaks-scroll-toast-btn svg { display: none; }`,
        `.yt-tweaks-scroll-toast[data-style="icon"] .yt-tweaks-scroll-toast-btn { width: calc(var(--st-size) * 1.25); height: calc(var(--st-size) * 1.25); padding: 0; border-radius: 50%; }`,
        `.yt-tweaks-scroll-toast[data-style="icon"] .yt-tweaks-scroll-toast-btn svg { width: calc(var(--st-size) * 0.625); height: calc(var(--st-size) * 0.625); }`,
        `@media (prefers-reduced-motion: reduce) { .yt-tweaks-scroll-toast-btn { transition: none; } }`,
        // * Coarse pointers: a finger-sized hit ring around the (unchanged) chip box. The ring
        //   inherits the button's pointer-events, so a hidden chip keeps zero hit area; it paints
        //   nothing and coexists with the optional tolerance ring (`::before`).
        `@media (pointer: coarse) { .yt-tweaks-scroll-toast-btn { position: relative; touch-action: manipulation; } .yt-tweaks-scroll-toast-btn::after { content: ""; position: absolute; inset: -6px; border-radius: inherit; } }`,
    ];
    if (tolerancePx <= 0) return rules;
    // * The hit ring stays paint-free: the chip is borderless and its gradient shadow is
    //   unchanged on hover. Approaching the ring brightens the surface (base `:hover` rule); a
    //   press on the ring runs the brightness pulse — nothing is drawn at the tolerance boundary.
    rules.push(
        `.yt-tweaks-scroll-toast-btn { position: relative; }`,
        `.yt-tweaks-scroll-toast-btn::before { content: ""; position: absolute; inset: calc(-1 * var(--st-tol)); border-radius: inherit; }`,
        `@keyframes yt-tweaks-scroll-toast-tol-pulse { 0% { filter: brightness(1.5); } 100% { filter: brightness(1); } }`,
        `.yt-tweaks-scroll-toast-btn[data-tol-hit="true"] { animation: yt-tweaks-scroll-toast-tol-pulse 200ms ease-out; }`,
        `@media (prefers-reduced-motion: reduce) { .yt-tweaks-scroll-toast-btn { animation: none !important; } }`,
    );
    return rules;
}

/**
 * Builds the surface-color rules from the shared Filter-Chips palette.
 *
 * * `default` and an invalid custom hex yield no rule (YouTube-native dark surface). The
 *   hover shade is derived with `color-mix` instead of a second setting; light presets mix
 *   toward black so the hover state stays visible.
 *
 * @param mode - Color mode (preset, `default`, or `custom`).
 * @param hex  - Custom hex (only used when `mode === "custom"`).
 * @returns CSS rule strings (empty when there is no override).
 */
export function toastColorCss(mode: ChipColorMode, hex: string): string[] {
    const bg = resolveChipColor(mode, hex, "active");
    if (!bg) return [];
    const text = chipPresetTextColor(mode, "active") || "#fff";
    const hoverMix = mode === "white" ? "#000" : "#fff";
    return [
        `.yt-tweaks-scroll-toast-btn { background-color:${bg}; color:${text}; }`,
        `.yt-tweaks-scroll-toast-btn[data-visible="true"]:hover, .yt-tweaks-scroll-toast-btn[data-visible="true"]:focus-visible { background-color:color-mix(in srgb, ${bg} 82%, ${hoverMix}); }`,
        `.yt-tweaks-scroll-toast-btn[data-visible="true"]:active { background-color:color-mix(in srgb, ${bg} 70%, ${hoverMix}); }`,
    ];
}

/**
 * Validates the scroll-toast slice: the custom hex must match the chip hex regex.
 *
 * @param slice - The `scrollToast` settings slice.
 * @returns Validation errors (empty when valid).
 */
export function validateScrollToast(slice: unknown): ValidationError[] {
    const s = normalizeScrollToast(slice);
    if (s.color === "custom" && !isValidChipHex(s.colorHex)) {
        return [{ path: "scrollToast.colorHex", message: "Must be a hex color (#rgb | #rrggbb | #rrggbbaa)" }];
    }
    return [];
}

/**
 * CSS behavior: static rules plus the configured surface color while the feature is enabled
 * (empty on Shorts).
 *
 * @param slice - The `scrollToast` settings slice.
 * @param ctx   - The page context.
 * @returns CSS rule strings.
 */
function scrollToastCss(slice: unknown, ctx: PageCtx): string[] {
    const s = normalizeScrollToast(slice);
    if (!s.enabled || ctx.page === "shorts") return [];
    const colorRules = s.surface === "off" ? [] : toastColorCss(s.color, s.colorHex);
    return [...overlayCss(s), ...colorRules];
}

/**
 * Custom scroll-toast feature: two floating jump chips on every scrollable YouTube page.
 *
 * * Content-page overlay (body child), not panel UI. The feature only toggles attributes:
 *   CSS is aggregated into `#yt-tweaks-css`; hover zones are pointer-coordinate math so no
 *   invisible element intercepts YouTube clicks — the opt-in tolerance ring is the only
 *   deliberate hit area.
 */
export const scrollToastFeature: Feature = {
    id: "scroll-toast",
    settingsPath: "scrollToast",
    pages: {
        "*": { css: scrollToastCss, run: scrollToastRun, restore: scrollToastRestore },
    },
    liveApplyKeys: [
        "scrollToast.enabled",
        "scrollToast.top",
        "scrollToast.bottom",
        "scrollToast.behaviour",
        "scrollToast.hoverRange",
        "scrollToast.timeout",
        "scrollToast.style",
        "scrollToast.surface",
        "scrollToast.color",
        "scrollToast.colorHex",
        "scrollToast.shadow",
        "scrollToast.shadowSize",
        "scrollToast.position",
        "scrollToast.size",
        "scrollToast.sizeCustom",
        "scrollToast.sizeCustomUnit",
        "scrollToast.edgeOffset",
        "scrollToast.tolerance",
        "scrollToast.toleranceCustom",
    ],
    validate: validateScrollToast,
};
