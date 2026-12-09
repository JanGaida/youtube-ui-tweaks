import type { Feature } from "../feature.types";
import type { PageCtx } from "../page";
import {
    WATCH_ACTIONS_GAP_DEFAULT,
    WATCH_ACTIONS_GAP_MAX,
    WATCH_ACTIONS_GAP_MIN,
    type WatchPageSettings,
    type WatchDescriptionLines,
} from "../settings";
import { createSvgIcon } from "../icons-dom";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: watch-page feature — ytd-watch-metadata layout tweaks (watch page only)
// ─────────────────────────────────────────────────────────────────────────────
// * CSS: action-bar alignment, hide member-button, like/dislike block, download button,
//   Super Thanks button, description line-count override (all pure CSS, re-render-safe
//   !important).
// * JS DOM-pass: hide Share/Save buttons via locale-aware aria-label match
//   (no stable non-localized class — language-dependent, analog LOCALE_PATTERNS),
//   and install a single capture click-listener on `document` that toggles the
//   description expand/collapse (links & buttons excluded). Delegation on `document`
//   survives Polymer re-renders of `#description` (a per-element marker listener was
//   lost on re-render). The observer re-applies the Share/Save marker pass (analog
//   masthead-buttons); the click-fold listener is idempotent (live-ref guard).
// * Chat replay: replace the teaser carousel with an icon action button after
//   like/dislike; the click calls YouTube's own `ytd-live-chat-frame#chat.onShowHideChat()`
//   (the native show/hide toggle) — no own show/hide state.

const HIDDEN_ATTR = "data-yt-tweaks-watch-hidden";
/** Marks the injected chat-replay action button (re-render-safe, one per action bar). */
const CHAT_REPLAY_BUTTON_ATTR = "data-yt-tweaks-chat-replay-button";
/** Marks the teaser carousel that hosts the chat-replay teaser (CSS hides it). */
const CHAT_REPLAY_TEASER_ATTR = "data-yt-tweaks-chat-teaser";
/** Chat-bubble icon path prefix — identifies the replay teaser without locale text. */
const CHAT_ICON_PATH_PREFIX = "M16 2H4a3 3 0 00-3 3v8";
/** Native action-bar icon-button classes (same shape as YouTube's Share button). */
const CHAT_BUTTON_CLASS =
    "ytSpecButtonShapeNextHost ytSpecButtonShapeNextText ytSpecButtonShapeNextOverlay " +
    "ytSpecButtonShapeNextSizeS ytSpecButtonShapeNextIconButton ytSpecButtonShapeNextOverrideSmallSizeIcon " +
    "ytSpecButtonShapeNextEnableBackdropFilterExperiment ytSpecButtonShapeNextMainstageIconSize " +
    "ytSpecButtonShapeNextMainstagePadding";
/** YouTube's chat-bubble icon path (provided by the native teaser). */
const CHAT_ICON_PATH =
    CHAT_ICON_PATH_PREFIX +
    "a3 3 0 003 3h1v2.14a.8.8 0 001.188.7L11.3 16H16a3 3 0 003-3V5a3 3 0 00-3-3ZM4 4h12a1 1 0 011 1v8a1 1 0 01-1 1h-5.218l-.452.252L7 16.1V14H4a1 1 0 01-1-1V5a1 1 0 011-1Zm17 2.174A3 3 0 0123 9v8a3 3 0 01-2.846 2.996L20 20v2.14a.8.8 0 01-1.189.7L13.701 20H8.216l3.6-2h2.402l.453.252L18 20.101V18.05l1.95-.05.113-.003A1 1 0 0021 17V6.174Z";

/** Native chat toggle labels (content locale; fallback: en). */
const CHAT_REPLAY_LABELS: Record<string, { show: string; hide: string }> = {
    de: { show: "Chatwiedergabe anzeigen", hide: "Chatwiedergabe ausblenden" },
    en: { show: "Show chat replay", hide: "Hide chat replay" },
};

// * Cinema expanded pre-apply: remember the last cinema (theater) state so the next load can
//   enter the native theater layout immediately instead of waiting for YouTube's delayed
//   restore (observed ~0.5-1 s). Stored in a dedicated GM key, not in user settings.
const CINEMA_LAST_ACTIVE_KEY = "ytTweaksCinemaLastActive";
/** Cached last cinema state (null = not read yet this session). */
let cinemaLastActive: boolean | null = null;
/** Whether theater was observed ON during this page session (guards the on→off clear). */
let cinemaSawTheater = false;

/** Reads the persisted last-cinema flag (false when storage is unavailable). */
function readCinemaLastActive(): boolean {
    try {
        if (typeof GM_getValue !== "function") return false;
        const raw = GM_getValue<string>(CINEMA_LAST_ACTIVE_KEY, "0");
        return raw === "1" || String(raw) === "true";
    } catch {
        return false;
    }
}

/** Persists the last-cinema flag (best-effort; storage failure is non-fatal). */
function writeCinemaLastActive(value: boolean): void {
    try {
        if (typeof GM_setValue === "function") GM_setValue(CINEMA_LAST_ACTIVE_KEY, value ? "1" : "0");
    } catch {
        // * Non-fatal: without storage the feature falls back to YouTube's own restore timing.
    }
}

