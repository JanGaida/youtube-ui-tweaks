// ─────────────────────────────────────────────────────────────────────────────
// MARK: Panel geometry — pure bounds math for the movable/resizable settings panel
// ─────────────────────────────────────────────────────────────────────────────
// * The panel is a fixed surface with explicit viewport coordinates. Keeping the math
//   here (no DOM, no Svelte) makes the hard min/max caps unit-testable and keeps
//   App.svelte focused on pointer gestures.
// * Coordinate system: viewport pixels, origin top-left. Every bounds object is
//   `{ left, top, width, height }`.
// * The panel always keeps a PANEL_VIEWPORT_MARGIN frame to the viewport edges.

/** Default panel width in px (v12 geometry). */
export const PANEL_DEFAULT_WIDTH = 1120;
/** Default panel height in px (v12 geometry). */
export const PANEL_DEFAULT_HEIGHT = 760;
/**
 * Width presets for the header size chip — one step per container-query stage.
 *
 * * 360 sits above the 359 px breakpoint (title stays visible), 420 above 419 (fields
 *   return to two columns) and 600 above 599 (status bar stays on one line). The last
 *   step is the default width.
 */
export const PANEL_WIDTH_PRESETS = [360, 420, 600, PANEL_DEFAULT_WIDTH] as const;
/** Minimum panel width in px (shrinks further only on tiny viewports). */
export const PANEL_MIN_WIDTH = 320;
/** Minimum panel height in px (shrinks further only on tiny viewports). */
export const PANEL_MIN_HEIGHT = 360;
/** Free frame between the panel and every viewport edge, in px. */
export const PANEL_VIEWPORT_MARGIN = 16;

/** Viewport size in CSS pixels. */
export interface ViewportSize {
    width: number;
    height: number;
}

/** Absolute panel rectangle in viewport pixels. */
export interface PanelBounds {
    left: number;
    top: number;
    width: number;
    height: number;
}

/** Persisted geometry fragment (all fields optional for old/partial saves). */
export interface SavedPanelBounds {
    left?: number;
    top?: number;
    width?: number;
    height?: number;
}

/** Resize direction flags; corners set two axes, edges one. */
export interface ResizeDir {
    n?: boolean;
    s?: boolean;
    e?: boolean;
    w?: boolean;
}

