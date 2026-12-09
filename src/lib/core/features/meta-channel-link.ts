import type { Feature, ValidationError } from "../feature.types";
import type { PageCtx } from "../page";
import type { MetaChannelLinkSettings } from "../settings";
import { restoreMetaChannelLink, runMetaChannelLink } from "../meta-channel-link";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: meta-channel-link feature — row hover highlight + channel navigation
// ─────────────────────────────────────────────────────────────────────────────
// * Wires the DOM pass/delegation from core/meta-channel-link.ts into the registry.
// * Declared on "*": the marker selectors are self-limiting, and a wildcard avoids a stale
//   document listener after SPA navigation (the registry does not restore features on nav).
// * Hover is pure CSS on the metadata row itself — no marker, no :has(), no lockup lookup.
//   This guarantees the highlight even when the JS marker pass has not run (lazy render,
//   different lockup host, collab row without an avatar stack). Markers only drive clicks.

/**
 * Validates the metaChannelLink slice.
 *
 * @param slice - The metaChannelLink settings slice.
 * @returns Validation errors (empty when valid).
 */
function validateMetaChannelLink(slice: unknown): ValidationError[] {
    const s = slice as MetaChannelLinkSettings;
    if (typeof s?.enabled !== "boolean") {
        return [{ path: "metaChannelLink.enabled", message: "Must be a boolean" }];
    }
    return [];
}

/**
 * Builds the meta-channel-link CSS rules.
 *
 * @param slice - The metaChannelLink settings slice.
 * @returns CSS rule strings.
 */
function metaChannelLinkCss(slice: unknown): string[] {
    const s = slice as MetaChannelLinkSettings;
    if (!s?.enabled) return [];

    const metadata = ".ytLockupMetadataViewModelMetadata";
    const row = ".ytContentMetadataViewModelMetadataRow";
    const text = ".ytContentMetadataViewModelMetadataText";
    const base = `${metadata} ${row}:hover ${text}`;
    // * The theme prefix MUST be repeated for every selector in the list. Prefixing the
    //   joined string would scope only the first selector; the unscoped anchor variants
    //   from the later light rule would win in dark mode.
    const themed = (prefix: string): string =>
        `${prefix} ${base}, ${prefix} ${base} a, ${prefix} ${base} a *, ${prefix} ${base} *`;

    return [
        `${metadata} ${row} { cursor: pointer; }`,
        // * ! The primary custom property is NOT defined on every live page (verified via
        //   DevTools: getPropertyValue('--yt-spec-text-primary') === ""). A `currentColor`
        //   fallback would then repaint the existing gray — a no-op. Use YouTube's actual
        //   primary text colors per theme as the fallback.
        `${themed("html[dark]")} { color: var(--yt-spec-text-primary, #f1f1f1) !important; -webkit-text-fill-color: currentColor !important; }`,
        `${themed("html:not([dark])")} { color: var(--yt-spec-text-primary, #0f0f0f) !important; -webkit-text-fill-color: currentColor !important; }`,
    ];
}

/**
 * Runs the marker pass + listener installation for the current page.
 *
 * @param ctx - The page context.
 */
function runPage(ctx: PageCtx): void {
    runMetaChannelLink(ctx.settings);
}

/** Meta-channel-link feature: metadata row as a first-channel link. */
export const metaChannelLinkFeature: Feature = {
    id: "meta-channel-link",
    settingsPath: "metaChannelLink",
    pages: {
        "*": {
            css: metaChannelLinkCss,
            run: runPage,
            restore: restoreMetaChannelLink,
        },
    },
    liveApplyKeys: ["metaChannelLink.enabled"],
    areaKey: "zones.metaRow",
    validate: validateMetaChannelLink,
};