/** Subset of the `ytd-live-chat-frame` API the feature reads/calls. */
interface LiveChatFrameElement extends HTMLElement {
    collapsed?: boolean;
    data?: {
        liveChatRenderer?: { isReplay?: boolean };
        conversationBarRenderer?: { availabilityMessage?: unknown };
    };
    onShowHideChat?: () => void;
}

let chatFrameRef: LiveChatFrameElement | null = null;
let chatFrameListener: (() => void) | null = null;
let chatReplayLocale = "en";

// * Locale-aware aria-label sets for Share / Save buttons (no stable non-localized
//   class exists). Fallback: "en" (same policy as the GUI locale fallback).
//   ! When YouTube changes these labels or adds a new GUI language, extend here.
const ACTION_LABELS: Record<string, { share: string[]; save: string[] }> = {
    de: {
        share: ["Teilen"],
        save: ["Zu Playlist hinzufügen", "Speichern"],
    },
    en: {
        share: ["Share"],
        save: ["Save to playlist", "Save"],
    },
};

/** Description line-count → max-height (2rem per line, YT's #snippet line-height). */
const DESC_LINES_HEIGHT: Record<WatchDescriptionLines, string> = {
    "2": "4rem",
    "3": "6rem",
    "4": "8rem",
    "5": "10rem",
};

/**
 * Builds the watch-page CSS rules from the settings slice (pure CSS, re-render-safe).
 *
 * - actionsAlign "left" → `#top-row` flex-start + `actionsGap` column-gap, owner grow and
 *   right margin cleared, actions fixed; "right" emits no rule (YouTube-native).
 * - hideLikeDislike → `segmented-like-dislike-button-view-model` display:none.
 * - downloadButton "verstecken" → `ytd-download-button-renderer` display:none
 *   (language-independent custom element).
 * - thanksButton "verstecken" → `yt-button-view-model:has(button[aria-label="Thanks"])`
 *   display:none (`:has()` on the non-localized aria-label; language-independent, pure CSS).
 * - descriptionClickFold → theme-color hover on the expanded description box (CSS) +
 *   capture click-listener on `document` that toggles expand/collapse (JS DOM-pass).
 *   ! The hover rule reuses YT's own `--yt-saturated-raised-background` (the per-video
 *   ambient/theme color) and mirrors YT's native collapsed-hover rule for the expanded
 *   state — no `opacity:1` overlay hack (that produced a full-white, text-hiding box).
 * - descriptionLines → `#snippet` max-height override (skipped for "3" = YT-native).
 * - cinemaExpanded → theater player height forced to `calc(100vh - var(--ytd-masthead-height,
 *   56px))` (masthead visible, content below); the inner video box is forced to 100 % too.
 *   Scoped to `[theater]:not([fullscreen])`.
 *
 * @param slice - The watch-page settings slice.
 * @returns CSS rule strings.
 */
