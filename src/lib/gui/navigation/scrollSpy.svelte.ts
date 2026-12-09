// ─────────────────────────────────────────────────────────────────────────────
// MARK: Scroll-Spy — scroll-driven active-section tracking
// ─────────────────────────────────────────────────────────────────────────────
// * Scans the section cards on every (rAF-throttled) scroll and activates the LAST card
//   whose top edge is above the sticky catbar bottom + 8px.
// * End of scroll is an explicit case: when the content cannot scroll further, the last
//   section wins — short trailing sections never reach the top threshold on their own.
// * `setActive(id)` locks the spy while a programmatic smooth scroll runs. The lock is
//   released by `scrollend` (event-driven, no timing guess) or by any user input.
// * ! Called from an `$effect` — the container + sections are already in the DOM.

/** Return handle from `createScrollSpy` — exposes the lock + cleanup. */
export interface ScrollSpy {
    /** Locks the spy on `id` until the smooth scroll settles. */
    setActive: (id: string) => void;
    /** Syncs from the current scroll position without locking. Used on mount/restore. */
    syncFromScroll: () => void;
    /** Disconnects listeners and releases resources. Call on destroy. */
    destroy: () => void;
}

/** Fallback lock window for browsers without the `scrollend` event. */
const LOCK_FALLBACK_MS = 1500;
/** Sub-pixel tolerance for "the scroller is at its very end". */
const BOTTOM_EPSILON = 2;
/** Content that fits the viewport is never "at the end". */
const MIN_SCROLLABLE_PX = 4;

/**
 * Creates the scroll-spy for a category scroll container.
 *
 * @param containerEl - The scroll container element (the `.yt-tweaks-content` div).
 * @param sectionIds  - The section ids to observe (must match `data-section` attrs).
 * @param onActive    - Receives the active section id; the caller owns the state.
 */
export function createScrollSpy(
    containerEl: HTMLElement,
    sectionIds: string[],
    onActive: (id: string) => void,
): ScrollSpy {
    let raf: number | null = null;
    let locked = false;
    let lockTimer: ReturnType<typeof setTimeout> | null = null;
    const hasScrollEnd = "onscrollend" in window;

    function cards(): HTMLElement[] {
        return sectionIds
            .map((id) => containerEl.querySelector<HTMLElement>(`[data-section="${id}"]`))
            .filter((el): el is HTMLElement => Boolean(el));
    }

    function emit(id: string): void {
        onActive(id);
    }

    function clearLockTimer(): void {
        if (lockTimer !== null) {
            clearTimeout(lockTimer);
            lockTimer = null;
        }
    }

    function lastSectionId(): string | null {
        for (let index = sectionIds.length - 1; index >= 0; index -= 1) {
            const id = sectionIds[index];
            if (id && containerEl.querySelector(`[data-section="${id}"]`)) return id;
        }
        return null;
    }

    function scan(): void {
        const list = cards();
        if (list.length === 0) return;
        const scroller = containerEl;
        const scrollableY = scroller.scrollHeight - scroller.clientHeight > MIN_SCROLLABLE_PX;
        // * Bottom edge: the trailing section may be shorter than the threshold band.
        if (scrollableY && scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= BOTTOM_EPSILON) {
            const last = lastSectionId();
            if (last) emit(last);
            return;
        }
        const bar = containerEl.querySelector<HTMLElement>(".yt-tweaks-catbar");
        const barHeight = bar?.getBoundingClientRect().height ?? 0;
        const limit = containerEl.getBoundingClientRect().top + barHeight + 8;
        let current = list[0];
        for (const card of list) {
            if (card.getBoundingClientRect().top <= limit + 1) current = card;
        }
        const id = current.getAttribute("data-section");
        if (id) emit(id);
    }

    function update(): void {
        if (raf !== null) return;
        raf = requestAnimationFrame(() => {
            raf = null;
            if (locked) return;
            scan();
        });
    }

    function release(): void {
        locked = false;
        clearLockTimer();
        scan();
    }

    function setActive(id: string): void {
        emit(id);
        locked = true;
        clearLockTimer();
        if (!hasScrollEnd) {
            lockTimer = setTimeout(release, LOCK_FALLBACK_MS);
        }
    }

    function syncFromScroll(): void {
        locked = false;
        clearLockTimer();
        scan();
    }

    function destroy(): void {
        if (raf !== null) {
            cancelAnimationFrame(raf);
            raf = null;
        }
        clearLockTimer();
        containerEl.removeEventListener("scroll", update);
        containerEl.removeEventListener("wheel", release);
        containerEl.removeEventListener("touchstart", release);
        containerEl.removeEventListener("pointerdown", release);
        containerEl.removeEventListener("keydown", release);
        containerEl.removeEventListener("scrollend", release);
    }

    containerEl.addEventListener("scroll", update, { passive: true });
    containerEl.addEventListener("wheel", release, { passive: true });
    containerEl.addEventListener("touchstart", release, { passive: true });
    containerEl.addEventListener("pointerdown", release, { passive: true });
    containerEl.addEventListener("keydown", release);
    if (hasScrollEnd) {
        containerEl.addEventListener("scrollend", release, { passive: true });
    }

    return {
        setActive,
        syncFromScroll,
        destroy,
    };
}
