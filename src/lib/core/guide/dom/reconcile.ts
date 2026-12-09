import type { GuideSettings } from "../../settings";
import log, { SCOPES } from "../../log";
import { GUIDE_SCRIM_ATTR } from "../css";
import {
    COLLAPSER_ENTRY_SELECTOR,
    EXPANDER_ENTRY_SELECTOR,
    GUIDE_BUTTON_SCOPED_SELECTOR,
    GUIDE_BUTTON_SELECTOR,
} from "../entries/keys";
import { resolveGuide, type GuidePlan } from "../resolve";
import { reorderEntries, reorderGroups, restoreOrder } from "./reorder";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: guide DOM reconcile — idempotent, no state machine
// ─────────────────────────────────────────────────────────────────────────────
// * Every function is safe to call on every guide-scope mutation. There is no FSM, no
//   snapshot, and no per-pass "enter once" flag: the plan is derived from settings and the
//   DOM is brought into line with it.
//
// * YT attributes are written ONLY for `pinned` (force open) and `hidden` (force closed).
//   Every other mode leaves YT's own toggle untouched (CSS does the rest).
//
// * Forced writes are marker-tracked (`data-yt-tweaks-guide-forced`): leaving pinned/hidden
//   removes only what the extension added.
//
// * The scrim click delegates to YT's native hamburger — the native path stays the single
//   source of truth.

const MASTHEAD = "ytd-masthead";
const DRAWER = "tp-yt-app-drawer#guide";
const ATTR = "guide-persistent-and-visible";
const FORCED_ATTR = "data-yt-tweaks-guide-forced";
const EXPANDED_ATTR = "data-yt-tweaks-guide-expanded";
const AUTO_OPEN_KEY = "ytTweaksGuideOpenOnStart";

let autoOpenAttempted = false;
/** Per-renderer debounce for the collapse path (YT updates the title asynchronously). */
const collapsedAt = new WeakMap<Element, number>();

/**
 * Applies the guide plan to the DOM.
 *
 * @param g - The guide settings slice.
 */
export function reconcileGuide(g: GuideSettings): void {
    if (!g.enabled) {
        disposeGuide();
        return;
    }
    const plan = resolveGuide(g);
    reconcileScrim(plan);
    reconcileForced(plan);
    reconcileExpanders(plan);
    reorderGroups(g);
    reorderEntries(g);
    maybeOpenOnStart(g, plan);
}

/** Tears the extension-owned guide DOM down (kill-switch / feature disabled). */
export function disposeGuide(): void {
    removeScrim();
    releaseForced();
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(`[${EXPANDED_ATTR}]`))) {
        el.removeAttribute(EXPANDED_ATTR);
    }
    restoreOrder();
    autoOpenAttempted = false;
}

// ─── Scrim ───────────────────────────────────────────────────────────────────

/** Creates the scrim once for overlay presentations; removes it for every other mode. */
function reconcileScrim(plan: GuidePlan): void {
    if (!plan.overlay) {
        removeScrim();
        return;
    }
    if (document.querySelector(`[${GUIDE_SCRIM_ATTR}]`)) return;
    const app = document.querySelector<HTMLElement>("ytd-app");
    if (!app) return;
    const scrim = document.createElement("div");
    scrim.className = "yt-tweaks-guide-scrim";
    scrim.setAttribute(GUIDE_SCRIM_ATTR, "");
    scrim.setAttribute("aria-hidden", "true");
    scrim.addEventListener("click", closeGuideFromScrim);
    app.appendChild(scrim);
    log.debug(SCOPES.GUIDE, "overlay scrim created");
}

/** Removes every scrim node (non-overlay modes, disable, dispose). */
function removeScrim(): void {
    document.querySelectorAll<HTMLElement>(`[${GUIDE_SCRIM_ATTR}]`).forEach((el) => el.remove());
}

