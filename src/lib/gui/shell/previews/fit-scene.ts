// ─────────────────────────────────────────────────────────────────────────────
// MARK: Scene fit — normalize category previews to a common optical box
// ─────────────────────────────────────────────────────────────────────────────
// * The start-page cards keep the shipped 2 % `.yt-tweaks-cat-scene` inset. To make
//   full-bleed page crops and free-standing symbolic motifs read at one density, the
//   source scenes keep `viewBox="0 0 320 180"` and this action recomputes the rendered
//   viewBox from the content `getBBox()`: the content is centered and its tighter axis
//   covers at most 96 % of the media. The inset is part of that 96 %, so the content
//   never touches the card edge and is never cropped.
// * Geometry only — no paint, text or scene-source change. The action scopes itself to
//   the scene wrapper, so the card icon and chevron SVGs stay untouched.

/** Axis-aligned box in scene user units. */
export interface SceneBox {
    x: number;
    y: number;
    width: number;
    height: number;
}

/** Source scene viewBox width (all category scenes). */
export const SCENE_VIEW_WIDTH = 320;

/** Source scene viewBox height (all category scenes). */
export const SCENE_VIEW_HEIGHT = 180;

/** Largest content axis as a fraction of the card media (2 % inset included). */
export const SCENE_TARGET_COVERAGE = 0.96;

/** Fallback scene-wrapper-to-media ratio when the DOM cannot be measured. */
const SCENE_INSET_FALLBACK = 0.96;

/**
 * Builds the centered 16:9 viewBox that contains `box` and caps its tighter axis at
 * `coverage` of the SVG viewport.
 *
 * @param box - Content bounding box in scene user units.
 * @param coverage - Target content fraction of the SVG viewport (clamped to 0…1).
 * @returns The fitted viewBox, or null for an empty box or non-positive coverage.
 */
export function fitViewBox(box: SceneBox, coverage: number): SceneBox | null {
    if (!box.width || !box.height) return null;
    if (!Number.isFinite(coverage) || coverage <= 0) return null;

    const target = Math.min(1, coverage);
    const ratio = SCENE_VIEW_WIDTH / SCENE_VIEW_HEIGHT;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const width = Math.max(box.width / target, (box.height / target) * ratio);
    const height = width / ratio;

    return { x: cx - width / 2, y: cy - height / 2, width, height };
}

/**
 * Svelte action: fits the rendered category scene into the common optical box.
 *
 * @param node - `.yt-tweaks-cat-scene` wrapper around one scene SVG.
 * @returns Action cleanup for the scheduled frame and resize observer.
 */
export function fitScene(node: HTMLElement) {
    let frame = 0;
    let observer: ResizeObserver | null = null;

    const apply = (): boolean => {
        const svg = node.querySelector<SVGSVGElement>("svg");
        if (!svg) return false;

        const box = svg.getBBox();
        if (!box.width || !box.height) return false;

        const media = node.closest<HTMLElement>(".yt-tweaks-cat-media");
        const svgToMedia =
            media && media.clientWidth > 0 && svg.clientWidth > 0
                ? svg.clientWidth / media.clientWidth
                : SCENE_INSET_FALLBACK;
        const fitted = fitViewBox(box, SCENE_TARGET_COVERAGE / svgToMedia);
        if (!fitted) return false;

        svg.setAttribute("viewBox", `${fitted.x} ${fitted.y} ${fitted.width} ${fitted.height}`);
        return true;
    };

    // * getBBox needs a laid-out SVG; retry once when the card is still hidden at mount.
    frame = requestAnimationFrame(() => {
        if (apply() || typeof ResizeObserver === "undefined") return;
        observer = new ResizeObserver(() => {
            if (apply()) {
                observer?.disconnect();
                observer = null;
            }
        });
        observer.observe(node);
    });

    return {
        destroy() {
            cancelAnimationFrame(frame);
            observer?.disconnect();
        },
    };
}