function watchPageCss(slice: unknown): string[] {
    const s = slice as WatchPageSettings;
    if (!s.enabled) return [];
    const rules: string[] = [];
    // * Action-bar alignment: "right" is YouTube-native (no rule). "left" packs the owner
    //   block and the actions at the start of #top-row; flex:0 1 auto stops the owner from
    //   growing, the margin resets neutralize a native auto-margin/space-between push, and
    //   actionsGap controls the remaining distance (0 = both groups touch).
    if (s.actionsAlign === "left") {
        const gap = Math.round(
            Number.isFinite(s.actionsGap)
                ? Math.min(WATCH_ACTIONS_GAP_MAX, Math.max(WATCH_ACTIONS_GAP_MIN, s.actionsGap))
                : WATCH_ACTIONS_GAP_DEFAULT,
        );
        rules.push(
            `ytd-watch-metadata #top-row { justify-content: flex-start !important; column-gap: ${gap}px !important; }`,
            `ytd-watch-metadata #top-row #owner { flex: 0 1 auto !important; margin-right: 0 !important; }`,
            `ytd-watch-metadata #top-row #actions { flex: 0 0 auto !important; margin-left: 0 !important; }`,
        );
    }
    if (s.hideLikeDislike) {
        rules.push(
            `ytd-watch-metadata #actions segmented-like-dislike-button-view-model { display: none !important; }`,
        );
    }
    if (s.downloadButton === "verstecken") {
        rules.push(
            `ytd-watch-metadata #actions #flexible-item-buttons ytd-download-button-renderer { display: none !important; }`,
        );
    }
    // * Thanks: `aria-label="Thanks"` is NOT localized (verified live on de-DE 2026-11-13),
    //   so no locale map is needed — pure CSS :has() on the label, re-render-safe.
    //   ! Update the selector if YouTube renames or localizes the label.
    if (s.thanksButton === "verstecken") {
        rules.push(
            `ytd-watch-metadata #actions yt-button-view-model:has(button[aria-label="Thanks"]) { display: none !important; }`,
        );
    }
    // * Share/Save hide: JS pass only sets the marker (below); CSS hides the marked host.
    //   ! Inline display:none gets clobbered by Polymer's style binding on re-render, so the
    //   hide must come from a CSS attribute-selector rule (re-render-safe; marker persists on
    //   the host unless YT replaces the whole element, which the observer re-marks).
    if (s.shareButton === "verstecken" || s.saveButton === "verstecken") {
        rules.push(`yt-button-view-model[${HIDDEN_ATTR}] { display: none !important; }`);
    }
    if (s.descriptionClickFold) {
        // * Mirror YT's native collapsed-hover rule for the expanded state. YT native only
        //   highlights the box when `ytd-watch-metadata[description-collapsed] #description:hover`
        //   (sets background to `--yt-saturated-raised-background`, the per-video ambient/theme
        //   color — e.g. green/red sampled from the thumbnail). The expanded box has no such rule,
        //   so we add the symmetric `:not([description-collapsed])` variant reusing the same
        //   custom property + the same fallback YT uses for the collapsed state.
        //   ! The old approach forced `yt-interaction .stroke/.fill opacity:1` — that showed the
        //   white interaction overlay at full opacity, hiding all text (Bug 1). Reusing YT's own
        //   background custom property keeps text visible and matches the themed color exactly.
        rules.push(
            `ytd-watch-metadata:not([description-collapsed]) #description:hover { background: var(--yt-saturated-raised-background, var(--t7f4f2c6d54836ce0)) !important; }`,
        );
    }
    if (s.descriptionLines !== "3") {
        const h = DESC_LINES_HEIGHT[s.descriptionLines];
        if (h) {
            rules.push(
                `ytd-watch-metadata[description-collapsed] #description ytd-text-inline-expander #snippet { max-height: ${h} !important; }`,
            );
        }
    }
    // * Chat replay: the JS pass marks the teaser carousel only after the action button is in
    //   place (never hide the panel without a working replacement).
    if (s.chatReplayButton) {
        rules.push(`ytd-watch-metadata #teaser-carousel[${CHAT_REPLAY_TEASER_ATTR}] { display: none !important; }`);
    }
    // * Cinema expanded: while the page is in YouTube's theater mode, force the player height to
    //   the area below the masthead (near-fullscreen with the header visible; content scrolls
    //   below). Width stays the native full-bleed 100% — forcing 100vw could add a horizontal
    //   scrollbar when the page has a vertical scrollbar.
    //   ! `:not([fullscreen])` keeps real fullscreen (F) untouched; the rule only exists while
    //   theater is active, so non-theater layouts are unaffected.
    if (s.cinemaExpanded) {
        const gate = ":is(ytd-watch-flexy, ytd-watch-grid)[theater]:not([fullscreen])";
        const height = "calc(100vh - var(--ytd-masthead-height, 56px))";
        rules.push(
            `${gate} #full-bleed-container { height: ${height} !important; max-height: none !important; }`,
            `${gate} #movie_player { height: 100% !important; }`,
            // * Growing only the outer full-bleed box leaves the <video> small: YouTube's player
            //   JS sizes the INNER video box to the old 16:9 pixel area. Force the inner container
            //   and the video element to fill the enlarged box; object-fit:contain keeps the
            //   aspect ratio (side bars are expected when the box is wider than 16:9).
            `${gate} #movie_player .html5-video-container { width: 100% !important; height: 100% !important; left: 0 !important; top: 0 !important; transform: none !important; }`,
            `${gate} #movie_player video.html5-main-video { width: 100% !important; height: 100% !important; left: 0 !important; top: 0 !important; transform: none !important; object-fit: contain !important; }`,
        );
    }
    return rules;
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: DOM-pass — Share/Save hide (locale-aware) + description click-fold
// ─────────────────────────────────────────────────────────────────────────────

// * Single capture click-listener installed on `document` for description click-fold.
//   ! A per-element listener keyed off a marker attribute (the previous approach) was lost every
//   time Polymer re-rendered `#description` (the marker + the listener vanished together), leaving
//   clicks dead in the expanded state until the observer re-ran — an unreliable timing window.
//   Delegating on `document` is re-render-immune (`document` is never replaced by Polymer) and
//   costs one global listener instead of one-per-description. The handler checks whether the click
//   landed inside `ytd-watch-metadata #description` and excludes links/buttons.
let descFoldListener: ((e: Event) => void) | null = null;

/**
 * Resolves the action-label set for a locale (fallback: "en").
 *
 * @param locale - The content locale (e.g. "de", "en").
 * @returns The share/save label arrays.
 */
function resolveLabels(locale: string): { share: string[]; save: string[] } {
    return ACTION_LABELS[locale] ?? ACTION_LABELS.en;
}

/**
 * Marks a button-view-model (via attribute) whose inner button aria-label matches one
 * of the given labels. Hiding is done by a CSS attribute-selector rule (re-render-safe
 * — inline display:none gets clobbered by Polymer's style binding on re-render).
 *
 * @param container - The container to scan within.
 * @param labels    - The accepted aria-label strings.
 */
function hideByAriaLabel(container: Element, labels: string[]): void {
    const labelSet = new Set(labels);
    for (const vm of container.querySelectorAll("yt-button-view-model")) {
        const btn = vm.querySelector("button[aria-label]");
        if (!btn) continue;
        const aria = btn.getAttribute("aria-label") ?? "";
        if (labelSet.has(aria)) {
            vm.setAttribute(HIDDEN_ATTR, "");
        }
    }
}

/**
 * Runs the Share/Save hide pass (Teilen in #top-level-buttons-computed, Speichern in
 * #flexible-item-buttons). Download is CSS-only (language-independent).
 *
 * @param ctx - The page context.
 */
function hideActionButtons(ctx: PageCtx): void {
    const s = ctx.settings.watchPage;
    if (!s.enabled) return;
    if (s.shareButton !== "verstecken" && s.saveButton !== "verstecken") return;
    const labels = resolveLabels(ctx.locale);
    for (const actions of document.querySelectorAll("ytd-watch-metadata #actions")) {
        if (s.shareButton === "verstecken") {
            const top = actions.querySelector("#top-level-buttons-computed");
            if (top) hideByAriaLabel(top, labels.share);
        }
        if (s.saveButton === "verstecken") {
            const flex = actions.querySelector("#flexible-item-buttons");
            if (flex) hideByAriaLabel(flex, labels.save);
        }
    }
}

/**
 * Dispatches a synthetic pointer gesture (pointerdown → pointerup → click) onto a
 * tp-yt-paper-button so Polymer's `on-tap` gesture recognizer fires. A bare
 * `.click()` is ignored by Polymer (it tracks pointer events, not synthetic clicks).
 *
 * @param btn - The tp-yt-paper-button (#expand / #collapse) to tap.
 */
function tapPolymerButton(btn: HTMLElement): void {
    const opts: PointerEventInit = { bubbles: true, cancelable: true, composed: true };
    btn.dispatchEvent(new PointerEvent("pointerdown", opts));
    btn.dispatchEvent(new PointerEvent("pointerup", opts));
    btn.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true }));
}

