// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { toast } from "../toast.svelte";

/**
 * Toast store — transient messages with WCAG-aware timer pause/resume and focus return.
 *
 * Timers are faked; `performance.now()` is controlled explicitly so the remaining-time
 * arithmetic is deterministic.
 */

let now = 1000;

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    document.body.innerHTML = "";
    toast.hide();
});

afterEach(() => {
    toast.hide();
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe("ToastStore", () => {
    it("shows a message with the default duration and options", () => {
        const action = vi.fn();
        toast.show("Saved", { actionLabel: "Undo", action, duration: 2500 });
        expect(toast.current).toMatchObject({
            message: "Saved",
            actionLabel: "Undo",
            duration: 2500,
        });
        expect(toast.current?.action).toBe(action);
    });

    it("defaults the duration to 1800 ms", () => {
        toast.show("Hi");
        expect(toast.current?.duration).toBe(1800);
    });

    it("auto-hides when the duration elapses", () => {
        toast.show("Hi", { duration: 500 });
        vi.advanceTimersByTime(499);
        expect(toast.current).not.toBeNull();
        vi.advanceTimersByTime(1);
        expect(toast.current).toBeNull();
    });

    it("pauses the remaining time and resumes with it", () => {
        toast.show("Hi", { duration: 500 });
        now = 1200;
        vi.advanceTimersByTime(200);

        toast.pause();
        vi.advanceTimersByTime(1000);
        expect(toast.current).not.toBeNull();

        toast.resume();
        vi.advanceTimersByTime(299);
        expect(toast.current).not.toBeNull();
        vi.advanceTimersByTime(1);
        expect(toast.current).toBeNull();
    });

    it("hides immediately on resume when no time remains", () => {
        toast.show("Hi", { duration: 100 });
        now = 2000;
        toast.pause();
        toast.resume();
        expect(toast.current).toBeNull();
    });

    it("returns focus to the shell trigger when the toast had focus", () => {
        document.body.innerHTML =
            '<button id="t" class="yt-tweaks-toast"></button><button id="h" class="yt-tweaks-headsearch"></button>';
        const toastButton = document.getElementById("t") as HTMLButtonElement;
        const headsearch = document.getElementById("h") as HTMLButtonElement;

        toast.show("Hi", { duration: 5000 });
        toastButton.focus();
        const focusSpy = vi.spyOn(headsearch, "focus");

        toast.hide();

        expect(focusSpy).toHaveBeenCalledTimes(1);
        expect(toast.current).toBeNull();
    });

    it("runs the action after hiding", () => {
        const action = vi.fn();
        toast.show("Hi", { action, duration: 5000 });
        toast.runAction();
        expect(action).toHaveBeenCalledTimes(1);
        expect(toast.current).toBeNull();
    });

    it("replaces an active toast and cancels its old timer", () => {
        toast.show("A", { duration: 100 });
        vi.advanceTimersByTime(50);
        toast.show("B", { duration: 200 });

        vi.advanceTimersByTime(60);
        expect(toast.current?.message).toBe("B");

        vi.advanceTimersByTime(140);
        expect(toast.current).toBeNull();
    });
});
