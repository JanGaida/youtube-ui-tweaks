// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { PageCtx } from "../page";
import type { Settings } from "../settings";

/**
 * Observer — lifecycle, throttle, mutation filtering and the live-apply dispatch.
 *
 * The module keeps mutable module-level state (observer, throttle timer, lastRun,
 * currentSettings), so every test re-imports it after `vi.resetModules()`.
 *
 * ! All sibling modules are mocked: these tests assert the dispatch contract, not
 *   real DOM mutation (that is the E2E layer's job).
 */

const mocks = vi.hoisted(() => ({
    runAll: vi.fn(),
    generateCSS: vi.fn(() => "/* css */"),
    scheduleLiveApply: vi.fn(),
    flushLiveApply: vi.fn(),
    restoreAll: vi.fn(),
    getPageCtx: vi.fn(),
    updatePageCtxSettings: vi.fn(),
    buildPageCtx: vi.fn(),
    injectCSSString: vi.fn(),
    markLayoutDirty: vi.fn(),
    bumpSettingsRevision: vi.fn(),
    applyNow: vi.fn(),
    resetNextCore: vi.fn(),
    scheduleApply: vi.fn(),
    startNextCore: vi.fn(),
    stopNextCore: vi.fn(),
    isDebugEnabled: vi.fn(() => false),
}));

vi.mock("../registry", () => ({
    runAll: mocks.runAll,
    generateCSS: mocks.generateCSS,
    scheduleLiveApply: mocks.scheduleLiveApply,
    flushLiveApply: mocks.flushLiveApply,
    restoreAll: mocks.restoreAll,
}));
vi.mock("../page", () => ({
    getPageCtx: mocks.getPageCtx,
    updatePageCtxSettings: mocks.updatePageCtxSettings,
    buildPageCtx: mocks.buildPageCtx,
}));
vi.mock("../log", () => ({
    default: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    isDebugEnabled: mocks.isDebugEnabled,
    SCOPES: { OBSERVER: "observer", RUN: "run", SETTINGS: "settings" },
    nextRunId: () => 1,
    withLogContext: (_ctx: unknown, fn: () => void) => fn(),
    toErrorInfo: (e: unknown) => ({ name: "Error", message: String(e) }),
}));
vi.mock("../css", () => ({ injectCSSString: mocks.injectCSSString }));
vi.mock("../layout-version", () => ({ markLayoutDirty: mocks.markLayoutDirty }));
vi.mock("../settings-revision", () => ({ bumpSettingsRevision: mocks.bumpSettingsRevision }));
vi.mock("../next", () => ({
    applyNow: mocks.applyNow,
    resetNextCore: mocks.resetNextCore,
    scheduleApply: mocks.scheduleApply,
    startNextCore: mocks.startNextCore,
    stopNextCore: mocks.stopNextCore,
}));

type ObserverModule = typeof import("../observer");

interface CapturedObserver {
    callback: MutationCallback;
    target: Node | null;
    options: MutationObserverInit | null;
    disconnect: ReturnType<typeof vi.fn>;
}

let captured: CapturedObserver[] = [];

/** Installs a MutationObserver stub that records the callback + observed target. */
function installMutationObserver(): void {
    captured = [];
    class FakeMutationObserver {
        private readonly cb: MutationCallback;
        readonly disconnect = vi.fn();
        observe: (target: Node, options?: MutationObserverInit) => void;

        constructor(cb: MutationCallback) {
            this.cb = cb;
            this.observe = (target, options) => {
                captured.push({ callback: this.cb, target, options: options ?? null, disconnect: this.disconnect });
            };
        }

        takeRecords(): MutationRecord[] {
            return [];
        }
    }
    vi.stubGlobal("MutationObserver", FakeMutationObserver);
}

/** Minimal MutationRecord-shaped input for the pure filters. */
function record(target: Node, added: Node[] = [], removed: Node[] = []): MutationRecord {
    return {
        target,
        addedNodes: added as unknown as NodeList,
        removedNodes: removed as unknown as NodeList,
    } as unknown as MutationRecord;
}

function settingsWith(tweaksEnabled: boolean): Settings {
    return { system: { tweaksEnabled } } as unknown as Settings;
}

let mod: ObserverModule;

/** Advances the idle fallback (100 ms) and any throttle window. */
function runIdle(): void {
    vi.advanceTimersByTime(1000);
}

beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestIdleCallback", undefined);
    installMutationObserver();
    vi.clearAllMocks();
    mocks.isDebugEnabled.mockReturnValue(false);
    mocks.getPageCtx.mockReturnValue({ page: "home", locale: "de" } as unknown as PageCtx);
    mocks.buildPageCtx.mockReturnValue({ page: "home", locale: "de" } as unknown as PageCtx);
    vi.resetModules();
    mod = await import("../observer");
});

