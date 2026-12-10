import type { GuideSettings } from "../settings";
import type { PageType } from "../page";
import { GUIDE_GROUPS } from "../features/guide-groups";
import { resolveGuide, type GuidePlan } from "./resolve";
import { entryHideRule, groupHideRule } from "./entries/selectors";
import { COLLAPSER_ENTRY_SELECTOR, EXPANDER_ENTRY_SELECTOR, GUIDE_BUTTON_SELECTOR } from "./entries/keys";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: guide CSS — the single owner of every guide-surface rule
// ─────────────────────────────────────────────────────────────────────────────
// * One emitter, one offset rule per mode. No rule is produced by more than one branch:
//   the old "visibility owns padding-left:0, styling owns the preset offset" split is gone.
//
// * Offset policy:
//   - standard              → no offset rule (YT native; the mini-guide keeps its slot).
//   - hidden                → no guide surface, content offset 0.
//   - overlay (float)        → offset 0 permanently (content never reflows).
//   - docked                 → offset 0 while closed; explicit width offset while open.
//   - pinned                 → explicit width offset permanently.
//   ! The offset is written to ONE carrier pair: `#content` is zeroed and `#page-manager`
//     carries the offset. This removes both the mini-guide slot (72px) and any native
//     `#content` margin, without adding two offsets. `standard` never touches either node.
//
// * Hiding is CSS-only (see entries/selectors.ts) — no element is marked from JS.

/** Marker attribute of the extension-owned guide scrim (ADR 0001). */
export const GUIDE_SCRIM_ATTR = "data-yt-tweaks-guide-scrim";

const DRAWER = "tp-yt-app-drawer#guide";
const CONTAINER = `${DRAWER} #contentContainer`;
const CONTENT = "#page-manager";
const CONTENT_WRAPPER = "#content";
const MINI = "ytd-mini-guide-renderer";
const RENDERER = "ytd-guide-renderer";
/** YT's native expanded drawer width — used when no preset is selected. */
const NATIVE_WIDTH_PX = 240;
/** Masthead band height. YouTube's `--ytd-masthead-height` is page-inconsistent (absent on
 *  `/`), so the guide owns the literal instead of falling back per page. */
const MASTHEAD_H = 56;
/** One-pixel overlap under the masthead: a hard `56` boundary leaves a visible 1px seam
 *  (background showing through the sub-pixel edge). The panel starts 1px higher, hidden by
 *  the opaque masthead, so the surface touches it without a line. */
const SEAM_OVERLAP_PX = 1;
const GUIDE_TOP_PX = MASTHEAD_H - SEAM_OVERLAP_PX;
/** The scroller tucks under the masthead by this much so fractional zoom/border rounding cannot
 *  leave a 1px seam between the masthead and the panel (masthead layer 2020 paints over it). */
const MASTHEAD_OVERLAP_PX = 1;

/**
 * Builds all guide CSS rules for the current settings.
 *
 * @param g    - The guide settings slice.
 * @param page - The detected YouTube page (drawer-cap and page-specific rules).
 * @returns CSS rule strings (empty when the guide feature is disabled).
 */