/**
 * Installs a single capture click-listener on `document` that toggles the description
 * expand/collapse when a click lands inside `ytd-watch-metadata #description` (links,
 * buttons, text selections, and multi-clicks excluded). Idempotent — re-install is a
 * no-op while the listener is live.
 *
 * ! Delegation on `document` (not a per-`#description` marker listener): Polymer re-renders
 *   `#description` on SPA navigation and metadata updates, which discarded the old per-element
 *   listener together with its marker attribute — clicks then went dead until the observer
 *   re-ran. `document` is never replaced by Polymer, so one listener survives all re-renders.
 * * State detection uses `#description-inline-expander[is-expanded]` (present iff expanded),
 *   not `ytd-watch-metadata[description-collapsed]`: the `is-expanded` attribute lives on the
 *   expander element that Polymer keeps in sync with the toggle, and was confirmed reliable in
 *   the watch-page DOM (the collapsed dump lacked it; the expanded dump had it).
 * * Text-selection guards: (1) a non-collapsed window selection aborts the toggle — a drag
 *   that selects text still fires a click after mouseup, which previously collapsed the box
 *   mid-selection (text could not be copied); (2) `MouseEvent.detail >= 2` (double/triple
 *   click = word/paragraph select) aborts the toggle.
 *
 * @param ctx - The page context.
 */
