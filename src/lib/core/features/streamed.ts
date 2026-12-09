import type { Feature } from "../feature.types";
import { runStreamed, restoreStreamed, streamedCss } from "../streamed";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: streamed feature — remove "gestreamt" + antenna icon in the duration chip
// ─────────────────────────────────────────────────────────────────────────────
// * Depends on text-shorten: the text pass classifies streamed entries, removes the
//   word and sets data-yt-tweaks-streamed. This feature only inserts/removes the antenna
//   icon in the thumbnail duration chip.
// * Run order: text-shorten MUST execute first (registration order below).
// * Same SIX pages as text-shorten (incl. history) — the streamed word is removed wherever
//   text-shorten runs; without the icon registration on a page the marker would be left
//   without its antenna replacement (KON-1).
// * Behavior-only feature: it owns no settings slice; the badges zone is the off switch
//   (design-contracts.md).

/**
 * Runs the antenna-icon pass (delegates to streamed.ts).
 */
function streamedRun(): void {
    runStreamed();
}

/**
 * Streamed-entry feature: antenna icon in the thumbnail duration chip.
 *
 * * Text ownership stays in text.ts (original text + word removal); this feature only
 *   owns the icon DOM and its CSS. Always integrated while the badges zone is on
 *   (design-contracts.md).
 * ~ DECISION-LOG: text-word detection (de suffix / en prefix) with a badge hook; see
 *   design-contracts.md. Both the antenna and the auto-sync icon may coexist in one chip.
 */
export const streamedFeature: Feature = {
    id: "streamed",
    areaKey: "zones.badges",
    pages: {
        home: { css: streamedCss, run: streamedRun, restore: restoreStreamed },
        subscriptions: { css: streamedCss, run: streamedRun, restore: restoreStreamed },
        channel: { css: streamedCss, run: streamedRun, restore: restoreStreamed },
        search: { css: streamedCss, run: streamedRun, restore: restoreStreamed },
        watch: { css: streamedCss, run: streamedRun, restore: restoreStreamed },
        // * text-shorten also runs on history and strips the word — the antenna must exist there.
        history: { css: streamedCss, run: streamedRun, restore: restoreStreamed },
    },
    liveApplyKeys: [],
};
