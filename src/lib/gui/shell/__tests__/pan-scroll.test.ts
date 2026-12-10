// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { attachPanScroll } from "../pan-scroll";

/** Builds a horizontally overflowing track with a scripted `scrollLeft`. */
function makeTrack(scrollWidth = 400, clientWidth = 100, startScroll = 50): HTMLDivElement {
    const el = document.createElement("div");
    document.body.append(el);
    Object.defineProperty(el, "scrollWidth", { configurable: true, value: scrollWidth });
    Object.defineProperty(el, "clientWidth", { configurable: true, value: clientWidth });
    let scrollLeft = startScroll;
    Object.defineProperty(el, "scrollLeft", {
        configurable: true,
        get: () => scrollLeft,
        set: (value: number) => {
            scrollLeft = value;
        },
    });
    return el;
}

/** Wraps a track in the panel content scroller with scripted scrollTop/scrollTo. */
function makeScrollableTrack(): { track: HTMLDivElement; content: HTMLDivElement } {
    const content = document.createElement("div");
    content.className = "yt-tweaks-content";
    let scrollTop = 0;
    Object.defineProperty(content, "scrollTop", {
        configurable: true,
        get: () => scrollTop,
        set: (value: number) => {
            scrollTop = value;
        },
    });
    Object.defineProperty(content, "scrollTo", {
        configurable: true,
        value: (options: ScrollToOptions) => {
            scrollTop = Number(options.top ?? 0);
        },
    });
    const track = makeTrack();
    content.append(track);
    document.body.append(content);
    return { track, content };
}

/** jsdom touch event with one active finger. */
function touchEvent(type: string, x: number, y: number): Event {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "touches", { value: [{ clientX: x, clientY: y }] });
    return event;
}

/** jsdom-neutral pointer event: MouseEvent plus the pointer fields the helper reads. */
function pointerEvent(
    type: string,
    init: { x?: number; y?: number; button?: number; pointerType?: string; pointerId?: number } = {},
): PointerEvent {
    const event = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        button: init.button ?? 0,
        clientX: init.x ?? 0,
        clientY: init.y ?? 0,
    });
    Object.defineProperty(event, "pointerId", { value: init.pointerId ?? 1 });
    Object.defineProperty(event, "pointerType", { value: init.pointerType ?? "mouse" });
    return event as PointerEvent;
}

const cleanups: (() => void)[] = [];

function attach(el: HTMLElement, options: Parameters<typeof attachPanScroll>[1] = {}): () => void {
    const destroy = attachPanScroll(el, options);
    cleanups.push(destroy);
    return destroy;
}

afterEach(() => {
    while (cleanups.length) cleanups.pop()?.();
    document.body.innerHTML = "";
});

describe("attachPanScroll", () => {
    it("starts after the threshold and follows the pointer 1:1", () => {
        const el = makeTrack();
        const states: boolean[] = [];
        attach(el, { onDragChange: (dragging) => states.push(dragging) });

        el.dispatchEvent(pointerEvent("pointerdown", { x: 200 }));
        el.dispatchEvent(pointerEvent("pointermove", { x: 197 }));

        expect(el.scrollLeft).toBe(50);
        expect(states).toEqual([]);

        el.dispatchEvent(pointerEvent("pointermove", { x: 180 }));

        expect(el.scrollLeft).toBe(70);
        expect(states).toEqual([true]);

        el.dispatchEvent(pointerEvent("pointerup", { x: 180 }));
        expect(states).toEqual([true, false]);
    });

    it("ignores touch pointers for horizontal panning (native scroll)", () => {
        const el = makeTrack();
        attach(el);

        el.dispatchEvent(pointerEvent("pointerdown", { x: 200, pointerType: "touch" }));
        el.dispatchEvent(pointerEvent("pointermove", { x: 100, pointerType: "touch" }));

        expect(el.scrollLeft).toBe(50);
    });

    it("forwards a vertical touch swipe to the panel content", () => {
        const { track, content } = makeScrollableTrack();
        attach(track);

        track.dispatchEvent(touchEvent("touchstart", 200, 100));
        const move = touchEvent("touchmove", 198, 80);
        track.dispatchEvent(move);

        expect(content.scrollTop).toBe(20);
        expect(move.defaultPrevented).toBe(true);
        track.dispatchEvent(touchEvent("touchend", 198, 80));
    });

    it("leaves a horizontal touch swipe to the native track scroll", () => {
        const { track, content } = makeScrollableTrack();
        attach(track);

        track.dispatchEvent(touchEvent("touchstart", 200, 100));
        const move = touchEvent("touchmove", 180, 101);
        track.dispatchEvent(move);

        expect(content.scrollTop).toBe(0);
        expect(move.defaultPrevented).toBe(false);
    });

    it("swallows the click after a vertical fallback scroll", () => {
        const { track } = makeScrollableTrack();
        const chip = document.createElement("button");
        track.append(chip);
        attach(track);

        track.dispatchEvent(touchEvent("touchstart", 200, 100));
        track.dispatchEvent(touchEvent("touchmove", 198, 80));
        track.dispatchEvent(touchEvent("touchend", 198, 80));

        const click = new MouseEvent("click", { bubbles: true, cancelable: true });
        chip.dispatchEvent(click);
        expect(click.defaultPrevented).toBe(true);
    });

    it("does not arm when the track does not overflow", () => {
        const el = makeTrack(100, 100);
        const states: boolean[] = [];
        attach(el, { onDragChange: (dragging) => states.push(dragging) });

        el.dispatchEvent(pointerEvent("pointerdown", { x: 200 }));
        el.dispatchEvent(pointerEvent("pointermove", { x: 100 }));

        expect(el.scrollLeft).toBe(50);
        expect(states).toEqual([]);
    });

    it("ignores non-primary buttons and the extra isEnabled gate", () => {
        const el = makeTrack();
        attach(el, { isEnabled: () => false });

        el.dispatchEvent(pointerEvent("pointerdown", { x: 200 }));
        el.dispatchEvent(pointerEvent("pointermove", { x: 100 }));
        expect(el.scrollLeft).toBe(50);

        const enabled = makeTrack();
        attach(enabled);
        enabled.dispatchEvent(pointerEvent("pointerdown", { x: 200, button: 2 }));
        enabled.dispatchEvent(pointerEvent("pointermove", { x: 100 }));
        expect(enabled.scrollLeft).toBe(50);
    });

    it("swallows exactly one click after a pan", () => {
        const el = makeTrack();
        const chip = document.createElement("button");
        el.append(chip);
        attach(el);

        el.dispatchEvent(pointerEvent("pointerdown", { x: 200 }));
        el.dispatchEvent(pointerEvent("pointermove", { x: 150 }));
        el.dispatchEvent(pointerEvent("pointerup", { x: 150 }));

        const swallowed = new MouseEvent("click", { bubbles: true, cancelable: true });
        chip.dispatchEvent(swallowed);
        expect(swallowed.defaultPrevented).toBe(true);

        const plainClick = new MouseEvent("click", { bubbles: true, cancelable: true });
        chip.dispatchEvent(plainClick);
        expect(plainClick.defaultPrevented).toBe(false);
    });

    it("removes every listener on cleanup", () => {
        const el = makeTrack();
        const destroy = attach(el);
        destroy();

        el.dispatchEvent(pointerEvent("pointerdown", { x: 200 }));
        el.dispatchEvent(pointerEvent("pointermove", { x: 100 }));

        expect(el.scrollLeft).toBe(50);
    });
});