function installDescriptionClickFold(ctx: PageCtx): void {
    const s = ctx.settings.watchPage;
    if (!s.enabled || !s.descriptionClickFold) return;
    // * Idempotent: a live listener means the pass already ran (e.g. observer re-run).
    if (descFoldListener) return;
    const handler = (e: Event): void => {
        const me = e as MouseEvent;
        const target = me.target as Element | null;
        if (!target || !target.closest) return;
        // * Exclude links, buttons, and role=button elements (toggling only on the background).
        if (target.closest('a, button, tp-yt-paper-button, [role="button"]')) return;
        // * Only act on clicks inside a watch-page description box.
        const desc = target.closest("ytd-watch-metadata #description");
        if (!desc) return;
        // ! Text-selection guard (Bug: drag-select triggered the fold toggle, making
        //   description text uncopyable). A drag that selects text still fires a click
        //   after mouseup — skip when a non-collapsed selection exists anywhere (the
        //   selection may extend beyond the click target, but a click finalizing a
        //   selection never legitimately toggles the box either way).
        if (!window.getSelection()?.isCollapsed) return;
        // * Exclude double/triple clicks (word/paragraph selection) — e.detail counts
        //   sequential clicks; only a single click toggles.
        if (me.detail >= 2) return;
        const expander = desc.querySelector("#description-inline-expander");
        if (!expander) return;
        // * is-expanded present → expanded → tap #collapse; absent → collapsed → tap #expand.
        const expanded = expander.hasAttribute("is-expanded");
        const btn = expanded
            ? (desc.querySelector("tp-yt-paper-button#collapse") as HTMLElement | null)
            : (desc.querySelector("tp-yt-paper-button#expand") as HTMLElement | null);
        if (!btn) return;
        // * tp-yt-paper-button (Polymer on-tap) ignores a bare .click() — it needs a real
        //   pointer gesture (pointerdown → pointerup → click). Dispatch all three in sequence so
        //   Polymer's gesture recognizer fires the toggle.
        //   ! Defer out of the real click's event processing: dispatching the synthetic gesture
        //   synchronously inside this capture handler (while the real click still propagates) leaves
        //   Polymer's gesture recognizer starved — the re-entrant events never fire on-tap, so the
        //   box does not toggle. setTimeout(0) lets the real click finish first, then the gesture
        //   runs cleanly on a quiescent event loop.
        setTimeout(() => tapPolymerButton(btn), 0);
    };
    descFoldListener = handler;
    document.addEventListener("click", handler, true);
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: DOM-pass — chat replay teaser → native action-bar toggle
// ─────────────────────────────────────────────────────────────────────────────
// * The teaser carousel (`#teaser-carousel`) is replaced by an icon button directly after
//   like/dislike. The button never implements show/hide itself: it calls the native
//   `ytd-live-chat-frame#chat.onShowHideChat()` (the same method behind YouTube's own
//   show/hide control) and only reflects YouTube's `collapsed` state for its aria-label.

/**
 * Resolves the native-toggle labels for a locale (fallback: "en").
 *
 * @param locale - The content locale (e.g. "de", "en").
 * @returns The show/hide labels.
 */
function resolveChatLabels(locale: string): { show: string; hide: string } {
    return CHAT_REPLAY_LABELS[locale] ?? CHAT_REPLAY_LABELS.en;
}

/**
 * Resolves the active `ytd-watch-metadata`.
 *
 * * YouTube keeps an old watch page in the DOM after SPA navigation; a global query can bind
 *   the button/collapse listener to a cached, hidden tree while the visible page stays native.
 */
function findActiveWatchMetadata(): HTMLElement | null {
    const metas = Array.from(document.querySelectorAll<HTMLElement>("ytd-watch-metadata"));
    if (metas.length <= 1) return metas[0] ?? null;
    const visible = metas.find(
        (el) => el.getClientRects().length > 0 && !el.closest("[hidden]") && !el.hasAttribute("hidden"),
    );
    const notHidden = metas.find((el) => !el.closest("[hidden]") && !el.hasAttribute("hidden"));
    return visible ?? notHidden ?? metas[metas.length - 1];
}

/** Returns the chat frame that owns the native toggle (active watch page only). */
function findChatFrame(): LiveChatFrameElement | null {
    const metadata = findActiveWatchMetadata();
    const root: ParentNode = metadata?.closest("ytd-watch-flexy, ytd-watch-grid") ?? document;
    return root.querySelector<LiveChatFrameElement>("ytd-live-chat-frame#chat");
}

/**
 * Finds the teaser carousel that hosts the chat-replay entry.
 *
 * * Identified by YouTube's chat-bubble path prefix (language-independent) rather than the
 *   localized title/aria-label.
 * * Returns the whole `#teaser-carousel`: the setting replaces the complete teaser panel.
 */
function findChatReplayTeaser(): HTMLElement | null {
    const carousel = findActiveWatchMetadata()?.querySelector<HTMLElement>("#teaser-carousel");
    if (!carousel) return null;
    return carousel.querySelector(`path[d^="${CHAT_ICON_PATH_PREFIX}"]`) ? carousel : null;
}

/**
 * True when the frame is a chat replay (not a live chat) with a usable toggle.
 *
 * * `liveChatRenderer.isReplay` is YouTube's own replay signal (`isChatReplay()` in the frame).
 * * The teaser is the native "replay exists" cue and covers the short window where the frame's
 *   `data` is not stamped yet; an availability message wins over both (replay disabled).
 */
function isChatReplayAvailable(frame: LiveChatFrameElement | null, teaser: HTMLElement | null): boolean {
    const data = frame?.data;
    if (data?.conversationBarRenderer?.availabilityMessage) return false;
    return data?.liveChatRenderer?.isReplay === true || teaser !== null;
}

/** Reads the frame's computed collapse state (property first, reflected attribute fallback). */
function readCollapsed(frame: LiveChatFrameElement): boolean {
    return typeof frame.collapsed === "boolean" ? frame.collapsed : frame.hasAttribute("collapsed");
}

/**
 * Mirrors the native chat state onto the injected button.
 *
 * @param button - The injected action button.
 * @param locale - The content locale for the aria-label/title.
 */
function syncChatReplayButton(button: HTMLButtonElement, locale: string): void {
    const frame = findChatFrame();
    const collapsed = frame ? readCollapsed(frame) : true;
    const labels = resolveChatLabels(locale);
    const label = collapsed ? labels.show : labels.hide;
    button.setAttribute("aria-label", label);
    button.setAttribute("title", label);
    button.setAttribute("aria-pressed", String(!collapsed));
}

/** Re-syncs the button after YouTube's native control or our click changed the state. */
function onChatCollapsedChanged(): void {
    const button = document.querySelector<HTMLButtonElement>(`button[${CHAT_REPLAY_BUTTON_ATTR}]`);
    if (button) syncChatReplayButton(button, chatReplayLocale);
}

/** Detaches the collapse-state listener from a previous chat frame. */
function detachChatFrameListener(): void {
    if (chatFrameRef && chatFrameListener) {
        chatFrameRef.removeEventListener("yt-chat-collapsed-changed", chatFrameListener);
    }
    chatFrameRef = null;
    chatFrameListener = null;
}

/**
 * Keeps one collapse-state listener on the current chat frame.
 *
 * @param frame - The current `ytd-live-chat-frame`.
 */
function ensureChatFrameListener(frame: LiveChatFrameElement): void {
    if (chatFrameRef === frame && chatFrameListener) return;
    detachChatFrameListener();
    chatFrameRef = frame;
    chatFrameListener = onChatCollapsedChanged;
    frame.addEventListener("yt-chat-collapsed-changed", chatFrameListener);
}

/**
 * Toggles the chat through YouTube's own method.
 *
 * * Primary: `onShowHideChat()` — the exact handler behind the native show/hide control.
 * * Fallback: click the native `#show-hide-button` renderer (e.g. before the element finished
 *   upgrading).
 */
function onChatReplayButtonClick(): void {
    const frame = findChatFrame();
    const nativeButton = frame?.querySelector<HTMLElement>("#show-hide-button button");
    if (frame && typeof frame.onShowHideChat === "function") {
        frame.onShowHideChat();
    } else if (nativeButton) {
        nativeButton.click();
    } else {
        // * Lazy frame: let YouTube's own teaser command open the chat; the observer pass
        //   re-binds the button to the frame once it is stamped.
        findChatReplayTeaser()?.querySelector<HTMLElement>("yt-carousel-item-view-model")?.click();
    }
    // * Polymer's computed `collapsed` settles after the method call; sync out of the click.
    setTimeout(() => {
        const button = document.querySelector<HTMLButtonElement>(`button[${CHAT_REPLAY_BUTTON_ATTR}]`);
        if (button) syncChatReplayButton(button, chatReplayLocale);
    }, 0);
}

/**
 * Builds the elevated icon wrapper of the chat-replay button.
 *
 * * DOM-built (Trusted-Types-safe) replacement for the former markup string: identical
 *   classes, inline styles and SVG attributes, node by node.
 *
 * @returns The `div.ytSpecButtonShapeNextIcon` wrapper (first button child).
 */
function createChatButtonContent(): HTMLElement {
    const content = document.createElement("div");
    content.setAttribute("aria-hidden", "true");
    content.className = "ytSpecButtonShapeNextIcon ytSpecButtonShapeNextElevatedContent";

    const wrapper = document.createElement("span");
    wrapper.className = "ytIconWrapperHost";
    wrapper.style.setProperty("width", "24px");
    wrapper.style.setProperty("height", "24px");

    const shape = document.createElement("span");
    shape.className = "yt-icon-shape ytSpecIconShapeHost";

    const fill = document.createElement("div");
    fill.style.setProperty("width", "100%");
    fill.style.setProperty("height", "100%");
    fill.style.setProperty("display", "block");
    fill.style.setProperty("fill", "currentcolor");

    const svg = createSvgIcon(CHAT_ICON_PATH, { size: 24 });
    svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    svg.style.setProperty("pointer-events", "none");
    svg.style.setProperty("display", "inherit");
    svg.style.setProperty("width", "100%");
    svg.style.setProperty("height", "100%");

    fill.appendChild(svg);
    shape.appendChild(fill);
    wrapper.appendChild(shape);
    content.appendChild(wrapper);
    return content;
}

/**
 * Builds the native ripple element that follows the icon wrapper.
 *
 * @returns The `yt-touch-feedback-shape` element with its stroke + fill children.
 */
function createChatTouchFeedback(): HTMLElement {
    const feedback = document.createElement("yt-touch-feedback-shape");
    feedback.setAttribute("aria-hidden", "true");
    feedback.className = "ytSpecTouchFeedbackShapeHost ytSpecTouchFeedbackShapeOverlayTouchResponse";

    const stroke = document.createElement("div");
    stroke.className = "ytSpecTouchFeedbackShapeStroke";
    const fill = document.createElement("div");
    fill.className = "ytSpecTouchFeedbackShapeFill";

    feedback.append(stroke, fill);
    return feedback;
}

/**
 * Creates the icon-only action button matching the native Share-button shape.
 *
 * @param locale - The content locale for the initial aria-label/title.
 * @returns The injected button (not yet attached).
 */
function createChatReplayButton(locale: string): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = CHAT_BUTTON_CLASS;
    button.setAttribute(CHAT_REPLAY_BUTTON_ATTR, "");
    button.append(createChatButtonContent(), createChatTouchFeedback());
    button.addEventListener("click", onChatReplayButtonClick);
    syncChatReplayButton(button, locale);
    return button;
}