/** Returns a finite number or undefined (guards persisted junk). */
function finite(value: unknown): number | undefined {
    return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** Clamps `value` into the inclusive [min, max] range. */
function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

/** Largest panel size that still leaves the viewport margin on both sides. */
function availableSize(vp: ViewportSize): { width: number; height: number } {
    return {
        width: Math.max(1, vp.width - 2 * PANEL_VIEWPORT_MARGIN),
        height: Math.max(1, vp.height - 2 * PANEL_VIEWPORT_MARGIN),
    };
}

/**
 * Clamps a panel size to the viewport frame.
 *
 * * The minimum collapses to the available size on viewports smaller than the configured
 *   minimum — otherwise a 300 px viewport could never show a 320 px panel.
 *
 * @param width  - Requested width in px.
 * @param height - Requested height in px.
 * @param vp     - Current viewport size.
 * @returns A size that fits the viewport frame.
 */
export function clampPanelSize(width: number, height: number, vp: ViewportSize): { width: number; height: number } {
    const available = availableSize(vp);
    const minW = Math.min(PANEL_MIN_WIDTH, available.width);
    const minH = Math.min(PANEL_MIN_HEIGHT, available.height);
    return {
        width: clamp(finite(width) ?? PANEL_DEFAULT_WIDTH, minW, available.width),
        height: clamp(finite(height) ?? PANEL_DEFAULT_HEIGHT, minH, available.height),
    };
}

/**
 * Clamps a panel position so the whole panel stays inside the viewport frame.
 *
 * @param left   - Requested left in px.
 * @param top    - Requested top in px.
 * @param width  - Current width in px.
 * @param height - Current height in px.
 * @param vp     - Current viewport size.
 * @returns A position that keeps the panel inside the frame.
 */
export function clampPanelPosition(
    left: number,
    top: number,
    width: number,
    height: number,
    vp: ViewportSize,
): { left: number; top: number } {
    const maxLeft = Math.max(PANEL_VIEWPORT_MARGIN, vp.width - PANEL_VIEWPORT_MARGIN - width);
    const maxTop = Math.max(PANEL_VIEWPORT_MARGIN, vp.height - PANEL_VIEWPORT_MARGIN - height);
    return {
        left: clamp(finite(left) ?? PANEL_VIEWPORT_MARGIN, PANEL_VIEWPORT_MARGIN, maxLeft),
        top: clamp(finite(top) ?? PANEL_VIEWPORT_MARGIN, PANEL_VIEWPORT_MARGIN, maxTop),
    };
}

/**
 * Clamps both size and position (size first, then position).
 *
 * @param bounds - Requested panel bounds.
 * @param vp     - Current viewport size.
 * @returns Fully clamped bounds.
 */
export function clampPanelBounds(bounds: PanelBounds, vp: ViewportSize): PanelBounds {
    const size = clampPanelSize(bounds.width, bounds.height, vp);
    const pos = clampPanelPosition(bounds.left, bounds.top, size.width, size.height, vp);
    return { left: pos.left, top: pos.top, width: size.width, height: size.height };
}

/** Tolerance for comparing clamped pixel widths. */
const WIDTH_EPSILON = 0.5;

/**
 * Cycles the panel width through {@link PANEL_WIDTH_PRESETS} (header size chip).
 *
 * * Order: the next preset strictly wider than the current width, then wrap to the
 *   narrowest step. Presets whose clamped width equals the current width are skipped,
 *   so a viewport that caps the request cannot create no-op clicks.
 * * Position: `left`/`top` are kept and clamped — the panel never re-centers or pins an edge.
 *
 * @param bounds - Current panel bounds (size + position).
 * @param vp     - Current viewport size.
 * @returns The next bounds, or null when every preset clamps to the current width.
 */
export function cyclePanelWidth(bounds: PanelBounds, vp: ViewportSize): PanelBounds | null {
    const effective = (width: number): number => clampPanelSize(width, bounds.height, vp).width;
    const changesWidth = (width: number): boolean => Math.abs(effective(width) - bounds.width) > WIDTH_EPSILON;
    const target =
        PANEL_WIDTH_PRESETS.find((width) => width > bounds.width + WIDTH_EPSILON && changesWidth(width)) ??
        PANEL_WIDTH_PRESETS.find(changesWidth);
    if (target === undefined) return null;
    return clampPanelBounds({ ...bounds, width: target }, vp);
}

/**
 * Centers a panel of the given size in the viewport (still clamped).
 *
 * @param width  - Requested width in px.
 * @param height - Requested height in px.
 * @param vp     - Current viewport size.
 * @returns Centered, clamped bounds.
 */
export function centerPanelBounds(width: number, height: number, vp: ViewportSize): PanelBounds {
    const size = clampPanelSize(width, height, vp);
    const pos = clampPanelPosition(
        (vp.width - size.width) / 2,
        (vp.height - size.height) / 2,
        size.width,
        size.height,
        vp,
    );
    return { left: pos.left, top: pos.top, width: size.width, height: size.height };
}

/**
 * Normalizes a persisted geometry fragment into usable bounds.
 *
 * * Missing/invalid size falls back to the defaults.
 * * Missing/invalid position centers the panel.
 * * Everything is clamped into the current viewport (monitor changes, window resize).
 *
 * @param saved - Persisted geometry (may be null/partial/old).
 * @param vp    - Current viewport size.
 * @returns Bounds that are always safe to apply.
 */
export function normalizePanelBounds(saved: SavedPanelBounds | null | undefined, vp: ViewportSize): PanelBounds {
    const width = finite(saved?.width) ?? PANEL_DEFAULT_WIDTH;
    const height = finite(saved?.height) ?? PANEL_DEFAULT_HEIGHT;
    const size = clampPanelSize(width, height, vp);
    const left = finite(saved?.left);
    const top = finite(saved?.top);
    if (left === undefined || top === undefined) {
        return centerPanelBounds(size.width, size.height, vp);
    }
    const pos = clampPanelPosition(left, top, size.width, size.height, vp);
    return { left: pos.left, top: pos.top, width: size.width, height: size.height };
}

/**
 * Applies a pointer delta to a panel bounds according to the resize direction.
 *
 * * E/S grow toward the cursor; W/N move the matching edge and keep the opposite edge fixed.
 * * Every result is hard-clamped: dragging past min/max returns the limit unchanged
 *   (idempotent — further movement in the same direction cannot change the bounds).
 *
 * @param start - Bounds at gesture start.
 * @param dir   - Resize direction flags.
 * @param dx    - Pointer delta on the x axis in px.
 * @param dy    - Pointer delta on the y axis in px.
 * @param vp    - Current viewport size.
 * @returns Resized, clamped bounds.
 */
export function resizePanelBounds(
    start: PanelBounds,
    dir: ResizeDir,
    dx: number,
    dy: number,
    vp: ViewportSize,
): PanelBounds {
    const available = availableSize(vp);
    const minW = Math.min(PANEL_MIN_WIDTH, available.width);
    const minH = Math.min(PANEL_MIN_HEIGHT, available.height);
    const right = start.left + start.width;
    const bottom = start.top + start.height;

    let left = start.left;
    let top = start.top;
    let width = start.width;
    let height = start.height;

    if (dir.e) {
        const maxW = Math.min(available.width, vp.width - PANEL_VIEWPORT_MARGIN - start.left);
        width = clamp(start.width + dx, minW, Math.max(minW, maxW));
    } else if (dir.w) {
        const maxW = Math.min(available.width, right - PANEL_VIEWPORT_MARGIN);
        width = clamp(start.width - dx, minW, Math.max(minW, maxW));
        left = right - width;
    }

    if (dir.s) {
        const maxH = Math.min(available.height, vp.height - PANEL_VIEWPORT_MARGIN - start.top);
        height = clamp(start.height + dy, minH, Math.max(minH, maxH));
    } else if (dir.n) {
        const maxH = Math.min(available.height, bottom - PANEL_VIEWPORT_MARGIN);
        height = clamp(start.height - dy, minH, Math.max(minH, maxH));
        top = bottom - height;
    }

    return clampPanelBounds({ left, top, width, height }, vp);
}

/**
 * Returns the CSS cursor for a resize direction.
 *
 * @param dir - Resize direction flags.
 * @returns A CSS cursor value (`ns-resize`, `ew-resize`, `nesw-resize`, `nwse-resize`, or `default`).
 */
export function resizeCursor(dir: ResizeDir | undefined): string {
    if (!dir) return "default";
    const horizontal = dir.e || dir.w;
    const vertical = dir.n || dir.s;
    if (horizontal && vertical) {
        return (dir.n && dir.e) || (dir.s && dir.w) ? "nesw-resize" : "nwse-resize";
    }
    if (vertical) return "ns-resize";
    if (horizontal) return "ew-resize";
    return "default";
}
