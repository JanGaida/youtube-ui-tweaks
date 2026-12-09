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

/** jsdom-neutral pointer event: MouseEvent plus the pointer fields the helper reads. */
function pointerEvent(
    type: string,
    init: { x?: number; button?: number; pointerType?: string; pointerId?: number } = {},
): PointerEvent {
    const event = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        button: init.button ?? 0,
        clientX: init.x ?? 0,
        clientY: 0,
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

    it("never pans for touch pointers (native scroll gesture)", () => {
        const el = makeTrack();
        attach(el);

        el.dispatchEvent(pointerEvent("pointerdown", { x: 200, pointerType: "touch" }));
        el.dispatchEvent(pointerEvent("pointermove", { x: 100, pointerType: "touch" }));

        expect(el.scrollLeft).toBe(50);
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
