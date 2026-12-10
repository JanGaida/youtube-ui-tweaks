import type { Feature } from "../feature.types";
import type { PageCtx } from "../page";
import type { Settings } from "../settings";
import { hideMasthead, restoreMasthead } from "../masthead";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: masthead-buttons feature — custom topbar buttons + empty-notification hide (DOM)
// ─────────────────────────────────────────────────────────────────────────────
// * JS mutation: injects custom buttons (history/subscriptions/playlists/etc.) into separate
//   left/right bars, the replacement home button (logoMode "custom-home") into its own bar, and
//   hides the notification bell when empty. Applies globally (masthead is on every page).
//   Idempotent via a hash over button positions + spacings + logo/home state.

/** Class on every injected masthead button (CSS hook for hover/active/touch targets). */
const MASTHEAD_BTN_CLASS = "yt-tweaks-masthead-btn";

/**
 * Builds the hover/active/coarse-pointer rules for the injected masthead buttons.
 *
 * * Hover stays a pointer-device affordance; touch gets a visible `:active` press and a
 *   44 px hit ring (`::after`) without changing the 40 px visual box.
 * * Gated exactly like `injectMastheadButtons`: the custom-button segment or the
 *   replacement home button must be active.
 *
 * @param slice - The `styling.masthead` settings slice.
 * @returns CSS rule strings (empty when no button can render).
 */
function mastheadButtonsCss(slice: unknown): string[] {
    const m = slice as Settings["styling"]["masthead"];
    const homeActive = m.leftEnabled && m.logoMode === "custom-home";
    if (!m.buttonsEnabled && !homeActive) return [];
    return [
        `@media (hover: hover) { .${MASTHEAD_BTN_CLASS}:hover { background: rgba(255, 255, 255, 0.1); } }`,
        `.${MASTHEAD_BTN_CLASS}:active { background: rgba(255, 255, 255, 0.2); }`,
        `@media (pointer: coarse) { .${MASTHEAD_BTN_CLASS} { position: relative; touch-action: manipulation; } .${MASTHEAD_BTN_CLASS}::after { content: ""; position: absolute; inset: -2px; border-radius: inherit; } }`,
    ];
}

/**
 * Runs the masthead-buttons DOM pass (delegates to masthead.ts).
 *
 * @param ctx - The page context (settings + content locale for the button labels).
 */
function mastheadButtonsRun(ctx: PageCtx): void {
    hideMasthead(ctx.settings, ctx.locale);
}

/**
 * Masthead-buttons feature: custom topbar buttons + empty-notification hiding (DOM pass).
 *
 * * DOM-Fixture: __fixtures__/masthead.fixture.html (captured 2026-08-10 — injection points #container/#center/#end present; DOM run manually verified). Shadow-DOM-Grenze: ytd-masthead internals (buttons are inserted as light-DOM siblings of #start/#center/#end, not inside shadow).
 * ~ DECISION-LOG: separate left/right bars inserted as flex-children of #container (NOT inside
 *   #start/#buttons) — avoids Create-button conflict + Polymer re-render loops. Align via
 *   margin auto-trick to pull the bar toward the desired neighbor against #container's
 *   space-between. The replacement home button gets its OWN bar (before the left bar) so
 *   leftBarAlign cannot move it away from the native logo position; it is gated by
 *   leftEnabled only (design-contracts.md). Idempotency via hash to prevent re-inject loops on SPA nav.
 */
export const mastheadButtonsFeature: Feature = {
    id: "masthead-buttons",
    settingsPath: "styling.masthead",
    pages: {
        "*": { css: mastheadButtonsCss, run: mastheadButtonsRun, restore: restoreMasthead },
    },
    liveApplyKeys: [
        "styling.masthead.buttonsEnabled",
        "styling.masthead.leftEnabled",
        "styling.masthead.logoMode",
        "styling.masthead.stylingEnabled",
        "styling.masthead.rightEnabled",
        "styling.masthead.hideNotification",
        "styling.masthead.historyButton",
        "styling.masthead.subscriptionsButton",
        "styling.masthead.playlistsButton",
        "styling.masthead.watchLaterButton",
        "styling.masthead.likedVideosButton",
        "styling.masthead.myVideosButton",
        "styling.masthead.downloadsButton",
        "styling.masthead.settingsButton",
        "styling.masthead.buttonOrder",
        "styling.masthead.logoSpacing",
        "styling.masthead.buttonSpacing",
        "styling.masthead.rightSpacing",
        "styling.masthead.leftBarAlign",
        "styling.masthead.rightBarAlign",
    ],
};