afterEach(() => {
    mod?.stopObserver();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
});

describe("startObserver / stopObserver", () => {
    it("observes #content with childList+subtree and is idempotent", () => {
        const content = document.createElement("div");
        content.id = "content";
        document.body.appendChild(content);

        mod.setCurrentSettings(settingsWith(true));
        mod.startObserver();
        mod.startObserver();

        expect(captured).toHaveLength(1);
        expect(captured[0].target).toBe(content);
        expect(captured[0].options).toMatchObject({ childList: true, subtree: true });
        expect(mod.isObserverRunning()).toBe(true);
        expect(mocks.startNextCore).toHaveBeenCalledTimes(1);
    });

    it("falls back to documentElement when #content is absent", () => {
        mod.setCurrentSettings(settingsWith(true));
        mod.startObserver();
        expect(captured[0].target).toBe(document.documentElement);
    });

    it("disconnects, removes listeners and cancels a pending trailing pass", () => {
        mod.setCurrentSettings(settingsWith(true));
        mod.startObserver();

        mod.requestLayoutRefresh();
        vi.advanceTimersByTime(100);
        expect(mocks.runAll).toHaveBeenCalledTimes(1);

        mod.requestLayoutRefresh();
        const removeSpy = vi.spyOn(window, "removeEventListener");
        mod.stopObserver();

        expect(captured[0].disconnect).toHaveBeenCalledTimes(1);
        expect(removeSpy).toHaveBeenCalledWith("yt-navigate-finish", expect.any(Function));
        expect(removeSpy).toHaveBeenCalledWith("resize", expect.any(Function));
        expect(mod.isObserverRunning()).toBe(false);

        runIdle();
        expect(mocks.runAll).toHaveBeenCalledTimes(1);
    });
});

describe("mutation filtering", () => {
    beforeEach(() => {
        mod.setCurrentSettings(settingsWith(true));
        mod.startObserver();
        mocks.runAll.mockClear();
        mocks.markLayoutDirty.mockClear();
    });

    it("skips player-only batches entirely", () => {
        const player = document.createElement("div");
        player.id = "movie_player";
        const child = document.createElement("span");
        player.appendChild(child);

        captured[0].callback([record(player, [child])], {} as MutationObserver);
        runIdle();

        expect(mocks.markLayoutDirty).not.toHaveBeenCalled();
        expect(mocks.runAll).not.toHaveBeenCalled();
    });

    it("marks layout dirty for a grid-renderer childList target", () => {
        const grid = document.createElement("ytd-rich-grid-renderer");
        captured[0].callback([record(grid)], {} as MutationObserver);
        expect(mocks.markLayoutDirty).toHaveBeenCalledTimes(1);
        runIdle();
        expect(mocks.runAll).toHaveBeenCalledTimes(1);
    });

    it("marks layout dirty when a grid card is added", () => {
        const container = document.createElement("div");
        const card = document.createElement("ytd-rich-item-renderer");
        captured[0].callback([record(container, [card])], {} as MutationObserver);
        expect(mocks.markLayoutDirty).toHaveBeenCalledTimes(1);
    });

    it("does not mark layout dirty for irrelevant in-card churn but still runs", () => {
        const container = document.createElement("div");
        const span = document.createElement("span");
        captured[0].callback([record(container, [span])], {} as MutationObserver);
        expect(mocks.markLayoutDirty).not.toHaveBeenCalled();
        runIdle();
        expect(mocks.runAll).toHaveBeenCalledTimes(1);
    });

    it("honours the kill-switch gate for scheduled passes", () => {
        mod.setCurrentSettings(settingsWith(false));
        const container = document.createElement("div");
        captured[0].callback([record(container, [document.createElement("span")])], {} as MutationObserver);
        runIdle();
        expect(mocks.runAll).not.toHaveBeenCalled();
    });
});

describe("runAll gates", () => {
    it("skips when settings are not loaded", () => {
        mod.runAll();
        expect(mocks.runAll).not.toHaveBeenCalled();
    });

    it("skips when tweaks are disabled", () => {
        mod.setCurrentSettings(settingsWith(false));
        mod.runAll();
        expect(mocks.runAll).not.toHaveBeenCalled();
    });

    it("dispatches the registry with the live settings", () => {
        const settings = settingsWith(true);
        mod.setCurrentSettings(settings);
        mod.runAll();
        expect(mocks.runAll).toHaveBeenCalledTimes(1);
        expect(mocks.runAll.mock.calls[0][0]).toMatchObject({ settings });
    });
});

