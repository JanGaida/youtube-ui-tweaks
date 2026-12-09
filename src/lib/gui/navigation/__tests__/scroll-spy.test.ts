// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createScrollSpy, type ScrollSpy } from "../scrollSpy.svelte";

/**
 * Scroll-spy — scroll-driven active-section tracking with a programmatic-scroll lock.
 *
 * rAF is queued and flushed manually so the "one pending frame" guard is observable;
 * timers are faked so the lock fallback is deterministic.
 */

let rafQueue: FrameRequestCallback[] = [];
let cancelRaf: ReturnType<typeof vi.fn>;

function flushRaf(): void {
    const queue = rafQueue;
    rafQueue = [];
    for (const cb of queue) cb(0);
}

function rect(top: number, height = 0): DOMRect {
    return { top, height } as unknown as DOMRect;
}

interface Fixture {
    container: HTMLElement;
    bar: HTMLElement;
    cards: Record<string, HTMLElement>;
}

function makeFixture(ids: string[]): Fixture {
    const container = document.createElement("div");
    container.className = "yt-tweaks-content";
    const bar = document.createElement("div");
    bar.className = "yt-tweaks-catbar";
    container.appendChild(bar);

    const cards: Record<string, HTMLElement> = {};
    for (const id of ids) {
        const card = document.createElement("div");
        card.setAttribute("data-section", id);
        container.appendChild(card);
        cards[id] = card;
    }
    document.body.appendChild(container);

    vi.spyOn(container, "getBoundingClientRect").mockReturnValue(rect(0));
    vi.spyOn(bar, "getBoundingClientRect").mockReturnValue(rect(0, 40));
    setScroll(container, { scrollHeight: 1000, clientHeight: 100, scrollTop: 0 });

    return { container, bar, cards };
}

function setScroll(el: HTMLElement, values: { scrollHeight: number; clientHeight: number; scrollTop: number }): void {
    for (const key of ["scrollHeight", "clientHeight", "scrollTop"] as const) {
        Object.defineProperty(el, key, { configurable: true, get: () => values[key] });
    }
}

function topOf(card: HTMLElement, top: number): void {
    vi.spyOn(card, "getBoundingClientRect").mockReturnValue(rect(top));
}

let spy: ScrollSpy | null = null;
let active: string[] = [];

beforeEach(() => {
    vi.useFakeTimers();
    rafQueue = [];
    active = [];
    cancelRaf = vi.fn();
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
        rafQueue.push(cb);
        return rafQueue.length;
    });
    vi.stubGlobal("cancelAnimationFrame", cancelRaf);
    document.body.innerHTML = "";
});

afterEach(() => {
    spy?.destroy();
    spy = null;
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
});

describe("createScrollSpy", () => {
    it("activates the last card above the sticky threshold", () => {
        const { container, cards } = makeFixture(["a", "b", "c"]);
        topOf(cards.a, 0);
        topOf(cards.b, 40);
        topOf(cards.c, 600);

        spy = createScrollSpy(container, ["a", "b", "c"], (id) => active.push(id));

        container.dispatchEvent(new Event("scroll"));
        flushRaf();

        expect(active.at(-1)).toBe("b");
    });

    it("wins the last section at the end of the scroll", () => {
        const { container, cards } = makeFixture(["a", "b", "c"]);
        topOf(cards.a, 0);
        topOf(cards.b, 300);
        topOf(cards.c, 600);
        setScroll(container, { scrollHeight: 1000, clientHeight: 100, scrollTop: 900 });

        spy = createScrollSpy(container, ["a", "b", "c"], (id) => active.push(id));

        container.dispatchEvent(new Event("scroll"));
        flushRaf();

        expect(active.at(-1)).toBe("c");
    });

    it("does not treat a non-scrollable container as the end", () => {
        const { container, cards } = makeFixture(["a", "b", "c"]);
        topOf(cards.a, 0);
        topOf(cards.b, 40);
        topOf(cards.c, 600);
        setScroll(container, { scrollHeight: 100, clientHeight: 100, scrollTop: 0 });

        spy = createScrollSpy(container, ["a", "b", "c"], (id) => active.push(id));

        container.dispatchEvent(new Event("scroll"));
        flushRaf();

        expect(active.at(-1)).toBe("b");
    });

    it("locks while a programmatic scroll runs and releases on user input", () => {
        const { container, cards } = makeFixture(["a", "b", "c"]);
        topOf(cards.a, 0);
        topOf(cards.b, 300);
        topOf(cards.c, 600);

        spy = createScrollSpy(container, ["a", "b", "c"], (id) => active.push(id));

        spy.setActive("a");
        expect(active.at(-1)).toBe("a");

        topOf(cards.b, 0);
        container.dispatchEvent(new Event("scroll"));
        flushRaf();
        expect(active.at(-1)).toBe("a");

        container.dispatchEvent(new Event("wheel"));
        expect(active.at(-1)).toBe("b");
    });

    it.skipIf("onscrollend" in window)("releases the lock via the fallback timer", () => {
        const { container, cards } = makeFixture(["a", "b", "c"]);
        topOf(cards.a, 0);
        topOf(cards.b, 300);
        topOf(cards.c, 600);

        spy = createScrollSpy(container, ["a", "b", "c"], (id) => active.push(id));

        spy.setActive("a");
        topOf(cards.b, 0);

        vi.advanceTimersByTime(1499);
        expect(active.at(-1)).toBe("a");
        vi.advanceTimersByTime(1);
        expect(active.at(-1)).toBe("b");
    });

    it("syncs from the current scroll position without locking", () => {
        const { container, cards } = makeFixture(["a", "b", "c"]);
        topOf(cards.a, 0);
        topOf(cards.b, 0);
        topOf(cards.c, 600);

        spy = createScrollSpy(container, ["a", "b", "c"], (id) => active.push(id));
        spy.syncFromScroll();

        expect(active.at(-1)).toBe("b");
    });

    it("cancels the pending frame and removes every listener on destroy", () => {
        const { container, cards } = makeFixture(["a", "b", "c"]);
        topOf(cards.a, 0);
        topOf(cards.b, 300);
        topOf(cards.c, 600);
        const removeSpy = vi.spyOn(container, "removeEventListener");

        spy = createScrollSpy(container, ["a", "b", "c"], (id) => active.push(id));
        container.dispatchEvent(new Event("scroll"));
        spy.destroy();

        expect(cancelRaf).toHaveBeenCalled();
        for (const type of ["scroll", "wheel", "touchstart", "pointerdown", "keydown", "scrollend"]) {
            expect(removeSpy).toHaveBeenCalledWith(type, expect.any(Function));
        }
        spy = null;
    });
});
