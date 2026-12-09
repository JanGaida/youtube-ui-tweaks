// ─────────────────────────────────────────────────────────────────────────────
// MARK: Pan scroll — left-button panning for horizontal panel strips
// ─────────────────────────────────────────────────────────────────────────────
// * Shared by the segmented track and the section-chip track. Panning is a
//   mouse/pen affordance: touch keeps the browser's native scroll gesture
//   (inertia, fling, overscroll), so this module never touches touch pointers.
// * The pointer is captured only after the threshold, so a plain click still reaches
//   the chip/pill under the cursor. A pan swallows exactly one following click in the
//   capture phase, so panning never changes a selection.

/** Movement in CSS px before a press turns into a pan. */
export const PAN_THRESHOLD = 4;

/** Options for {@link attachPanScroll}. */
export interface PanScrollOptions {
    /** Extra gate evaluated at pointerdown (default: the track overflows horizontally). */
    isEnabled?: () => boolean;
    /** Mirrors the pan state into component class state (`is-dragging`). */
    onDragChange?: (dragging: boolean) => void;
    /** Movement in CSS px before the pan starts (default {@link PAN_THRESHOLD}). */
    threshold?: number;
}

/** True when `el` overflows horizontally by at least one pixel. */
export function isHorizontallyScrollable(el: HTMLElement): boolean {
    return el.scrollWidth - el.clientWidth > 1;
}

/**
 * Attaches left-button panning to a horizontal scroll container.
 *
 * @param el      - The scroll container (its `scrollLeft` is driven directly).
 * @param options - Gates, threshold and a drag-state callback.
 * @returns Cleanup function that removes every listener.
 */
export function attachPanScroll(el: HTMLElement, options: PanScrollOptions = {}): () => void {
    const threshold = options.threshold ?? PAN_THRESHOLD;
    const isEnabled = options.isEnabled ?? (() => isHorizontallyScrollable(el));

    let pan: { pointerId: number; startX: number; startScroll: number; moved: boolean } | null = null;
    let suppressClick = false;
    let clickResetTimer: ReturnType<typeof setTimeout> | null = null;

    /** Arms a potential pan; nothing is captured yet so a click still lands on its target. */
    function onPointerDown(event: PointerEvent): void {
        suppressClick = false;
        if (event.pointerType === "touch" || event.button !== 0) return;
        if (!isEnabled()) return;
        pan = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startScroll: el.scrollLeft,
            moved: false,
        };
    }

    /** Starts the pan after the threshold and follows the pointer 1:1. */
    function onPointerMove(event: PointerEvent): void {
        const state = pan;
        if (!state || state.pointerId !== event.pointerId) return;
        const dx = event.clientX - state.startX;
        if (!state.moved) {
            if (Math.abs(dx) < threshold) return;
            state.moved = true;
            try {
                el.setPointerCapture(event.pointerId);
            } catch {
                /* * Synthetic pointer events carry no capturable pointer. */
            }
            options.onDragChange?.(true);
        }
        event.preventDefault();
        el.scrollLeft = state.startScroll - dx;
    }

    /** Ends the pan and arms the one-shot click guard. */
    function endDrag(event: PointerEvent): void {
        const state = pan;
        if (!state || state.pointerId !== event.pointerId) return;
        pan = null;
        if (state.moved) {
            options.onDragChange?.(false);
            suppressClick = true;
            if (clickResetTimer) clearTimeout(clickResetTimer);
            clickResetTimer = setTimeout(() => {
                suppressClick = false;
                clickResetTimer = null;
            }, 0);
            try {
                if (el.hasPointerCapture(event.pointerId)) el.releasePointerCapture(event.pointerId);
            } catch {
                /* * Capture was never taken (threshold not reached / synthetic event). */
            }
        }
    }

    /** Swallows the click that closes a pan before it can reach the chip/pill. */
    function onClickCapture(event: MouseEvent): void {
        if (!suppressClick) return;
        suppressClick = false;
        if (clickResetTimer) {
            clearTimeout(clickResetTimer);
            clickResetTimer = null;
        }
        event.preventDefault();
        event.stopPropagation();
    }

    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("pointermove", onPointerMove);
    el.addEventListener("pointerup", endDrag);
    el.addEventListener("pointercancel", endDrag);
    el.addEventListener("lostpointercapture", endDrag);
    el.addEventListener("click", onClickCapture, true);

    return () => {
        if (clickResetTimer) clearTimeout(clickResetTimer);
        el.removeEventListener("pointerdown", onPointerDown);
        el.removeEventListener("pointermove", onPointerMove);
        el.removeEventListener("pointerup", endDrag);
        el.removeEventListener("pointercancel", endDrag);
        el.removeEventListener("lostpointercapture", endDrag);
        el.removeEventListener("click", onClickCapture, true);
    };
}
