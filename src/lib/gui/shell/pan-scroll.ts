// ─────────────────────────────────────────────────────────────────────────────
// MARK: Pan scroll — horizontal strip panning + vertical touch fallback
// ─────────────────────────────────────────────────────────────────────────────
// * Shared by the segmented track and the section-chip track. Mouse and pen drag the
//   strip directly; touch keeps the browser's native horizontal scroll gesture.
// * Native vertical scrolling is restored for gestures that start on a strip: Chromium
//   binds the gesture to the nested horizontal scroller and never chains a vertical swipe
//   to the panel content. A non-passive touch listener therefore drives the containing
//   content scroller manually once the swipe is vertical-dominant; horizontal touches stay
//   native.
// * The pointer is captured only after the threshold, so a plain click still reaches the
//   chip/pill under the cursor. A pan swallows exactly one following click in the capture
//   phase, so panning never changes a selection.

/** Movement in CSS px before a press turns into a pan. */
export const PAN_THRESHOLD = 4;

/** The scroll containers that own the panel's vertical scrolling. */
const VERTICAL_SCROLL_SELECTOR = ".yt-tweaks-content, .yt-tweaks-palette-results";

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
 * Attaches pointer panning to a horizontal scroll container and restores vertical touch
 * scrolling for swipes that start on the strip.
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

    let touch: {
        startX: number;
        startY: number;
        startScrollTop: number;
        container: HTMLElement | null;
        mode: "pending" | "vertical" | "horizontal";
    } | null = null;
    let touchScrolled = false;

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

    /** Records the touch start and its nearest vertical scroll container. */
    function onTouchStart(event: TouchEvent): void {
        if (event.touches.length !== 1) {
            touch = null;
            return;
        }
        const point = event.touches[0];
        const container = el.closest<HTMLElement>(VERTICAL_SCROLL_SELECTOR);
        touch = {
            startX: point.clientX,
            startY: point.clientY,
            startScrollTop: container?.scrollTop ?? 0,
            container,
            mode: "pending",
        };
    }

    /**
     * Drives the panel content for a vertical-dominant touch swipe.
     *
     * * Horizontal swipes stay native (`mode = "horizontal"`). Vertical swipes take over
     *   from the stuck nested scroller, preventing the default and moving `scrollTop` 1:1.
     */
    function onTouchMove(event: TouchEvent): void {
        const state = touch;
        if (!state || !state.container || event.touches.length !== 1) return;
        const point = event.touches[0];
        const dx = point.clientX - state.startX;
        const dy = point.clientY - state.startY;

        if (state.mode === "pending") {
            if (Math.abs(dy) > Math.abs(dx)) {
                if (Math.abs(dy) < threshold) return;
                state.mode = "vertical";
            } else {
                if (Math.abs(dx) < threshold) return;
                state.mode = "horizontal";
                return;
            }
        }
        if (state.mode !== "vertical") return;

        event.preventDefault();
        touchScrolled = true;
        state.container.scrollTo({
            top: state.startScrollTop - dy,
            behavior: "instant",
        });
    }

    /** Clears the touch state and swallows the click that follows a fallback scroll. */
    function endTouch(): void {
        if (touchScrolled) {
            suppressClick = true;
            if (clickResetTimer) clearTimeout(clickResetTimer);
            clickResetTimer = setTimeout(() => {
                suppressClick = false;
                clickResetTimer = null;
            }, 500);
        }
        touchScrolled = false;
        touch = null;
    }

    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("pointermove", onPointerMove);
    el.addEventListener("pointerup", endDrag);
    el.addEventListener("pointercancel", endDrag);
    el.addEventListener("lostpointercapture", endDrag);
    el.addEventListener("click", onClickCapture, true);
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", endTouch);
    el.addEventListener("touchcancel", endTouch);

    return () => {
        if (clickResetTimer) clearTimeout(clickResetTimer);
        el.removeEventListener("pointerdown", onPointerDown);
        el.removeEventListener("pointermove", onPointerMove);
        el.removeEventListener("pointerup", endDrag);
        el.removeEventListener("pointercancel", endDrag);
        el.removeEventListener("lostpointercapture", endDrag);
        el.removeEventListener("click", onClickCapture, true);
        el.removeEventListener("touchstart", onTouchStart);
        el.removeEventListener("touchmove", onTouchMove);
        el.removeEventListener("touchend", endTouch);
        el.removeEventListener("touchcancel", endTouch);
    };
}
