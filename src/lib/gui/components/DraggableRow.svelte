<script lang="ts">
    /**
     * DraggableRow: a card row with a grip + label drag zone and pointer-based
     * reordering. The control column (segmented pills) sits outside the draggable zone,
     * so selecting a pill never starts a row drag.
     *
     * Input model: mouse and pen drag from anywhere in the grip/label zone; touch drags
     * from the grip only, because the label zone must keep the panel's native vertical
     * scrolling. Touch therefore needs `touch-action: none` on the grip (shell.css).
     *
     * The grip is a focusable BUTTON; ArrowUp/ArrowDown on it is the keyboard equivalent
     * of the drag gesture. The row itself stays non-interactive (no tab stop).
     *
     * The owning `DragList` keeps the preview order and the insertion math; this row
     * owns the gesture, the full-row preview clone (`shell/dnd-ghost.ts`) and the
     * keyboard reorder. While dragging, the row stays in the flow at its prospective
     * slot and dims to 40 % so the list shows its post-drop order.
     */
    import { getContext, hasContext, onDestroy, onMount } from "svelte";
    import type { Snippet } from "svelte";
    import Icon from "./Icon.svelte";
    import { MATERIAL_ICON_VIEWBOX, MATERIAL_ICONS } from "../icons";
    import { t } from "../i18n.svelte";
    import { createDragGhost, grabOffset, positionDragGhost, type GhostOffset } from "../shell/dnd-ghost";
    import { dragSession } from "../shell/dnd-session.svelte";
    import { AUTO_SCROLL_EDGE, AUTO_SCROLL_MAX, autoScrollSpeed, type DragType } from "../shell/dnd-drop";
    import { DND_LIST_CONTEXT, type DragListApi } from "./dnd-list-context";

    let {
        id,
        label,
        children,
        onReorder,
        onKeyboardMove,
        dragType = "entry",
        disabled = false,
    }: {
        /** Stable id of this row (used as drag payload + registration key). */
        id: string;
        /** Field label (rendered after the drag-handle). */
        label: string;
        /** The control snippet (Segmented/etc.). */
        children?: Snippet;
        /** Callback fired on drop: (draggedId, targetId, "before" | "after"). */
        onReorder: (draggedId: string, targetId: string, position: "before" | "after") => void;
        /** Callback fired on ArrowUp/ArrowDown on the grip: (rowId, -1 | 1). */
        onKeyboardMove?: (id: string, dir: -1 | 1) => void;
        /** Drag payload type prefix — rows only accept drops inside their own list. */
        dragType?: DragType;
        /** When true, the row is not draggable and children are dimmed. */
        disabled?: boolean;
    } = $props();

    /** Movement in CSS px before a press turns into a drag. */
    const DRAG_THRESHOLD = 5;

    /** Owning list controller; absent only in isolated component tests. */
    const list: DragListApi | null = hasContext(DND_LIST_CONTEXT) ? getContext<DragListApi>(DND_LIST_CONTEXT) : null;

    let rowEl = $state<HTMLElement | null>(null);
    let zoneEl = $state<HTMLElement | null>(null);

    /** True while THIS row owns the active drag session in this list. */
    const dragging = $derived(Boolean(list && dragSession.listId === list.listId && dragSession.id === id));

    /** Armed pointer gesture; `started` flips once the threshold is crossed. */
    interface DragGesture {
        pointerId: number;
        startX: number;
        startY: number;
        started: boolean;
        offset: GhostOffset;
    }

    let gesture: DragGesture | null = null;
    let ghost: HTMLElement | null = null;
    let frame: number | null = null;
    let lastPointer: { x: number; y: number } | null = null;

    /** The panel's vertical scroll container (auto-scroll target during a drag). */
    function contentScroller(): HTMLElement | null {
        return zoneEl?.closest<HTMLElement>(".yt-tweaks-content") ?? document.getElementById("yt-tweaks-main");
    }

    /** Positions the ghost and refreshes the list insertion; auto-scrolls at the edges. */
    function tick(): void {
        frame = requestAnimationFrame(tick);
        const point = lastPointer;
        const state = gesture;
        if (!point || !state?.started) return;
        if (ghost) positionDragGhost(ghost, point.x, point.y, state.offset);
        const step = autoScrollStep(point.y);
        if (step !== 0) scrollContent(step);
        list?.update(point.y);
    }

    /** Signed auto-scroll step for the pointer's distance to the content edges. */
    function autoScrollStep(y: number): number {
        const content = contentScroller();
        if (!content) return 0;
        const rect = content.getBoundingClientRect();
        if (y < rect.top) return -AUTO_SCROLL_MAX;
        if (y > rect.bottom) return AUTO_SCROLL_MAX;
        const fromTop = autoScrollSpeed(y - rect.top, AUTO_SCROLL_EDGE, AUTO_SCROLL_MAX);
        if (fromTop > 0) return -fromTop;
        return autoScrollSpeed(rect.bottom - y, AUTO_SCROLL_EDGE, AUTO_SCROLL_MAX);
    }

    /** Scrolls the content instantly — the container's `scroll-behavior: smooth` would lag. */
    function scrollContent(step: number): void {
        const content = contentScroller();
        if (!content) return;
        const max = content.scrollHeight - content.clientHeight;
        const next = Math.max(0, Math.min(max, content.scrollTop + step));
        if (next !== content.scrollTop) content.scrollTo({ top: next, behavior: "instant" });
    }

    /** Arms a potential drag. Nothing is captured yet, so a tap still focuses the grip. */
    function onZonePointerDown(event: PointerEvent): void {
        if (disabled || !list || gesture || event.button !== 0) return;
        const target = event.target;
        const fromHandle = target instanceof Element && Boolean(target.closest(".yt-tweaks-dnd-handle"));
        // * Touch starts on the grip only: the label zone must keep native panel scrolling.
        if (event.pointerType === "touch" && !fromHandle) return;
        gesture = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            started: false,
            offset: { x: 0, y: 0 },
        };
        window.addEventListener("pointermove", onWindowPointerMove, { passive: false });
        window.addEventListener("pointerup", onWindowPointerUp);
        window.addEventListener("pointercancel", onWindowPointerCancel);
        window.addEventListener("blur", onWindowBlur);
    }

    /** Crosses the threshold → open the list session, build the ghost, start the loop. */
    function startDrag(state: DragGesture, event: PointerEvent): void {
        const row = rowEl;
        if (!row || !list || !list.begin(id, row, dragType)) {
            cleanup();
            return;
        }
        state.started = true;
        state.offset = grabOffset(row.getBoundingClientRect(), event.clientX, event.clientY);
        ghost = createDragGhost(row);
        positionDragGhost(ghost, event.clientX, event.clientY, state.offset);
        // * The row is reordered in the DOM by the preview; capture on the stable root.
        try {
            document.documentElement.setPointerCapture(event.pointerId);
        } catch {
            /* * Synthetic pointer events carry no capturable pointer. */
        }
        lastPointer = { x: event.clientX, y: event.clientY };
        window.addEventListener("keydown", onKeydown, true);
        frame = requestAnimationFrame(tick);
    }

    function onWindowPointerMove(event: PointerEvent): void {
        const state = gesture;
        if (!state || event.pointerId !== state.pointerId) return;
        if (!state.started) {
            const dx = event.clientX - state.startX;
            const dy = event.clientY - state.startY;
            if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
            startDrag(state, event);
        }
        if (!state.started) return;
        event.preventDefault();
        lastPointer = { x: event.clientX, y: event.clientY };
        // * Update immediately: a synthetic pointerup in the same task must see the move.
        list?.update(event.clientY);
    }

    function onWindowPointerUp(event: PointerEvent): void {
        const state = gesture;
        if (!state || event.pointerId !== state.pointerId) return;
        finishGesture(state.started);
    }

    function onWindowPointerCancel(event: PointerEvent): void {
        const state = gesture;
        if (!state || event.pointerId !== state.pointerId) return;
        cleanup();
    }

    function onWindowBlur(): void {
        cleanup();
    }

    /** Cancel the drag with Escape — the panel's ESC ladder must not close on top of it. */
    function onKeydown(event: KeyboardEvent): void {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        cleanup();
    }

    /** Commits the drop (when requested and valid) after tearing the gesture down. */
    function finishGesture(commit: boolean): void {
        // * The RAF loop may not have run since the last pointermove (synthetic events,
        //   throttled frames): resolve the final insertion from the last pointer now.
        if (commit && lastPointer) list?.update(lastPointer.y);
        list?.end(commit);
        cleanup();
    }

    /** Removes listeners, ghost, loop and session. Idempotent. */
    function cleanup(): void {
        if (frame !== null) {
            cancelAnimationFrame(frame);
            frame = null;
        }
        window.removeEventListener("pointermove", onWindowPointerMove);
        window.removeEventListener("pointerup", onWindowPointerUp);
        window.removeEventListener("pointercancel", onWindowPointerCancel);
        window.removeEventListener("blur", onWindowBlur);
        window.removeEventListener("keydown", onKeydown, true);
        const state = gesture;
        gesture = null;
        lastPointer = null;
        if (state?.started) {
            list?.end(false);
            try {
                if (document.documentElement.hasPointerCapture(state.pointerId)) {
                    document.documentElement.releasePointerCapture(state.pointerId);
                }
            } catch {
                /* * Capture was never taken (synthetic event). */
            }
        }
        ghost?.remove();
        ghost = null;
        if (dragSession.id === id && dragSession.listId === list?.listId) dragSession.clear();
    }

    function onGripKeydown(event: KeyboardEvent): void {
        if (disabled || !onKeyboardMove) return;
        if (event.key === "ArrowUp") {
            event.preventDefault();
            onKeyboardMove(id, -1);
        } else if (event.key === "ArrowDown") {
            event.preventDefault();
            onKeyboardMove(id, 1);
        }
    }

    onMount(() => {
        if (rowEl && list) list.register(id, rowEl);
        return () => list?.unregister(id);
    });

    onDestroy(cleanup);
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
    class="yt-tweaks-dnd-row"
    bind:this={rowEl}
    data-row-id={id}
    data-drag-type={dragType}
    class:is-dragging={dragging}
    class:is-disabled={disabled}
>
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="yt-tweaks-dnd-zone" bind:this={zoneEl} onpointerdown={onZonePointerDown}>
        <button
            type="button"
            class="yt-tweaks-dnd-handle"
            title={t("field.dragHandle")}
            aria-label={`${t("field.dragHandle")} — ${label}`}
            aria-keyshortcuts="ArrowUp ArrowDown"
            {disabled}
            onkeydown={onGripKeydown}
        >
            <Icon path={MATERIAL_ICONS.dragIndicator} viewBox={MATERIAL_ICON_VIEWBOX} size={20} filled />
        </button>
        <span class="yt-tweaks-field-label">{label}</span>
    </div>
    {#if children}
        <div class="yt-tweaks-field-control">
            {@render children()}
        </div>
    {/if}
</div>
