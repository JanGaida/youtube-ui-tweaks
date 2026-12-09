import type { GuideSettings, GuideSurface, GuidePresentation, GuideLauncher } from "../settings";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: resolve — guide settings → one effective plan
// ─────────────────────────────────────────────────────────────────────────────
// * Single source of truth for the surface/presentation/launcher matrix. The plan is the
//   only input of the CSS emitter and the DOM reconciler; neither re-derives semantics.
//
// * Invariants (UI locks them, imports are clamped here):
//   1. surface=standard      → no guide-surface mutation; presentation is ignored.
//   2. surface=hidden        → launcher hidden, no drawer/mini-guide.
//   3. drawer surfaces       → launcher=hidden implies presentation=pinned.
//   4. presentation=pinned   → launcher=hidden (no toggle).
//   ! No hideHamburger fallback anymore — the invalid combination is resolved, not logged.

/** Width of each non-default preset in CSS pixels. */
const PRESET_PX: Record<"compact" | "large", number> = {
    compact: 200,
    large: 280,
};

const SURFACES: ReadonlySet<string> = new Set(["standard", "drawer-only", "hidden"]);
const PRESENTATIONS: ReadonlySet<string> = new Set(["docked", "float", "pinned"]);
const LAUNCHERS: ReadonlySet<string> = new Set(["native", "hidden"]);

/** Effective, fully resolved guide plan. */
export interface GuidePlan {
    surface: GuideSurface;
    presentation: GuidePresentation;
    launcher: GuideLauncher;
    openOnStart: boolean;
    /** Drawer width in px, or null for YT-native (240px). */
    widthPx: number | null;
    showFooter: boolean;
    miniGuideIconOnly: boolean;
    showMoreButton: boolean;
    showMoreDefault: boolean;
    /** True when the surface presents the native guide untouched. */
    standard: boolean;
    /** True when no guide surface is presented at all. */
    hidden: boolean;
    /** True for drawer-only (the mini-guide is suppressed). */
    drawerSurface: boolean;
    /** True for float (drawer floats above the content, content width untouched). */
    overlay: boolean;
    /** True for docked/pinned (content is offset by the drawer width). */
    docked: boolean;
    /** True when the drawer is forced open (no toggle). */
    pinned: boolean;
    /** True when at least one stored combination was clamped to satisfy an invariant. */
    clamped: boolean;
}

/**
 * Resolves the stored guide settings into one effective plan.
 *
 * @param g - The guide settings slice.
 * @returns The resolved plan.
 */
export function resolveGuide(g: GuideSettings): GuidePlan {
    // ! Unknown values (stale import, hand-edited JSON) must never produce a half-applied
    //   surface: fall back to the safest state (native) and clamp the rest.
    let surface = SURFACES.has(g.surface) ? g.surface : "standard";
    let presentation = PRESENTATIONS.has(g.presentation) ? g.presentation : "docked";
    let launcher = LAUNCHERS.has(g.launcher) ? g.launcher : "native";
    let clamped = !SURFACES.has(g.surface) || !PRESENTATIONS.has(g.presentation) || !LAUNCHERS.has(g.launcher);

    if (surface === "hidden") {
        // * No surface → no trigger, presentation is irrelevant.
        if (launcher !== "hidden") {
            launcher = "hidden";
            clamped = true;
        }
        presentation = "docked";
    } else if (surface === "standard") {
        // * YT owns the open/closed behavior; the presentation axis is inert.
        presentation = "docked";
    } else {
        // * Drawer-based surface: a drawer without a trigger can never be opened.
        if (launcher === "hidden" && presentation !== "pinned") {
            presentation = "pinned";
            clamped = true;
        }
        if (presentation === "pinned" && launcher !== "hidden") {
            launcher = "hidden";
            clamped = true;
        }
    }

    const standard = surface === "standard";
    const hidden = surface === "hidden";
    const drawerSurface = surface === "drawer-only";
    const overlay = drawerSurface && presentation === "float";
    const pinned = drawerSurface && presentation === "pinned";
    const docked = drawerSurface && (presentation === "docked" || pinned);
    const showMoreButton = g.showMoreButton ?? true;
    const showMoreDefaultStored = g.showMoreDefault ?? true;
    const showMoreDefault = showMoreDefaultStored && showMoreButton;

    if (showMoreDefaultStored && !showMoreButton) {
        clamped = true;
    }

    return {
        surface,
        presentation,
        launcher,
        openOnStart: g.openOnStart,
        widthPx: g.width === "default" ? null : PRESET_PX[g.width],
        showFooter: g.showFooter,
        miniGuideIconOnly: g.miniGuide?.iconOnly ?? true,
        showMoreButton,
        showMoreDefault,
        standard,
        hidden,
        drawerSurface,
        overlay,
        docked,
        pinned,
        clamped,
    };
}
