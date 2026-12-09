<script lang="ts">
    /**
     * Settings panel root — v12 shell.
     *
     * Navigation: start page (8 categories) → category page with sticky catbar/chips →
     * data/info surfaces. The command palette (Ctrl/Cmd+K) searches the field catalog.
     * Persistence is debounced autosave; the footer status line reports pending/paused/applied
     * and hosts refresh + session undo, while closing flushes and falls back to an inline
     * discard confirmation when the gate is paused. The panel is the only aria-modal dialog;
     * the palette is a nested non-modal dialog with a single focus trap.
     */
    import { onMount, onDestroy, untrack, tick } from "svelte";
    import Icon from "./components/Icon.svelte";
    import StartPage from "./shell/StartPage.svelte";
    import CategoryPage from "./shell/CategoryPage.svelte";
    import StatusBar from "./shell/StatusBar.svelte";
    import HeaderStatus from "./shell/HeaderStatus.svelte";
    import Palette from "./shell/Palette.svelte";
    import DataSurface from "./shell/DataSurface.svelte";
    import InfoSurface from "./shell/InfoSurface.svelte";
    import Toast from "./shell/Toast.svelte";
    import { motionBehavior } from "./shell/motion";
    import { UI_ICONS, MATERIAL_ICONS, MATERIAL_ICON_VIEWBOX } from "./icons";
    import { CATEGORIES, getDefaultCategoryId, type CategoryId } from "./navigation/categories";
    import { visibleSections } from "./model/catalog-utils";
    import { createScrollSpy, type ScrollSpy } from "./navigation/scrollSpy.svelte";
    import {
        clampPanelBounds,
        clampPanelPosition,
        cyclePanelWidth,
        normalizePanelBounds,
        resizeCursor as cursorForDir,
        resizePanelBounds,
        type PanelBounds,
        type ResizeDir,
        type ViewportSize,
    } from "./model/panel-geometry";
    import { store } from "../stores/settings.svelte";
    import {
        autosave,
        captureSessionSnapshot,
        flush as flushAutosave,
        isSessionCurrent,
        refreshFromStorage,
        restoreSession,
        schedule as scheduleAutosave,
    } from "../stores/autosave.svelte";
    import {
        getPaletteHistory,
        getPanelUi,
        savePaletteHistory,
        savePanelUi,
        type PaletteHistoryEntry,
        type PanelUiState,
    } from "../core/settings";
    import { recordVisit } from "./shell/palette-history";
    import { applySystemLayers } from "../core/system-layers";
    import { getLogLevel } from "../core/log";
    import { STYLE_ID } from "../core/css";
    import { currentLocale, isObserverRunning } from "../core/observer";
    import { getPageCtx } from "../core/page";
    import { getFeatures, resolveBehavior } from "../core/registry";
    import { toast } from "./stores/toast.svelte";
    import { t, type TranslationKey } from "./i18n.svelte";
    import type { DebugStats } from "./types";
    import "./panel.css";
    import "./shell/shell.css";
    import iconUrl from "../../assets/icon.svg?url";

    const IS_MAC = typeof navigator !== "undefined" && /Mac|iPod|iPhone|iPad/.test(navigator.platform);
    const SHORTCUT = IS_MAC ? "⌘K" : "Strg K";

    let { onClose }: { onClose: () => void } = $props();

    const NAV_CATEGORIES = CATEGORIES.filter((category) => category.id !== "about");
    const ui = getPanelUi();
    const persistedCategory = NAV_CATEGORIES.find((category) => category.id === ui?.activeCategory);

    /** Current viewport size in CSS px. */
    const viewportSize = (): ViewportSize => ({
        width: typeof window !== "undefined" ? window.innerWidth : 1440,
        height: typeof window !== "undefined" ? window.innerHeight : 900,
    });

    // * Floating panel geometry — restored from PanelUiState and clamped into this viewport.
    let bounds = $state<PanelBounds>(normalizePanelBounds(ui, viewportSize()));

    // * Default to the start page. Old saves (no `view`) keep their last category.
    let view = $state<"start" | "category">(
        (ui?.view === "category" && persistedCategory) || (!ui?.view && Boolean(persistedCategory))
            ? "category"
            : "start",
    );
    let activeCategory = $state<CategoryId>((persistedCategory?.id ?? getDefaultCategoryId()) as CategoryId);
    let surface = $state<"data" | "info" | null>(null);
    let paletteOpen = $state(false);
    /** Active inline footer confirmation (close/undo/refresh). */
    let confirmMode = $state<"close" | "undo" | "refresh" | null>(null);
    /** Remote-write conflict toast is shown once per unresolved conflict. */
    let conflictNotified = false;
    /** Skips the initial autosave schedule (the store is clean on mount). */
    let autosaveArmed = false;

    // * ! Keep in sync with the `yt-tweaks-refresh-spin` duration in panel.css.
    /** Duration of the footer reload feedback (glyph spin + hover layer). */
    const REFRESH_FEEDBACK_MS = 600;
    /** True while the footer refresh row shows the reload feedback. */
    let refreshing = $state(false);
    let refreshFeedbackTimer: ReturnType<typeof setTimeout> | null = null;

    let panelEl = $state<HTMLDivElement | null>(null);
    let contentEl = $state<HTMLDivElement | null>(null);
    let scrollSpy = $state<ScrollSpy | null>(null);
    let activeSectionId = $state<string | null>(null);
    let contentScrolled = $state(false);
    let contentEntering = $state(false);
    let enterTimer: ReturnType<typeof setTimeout> | null = null;

    const categoryScroll = new Map<CategoryId, number>();
    let startScroll = 0;
    let scrollSaveTimer: ReturnType<typeof setTimeout> | null = null;
    let paletteReturn: HTMLElement | null = null;

    // * Live statistics for the About status card, refreshed periodically.
    let stats = $state<DebugStats>({
        activeFeatures: "0",
        textsShortened: "0",
        elementsHidden: "0",
        signals: [
            { id: "tweaks", value: "", on: false },
            { id: "anonymize", value: "", on: false },
            { id: "css", value: "", on: false },
            { id: "observer", value: "", on: false },
        ],
        context: [
            { id: "level", value: "" },
            { id: "locale", value: "" },
            { id: "page", value: "" },
        ],
    });
    let statsInterval: ReturnType<typeof setInterval> | null = null;

    function updateStats(): void {
        const textCount = document.querySelectorAll('[data-yt-tweaks-processed="1"]').length;
        const hiddenCount = document.querySelectorAll("[data-yt-tweaks-hidden]").length;
        const styleMounted = Boolean(document.getElementById(STYLE_ID));
        const tweaksEnabled = Boolean(store.getByPath("system.tweaksEnabled"));
        const anonymize = Boolean(store.getByPath("system.anonymize"));
        const observerRunning = isObserverRunning();
        let page = "?";
        let activeFeatures = "0";
        try {
            const ctx = getPageCtx();
            page = ctx.page;
            activeFeatures = String(getFeatures().filter((f) => resolveBehavior(f, ctx.page)).length);
        } catch {
            // * PageContext not initialized yet.
        }
        stats = {
            activeFeatures,
            textsShortened: String(textCount),
            elementsHidden: String(hiddenCount),
            signals: [
                {
                    id: "tweaks",
                    value: tweaksEnabled ? t("status.yes") : t("status.cleanState"),
                    on: tweaksEnabled,
                },
                { id: "anonymize", value: anonymize ? t("status.on") : t("status.off"), on: anonymize },
                { id: "css", value: styleMounted ? t("status.yes") : t("status.no"), on: styleMounted },
                {
                    id: "observer",
                    value: observerRunning ? t("status.running") : t("status.stopped"),
                    on: observerRunning,
                },
            ],
            context: [
                { id: "level", value: getLogLevel() },
                { id: "locale", value: currentLocale },
                { id: "page", value: page },
            ],
        };
    }

    const version = typeof GM_info !== "undefined" ? (GM_info?.script?.version ?? "dev") : "dev";
    const backdropOpacity = $derived(Number(store.getByPath("gui.backdropOpacity")) / 100);
    const tweaksOff = $derived(store.getByPath("system.tweaksEnabled") === false);
    const activeCategoryDef = $derived(CATEGORIES.find((category) => category.id === activeCategory));
    /** True while the working state differs from the state at panel open (session undo). */
    const sessionDirty = $derived(!isSessionCurrent());
    /** Next bounds for the header size chip; null when every preset clamps to the current width. */
    const sizeCycleTarget = $derived(cyclePanelWidth(bounds, viewportSize()));
    /** Header size chip label: the current effective width (tooltip + accessible name). */
    const panelSizeLabel = $derived(t("btn.panelSize", { w: Math.round(bounds.width) }));

    // * Palette visit history — persisted separately from settings, drives the empty-query
    //   "recently visited" and "most used" groups.
    let history = $state<PaletteHistoryEntry[]>(getPaletteHistory());

    function focusSelector(selector: string): void {
        tick().then(() => panelEl?.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true }));
    }

    function markEnter(): void {
        contentEntering = true;
        if (enterTimer) clearTimeout(enterTimer);
        enterTimer = setTimeout(() => {
            contentEntering = false;
            enterTimer = null;
        }, 160);
    }

    function persistUi(): void {
        const state: PanelUiState = {
            view,
            activeCategory,
            scrollTop:
                view === "category"
                    ? surface
                        ? (categoryScroll.get(activeCategory) ?? 0)
                        : (contentEl?.scrollTop ?? 0)
                    : 0,
            left: bounds.left,
            top: bounds.top,
            width: bounds.width,
            height: bounds.height,
        };
        savePanelUi(state);
    }

    /** Debounced persist for scroll + keyboard resize (gesture end persists immediately). */
    function schedulePersistUi(): void {
        if (scrollSaveTimer) clearTimeout(scrollSaveTimer);
        scrollSaveTimer = setTimeout(persistUi, 200);
    }

    function onContentScroll(): void {
        contentScrolled = (contentEl?.scrollTop ?? 0) > 4;
        schedulePersistUi();
    }

    // ─────────────────────────────────────────────────────────────────────────
    // MARK: Panel geometry — header drag + eight resize handles
    // ─────────────────────────────────────────────────────────────────────────
    // * Pointer capture keeps a gesture alive outside the panel. Geometry updates are
    //   rAF-throttled: resizing changes `container-type: inline-size` and reflows the
    //   field list.
    // * Geometry lives in PanelUiState (not settings) — no autosave/dirty/cross-tab noise.

    type Gesture = {
        kind: "move" | "resize";
        dir?: ResizeDir;
        start: PanelBounds;
        startX: number;
        startY: number;
        pointerId: number;
        captureEl: Element;
    };

    let dragging = $state(false);
    let resizing = $state(false);
    let resizeCursor = $state("default");
    let gesture: Gesture | null = null;
    let gestureFrame: number | null = null;
    let pendingPointer: { x: number; y: number } | null = null;
    let windowResizeFrame: number | null = null;
    // * Suppresses the click that follows a confirmation trigger or a drag/resize gesture
    //   (otherwise the bubbling click cancels the confirmation or hits the backdrop).
    let suppressClickUntil = 0;

    const RESIZE_HANDLES: { cls: string; dir: ResizeDir; labelKey: TranslationKey }[] = [
        { cls: "n", dir: { n: true }, labelKey: "a11y.resizeNorth" },
        { cls: "s", dir: { s: true }, labelKey: "a11y.resizeSouth" },
        { cls: "e", dir: { e: true }, labelKey: "a11y.resizeEast" },
        { cls: "w", dir: { w: true }, labelKey: "a11y.resizeWest" },
        { cls: "ne", dir: { n: true, e: true }, labelKey: "a11y.resizeNorthEast" },
        { cls: "nw", dir: { n: true, w: true }, labelKey: "a11y.resizeNorthWest" },
        { cls: "se", dir: { s: true, e: true }, labelKey: "a11y.resizeSouthEast" },
        { cls: "sw", dir: { s: true, w: true }, labelKey: "a11y.resizeSouthWest" },
    ];

    function startGesture(event: PointerEvent, kind: "move" | "resize", dir?: ResizeDir): void {
        if (event.button !== 0 || gesture) return;
        const captureEl = event.currentTarget as Element;
        const start = { ...bounds };
        event.preventDefault();
        event.stopPropagation();
        captureEl.setPointerCapture(event.pointerId);
        gesture = {
            kind,
            dir: kind === "resize" ? (dir ?? {}) : undefined,
            start,
            startX: event.clientX,
            startY: event.clientY,
            pointerId: event.pointerId,
            captureEl,
        };
        if (kind === "move") {
            dragging = true;
        } else {
            resizing = true;
            resizeCursor = cursorForDir(dir);
        }
    }

    function onHeaderPointerDown(event: PointerEvent): void {
        if (gesture) return;
        const target = event.target as HTMLElement;
        if (target.closest('button, a, input, select, textarea, [role="button"], [contenteditable="true"]')) return;
        startGesture(event, "move");
    }

    function onHandlePointerDown(event: PointerEvent, dir: ResizeDir): void {
        startGesture(event, "resize", dir);
    }

    function applyGesture(x: number, y: number): void {
        if (!gesture) return;
        const dx = x - gesture.startX;
        const dy = y - gesture.startY;
        if (gesture.kind === "move") {
            const pos = clampPanelPosition(
                gesture.start.left + dx,
                gesture.start.top + dy,
                gesture.start.width,
                gesture.start.height,
                viewportSize(),
            );
            bounds = { left: pos.left, top: pos.top, width: gesture.start.width, height: gesture.start.height };
        } else {
            bounds = resizePanelBounds(gesture.start, gesture.dir ?? {}, dx, dy, viewportSize());
        }
    }

    function onPanelPointerMove(event: PointerEvent): void {
        if (!gesture || event.pointerId !== gesture.pointerId) return;
        pendingPointer = { x: event.clientX, y: event.clientY };
        if (gestureFrame !== null) return;
        gestureFrame = requestAnimationFrame(() => {
            gestureFrame = null;
            if (!pendingPointer) return;
            const point = pendingPointer;
            pendingPointer = null;
            applyGesture(point.x, point.y);
        });
    }

    function flushGesture(): void {
        if (gestureFrame !== null) {
            cancelAnimationFrame(gestureFrame);
            gestureFrame = null;
        }
        if (pendingPointer) applyGesture(pendingPointer.x, pendingPointer.y);
        pendingPointer = null;
    }

    function endGesture(event: PointerEvent): void {
        if (!gesture || event.pointerId !== gesture.pointerId) return;
        flushGesture();
        const { captureEl, pointerId } = gesture;
        gesture = null;
        if (captureEl.hasPointerCapture(pointerId)) captureEl.releasePointerCapture(pointerId);
        dragging = false;
        resizing = false;
        resizeCursor = "default";
        suppressClickUntil = performance.now() + 250;
        persistUi();
    }

    function onPanelLostPointerCapture(event: PointerEvent): void {
        if (!gesture || event.pointerId !== gesture.pointerId) return;
        // * Capture lost without pointerup (e.g. alt-tab) — finish with the last bounds.
        flushGesture();
        gesture = null;
        dragging = false;
        resizing = false;
        resizeCursor = "default";
        suppressClickUntil = performance.now() + 250;
        persistUi();
    }

    function onHandleKeydown(event: KeyboardEvent, dir: ResizeDir): void {
        const step = event.shiftKey ? 128 : 32;
        let dx = 0;
        let dy = 0;
        if (event.key === "ArrowLeft" && (dir.e || dir.w)) dx = -step;
        else if (event.key === "ArrowRight" && (dir.e || dir.w)) dx = step;
        else if (event.key === "ArrowUp" && (dir.n || dir.s)) dy = -step;
        else if (event.key === "ArrowDown" && (dir.n || dir.s)) dy = step;
        else if (event.key === "Home") {
            if (dir.e || dir.w) dx = -step;
            if (dir.n || dir.s) dy = -step;
        } else if (event.key === "End") {
            if (dir.e || dir.w) dx = step;
            if (dir.n || dir.s) dy = step;
        } else return;
        event.preventDefault();
        bounds = resizePanelBounds(bounds, dir, dx, dy, viewportSize());
        schedulePersistUi();
    }

    /** Cycles the panel width through the breakpoint presets; no-op when the viewport caps all. */
    function cyclePanelSize(): void {
        const next = cyclePanelWidth(bounds, viewportSize());
        if (!next) return;
        bounds = next;
        persistUi();
    }

    function onWindowResize(): void {
        if (windowResizeFrame !== null) return;
        windowResizeFrame = requestAnimationFrame(() => {
            windowResizeFrame = null;
            bounds = clampPanelBounds(bounds, viewportSize());
        });
    }

    // * Scroll spy: rebuilt when the category/content changes. The spy owns the scroll
    //   listeners; the active id flows back into this component's state via the callback.
    $effect(() => {
        const _view = view;
        const _cat = activeCategory;
        const _surface = surface;
        const _content = contentEl;
        // * `visibleWhen` can hide cards while the category stays open (chip scope mode) —
        //   re-arm the spy with the filtered section list on every settings change.
        store.settingsJson;
        if (!_content || _view !== "category" || _surface) return;
        let cancelled = false;
        tick().then(() => {
            if (cancelled) return;
            const sections = visibleSections(_cat, store.settings).map((section) => section.id);
            untrack(() => scrollSpy?.destroy());
            const spy = createScrollSpy(_content, sections, (id) => {
                activeSectionId = id;
            });
            spy.syncFromScroll();
            untrack(() => (scrollSpy = spy));
        });
        return () => {
            cancelled = true;
            untrack(() => {
                scrollSpy?.destroy();
                scrollSpy = null;
            });
        };
    });

    // * Autosave: arm the debounce on every settings change. The initial clean state is skipped
    //   (opening the panel must not flash a pending ring). `schedule()` writes autosave state,
    //   so it must run untracked — otherwise this effect would depend on its own writes.
    $effect(() => {
        store.settingsJson;
        if (!autosaveArmed) {
            autosaveArmed = true;
            return;
        }
        untrack(() => scheduleAutosave());
    });

    // * Remote-write conflict: one toast per unresolved conflict (multi-tab).
    $effect(() => {
        if (autosave.remoteConflict && !conflictNotified) {
            conflictNotified = true;
            toast.show(t("msg.remoteConflict"));
        } else if (!autosave.remoteConflict) {
            conflictNotified = false;
        }
    });

    function scrollToTopIfChanged(): void {
        if (contentEl) contentEl.scrollTop = 0;
        contentScrolled = false;
    }

    function openCategory(catId: CategoryId): void {
        if (view === "start" && contentEl) startScroll = contentEl.scrollTop;
        if (view === "category" && contentEl && !surface) categoryScroll.set(activeCategory, contentEl.scrollTop);
        view = "category";
        activeCategory = catId;
        surface = null;
        confirmMode = null;
        markEnter();
        tick().then(() => {
            if (contentEl) contentEl.scrollTop = categoryScroll.get(catId) ?? 0;
            contentScrolled = (contentEl?.scrollTop ?? 0) > 4;
            focusSelector(".yt-tweaks-cat-title");
        });
    }

    function backToStart(): void {
        if (view === "category" && contentEl && !surface) categoryScroll.set(activeCategory, contentEl.scrollTop);
        view = "start";
        surface = null;
        confirmMode = null;
        markEnter();
        tick().then(() => {
            if (contentEl) contentEl.scrollTop = startScroll;
            contentScrolled = (contentEl?.scrollTop ?? 0) > 4;
            focusSelector(".yt-tweaks-start-title");
        });
    }

    /**
     * Resolves the palette jump anchor for a field inside a section: the enclosing field row,
     * or the drag row for bespoke reorder lists. Returns null when the control is not rendered
     * (hidden field, off section) so the caller can fall back to the section.
     */
    function findFieldAnchor(sectionEl: HTMLElement, fieldPath: string): HTMLElement | null {
        const control = Array.from(sectionEl.querySelectorAll<HTMLElement>("[data-field]")).find(
            (el) => el.dataset.field === fieldPath,
        );
        return control?.closest<HTMLElement>(".yt-tweaks-field, .yt-tweaks-dnd-row") ?? control ?? null;
    }

    function scrollToSection(sectionId: string, fieldPath?: string): void {
        activeSectionId = sectionId;
        const bar = contentEl?.querySelector<HTMLElement>(".yt-tweaks-catbar");
        const sectionEl = contentEl?.querySelector<HTMLElement>(`[data-section="${sectionId}"]`);
        if (!contentEl || !sectionEl) {
            scrollSpy?.setActive(sectionId);
            return;
        }
        // * Field-level palette hits scroll to the concrete row; everything else keeps the
        //   section anchor. The chip + history stay section-granular.
        const target = (fieldPath && findFieldAnchor(sectionEl, fieldPath)) || sectionEl;
        const barHeight = bar?.getBoundingClientRect().height ?? 0;
        const top = Math.max(
            0,
            target.getBoundingClientRect().top -
                contentEl.getBoundingClientRect().top +
                contentEl.scrollTop -
                barHeight -
                8,
        );
        // * Only lock the spy when a scroll really happens — without movement there is no
        //   `scrollend` to release the lock.
        if (Math.abs(top - contentEl.scrollTop) > 1) scrollSpy?.setActive(sectionId);
        contentEl.scrollTo({ top, behavior: motionBehavior() });
        target.classList.add("is-flash");
        setTimeout(() => target.classList.remove("is-flash"), 1500);
        const sec = activeCategoryDef?.sections.find((entry) => entry.id === sectionId);
        if (sec && activeCategoryDef) {
            history = recordVisit(history, activeCategory, sectionId, Date.now());
            savePaletteHistory(history);
        }
    }

    function openSurface(kind: "data" | "info", focus?: "import"): void {
        if (view === "category" && contentEl && !surface) categoryScroll.set(activeCategory, contentEl.scrollTop);
        surface = kind;
        paletteOpen = false;
        confirmMode = null;
        markEnter();
        tick().then(() => {
            if (focus === "import") {
                const button = panelEl?.querySelector<HTMLElement>('[data-act="import-choose"]');
                if (button) {
                    button.focus({ preventScroll: true });
                    return;
                }
            }
            focusSelector(".yt-tweaks-surface-title");
        });
    }

    function closeSurface(): void {
        surface = null;
        markEnter();
        tick().then(() => {
            if (contentEl && view === "category") contentEl.scrollTop = categoryScroll.get(activeCategory) ?? 0;
            contentScrolled = (contentEl?.scrollTop ?? 0) > 4;
            focusSelector(view === "start" ? ".yt-tweaks-start-title" : ".yt-tweaks-cat-title");
        });
    }

    function openPalette(): void {
        if (paletteOpen) return;
        paletteReturn = document.activeElement as HTMLElement | null;
        paletteOpen = true;
        confirmMode = null;
    }

    function closePalette(): void {
        paletteOpen = false;
        tick().then(() => {
            if (paletteReturn && document.contains(paletteReturn)) paletteReturn.focus({ preventScroll: true });
            else focusSelector(".yt-tweaks-headsearch");
        });
    }

    /** Opens a category page from a palette page suggestion; the category title owns focus. */
    function openCategoryFromPalette(catId: CategoryId): void {
        paletteOpen = false;
        openCategory(catId);
    }

    function jumpFromPalette(catId: CategoryId, sectionId: string, fieldPath?: string): void {
        paletteOpen = false;
        surface = null;
        view = "category";
        activeCategory = catId;
        markEnter();
        tick().then(() => {
            scrollToTopIfChanged();
            requestAnimationFrame(() => {
                scrollToSection(sectionId, fieldPath);
                focusSelector(".yt-tweaks-cat-title");
            });
        });
    }

    /** Opens the session-undo confirmation (the button is hidden while nothing changed). */
    function requestUndo(): void {
        if (isSessionCurrent()) return;
        confirmMode = "undo";
        suppressClickUntil = performance.now() + 100;
    }

    /**
     * Reloads the persisted settings and arms the footer feedback.
     *
     * * The reload is synchronous, so the visual "busy" phase is purely time-based: one
     *   autorenew turn plus the hover layer for `REFRESH_FEEDBACK_MS`.
     * * Runs for both refresh paths (clean direct, confirmed while dirty). A failed read is
     *   already surfaced by the header status line (`paused` + `read`).
     */
    function runRefresh(): void {
        refreshing = true;
        if (refreshFeedbackTimer !== null) clearTimeout(refreshFeedbackTimer);
        refreshFeedbackTimer = setTimeout(() => {
            refreshing = false;
            refreshFeedbackTimer = null;
        }, REFRESH_FEEDBACK_MS);
        refreshFromStorage();
    }

    /** Opens the refresh confirmation while dirty; a clean store refreshes directly. */
    function requestRefresh(): void {
        if (refreshing) return;
        if (store.dirty) {
            confirmMode = "refresh";
            suppressClickUntil = performance.now() + 100;
            return;
        }
        runRefresh();
        tick().then(() => focusSelector('[data-act="refresh"]'));
    }

    /** Focuses a confirmation trigger, falling back to the header search chip when it is gone. */
    function focusAction(selector: string): void {
        const target =
            panelEl?.querySelector<HTMLElement>(selector) ??
            panelEl?.querySelector<HTMLElement>(".yt-tweaks-headsearch");
        target?.focus({ preventScroll: true });
    }

    /** Cancels the active confirmation and returns focus to its trigger. */
    function cancelConfirm(): void {
        const trigger = confirmMode;
        confirmMode = null;
        tick().then(() => {
            const selector =
                trigger === "close"
                    ? ".yt-tweaks-close"
                    : trigger === "refresh"
                      ? '[data-act="refresh"]'
                      : '[data-act="session-undo"]';
            focusAction(selector);
        });
    }

    /** Executes the active confirmation (close discard / session undo / storage refresh). */
    function confirmCurrent(): void {
        const mode = confirmMode;
        confirmMode = null;
        if (mode === "close") {
            confirmDiscard();
            return;
        }
        if (mode === "undo") {
            restoreSession();
        } else if (mode === "refresh") {
            runRefresh();
        }
        tick().then(() => {
            const selector = mode === "refresh" ? '[data-act="refresh"]' : '[data-act="session-undo"]';
            focusAction(selector);
        });
    }

    function onPanelClick(event: MouseEvent): void {
        if (performance.now() < suppressClickUntil) return;
        const target = event.target as HTMLElement;
        if (target.closest(".yt-tweaks-statusbar")) return;
        if (confirmMode) cancelConfirm();
    }

    // * ESC ladder: palette → confirmation → surface → category → panel.
    //   TextInput and the data import preview stop Escape themselves for their inner layer.
    const FOCUSABLE_SEL =
        'a[href], button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([type="file"]):not([tabindex="-1"]), select, textarea, [tabindex]:not([tabindex="-1"])';

    function trapFocus(event: KeyboardEvent): void {
        if (event.key !== "Tab" || !panelEl) return;
        const container = paletteOpen ? panelEl.querySelector<HTMLElement>(".yt-tweaks-palette-box") : panelEl;
        if (!container) return;
        const focusables = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SEL)).filter(
            (element) => (element.offsetParent !== null || element === document.activeElement) && element.tabIndex >= 0,
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (event.shiftKey) {
            if (active === first || !container.contains(active)) {
                event.preventDefault();
                last.focus();
            }
        } else if (active === last || !container.contains(active)) {
            event.preventDefault();
            first.focus();
        }
    }

    function onKeydown(event: KeyboardEvent): void {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
            event.preventDefault();
            openPalette();
            return;
        }
        if (event.key === "Escape") {
            if (paletteOpen) {
                closePalette();
                return;
            }
            if (confirmMode) {
                cancelConfirm();
                return;
            }
            if (surface) {
                closeSurface();
                return;
            }
            if (view === "category") {
                backToStart();
                return;
            }
            requestClose();
            return;
        }
        trapFocus(event);
    }

    /**
     * Requests closing the panel: flushes pending autosave first. When the gate still blocks the
     * write (invalid value / failed write / unreadable storage), the footer switches to the
     * discard confirmation instead of closing with a state that differs from storage.
     */
    function requestClose(): void {
        // * Force-blur first: Stepper inputs clamp and TextInputs finalize on blur.
        (document.activeElement as HTMLElement | null)?.blur?.();
        persistUi();
        if (flushAutosave()) {
            closePanel();
            return;
        }
        confirmMode = "close";
        suppressClickUntil = performance.now() + 100;
    }

    /**
     * Discards unsaved changes: reverts to the last PERSISTED state, then closes.
     *
     * ! Not the session snapshot — "discard" means the storage value wins, keeping the invariant
     *   "panel closed ⇒ in-memory state == persisted state".
     */
    function confirmDiscard(): void {
        store.restoreSnapshot(store.savedSettings);
        applySystemLayers(store.settings);
        closePanel();
    }

    /** Unmounts the panel immediately (callers flush or explicitly discarded first). */
    function closePanel(): void {
        (document.activeElement as HTMLElement | null)?.blur?.();
        persistUi();
        onClose();
    }

    onMount(() => {
        captureSessionSnapshot();
        if (contentEl) {
            contentEl.scrollTop = ui && ui.view !== "start" && ui.activeCategory === activeCategory ? ui.scrollTop : 0;
            contentScrolled = contentEl.scrollTop > 4;
        }
        updateStats();
        statsInterval = setInterval(updateStats, 1000);
        document.addEventListener("keydown", onKeydown);
        window.addEventListener("resize", onWindowResize);
        panelEl?.querySelector<HTMLElement>(".yt-tweaks-close")?.focus();
    });

    onDestroy(() => {
        if (statsInterval) clearInterval(statsInterval);
        if (scrollSaveTimer) clearTimeout(scrollSaveTimer);
        if (enterTimer) clearTimeout(enterTimer);
        if (refreshFeedbackTimer !== null) clearTimeout(refreshFeedbackTimer);
        if (gestureFrame !== null) cancelAnimationFrame(gestureFrame);
        if (windowResizeFrame !== null) cancelAnimationFrame(windowResizeFrame);
        document.removeEventListener("keydown", onKeydown);
        window.removeEventListener("resize", onWindowResize);
        scrollSpy?.destroy();
    });
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
    class="yt-tweaks-backdrop"
    role="presentation"
    style="background: rgba(0,0,0,{backdropOpacity});"
    onclick={(event) => {
        if (event.target !== event.currentTarget) return;
        if (performance.now() < suppressClickUntil) return;
        if (confirmMode) {
            confirmMode = null;
            return;
        }
        requestClose();
    }}
