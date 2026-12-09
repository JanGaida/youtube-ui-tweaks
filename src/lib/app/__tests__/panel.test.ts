// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

/**
 * Settings panel orchestration — lazy mount/unmount plus the scroll trap that keeps
 * wheel/touch gestures from chaining into the YouTube page.
 *
 * `svelte.mount`/`unmount` and the App root are mocked; no real component renders.
 */

const mocks = vi.hoisted(() => ({
    mount: vi.fn(),
    unmount: vi.fn(),
    app: {},
}));

vi.mock("svelte", () => ({ mount: mocks.mount, unmount: mocks.unmount }));
vi.mock("../../gui/App.svelte", () => ({ default: mocks.app }));

import { openSettings, closeSettings, isSettingsOpen } from "../panel";

function host(): HTMLElement {
    const el = document.body.lastElementChild;
    if (!(el instanceof HTMLElement)) throw new Error("panel host not mounted");
    return el;
}

function setScroll(el: HTMLElement, scrollHeight: number, clientHeight: number, scrollTop: number): void {
    Object.defineProperty(el, "scrollHeight", { configurable: true, get: () => scrollHeight });
    Object.defineProperty(el, "clientHeight", { configurable: true, get: () => clientHeight });
    Object.defineProperty(el, "scrollTop", { configurable: true, get: () => scrollTop });
}

beforeEach(() => {
    document.body.innerHTML = "";
    mocks.mount.mockReset();
    mocks.mount.mockReturnValue({});
    mocks.unmount.mockReset();
});

afterEach(() => {
    closeSettings();
    document.body.innerHTML = "";
});

describe("panel lifecycle", () => {
    it("mounts the app into a body host and is idempotent", () => {
        openSettings();

        expect(mocks.mount).toHaveBeenCalledTimes(1);
        const [component, options] = mocks.mount.mock.calls[0] as [
            unknown,
            { target: HTMLElement; props: { onClose: unknown } },
        ];
        expect(component).toBe(mocks.app);
        expect(options.target.parentElement).toBe(document.body);
        expect(typeof options.props.onClose).toBe("function");
        expect(isSettingsOpen()).toBe(true);

        openSettings();
        expect(mocks.mount).toHaveBeenCalledTimes(1);
    });

    it("unmounts, removes the host and is idempotent when closed", () => {
        openSettings();
        const target = host();
        const instance = mocks.mount.mock.results[0].value;

        closeSettings();

        expect(mocks.unmount).toHaveBeenCalledWith(instance);
        expect(target.isConnected).toBe(false);
        expect(isSettingsOpen()).toBe(false);

        closeSettings();
        expect(mocks.unmount).toHaveBeenCalledTimes(1);
    });
});

describe("scroll trap", () => {
    it("prevents wheel chaining when the target is outside a scroll container", () => {
        openSettings();
        const child = document.createElement("button");
        host().appendChild(child);

        const event = new WheelEvent("wheel", { deltaY: 100, cancelable: true, bubbles: true });
        child.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(true);
    });

    it("lets a scrollable container consume the wheel gesture", () => {
        openSettings();
        const scroller = document.createElement("div");
        scroller.className = "yt-tweaks-content";
        setScroll(scroller, 1000, 100, 0);
        host().appendChild(scroller);

        const event = new WheelEvent("wheel", { deltaY: 100, cancelable: true, bubbles: true });
        scroller.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(false);
    });

    it("prevents the wheel when the scroll container is already at the edge", () => {
        openSettings();
        const scroller = document.createElement("div");
        scroller.className = "yt-tweaks-content";
        setScroll(scroller, 1000, 100, 900);
        host().appendChild(scroller);

        const event = new WheelEvent("wheel", { deltaY: 100, cancelable: true, bubbles: true });
        scroller.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(true);
    });

    it("prevents touch chaining outside a scroll container but not inside it", () => {
        openSettings();
        const child = document.createElement("button");
        host().appendChild(child);
        const outside = new Event("touchmove", { cancelable: true, bubbles: true });
        child.dispatchEvent(outside);
        expect(outside.defaultPrevented).toBe(true);

        const scroller = document.createElement("div");
        scroller.className = "yt-tweaks-content";
        host().appendChild(scroller);
        const inside = new Event("touchmove", { cancelable: true, bubbles: true });
        scroller.dispatchEvent(inside);
        expect(inside.defaultPrevented).toBe(false);
    });
});