/** Scrim click → close the guide through YT's native toggle (attribute fallback). */
function closeGuideFromScrim(): void {
    // ! The drawer's own header carries a second `#guide-button` (outside `ytd-masthead`).
    //   Target the live masthead's hamburger explicitly, never "the first #guide-button".
    const button =
        document.querySelector<HTMLElement>(GUIDE_BUTTON_SCOPED_SELECTOR) ??
        document.querySelector<HTMLElement>(GUIDE_BUTTON_SELECTOR);
    if (button) {
        button.click();
        log.debug(SCOPES.GUIDE, "scrim click → native guide toggle");
        return;
    }
    document.querySelector<HTMLElement>(MASTHEAD)?.removeAttribute(ATTR);
    document.querySelector<HTMLElement>(DRAWER)?.removeAttribute("opened");
    log.debug(SCOPES.GUIDE, "scrim click → attribute fallback (no hamburger)");
}

// ─── Forced open/closed (pinned / hidden) ────────────────────────────────────

/** Applies or releases the forced open/closed state. */
function reconcileForced(plan: GuidePlan): void {
    if (plan.pinned) {
        forceOpen();
        return;
    }
    if (plan.hidden) {
        forceClosed();
        return;
    }
    releaseForced();
}

/** Forces the drawer open (pinned): masthead attribute + drawer opened/persistent. */
function forceOpen(): void {
    const app = document.querySelector<HTMLElement>("ytd-app");
    const masthead = document.querySelector<HTMLElement>(MASTHEAD);
    const drawer = document.querySelector<HTMLElement>(DRAWER);
    if (!app || !masthead || !drawer) return;
    // * Remember whether YT already had the guide open: leaving `pinned` must not close a
    //   guide the user had opened natively.
    const hadNative = masthead.hasAttribute(ATTR);
    if (!hadNative) masthead.setAttribute(ATTR, "");
    if (!drawer.hasAttribute("opened")) drawer.setAttribute("opened", "");
    if (!drawer.hasAttribute("persistent")) drawer.setAttribute("persistent", "");
    if (app.getAttribute(FORCED_ATTR) === null) {
        app.setAttribute(FORCED_ATTR, hadNative ? "open-existing" : "open");
        log.debug(SCOPES.GUIDE, "forced guide open (pinned)", { native: hadNative });
    }
}

/** Forces the drawer closed (hidden): remove masthead attribute + drawer opened/persistent. */
function forceClosed(): void {
    const app = document.querySelector<HTMLElement>("ytd-app");
    const masthead = document.querySelector<HTMLElement>(MASTHEAD);
    const drawer = document.querySelector<HTMLElement>(DRAWER);
    if (!app) return;
    // * Remember a natively open guide so leaving `hidden` restores it.
    const hadNative = masthead?.hasAttribute(ATTR) ?? false;
    masthead?.removeAttribute(ATTR);
    drawer?.removeAttribute("opened");
    drawer?.removeAttribute("persistent");
    if (app.getAttribute(FORCED_ATTR) === null) {
        app.setAttribute(FORCED_ATTR, hadNative ? "closed-existing" : "closed");
        log.debug(SCOPES.GUIDE, "forced guide closed (hidden)", { native: hadNative });
    }
}

/**
 * Releases the forced state.
 *
 * ! Only what the extension changed is undone:
 *   - `open`           → the extension added the open state → remove it.
 *   - `open-existing`  → YT already had it open → leave it.
 *   - `closed-existing`→ YT had it open before `hidden` → restore it.
 *   - `closed`         → nothing to restore.
 */
function releaseForced(): void {
    const app = document.querySelector<HTMLElement>("ytd-app");
    if (!app) return;
    const forced = app.getAttribute(FORCED_ATTR);
    const masthead = document.querySelector<HTMLElement>(MASTHEAD);
    const drawer = document.querySelector<HTMLElement>(DRAWER);
    if (forced === "open") {
        masthead?.removeAttribute(ATTR);
        drawer?.removeAttribute("opened");
        drawer?.removeAttribute("persistent");
        log.debug(SCOPES.GUIDE, "released forced guide open");
    } else if (forced === "closed-existing") {
        masthead?.setAttribute(ATTR, "");
        drawer?.setAttribute("opened", "");
        drawer?.setAttribute("persistent", "");
        log.debug(SCOPES.GUIDE, "restored natively open guide");
    }
    app.removeAttribute(FORCED_ATTR);
}

