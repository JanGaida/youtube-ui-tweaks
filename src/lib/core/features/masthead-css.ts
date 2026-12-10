import type { Feature } from "../feature.types";
import type { MastheadSettings } from "../settings";
import { normalizePct } from "../css-safety";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: masthead-css feature — topbar CSS (buttons, search, notifications)
// ─────────────────────────────────────────────────────────────────────────────
// * Pure CSS for the masthead (topbar): hide create/mic/menu/notification, logo modes,
//   search-button hide + input re-rounding, search-bar width, right-bar align. Applies on all
//   pages (masthead is global). Independent of the grid-styling toggle.

// * Play-icon-only geometry shared by "logo-only" (red) and "logo-only-muted" (neutral).
//   Hide the wordmark paths + country code and clip the logo host to the 30x20 icon. The
//   anchor keeps its NATIVE padding/margin/height (only its width is allowed to shrink), so
//   the play icon stays at exactly the same x as in "no-country" — resetting the anchor
//   padding or centering the icon in a 40px box shifted it left. The SVG keeps its viewBox
//   "0 0 93 20", so forcing its width back to 93px prevents uniform down-scaling; the 30px
//   host clips the wordmark. The hit area follows the icon plus the native horizontal padding.
// ! The muted fills depend on YouTube's hardcoded SVG attribution (fill="#FF0033" / "white")
//   — re-verify live when the masthead fixture is recaptured.
const LOGO_ONLY_GEOMETRY_RULES = [
    `ytd-masthead ytd-topbar-logo-renderer ytd-logo svg g[id^="youtube-paths"] { display: none !important; }`,
    `ytd-masthead ytd-topbar-logo-renderer #country-code { display: none !important; }`,
    `ytd-masthead ytd-topbar-logo-renderer { width: auto !important; min-width: 0 !important; }`,
    `ytd-masthead ytd-topbar-logo-renderer a#logo { width: auto !important; min-width: 0 !important; }`,
    `ytd-masthead ytd-topbar-logo-renderer ytd-logo { width: 30px !important; overflow: hidden !important; }`,
    `ytd-masthead ytd-topbar-logo-renderer ytd-logo yt-icon#logo-icon { width: 30px !important; overflow: hidden !important; justify-content: flex-start !important; text-align: left !important; }`,
    `ytd-masthead ytd-topbar-logo-renderer ytd-logo svg { width: 93px !important; max-width: none !important; flex: none !important; }`,
];

/**
 * Builds the masthead CSS rules from the masthead settings slice.
 *
 * @param slice - The masthead settings slice (MastheadSettings).
 * @returns CSS rule strings.
 */