describe("live-apply dispatch", () => {
    beforeEach(() => {
        mod.setCurrentSettings(settingsWith(true));
    });

    it("applyAllLive injects CSS and reconciles the next core", () => {
        mod.applyAllLive(settingsWith(true));
        expect(mocks.generateCSS).toHaveBeenCalledTimes(1);
        expect(mocks.injectCSSString).toHaveBeenCalledWith("/* css */");
        expect(mocks.applyNow).toHaveBeenCalledTimes(1);
    });

    it("restoreAndRunAll restores, reapplies and re-runs", () => {
        mod.restoreAndRunAll(settingsWith(true));
        expect(mocks.resetNextCore).toHaveBeenCalledTimes(1);
        expect(mocks.restoreAll).toHaveBeenCalledTimes(1);
        expect(mocks.injectCSSString).toHaveBeenCalledTimes(1);
        expect(mocks.runAll).toHaveBeenCalledTimes(1);
    });

    it("scheduleLiveApply with a key delegates to the registry scheduler", () => {
        mod.scheduleLiveApply(settingsWith(true), "styling.titleSize");
        expect(mocks.scheduleLiveApply).toHaveBeenCalledTimes(1);
        expect(mocks.scheduleApply).toHaveBeenCalledTimes(1);
    });

    it("scheduleLiveApply without a key applies everything immediately", () => {
        mod.scheduleLiveApply(settingsWith(true));
        expect(mocks.injectCSSString).toHaveBeenCalledTimes(1);
        expect(mocks.applyNow).toHaveBeenCalledTimes(1);
    });

    it("flushLiveApply flushes the registry and reconciles", () => {
        mod.flushLiveApply();
        expect(mocks.flushLiveApply).toHaveBeenCalledTimes(1);
        expect(mocks.applyNow).toHaveBeenCalledTimes(1);
    });

    it("setCurrentSettings updates the page context and bumps the revision", () => {
        mocks.updatePageCtxSettings.mockClear();
        mocks.bumpSettingsRevision.mockClear();

        const settings = settingsWith(true);
        mod.setCurrentSettings(settings);

        expect(mocks.updatePageCtxSettings).toHaveBeenCalledWith(settings);
        expect(mocks.bumpSettingsRevision).toHaveBeenCalledTimes(1);
    });
});

describe("PageContext fallbacks", () => {
    beforeEach(() => {
        mod.setCurrentSettings(settingsWith(true));
        mocks.getPageCtx.mockImplementation(() => {
            throw new Error("PageContext not initialized");
        });
    });

    it("runAll builds an ad-hoc context when getPageCtx throws", () => {
        expect(() => mod.runAll()).not.toThrow();
        expect(mocks.buildPageCtx).toHaveBeenCalledTimes(1);
        expect(mocks.runAll).toHaveBeenCalledWith(
            expect.objectContaining({ page: "home", locale: "de", settings: mod.currentSettings }),
        );
    });

    it("applyAllLive builds an ad-hoc context when getPageCtx throws", () => {
        const settings = settingsWith(true);
        expect(() => mod.applyAllLive(settings)).not.toThrow();
        expect(mocks.buildPageCtx).toHaveBeenCalledWith(settings);
        expect(mocks.applyNow).toHaveBeenCalledWith(expect.objectContaining({ settings }));
    });

    it("scheduleLiveApply builds an ad-hoc context when getPageCtx throws", () => {
        const settings = settingsWith(true);
        mod.scheduleLiveApply(settings, "styling.titleSize");
        expect(mocks.buildPageCtx).toHaveBeenCalledWith(settings);
        expect(mocks.scheduleLiveApply).toHaveBeenCalledTimes(1);
    });

    it("flushLiveApply builds an ad-hoc context when getPageCtx throws", () => {
        expect(() => mod.flushLiveApply()).not.toThrow();
        expect(mocks.buildPageCtx).toHaveBeenCalledTimes(1);
        expect(mocks.flushLiveApply).toHaveBeenCalledTimes(1);
    });
});

describe("dispatch error handling", () => {
    it("catches a throwing registry runAll without an uncaught error", () => {
        mod.setCurrentSettings(settingsWith(true));
        mocks.runAll.mockImplementationOnce(() => {
            throw new Error("dispatch failed");
        });

        expect(() => mod.runAll()).not.toThrow();
        expect(mocks.runAll).toHaveBeenCalledTimes(1);
        expect(mocks.injectCSSString).not.toHaveBeenCalled();
    });

    it("runs the debug marker-count branch when debug logging is enabled", () => {
        mod.setCurrentSettings(settingsWith(true));
        mocks.isDebugEnabled.mockReturnValue(true);

        expect(() => mod.runAll()).not.toThrow();
        expect(mocks.runAll).toHaveBeenCalledTimes(1);
    });
});