/**
 * Moves the teaser marker to the current chat-replay carousel.
 *
 * * Marker-only: the CSS rule keyed off `CHAT_REPLAY_TEASER_ATTR` hides the panel, so
 *   Polymer re-renders never clobber an inline style (ADR 0001).
 */
function markChatReplayTeaser(): void {
    const teaser = findChatReplayTeaser();
    for (const el of document.querySelectorAll<HTMLElement>(`[${CHAT_REPLAY_TEASER_ATTR}]`)) {
        if (el !== teaser) el.removeAttribute(CHAT_REPLAY_TEASER_ATTR);
    }
    if (teaser) teaser.setAttribute(CHAT_REPLAY_TEASER_ATTR, "");
}

/** Removes the injected button, the teaser marker, and the collapse-state listener. */
function removeChatReplayButton(): void {
    for (const button of document.querySelectorAll<HTMLButtonElement>(`button[${CHAT_REPLAY_BUTTON_ATTR}]`)) {
        button.remove();
    }
    for (const teaser of document.querySelectorAll<HTMLElement>(`[${CHAT_REPLAY_TEASER_ATTR}]`)) {
        teaser.removeAttribute(CHAT_REPLAY_TEASER_ATTR);
    }
    detachChatFrameListener();
}

/**
 * Ensures the chat-replay action button exists exactly once, directly after like/dislike,
 * and that the teaser panel is hidden only while that button is in place.
 */
