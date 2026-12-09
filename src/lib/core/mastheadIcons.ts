// ─────────────────────────────────────────────────────────────────────────────
// MARK: Masthead icons — SVG via Vite ?raw import from assets/
// ─────────────────────────────────────────────────────────────────────────────
// * SVG source files: src/assets/masthead-icons/*.svg — swappable/customizable.
// * The Vite ?raw import returns the file content as a string (build time, no fetch).
// * The viewBox is extracted from the SVG (supports YT 0 0 24 24 + Material 0 -960 960 960).

import historySvgRaw from "../../assets/masthead-icons/history.svg?raw";
import subscriptionsSvgRaw from "../../assets/masthead-icons/subscriptions.svg?raw";
import playlistsSvgRaw from "../../assets/masthead-icons/playlists.svg?raw";
import watchLaterSvgRaw from "../../assets/masthead-icons/watch-later.svg?raw";
import likedVideosSvgRaw from "../../assets/masthead-icons/liked-videos.svg?raw";
import myVideosSvgRaw from "../../assets/masthead-icons/my-videos.svg?raw";
import downloadsSvgRaw from "../../assets/masthead-icons/downloads.svg?raw";
import settingsSvgRaw from "../../assets/masthead-icons/settings.svg?raw";
import homeSvgRaw from "../../assets/masthead-icons/home.svg?raw";

/** Definition of a masthead icon: SVG path data + viewBox. */
export interface IconDef {
    path: string;
    viewBox: string;
}

/**
 * Extracts the path `d` attribute and viewBox from a raw SVG string.
 *
 * @param svg - Raw SVG markup (from a Vite `?raw` import).
 * @returns The parsed icon definition.
 * @throws {Error} If no `<path d="...">` is found.
 */
function parseSvg(svg: string): IconDef {
    const pathMatch = svg.match(/<path\s+[^>]*d="([^"]+)"/);
    const viewBoxMatch = svg.match(/viewBox="([^"]+)"/);
    if (!pathMatch) throw new Error("SVG: no <path d=...> found");
    return {
        path: pathMatch[1],
        viewBox: viewBoxMatch ? viewBoxMatch[1] : "0 0 24 24",
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Icon data URI — mask-compatible inline SVG for CSS pseudo-elements
// ─────────────────────────────────────────────────────────────────────────────
// * Shared by the masthead buttons (DOM SVG) and CSS-only page chrome (e.g. the
//   history heading icon), so every surface renders the exact same glyph.

/**
 * Builds a mask-compatible SVG data-URI for an icon definition.
 *
 * @param icon - Parsed icon path + viewBox.
 * @returns A CSS `url("data:image/svg+xml,...")` value.
 */
export function iconDataUri(icon: IconDef): string {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${icon.viewBox}"><path d="${icon.path}"/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** History icon for the masthead custom-button bar. */
export const HISTORY_ICON = parseSvg(historySvgRaw);
/** Subscriptions icon for the masthead custom-button bar. */
export const SUBSCRIPTIONS_ICON = parseSvg(subscriptionsSvgRaw);
/** Playlists icon for the masthead custom-button bar. */
export const PLAYLISTS_ICON = parseSvg(playlistsSvgRaw);
/** Watch-later icon for the masthead custom-button bar. */
export const WATCH_LATER_ICON = parseSvg(watchLaterSvgRaw);
/** Liked-videos icon for the masthead custom-button bar. */
export const LIKED_VIDEOS_ICON = parseSvg(likedVideosSvgRaw);
/** My-videos icon for the masthead custom-button bar. */
export const MY_VIDEOS_ICON = parseSvg(myVideosSvgRaw);
/** Downloads icon for the masthead custom-button bar. */
export const DOWNLOADS_ICON = parseSvg(downloadsSvgRaw);
/** Settings icon for the masthead custom-button bar (b/w silhouette from icon.svg — magic wand + stars). */
export const SETTINGS_ICON = parseSvg(settingsSvgRaw);
/** Home icon for the masthead replacement home button (Material Icons "home", filled). */
export const HOME_ICON = parseSvg(homeSvgRaw);