function mastheadCss(slice: unknown): string[] {
    const m = slice as MastheadSettings;
    const rules: string[] = [];
    if (m.leftEnabled) {
        // * The hamburger is owned by the guide feature (`guide.launcher`) — not the masthead.
        if (m.logoMode === "hide" || m.logoMode === "custom-home") {
            // * Hide the wordmark link as a whole (not just the image) so no invisible tab stop
            //   remains. "custom-home" substitutes the injected home button (masthead.ts).
            rules.push(`ytd-masthead #logo { display: none !important; }`);
        } else if (m.logoMode === "no-country") {
            // * Keep the full wordmark and drop only the country code from layout.
            rules.push(
                `ytd-masthead ytd-topbar-logo-renderer #country-code { display: none !important; }`,
                `ytd-masthead ytd-topbar-logo-renderer { width: auto !important; min-width: 0 !important; }`,
            );
        } else if (m.logoMode === "logo-only" || m.logoMode === "logo-only-muted") {
            rules.push(...LOGO_ONLY_GEOMETRY_RULES);
            if (m.logoMode === "logo-only-muted") {
                // * Neutral, theme-adaptive recolor (design-contracts.md): the icon field follows the
                //   primary text color so it matches the custom masthead icons (#fff in dark,
                //   near-black in light); the play triangle follows the page background. SVG
                //   presentation attributes lose to any CSS rule, so the hardcoded
                //   fill="#FF0033" / fill="white" are overridden without touching the DOM.
                // ! The hex is a YouTube detail — re-verify live when the fixture is recaptured.
                rules.push(
                    `ytd-masthead ytd-topbar-logo-renderer ytd-logo svg path[fill="#FF0033"] { fill: var(--yt-spec-text-primary, #f1f1f1) !important; }`,
                    `ytd-masthead ytd-topbar-logo-renderer ytd-logo svg path[fill="white"] { fill: var(--yt-spec-base-background, #0f0f0f) !important; }`,
                );
            }
        }
    }
    if (m.searchEnabled) {
        if (m.hideMicButton) {
            rules.push(`ytd-masthead #voice-search-button { display: none !important; }`);
        }
        if (m.hideSearchButton) {
            rules.push(
                `ytd-masthead .ytSearchboxComponentSearchButton, ytd-masthead #search-button-narrow { display: none !important; }`,
                `ytd-masthead .ytSearchboxComponentInputBox { border-top-right-radius: 40px !important; border-bottom-right-radius: 40px !important; border-right-width: 1px !important; padding-right: 12px !important; }`,
                `ytd-masthead .ytSearchboxComponentInputContainer { border-top-right-radius: 40px !important; border-bottom-right-radius: 40px !important; }`,
            );
        }
        if (m.searchWidthPct > 0) {
            // * Width sizes the #center flex SLOT (shrinkable), not the search host: a non-shrinking
            //   host basis overflowed YT's 732px #center slot to the right on wide viewports and pushed
            //   the search/clear buttons under #end. The host now fills the slot.
            // * CSS boundary: clamp hand-edited/imported junk into the catalog's 20..80 vw range.
            const widthPct = normalizePct(m.searchWidthPct);
            rules.push(
                `ytd-masthead #center { flex: 0 1 ${widthPct}vw !important; min-width: 0 !important; justify-content: center !important; }`,
                `ytd-masthead #center yt-searchbox, ytd-masthead #center ytd-searchbox { flex: 1 1 auto !important; min-width: 0 !important; margin: 0 auto !important; }`,
            );
        }
    }
    if (m.rightEnabled) {
        if (m.hideCreateButton) {
            rules.push(`ytd-masthead #buttons > ytd-button-renderer:first-child { display: none !important; }`);
        }
        if (m.hideNotification === "always") {
            rules.push(`ytd-masthead ytd-notification-topbar-button-renderer { display: none !important; }`);
        }
    }
    if (m.stylingEnabled) {
        if (m.rightBarAlign === "buttons") {
            rules.push(`ytd-masthead #end { min-width: 0 !important; }`);
        }
        // * Hover opacity: dim the whole top row (#container incl. #start/#center/#end + custom bars)
        //   in the idle state, back to 100% on hover/focus-within. Intent-based trigger
        //   (ytd-masthead:hover, ytd-masthead:focus-within), not on the individual element.
        //   toprowOpacityIdle=100 (default) → no rule (no regression vs. previous behavior).
        if (m.toprowOpacityIdle < 100) {
            const idle = m.toprowOpacityIdle / 100;
            const transition = m.toprowAnimSpeed > 0 ? `opacity ${m.toprowAnimSpeed}ms ease` : "none";
            rules.push(
                `ytd-masthead #container { opacity: ${idle} !important; transition: ${transition} !important; }`,
                `ytd-masthead:hover #container, ytd-masthead:focus-within #container { opacity: 1 !important; }`,
                // * No-hover devices can never satisfy the :hover gate, so the idle dim would
                //   persist forever. Keep the effect for pointer devices and neutralize it on
                //   touch-only. The override sits after the base rule (same !important) so it wins.
                `@media (hover: none) { ytd-masthead #container { opacity: 1 !important; } }`,
            );
        }
    }
    return rules;
}

/**
 * Masthead-css feature: topbar CSS (buttons, search, notifications) — global (`*`).
 *
 * * DOM-Fixture: __fixtures__/masthead.fixture.html (captured 2026-08-10 — probe-counts cover #container/#start/#center/#end; CSS selectors manually verified against fixture).
 * ~ DECISION-LOG: search-button hide also re-rounds the input box right edge + container (YT
 *   would otherwise leave a flat cut where the button was) and reserves 12px right padding —
 *   YT's 4px only fits next to the removed 64px search button, so the clear x sat on the new
 *   rounded cap. Search width sizes the shrinkable #center slot (not the host) so a wide vw can
 *   never overflow under #end and displace the search/clear buttons. rightBarAlign=buttons clears
 *   #end min-width so the custom right bar hugs Create/Avatar (YT sets min-width:225px).
 * ~ DECISION-LOG: logoMode owns six mutually exclusive modes (design-contracts.md): default,
 *   no-country (wordmark stays, country code leaves the flow), logo-only (30x20 icon clipped
 *   out of the 93px SVG; the anchor keeps its native padding/margin/height so the icon sits at
 *   the same x as no-country instead of being shifted by a centered 40px box),
 *   logo-only-muted (same geometry, icon field recolored to --yt-spec-text-primary — the same
 *   weight as the custom masthead icons — and the play triangle to
 *   --yt-spec-base-background; static and theme-adaptive, no grayscale filter), custom-home
 *   (native logo hidden; the DOM pass injects the home button) and hide. The DOM-side
 *   replacement home button lives in masthead.ts (own bar, gated by leftEnabled).
 */
export const mastheadCssFeature: Feature = {
    id: "masthead-css",
    settingsPath: "styling.masthead",
    pages: {
        "*": { css: mastheadCss },
    },
    liveApplyKeys: [
        "styling.masthead.leftEnabled",
        "styling.masthead.searchEnabled",
        "styling.masthead.rightEnabled",
        "styling.masthead.stylingEnabled",
        "styling.masthead.hideCreateButton",
        "styling.masthead.hideMicButton",
        "styling.masthead.hideSearchButton",
        "styling.masthead.searchWidthPct",
        "styling.masthead.hideNotification",
        "styling.masthead.logoMode",
        "styling.masthead.rightBarAlign",
        "styling.masthead.toprowOpacityIdle",
        "styling.masthead.toprowAnimSpeed",
        "styling.masthead.buttonOrder",
    ],
};