export function guideCss(g: GuideSettings, page: PageType): string[] {
    if (!g.enabled) return [];
    const plan = resolveGuide(g);
    const rules: string[] = [];

    // ── Launcher ─────────────────────────────────────────────────────────────
    if (plan.launcher === "hidden") {
        rules.push(`${GUIDE_BUTTON_SELECTOR} { display: none !important; }`);
    }

    // ── Surface ──────────────────────────────────────────────────────────────
    if (!plan.standard) {
        // * Kill the mini-guide itself AND its reserved layout slot (the 72px rail). YT keeps
        //   the slot through this variable even when the renderer is display:none.
        rules.push(`${MINI} { display: none !important; }`);
        rules.push(`ytd-app { --ytd-mini-guide-width: 0px !important; }`);
    }
    if (plan.hidden) {
        rules.push(`${DRAWER} { display: none !important; }`);
        rules.push(...zeroOffsetRules(`ytd-app`));
    }

    // ── Width (styling — applies to standard too) ────────────────────────────
    // * The surface decides the content offset; the width itself is a styling tweak and must
    //   work in `standard` as well (otherwise the field is dead in the default surface).
    if (!plan.hidden && plan.widthPx !== null) {
        const px = plan.widthPx;
        rules.push(`ytd-app { --app-drawer-width: ${px}px !important; }`);
        rules.push(
            `${DRAWER}, ${CONTAINER}, ${RENDERER} { width: ${px}px !important; min-width: ${px}px !important; max-width: ${px}px !important; }`,
        );
    }

    if (plan.standard && plan.widthPx !== null) {
        // * Standard: only the OPEN drawer gets the preset offset; the collapsed mini-guide
        //   keeps YT's native 72px slot.
        rules.push(...offsetRules(`ytd-app:has(${DRAWER}[opened])`, plan.widthPx));
    }

    if (plan.drawerSurface) {
        // ── Drawer top: the live masthead is the only brand row ──────────────
        // * YouTube clones a brand header into the drawer (`#header` = #guide-button +
        //   ytd-topbar-logo-renderer). It is NOT a ytd-masthead, so no masthead rule can style
        //   it, and it duplicates/covers the user's configured top row. Hide it.
        // ! Target the BRAND row only. A bare `#guide #header` descendant match also hid every
        //   collapsible section header inside the drawer (e.g. "Mein YouTube" —
        //   `ytd-guide-collapsible-section-entry-renderer > div#header`), so that header
        //   vanished on drawer surfaces but stayed in `standard` (2026-12-09 report).
        rules.push(`${DRAWER} #header:has(#guide-button) { display: none !important; }`);

        // ── Drawer band: the extension owns one band below the masthead ───────
        // * Measured 2026-12-10 (drawer open, de-DE): YouTube's native reserve is
        //   LAYOUT-dependent, not always 0:
        //     wide desktop (1691px):  #guide top 56px,  #contentContainer padding 0 0 120 → net 56
        //     compact (907px):        #guide top -120px, #contentContainer padding 120 0 120 → net 0
        //   The bottom 120px is NOT reserved space: the native host extends 120px below the
        //   viewport (`bottom: -120px`) so its 120px bottom padding sits off-screen and the
        //   inner scroller ends at the viewport bottom. With the host normalized to the viewport,
        //   that padding shrinks the scroller by 120px (panel ended at 778px; 2026-12-10 report).
        //   `#guide-spacer` is height 0 in both layouts — it is not the carrier.
        // * The former scroller margin (`margin-top: 55`) assumed net 0 and therefore doubled the
        //   band in the wide layout (first entry at 111px; 2026-12-10 report). The extension now
        //   normalizes BOTH native halves and owns the band on the drawer host: host top 55,
        //   container padding 0. The height cap keeps the scrollbar at the viewport bottom.
        // * The live scroll container is `#guide-inner-content` (overflow-y auto, inside
        //   `#guide-content`, which only carries the float surface). Containment must sit on the
        //   node that actually scrolls.
        // ! Normalize host top AND both vertical container paddings together. Touching only one
        //   side pushes the panel behind the masthead or shortens it (the matrix above).
        // * Unscoped by `[opened]` so open/close cannot jump vertically; while closed the drawer
        //   is translated off-screen and the scrim is fixed to the viewport, so the geometry is
        //   not visible.
        rules.push(
            `${DRAWER} { top: ${GUIDE_TOP_PX}px !important; height: calc(100vh - ${GUIDE_TOP_PX}px) !important; }`,
        );
        rules.push(`${CONTAINER} { padding-top: 0 !important; padding-bottom: 0 !important; }`);
        rules.push(
            `${DRAWER} #guide-content { height: calc(100vh - ${GUIDE_TOP_PX}px) !important; overscroll-behavior: contain !important; }`,
        );
        rules.push(`${DRAWER} #guide-inner-content { overscroll-behavior: contain !important; }`);

        // ── Content stacking cap (non-watch pages) ───────────────────────────
        // * Home/feed pages own the sticky chip bar in the content layer; without the cap it
        //   can outrank the drawer and veil the first entry with its 56–112 band. Watch has no
        //   content-level chip bar. The bar raises itself only once sticky/frosted, so the
        //   isolation cap keeps every content-level stack below the drawer.
        if (page !== "watch") {
            rules.push(`ytd-app:has(${DRAWER}[opened]) ${CONTENT} { isolation: isolate !important; }`);
        }

        // ── Offset / overlay ─────────────────────────────────────────────────
        if (plan.overlay) {
            rules.push(...zeroOffsetRules(`ytd-app`));
            rules.push(`${DRAWER} { z-index: 2010 !important; }`);
            // * The content stacking cap above already covers the chip bar for this surface.
            rules.push(`${DRAWER} #scrim { display: none !important; }`);
            rules.push(...scrimRules());
        } else if (plan.pinned) {
            // * Pinned: always offset by the effective width (native 240 when no preset).
            rules.push(`${DRAWER} { z-index: 2015 !important; }`);
            rules.push(...offsetRules(`ytd-app`, plan.widthPx ?? NATIVE_WIDTH_PX));
        } else {
            // * Docked: closed → 0; open → effective width.
            rules.push(`${DRAWER} { z-index: 2015 !important; }`);
            rules.push(
                `ytd-app:not(:has(${DRAWER}[opened])) ${CONTENT_WRAPPER}, ytd-app:not(:has(${DRAWER}[opened])) ${CONTENT} { padding-left: 0 !important; margin-left: 0 !important; }`,
            );
            rules.push(...offsetRules(`ytd-app:has(${DRAWER}[opened])`, plan.widthPx ?? NATIVE_WIDTH_PX));
        }

        // ── Masthead backdrop pin (every drawer surface) ──────────────────────
        // * `#frosted-glass` is 112 px (masthead 56 + native chip bar 56) and lives in the
        //   masthead layer (2020) — above the panel once the drawer sits below the masthead
        //   (docked/pinned 2015, float 2010). While the drawer is open it would veil the panel
        //   top at 56–112 (the first entry). Pin it to the masthead height only in this state,
        //   so the drawer top and the chips render like `standard`; closed stays native.
        rules.push(
            `ytd-app:has(${DRAWER}[opened]) #frosted-glass { height: ${MASTHEAD_H}px !important; min-height: 0 !important; max-height: ${MASTHEAD_H}px !important; }`,
        );
        // ── Float look ───────────────────────────────────────────────────────
        // * The drawer host can span the viewport, so a surface on it would veil the whole page
        //   (chips included) and blur the masthead area. The surface therefore belongs to the
        //   panel, never to the host.
        // * The renderer is the *scrolling content*: a surface there moves with vertical
        //   scroll/overscroll and exposes the page behind it (2026-12-10 report: the panel turns
        //   into a shifted rectangle on touch drag). The milky background + blur live on the
        //   scroll port (`#guide-content`), which fills the band and does not move with its
        //   content; `overscroll-behavior: contain` (drawer band block) also stops chaining to
        //   the page behind.
        if (plan.presentation === "float") {
            rules.push(
                `${DRAWER}[opened] { background: transparent !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }`,
            );
            rules.push(`${DRAWER}[opened] #contentContainer { background: transparent !important; }`);
            rules.push(
                `${DRAWER}[opened] ${RENDERER} { background-color: transparent !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }`,
            );
            rules.push(
                `${DRAWER}[opened] #guide-content { background-color: color-mix(in srgb, var(--yt-spec-base-background, #0f0f0f) 75%, transparent) !important; -webkit-backdrop-filter: blur(12px) !important; backdrop-filter: blur(12px) !important; }`,
            );
            // * Outside-click: the drawer host still spans the whole viewport. With
            //   `pointer-events: auto` it swallows every click before the scrim (z 2009), so
            //   the gray main area never closes the drawer (live probe 2026-12-01:
            //   elementFromPoint over the gray area returned tp-yt-app-drawer#guide). The host
            //   passes through; the panel opts back in.
            rules.push(`${DRAWER}[opened] { pointer-events: none !important; }`);
            rules.push(`${DRAWER}[opened] #contentContainer { pointer-events: auto !important; }`);
        }
    }

    // ── Mini-guide text (standard only) ──────────────────────────────────────
    if (plan.standard && plan.miniGuideIconOnly) {
        // ! Specificity: the `#endpoint` variant wins over YT's ShadyCSS rule; the plain
        //   `.title` variant keeps the behavior when the anchor id differs.
        rules.push(
            `ytd-mini-guide-entry-renderer #endpoint .title, ytd-mini-guide-entry-renderer .title { display: none !important; }`,
        );
        rules.push(`ytd-mini-guide-entry-renderer tp-yt-paper-tooltip { display: none !important; }`);
    }

    // ── Expanded-guide styling ───────────────────────────────────────────────
    if (!plan.showFooter) {
        rules.push(`${RENDERER} #footer { display: none !important; }`);
    }

    // * Drawer brand copy (design-contracts.md): drawer surfaces hide the drawer's own `#header`
    //   (see the drawer-surface block above) — the live masthead is the only brand row. This
    //   rule only hides the extension's own masthead bars inside the drawer, so their buttons
    //   cannot appear twice when YT clones the masthead into the drawer.
    rules.push(
        `${DRAWER} #yt-tweaks-leftbar, ${DRAWER} #yt-tweaks-rightbar, ${DRAWER} #yt-tweaks-homebar { display: none !important; }`,
    );

    // ── "Mehr anzeigen" button ───────────────────────────────────────────────
    if (!plan.showMoreButton) {
        rules.push(`${EXPANDER_ENTRY_SELECTOR}, ${COLLAPSER_ENTRY_SELECTOR} { display: none !important; }`);
    }

    // ── Entries + groups (CSS-only hiding) ───────────────────────────────────
    for (const [key, hidden] of Object.entries(g.entries.hidden)) {
        if (!hidden) continue;
        const rule = entryHideRule(key);
        if (rule) rules.push(rule);
    }
    for (const [groupId, hidden] of Object.entries(g.entries.groups.hidden)) {
        if (!hidden) continue;
        const rule = groupHideRule(groupId);
        if (rule) rules.push(rule);
    }
    // * Empty sections: every KNOWN entry of the group is hidden → hide the section.
    //   Dynamic, untracked entries (e.g. subscribed channels) keep a section visible — a
    //   documented boundary, because CSS cannot test computed visibility.
    for (const group of GUIDE_GROUPS) {
        if (g.entries.groups.hidden[group.id]) continue;
        const allHidden = group.entryKeys.length > 0 && group.entryKeys.every((key) => g.entries.hidden[key]);
        if (!allHidden) continue;
        const rule = groupHideRule(group.id);
        if (rule) rules.push(rule);
    }

    return rules;
}