function ensureChatReplayButton(): void {
    const frame = findChatFrame();
    const top = findActiveWatchMetadata()?.querySelector<HTMLElement>("#actions #top-level-buttons-computed");
    const teaser = findChatReplayTeaser();
    // * Never hide the teaser without a replacement (no action bar or replay
    //   disabled/not a replay). A missing frame is tolerated: the click falls back to
    //   YouTube's own teaser command until the frame is stamped.
    if (!top || !isChatReplayAvailable(frame, teaser)) {
        removeChatReplayButton();
        return;
    }
    if (frame) ensureChatFrameListener(frame);
    else detachChatFrameListener();

    let button = document.querySelector<HTMLButtonElement>(`button[${CHAT_REPLAY_BUTTON_ATTR}]`);
    if (!button) button = createChatReplayButton(chatReplayLocale);

    // * Keep the button directly behind the segmented like/dislike block (fallback: first slot).
    const anchor = top.querySelector("segmented-like-dislike-button-view-model");
    if (button.parentElement !== top) {
        if (anchor) anchor.after(button);
        else top.prepend(button);
    } else if (anchor && anchor.nextElementSibling !== button) {
        anchor.after(button);
    }

    // * One button only, even when YouTube kept an old action bar in the DOM.
    for (const other of document.querySelectorAll<HTMLButtonElement>(`button[${CHAT_REPLAY_BUTTON_ATTR}]`)) {
        if (other !== button) other.remove();
    }
    markChatReplayTeaser();
    syncChatReplayButton(button, chatReplayLocale);
}

/**
 * Remembers the user's cinema (theater) state and, when they were last in cinema, enters the
 * native theater layout immediately so the expanded height does not arrive late.
 *
 * * Sets the native `theater` property (idempotent — no toggle race). If the property is not
 *   writable on the current layout the assignment is a harmless no-op and YouTube's own
 *   delayed restore still applies.
 * * The remembered state only clears when theater was observed ON and later turned OFF (the
 *   user left cinema); the initial off phase before YouTube restores theater must not clear it.
 *
 * @param ctx - The page context.
 */
function syncCinemaState(ctx: PageCtx): void {
    const s = ctx.settings.watchPage;
    if (!s.enabled || !s.cinemaExpanded) return;
    const root = document.querySelector<HTMLElement & { theater?: boolean }>("ytd-watch-flexy, ytd-watch-grid");
    if (!root) return;
    if (cinemaLastActive === null) cinemaLastActive = readCinemaLastActive();
    if (root.hasAttribute("theater")) {
        cinemaSawTheater = true;
        if (!cinemaLastActive) {
            cinemaLastActive = true;
            writeCinemaLastActive(true);
        }
        return;
    }
    if (cinemaSawTheater) {
        cinemaSawTheater = false;
        cinemaLastActive = false;
        writeCinemaLastActive(false);
        return;
    }
    if (cinemaLastActive) {
        try {
            root.theater = true;
        } catch {
            // * See doc: harmless no-op when the layout does not expose a writable property.
        }
    }
}

/**
 * Runs the watch-page DOM pass: Share/Save hide + description click-fold install + chat-replay
 * button injection + cinema-expanded pre-apply.
 *
 * @param ctx - The page context.
 */
function watchPageRun(ctx: PageCtx): void {
    const s = ctx.settings.watchPage;
    syncCinemaState(ctx);
    chatReplayLocale = ctx.locale;
    // * Reconciling off paths: every disabled toggle actively removes what its run path installs.
    if (s.enabled && s.chatReplayButton) {
        ensureChatReplayButton();
    } else {
        removeChatReplayButton();
    }
    hideActionButtons(ctx);
    if (s.enabled && s.descriptionClickFold) installDescriptionClickFold(ctx);
    else removeDescriptionClickFold();
}