>
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
        class="yt-tweaks-panel is-floating"
        class:is-dragging={dragging}
        class:is-resizing={resizing}
        role="dialog"
        aria-modal="true"
        aria-labelledby="yt-tweaks-panel-title"
        tabindex="-1"
        bind:this={panelEl}
        style="--pan-w:{bounds.width}px;--pan-h:{bounds.height}px;--pan-x:{bounds.left}px;--pan-y:{bounds.top}px;--yt-tweaks-resize-cursor:{resizeCursor};"
        onclick={onPanelClick}
        onpointermove={onPanelPointerMove}
        onpointerup={endGesture}
        onpointercancel={endGesture}
        onlostpointercapture={onPanelLostPointerCapture}
    >
        <a class="yt-tweaks-skip" href="#yt-tweaks-main" inert={paletteOpen}>{t("a11y.skipToContent")}</a>

        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
            class="yt-tweaks-header"
            inert={paletteOpen}
            title={t("a11y.movePanel")}
            onpointerdown={onHeaderPointerDown}
        >
            <span class="yt-tweaks-title-icon" aria-hidden="true">
                <img src={iconUrl} alt="" />
            </span>
            <span class="yt-tweaks-title" id="yt-tweaks-panel-title">YouTube UI Tweaks</span>
            <HeaderStatus />
            <div class="yt-tweaks-header-actions">
                {#if sessionDirty && confirmMode === null}
                    <button
                        type="button"
                        class="yt-tweaks-header-chip yt-tweaks-header-chip--undo"
                        data-act="session-undo"
                        aria-label={t("btn.undo")}
                        title={t("btn.undo")}
                        onclick={requestUndo}
                    >
                        <Icon path={UI_ICONS.undo} size={18} filled />
                    </button>
                {/if}
                <button
                    type="button"
                    class="yt-tweaks-header-chip yt-tweaks-headsearch"
                    aria-label={t("palette.open")}
                    aria-keyshortcuts="Control+K Meta+K"
                    title={`${t("palette.open")} (${SHORTCUT})`}
                    onclick={openPalette}
                >
                    <Icon path={UI_ICONS.search} size={18} />
                </button>
                <button
                    type="button"
                    class="yt-tweaks-header-chip yt-tweaks-headsize"
                    data-act="panel-size"
                    aria-label={panelSizeLabel}
                    title={panelSizeLabel}
                    disabled={sizeCycleTarget === null}
                    onclick={cyclePanelSize}
                >
                    <Icon path={MATERIAL_ICONS.fitScreen} size={18} filled viewBox={MATERIAL_ICON_VIEWBOX} />
                </button>
                <button
                    type="button"
                    class="yt-tweaks-header-chip yt-tweaks-header-chip--close yt-tweaks-close"
                    id="yt-tweaks-close"
                    aria-label={t("close.title")}
                    title={t("close.title")}
                    onclick={requestClose}
                >
                    <Icon path={UI_ICONS.close} size={18} />
                </button>
            </div>
        </div>

        <div class="yt-tweaks-resize-handles" inert={paletteOpen}>
            {#each RESIZE_HANDLES as handle (handle.cls)}
                <button
                    type="button"
                    class={`yt-tweaks-rh ${handle.cls}`}
                    aria-label={t(handle.labelKey)}
                    aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight Home End"
                    onpointerdown={(event) => onHandlePointerDown(event, handle.dir)}
                    onkeydown={(event) => onHandleKeydown(event, handle.dir)}
                ></button>
            {/each}
        </div>

        {#if tweaksOff}
            <div class="yt-tweaks-banner" role="note">{t("banner.tweaksOff")}</div>
        {/if}

        <div
            class="yt-tweaks-content"
            class:is-scrolled={contentScrolled}
            class:is-entering={contentEntering}
            id="yt-tweaks-main"
            tabindex="-1"
            bind:this={contentEl}
            onscroll={onContentScroll}
            inert={paletteOpen}
        >
            {#if surface === "data"}
                <DataSurface onClose={closeSurface} />
            {:else if surface === "info"}
                <InfoSurface onClose={closeSurface} {stats} />
            {:else if view === "start"}
                <StartPage onOpen={openCategory} />
            {:else}
                <CategoryPage
                    catId={activeCategory}
                    {activeSectionId}
                    onBack={backToStart}
                    onNext={openCategory}
                    onChip={scrollToSection}
                />
            {/if}
        </div>

        <StatusBar
            {confirmMode}
            {surface}
            {refreshing}
            inert={paletteOpen}
            {version}
            onCancelConfirm={cancelConfirm}
            onConfirm={confirmCurrent}
            onRequestRefresh={requestRefresh}
            onOpenSurface={openSurface}
            onCloseSurface={closeSurface}
        />

        {#if paletteOpen}
            <Palette
                {history}
                {version}
                onClose={closePalette}
                onJump={jumpFromPalette}
                onOpenCategory={openCategoryFromPalette}
                onOpenSurface={openSurface}
            />
        {/if}

        <Toast />
    </div>
</div>
