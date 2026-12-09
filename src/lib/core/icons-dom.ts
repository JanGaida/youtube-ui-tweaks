// ─────────────────────────────────────────────────────────────────────────────
// MARK: DOM icon helper — Trusted-Types-safe SVG construction
// ─────────────────────────────────────────────────────────────────────────────
// * YouTube enforces Trusted Types (`require-trusted-types-for 'script'`): assigning a
//   string to `innerHTML` throws and the feature fails silently behind `logFeatureError`.
//   Icons are therefore built with `createElementNS`, never with markup strings.
// * Shared by watch-page (chat-replay action button) and watch-secondary (tab rails).
//   The Svelte `<Icon>` helper in `src/lib/gui/icons.ts` is GUI-only; this is the core
//   equivalent for injected native-shaped elements.

/** SVG namespace for `createElementNS`. */
const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * Builds an SVG icon from raw path data.
 *
 * * `viewBox` is always `0 0 24 24` (both consumers use YouTube's 24px icon grid).
 * * Passing `strokeWidth` adds the full stroke presentation set (fill none, currentColor,
 *   round caps/joins); omitting it keeps the path unstyled so it inherits `fill`.
 *
 * @param pathData - The path `d` attribute.
 * @param opts - Optional `size` (width/height attributes in px) and `strokeWidth`.
 * @returns The detached SVG element with a single path child.
 */
export function createSvgIcon(pathData: string, opts: { size?: number; strokeWidth?: string } = {}): SVGSVGElement {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    if (opts.size !== undefined) {
        svg.setAttribute("width", String(opts.size));
        svg.setAttribute("height", String(opts.size));
    }
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", pathData);
    if (opts.strokeWidth !== undefined) {
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", "currentColor");
        path.setAttribute("stroke-width", opts.strokeWidth);
        path.setAttribute("stroke-linecap", "round");
        path.setAttribute("stroke-linejoin", "round");
    }
    svg.appendChild(path);
    return svg;
}
