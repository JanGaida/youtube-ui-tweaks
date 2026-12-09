// ─────────────────────────────────────────────────────────────────────────────
// MARK: Toast store — transient messages with an optional action (undo)
// ─────────────────────────────────────────────────────────────────────────────
// * The toast lives inside the panel. Timers pause on focus/hover (WCAG 2.2.1) and
//   focus returns to the shell search trigger before the toast is removed.

export interface ToastState {
    message: string;
    actionLabel?: string;
    action?: () => void;
    duration: number;
}

class ToastStore {
    current = $state<ToastState | null>(null);
    private timer: ReturnType<typeof setTimeout> | null = null;
    private startedAt = 0;
    private remaining = 0;
    private paused = false;

    show(message: string, options: Partial<Omit<ToastState, "message">> = {}): void {
        this.clearTimer();
        this.current = {
            message,
            actionLabel: options.actionLabel,
            action: options.action,
            duration: options.duration ?? 1800,
        };
        this.remaining = this.current.duration;
        this.arm();
    }

    hide(): void {
        const hadFocus = Boolean(document.activeElement && document.activeElement.closest(".yt-tweaks-toast"));
        this.clearTimer();
        this.current = null;
        this.paused = false;
        this.remaining = 0;
        if (hadFocus) {
            const fallback =
                document.querySelector<HTMLElement>(".yt-tweaks-headsearch") ??
                document.querySelector<HTMLElement>(".yt-tweaks-cat-title");
            fallback?.focus({ preventScroll: true });
        }
    }

    pause(): void {
        if (!this.timer || this.paused) return;
        this.remaining = Math.max(0, this.remaining - (performance.now() - this.startedAt));
        this.clearTimer();
        this.paused = true;
    }

    resume(): void {
        if (!this.paused) return;
        this.paused = false;
        if (this.remaining <= 0) {
            this.hide();
            return;
        }
        this.arm();
    }

    runAction(): void {
        const action = this.current?.action;
        this.hide();
        action?.();
    }

    private arm(): void {
        this.startedAt = performance.now();
        this.timer = setTimeout(() => this.hide(), this.remaining);
    }

    private clearTimer(): void {
        if (this.timer) clearTimeout(this.timer);
        this.timer = null;
    }
}

/** Singleton toast store. */
export const toast = new ToastStore();