/**
 * Detaches the document-delegated description click-fold listener (idempotent).
 */
function removeDescriptionClickFold(): void {
    if (!descFoldListener) return;
    document.removeEventListener("click", descFoldListener, true);
    descFoldListener = null;
}

/**
 * Restores all watch-page DOM mutations: un-hides Share/Save buttons (marker attribute)
 * and detaches the description click-fold listener (single document-level listener).
 */
export function restoreWatchPage(): void {
    // * Un-mark Share/Save button-view-models (CSS rule keyed off the attribute).
    for (const el of document.querySelectorAll(`[${HIDDEN_ATTR}]`)) {
        el.removeAttribute(HIDDEN_ATTR);
    }
    // * Remove the chat-replay replacement (button + teaser marker + collapse listener).
    removeChatReplayButton();
    // * Detach the description click-fold listener (delegation on document).
    removeDescriptionClickFold();
    // * Forget the in-session cinema observation (the persisted GM flag remains for next load).
    cinemaSawTheater = false;
    cinemaLastActive = null;
}

/**
 * Watch-page feature: member/like-dislike/download/thanks hide (CSS) + share/save hide
 * (locale-aware JS DOM pass) + description click-fold (JS DOM pass) + description
 * line-count (CSS) + chat-replay teaser → native action-bar toggle (JS DOM pass + CSS
 * marker). Watch-page only (`ytd-watch-metadata` exists on /watch).
 *
 * * DOM-Fixture: none captured yet — selectors verified against user-provided
 *   ytd-watch-metadata HTML (2026-08-26; description DOM re-verified 2026-08-27 for the
 *   click-fold hover/click bug fix; selection-guard added 2026-09-12 after the drag-select
 *   copy bug). Share/Save aria-labels are locale-dependent (de/en); Download and Thanks
 *   are language-independent. Description click-fold toggles via programmatic
 *   #expand/#collapse button click.
 * ~ DECISION-LOG: Share/Save use a JS-pass-set marker attribute + CSS attribute-selector
 *   hide rule (not inline display:none — Polymer's style binding clobbers inline styles on
 *   re-render; an attribute-marker persists and the CSS rule is re-render-safe). aria-label
 *   is locale-dependent → locale map (de/en, fallback de) analog LOCALE_PATTERNS. The
 *   observer re-marks on re-render if YT replaces the button element. Download and Thanks
 *   stay pure CSS — Download is a custom element, Thanks has a non-localized aria-label
 *   (`"Thanks"` even in de-DE, verified live 2026-11-13) → `:has()`, no locale map needed.
 *   Description click-fold uses a synthetic
 *   pointer gesture (pointerdown→pointerup→click) because tp-yt-paper-button's Polymer
 *   on-tap ignores a bare .click().
 * ~ DECISION-LOG (2026-08-27, click-fold hover/click bug): the click listener was moved from
 *   a per-`#description` marker listener to a single capture listener delegated on `document`.
 *   Polymer re-renders `#description` on SPA nav / metadata updates, discarding the marker +
 *   listener together — clicks went dead until the observer re-ran (unreliable timing). `document`
 *   is never replaced, so one listener survives all re-renders. State detection switched from
 *   `ytd-watch-metadata[description-collapsed]` to `#description-inline-expander[is-expanded]`
 *   (confirmed reliable: present iff expanded). The hover highlight was also fixed: the old
 *   `yt-interaction .stroke/.fill opacity:1` rule showed the white interaction overlay at full
 *   opacity, hiding all text (Bug 1). The new rule mirrors YT's own collapsed-hover background
 *   (`--yt-saturated-raised-background`, the per-video ambient/theme color) for the expanded
 *   state — themed color, text stays visible.
 * ~ DECISION-LOG (2026-09-12, drag-select copy bug): a click ending a text selection also
 *   toggled the fold, so description text could never be marked/copied. Two guards now abort
 *   the toggle: (1) non-collapsed `window.getSelection()` — a drag-select fires a click after
 *   mouseup; (2) `MouseEvent.detail >= 2` — double/triple clicks select word/paragraph.
 *   Selection state was chosen over tracking pointerdown position because it requires no
 *   extra listeners and matches the user intent (select-to-copy) directly.
 */
export const watchPageFeature: Feature = {
    id: "watch-page",
    settingsPath: "watchPage",
    pages: {
        watch: { css: watchPageCss, run: watchPageRun, restore: restoreWatchPage },
    },
    liveApplyKeys: [
        "watchPage.enabled",
        "watchPage.actionsAlign",
        "watchPage.actionsGap",
        "watchPage.hideLikeDislike",
        "watchPage.shareButton",
        "watchPage.saveButton",
        "watchPage.downloadButton",
        "watchPage.thanksButton",
        "watchPage.descriptionClickFold",
        "watchPage.descriptionLines",
        "watchPage.chatReplayButton",
        "watchPage.cinemaExpanded",
    ],
};