// ─── Expanders („Mehr anzeigen") ─────────────────────────────────────────────

/**
 * Expands or collapses the guide's inline expanders.
 *
 * * `#expander-item` / `#collapser-item` are IDs on the `ytd-guide-entry-renderer` (not on the
 *   anchor) — structural state detection replaces the localized title matching. A click is
 *   issued only when the state actually differs and the inner anchor has no `href`
 *   (navigation guard: Subscriptions' expander links to /feed/channels).
 */
function reconcileExpanders(plan: GuidePlan): void {
    const renderers = Array.from(document.querySelectorAll<HTMLElement>("ytd-guide-collapsible-entry-renderer"));
    for (const renderer of renderers) {
        const opener = renderer.querySelector<HTMLElement>(EXPANDER_ENTRY_SELECTOR);
        const closer = renderer.querySelector<HTMLElement>(COLLAPSER_ENTRY_SELECTOR);

        if (plan.showMoreDefault) {
            if (!opener || closer) continue;
            if (!isInlineExpander(opener)) continue;
            if (renderer.hasAttribute(EXPANDED_ATTR)) continue;
            renderer.setAttribute(EXPANDED_ATTR, "");
            clickEntry(opener);
            log.debug(SCOPES.GUIDE, "expanded guide section");
            continue;
        }

        // * showMoreDefault=false: only collapse what WE expanded (marker), rate-limited.
        if (!closer || !renderer.hasAttribute(EXPANDED_ATTR)) continue;
        if (!isInlineExpander(closer)) continue;
        const now = Date.now();
        if (now - (collapsedAt.get(renderer) ?? 0) < 1000) continue;
        collapsedAt.set(renderer, now);
        renderer.removeAttribute(EXPANDED_ATTR);
        clickEntry(closer);
        log.debug(SCOPES.GUIDE, "collapsed guide section");
    }
}

/** True when the expander entry toggles inline (its anchor has no navigation endpoint). */
function isInlineExpander(entry: HTMLElement): boolean {
    const anchor = entry.querySelector<HTMLAnchorElement>("a");
    return anchor !== null && !anchor.hasAttribute("href");
}

/** Clicks the entry's anchor (the handler lives there), falling back to the entry itself. */
function clickEntry(entry: HTMLElement): void {
    const anchor = entry.querySelector<HTMLAnchorElement>("a");
    (anchor ?? entry).click();
}

// ─── Open on start ───────────────────────────────────────────────────────────

/**
 * Opens the guide once per session when `openOnStart` is set.
 *
 * * Only for drawer surfaces with a native launcher and only while the drawer is closed.
 *   Uses YT's native hamburger click; no attribute poking.
 */
function maybeOpenOnStart(g: GuideSettings, plan: GuidePlan): void {
    if (!plan.openOnStart || autoOpenAttempted || plan.hidden || plan.standard) return;
    if (plan.launcher !== "native" || plan.pinned) return;
    autoOpenAttempted = true;
    try {
        if (sessionStorage.getItem(AUTO_OPEN_KEY) === "1") return;
        sessionStorage.setItem(AUTO_OPEN_KEY, "1");
    } catch {
        // * Storage unavailable — the page-level flag already guarantees once per page load.
    }
    setTimeout(() => {
        const current = resolveGuide(g);
        if (!current.drawerSurface || current.pinned) return;
        const drawer = document.querySelector<HTMLElement>(DRAWER);
        if (!drawer || drawer.hasAttribute("opened")) return;
        const button = document.querySelector<HTMLElement>(GUIDE_BUTTON_SELECTOR);
        if (!button) return;
        button.click();
        log.debug(SCOPES.GUIDE, "opened guide (openOnStart)");
    }, 600);
}