/**
 * Zeroes both content-offset carriers.
 *
 * * `#content` is the wrapper that reserves the mini-guide slot; `#page-manager` is the
 *   native content offset. Zeroing both is safe for "no offset" states and removes the
 *   reserved rail regardless of which node carries it on the current YT build.
 *
 * @param scope - Selector prefix (e.g. `ytd-app` or a state selector).
 * @returns CSS rule strings.
 */
function zeroOffsetRules(scope: string): string[] {
    return [
        `${scope} ${CONTENT_WRAPPER}, ${scope} ${CONTENT} { padding-left: 0 !important; margin-left: 0 !important; }`,
    ];
}

/**
 * Writes the content offset to ONE carrier pair.
 *
 * * `#content` is zeroed; `#page-manager` carries exactly one offset property (`padding-left`).
 *   Never both padding and margin on the same node — that doubles the offset.
 *
 * @param scope - Selector prefix (e.g. a drawer-state selector).
 * @param px    - The effective drawer width in CSS pixels.
 * @returns CSS rule strings.
 */
function offsetRules(scope: string, px: number): string[] {
    return [
        `${scope} ${CONTENT_WRAPPER} { padding-left: 0 !important; margin-left: 0 !important; }`,
        `${scope} ${CONTENT} { padding-left: ${px}px !important; margin-left: 0 !important; }`,
    ];
}

/**
 * Scrim rules for overlay presentations.
 *
 * * Visibility is pure CSS (`:has(#guide[opened])`) — no observer and no state flag.
 */
function scrimRules(): string[] {
    return [
        `[${GUIDE_SCRIM_ATTR}] { position: fixed !important; top: ${MASTHEAD_H}px !important; right: 0 !important; bottom: 0 !important; left: 0 !important; z-index: 2009 !important; background: rgba(0, 0, 0, 0.25) !important; cursor: pointer !important; display: none !important; }`,
        `ytd-app:has(${DRAWER}[opened]) [${GUIDE_SCRIM_ATTR}] { display: block !important; }`,
    ];
}

/** Exposed for tests: the resolved plan of a settings slice. */
export function planOf(g: GuideSettings): GuidePlan {
    return resolveGuide(g);
}
