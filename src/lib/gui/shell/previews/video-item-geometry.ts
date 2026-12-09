// ─────────────────────────────────────────────────────────────────────────────
// MARK: Video item geometry — native YouTube lockup skeleton, scaled by width
// ─────────────────────────────────────────────────────────────────────────────
// * Every start-page scene draws its grid video item through `VideoItemShape`.
//   The anatomy mirrors YouTube's rich-grid lockup: 16:9 thumbnail, avatar left of
//   the text column, two title lines, one inline metadata row. Only the item width
//   changes, so a zoomed item is the same skeleton. Ratios are measured on the real
//   281 px card (avatar 36, title 2 × 20, meta 18, thumbnail radius 12). The lower lockup
//   block (avatar + text column) gets a left padding from the item edge, and the text column
//   gets an extra gap after the avatar so both read on the 58 px context tiles.
// * The marked field extends `markPadBottom` below the item box so the red tint does not
//   end flush with the metadata row (native 12 px lockup margin at 281 px). Only the zoomed
//   `video-item` scene uses it.

/** Canonical item width the ratios were measured at. */
export const VIDEO_ITEM_BASE_WIDTH = 58;

/** Number of bar-length profiles available for feed rhythm. */
export const VIDEO_ITEM_VARIANT_COUNT = 4;

/** Anatomy as fractions of the item width. */
const RATIO = {
    thumb: 9 / 16,
    thumbRadius: 0.043,
    markPadBottom: 0.043,
    avatarR: 0.064,
    lowerPad: 0.05,
    avatarCy: 0.6695,
    textGap: 0.05,
    title1Y: 0.619,
    title2Y: 0.69,
    titleH: 0.039,
    metaY: 0.773,
    metaH: 0.036,
} as const;

/**
 * Bar lengths per variant, as fractions of the item width. Lengths only — thickness,
 * positions and the avatar stay identical, so every variant is the same card.
 */
const VARIANTS = [
    { title1: 0.74, title2: 0.48, meta: 0.54 },
    { title1: 0.76, title2: 0.54, meta: 0.58 },
    { title1: 0.7, title2: 0.44, meta: 0.5 },
    { title1: 0.75, title2: 0.5, meta: 0.56 },
] as const;

/** One schematic grid card in local coordinates (origin = item top-left). */
export interface VideoItemGeometry {
    /** Item box width (thumbnail width). */
    width: number;
    /** Total item height: thumbnail + two title lines + metadata row. */
    height: number;
    /** Native bottom margin measured below the item box (12 px at 281 px). */
    markPadBottom: number;
    /** Marked field height: item box plus `markPadBottom`. */
    markHeight: number;
    /** 16:9 thumbnail height. */
    thumbH: number;
    /** Thumbnail corner radius. */
    thumbR: number;
    avatarCx: number;
    avatarCy: number;
    avatarR: number;
    /** Left edge of the text column (title + metadata). */
    textX: number;
    title1Y: number;
    title2Y: number;
    title1W: number;
    title2W: number;
    titleH: number;
    titleR: number;
    metaY: number;
    metaW: number;
    metaH: number;
    metaR: number;
}

function clampVariant(variant: number): number {
    if (!Number.isFinite(variant)) return 0;
    return Math.min(VARIANTS.length - 1, Math.max(0, Math.trunc(variant)));
}

/**
 * Builds the native lockup skeleton for a given item width.
 *
 * @param width - Item (thumbnail) width; every other metric derives from it.
 * @param variant - Bar-length profile index (clamped to the available range).
 * @returns The complete item geometry in local coordinates.
 */
export function videoItemGeometry(width: number, variant = 0): VideoItemGeometry {
    const w = Math.max(0, width);
    const profile = VARIANTS[clampVariant(variant)];

    const thumbH = RATIO.thumb * w;
    const titleH = RATIO.titleH * w;
    const metaY = RATIO.metaY * w;
    const metaH = RATIO.metaH * w;
    const markPadBottom = RATIO.markPadBottom * w;

    return {
        width: w,
        height: metaY + metaH,
        markPadBottom,
        markHeight: metaY + metaH + markPadBottom,
        thumbH,
        thumbR: RATIO.thumbRadius * w,
        avatarCx: (RATIO.lowerPad + RATIO.avatarR) * w,
        avatarCy: RATIO.avatarCy * w,
        avatarR: RATIO.avatarR * w,
        textX: (RATIO.lowerPad + RATIO.avatarR + RATIO.avatarR + RATIO.textGap) * w,
        title1Y: RATIO.title1Y * w,
        title2Y: RATIO.title2Y * w,
        title1W: profile.title1 * w,
        title2W: profile.title2 * w,
        titleH,
        titleR: titleH / 2,
        metaY,
        metaW: profile.meta * w,
        metaH,
        metaR: metaH / 2,
    };
}
