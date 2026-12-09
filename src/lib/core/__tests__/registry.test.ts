import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
    registerFeature,
    resetRegistry,
    getFeatures,
    resolveBehavior,
    getSlice,
    runAll,
    generateCSS,
    scheduleLiveApply,
    flushLiveApply,
    restoreAll,
    validateSettings,
} from "../registry";
import type { Feature } from "../feature.types";
import type { PageCtx } from "../page";
import type { Settings } from "../settings";
import { DEFAULT_SETTINGS } from "../settings";
import { setLogLevel } from "../log";

/**
 * Pure-logic tests for the FeatureRegistry — dispatch by page, CSS aggregation, live-apply key
 * lookup, and validation aggregation. Uses mock features (no DOM).
 */
function makeCtx(page: PageCtx["page"], settings: Settings = structuredClone(DEFAULT_SETTINGS)): PageCtx {
    return { page, locale: "de", settings };
}

describe("FeatureRegistry", () => {
    beforeEach(() => {
        resetRegistry();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    describe("registerFeature", () => {
        it("registers a feature retrievable via getFeatures", () => {
            const f: Feature = { id: "x", settingsPath: "styling", pages: {}, liveApplyKeys: [] };
            registerFeature(f);
            expect(getFeatures().map((x) => x.id)).toContain("x");
        });

        it("rejects duplicate ids", () => {
            const f: Feature = { id: "dup", settingsPath: "styling", pages: {}, liveApplyKeys: [] };
            registerFeature(f);
            expect(() => registerFeature({ ...f })).toThrow("already registered");
        });
    });

    describe("resolveBehavior", () => {
        it("picks the page-specific behavior", () => {
            const f: Feature = {
                id: "t",
                settingsPath: "styling",
                pages: { home: { css: () => ["home-rule"] }, channel: { css: () => ["channel-rule"] } },
                liveApplyKeys: [],
            };
            expect(resolveBehavior(f, "home")?.css?.(undefined, makeCtx("home"))).toEqual(["home-rule"]);
            expect(resolveBehavior(f, "channel")?.css?.(undefined, makeCtx("channel"))).toEqual(["channel-rule"]);
        });

        it("falls back to '*' wildcard", () => {
            const f: Feature = {
                id: "t",
                settingsPath: "styling",
                pages: { "*": { css: () => ["wildcard"] } },
                liveApplyKeys: [],
            };
            expect(resolveBehavior(f, "watch")?.css?.(undefined, makeCtx("watch"))).toEqual(["wildcard"]);
        });

        it("returns undefined when no behavior matches", () => {
            const f: Feature = { id: "t", settingsPath: "styling", pages: { home: {} }, liveApplyKeys: [] };
            expect(resolveBehavior(f, "watch")).toBeUndefined();
        });
    });

    describe("getSlice", () => {
        it("reads a nested slice", () => {
            const s = { styling: { titleAlign: "center" } } as unknown as Settings;
            expect(getSlice(s, "styling.titleAlign")).toBe("center");
        });

        it("returns undefined for a missing intermediate segment instead of throwing", () => {
            const s = { styling: {} } as unknown as Settings;
            expect(getSlice(s, "styling.missing.deep")).toBeUndefined();
        });
    });

    describe("runAll", () => {
        it("runs only features with a matching run behavior", () => {
            const runHome = vi.fn();
            const runWatch = vi.fn();
            registerFeature({
                id: "a",
                settingsPath: "styling",
                pages: { home: { run: runHome }, watch: { run: runWatch } },
                liveApplyKeys: [],
            });
            runAll(makeCtx("home"));
            expect(runHome).toHaveBeenCalledOnce();
            expect(runWatch).not.toHaveBeenCalled();
        });

        it("does not run features with no behavior for the page", () => {
            const run = vi.fn();
            registerFeature({ id: "a", settingsPath: "styling", pages: { home: { run } }, liveApplyKeys: [] });
            runAll(makeCtx("watch"));
            expect(run).not.toHaveBeenCalled();
        });

        // ! PER-3 regression: on SPA navigation the watch tree stays cached — a feature that
        //   leaves its page must restore its own listeners/markers, or they keep running.
        it("restores a feature that has no behavior on the new page", () => {
            const restore = vi.fn();
            registerFeature({
                id: "watch-only",
                settingsPath: "styling",
                pages: { watch: { restore } },
                liveApplyKeys: [],
            });

            runAll(makeCtx("watch"));
            restore.mockClear();
            runAll(makeCtx("home"));

            expect(restore).toHaveBeenCalledTimes(1);
        });

        it("does not restore a feature present on both pages", () => {
            const restore = vi.fn();
            registerFeature({
                id: "both",
                settingsPath: "styling",
                pages: { home: { restore }, search: { restore } },
                liveApplyKeys: [],
            });

            runAll(makeCtx("home"));
            restore.mockClear();
            runAll(makeCtx("search"));

            expect(restore).not.toHaveBeenCalled();
        });

        it("never page-exit-restores a '*' wildcard feature", () => {
            const restore = vi.fn();
            registerFeature({
                id: "wild",
                settingsPath: "styling",
                pages: { "*": { restore } },
                liveApplyKeys: [],
            });

            runAll(makeCtx("home"));
            restore.mockClear();
            runAll(makeCtx("watch"));

            expect(restore).not.toHaveBeenCalled();
        });

        it("does not page-exit-restore on a same-page pass", () => {
            const restore = vi.fn();
            registerFeature({ id: "w", settingsPath: "styling", pages: { watch: { restore } }, liveApplyKeys: [] });

            runAll(makeCtx("watch"));
            restore.mockClear();
            runAll(makeCtx("watch"));

            expect(restore).not.toHaveBeenCalled();
        });
    });

    describe("error handling", () => {
        afterEach(() => {
            setLogLevel("silent");
            vi.restoreAllMocks();
        });

        it("logs the first failure as error and suppresses repeats at error level", () => {
            setLogLevel("error");
            const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
            registerFeature({
                id: "boom",
                settingsPath: "styling",
                pages: {
                    home: {
                        run: () => {
                            throw new Error("boom");
                        },
                    },
                },
                liveApplyKeys: [],
            });

            runAll(makeCtx("home"));
            runAll(makeCtx("home"));

            expect(errorSpy).toHaveBeenCalledOnce();
            const payload = errorSpy.mock.calls[0].at(-1) as Record<string, unknown>;
            expect(payload.feature).toBe("boom");
            expect(payload.phase).toBe("run");
            expect(payload.count).toBe(1);
        });
    });

    describe("generateCSS", () => {
        it("aggregates css from all matching features", () => {
            registerFeature({
                id: "a",
                settingsPath: "styling",
                pages: { home: { css: () => [".a { color: red }"] } },
                liveApplyKeys: [],
            });
            registerFeature({
                id: "b",
                settingsPath: "ads",
                pages: { "*": { css: () => [".b { display: none }"] } },
                liveApplyKeys: [],
            });
            const css = generateCSS(structuredClone(DEFAULT_SETTINGS), makeCtx("home"));
            expect(css).toContain(".a { color: red }");
            expect(css).toContain(".b { display: none }");
        });

        it("passes the feature's settings slice to css", () => {
            registerFeature({
                id: "a",
                settingsPath: "styling",
                pages: {
                    home: {
                        css: (slice) => [`text-align: ${(slice as { titleAlign: string }).titleAlign}`],
                    },
                },
                liveApplyKeys: [],
            });
            const s = structuredClone(DEFAULT_SETTINGS);
            s.styling.titleAlign = "center";
            expect(generateCSS(s, makeCtx("home", s))).toContain("text-align: center");
        });
    });

    describe("scheduleLiveApply", () => {
        it("restores only features whose liveApplyKeys include the changed key", () => {
            vi.useFakeTimers();
            const restoreA = vi.fn();
            const restoreB = vi.fn();
            registerFeature({
                id: "a",
                settingsPath: "styling",
                pages: { home: { restore: restoreA } },
                liveApplyKeys: ["styling.titleAlign"],
            });
            registerFeature({
                id: "b",
                settingsPath: "ads",
                pages: { home: { restore: restoreB } },
                liveApplyKeys: ["ads.membership.hideMemberOnly"],
            });
            const applyCss = vi.fn();
            scheduleLiveApply(structuredClone(DEFAULT_SETTINGS), "styling.titleAlign", makeCtx("home"), applyCss);
            vi.advanceTimersByTime(200);
            expect(restoreA).toHaveBeenCalledOnce();
            expect(restoreB).not.toHaveBeenCalled();
            vi.useRealTimers();
        });

        it("debounces rapid calls into one update", () => {
            vi.useFakeTimers();
            const restore = vi.fn();
            registerFeature({
                id: "a",
                settingsPath: "styling",
                pages: { home: { restore } },
                liveApplyKeys: ["styling.titleAlign"],
            });
            const applyCss = vi.fn();
            scheduleLiveApply(structuredClone(DEFAULT_SETTINGS), "styling.titleAlign", makeCtx("home"), applyCss);
            scheduleLiveApply(structuredClone(DEFAULT_SETTINGS), "styling.titleAlign", makeCtx("home"), applyCss);
            vi.advanceTimersByTime(200);
            expect(restore).toHaveBeenCalledOnce();
            vi.useRealTimers();
        });

        it("restores a matched feature even without a behavior for the current page", () => {
            vi.useFakeTimers();
            const restore = vi.fn();
            registerFeature({
                id: "a",
                settingsPath: "styling",
                pages: { home: { restore } },
                liveApplyKeys: ["styling.titleAlign"],
            });
            scheduleLiveApply(structuredClone(DEFAULT_SETTINGS), "styling.titleAlign", makeCtx("watch"), vi.fn());
            vi.advanceTimersByTime(200);
            expect(restore).toHaveBeenCalledOnce();
            vi.useRealTimers();
        });

        it("dedupes the same restore registered under two pages", () => {
            vi.useFakeTimers();
            const restore = vi.fn();
            registerFeature({
                id: "a",
                settingsPath: "styling",
                pages: { home: { restore }, subscriptions: { restore } },
                liveApplyKeys: ["styling.titleAlign"],
            });
            scheduleLiveApply(structuredClone(DEFAULT_SETTINGS), "styling.titleAlign", makeCtx("watch"), vi.fn());
            vi.advanceTimersByTime(200);
            expect(restore).toHaveBeenCalledOnce();
            vi.useRealTimers();
        });
    });

    describe("flushLiveApply", () => {
        it("applies css immediately and clears pending", () => {
            const applyCss = vi.fn();
            registerFeature({
                id: "a",
                settingsPath: "styling",
                pages: { home: { css: () => [".x{c:1}"] } },
                liveApplyKeys: [],
            });
            flushLiveApply(structuredClone(DEFAULT_SETTINGS), makeCtx("home"), applyCss);
            expect(applyCss).toHaveBeenCalledOnce();
        });
    });

    describe("restoreAll", () => {
        it("calls every registered restore function once", () => {
            const restoreA = vi.fn();
            const restoreB = vi.fn();
            registerFeature({
                id: "a",
                settingsPath: "styling",
                pages: { home: { restore: restoreA } },
                liveApplyKeys: [],
            });
            registerFeature({
                id: "b",
                settingsPath: "ads",
                pages: { "*": { restore: restoreB } },
                liveApplyKeys: [],
            });
            restoreAll();
            expect(restoreA).toHaveBeenCalledOnce();
            expect(restoreB).toHaveBeenCalledOnce();
        });

        it("dedupes the same restore function across multiple page entries", () => {
            // * text-shorten registers `restoreText` under home/subscriptions/channel/search/watch.
            //   restoreAll must call it exactly once (not 5x).
            const restoreText = vi.fn();
            registerFeature({
                id: "text-shorten",
                settingsPath: "textShorten",
                pages: {
                    home: { restore: restoreText },
                    subscriptions: { restore: restoreText },
                    channel: { restore: restoreText },
                    search: { restore: restoreText },
                    watch: { restore: restoreText },
                },
                liveApplyKeys: [],
            });
            restoreAll();
            expect(restoreText).toHaveBeenCalledOnce();
        });

        it("is a no-op when no features have a restore", () => {
            registerFeature({ id: "a", settingsPath: "styling", pages: {}, liveApplyKeys: [] });
            expect(() => restoreAll()).not.toThrow();
        });
    });

    describe("validateSettings", () => {
        it("aggregates errors from all features with a validator", () => {
            registerFeature({
                id: "a",
                settingsPath: "styling",
                pages: {},
                liveApplyKeys: [],
                validate: () => [{ path: "styling.titleFontSize", message: "bad" }],
            });
            registerFeature({
                id: "b",
                settingsPath: "ads",
                pages: {},
                liveApplyKeys: [],
                validate: () => [{ path: "ads.membership.hideMemberOnly", message: "nope" }],
            });
            const errors = validateSettings(structuredClone(DEFAULT_SETTINGS));
            expect(errors).toHaveLength(2);
            expect(errors.map((e) => e.path)).toContain("styling.titleFontSize");
        });

        it("returns no errors when no features have validators", () => {
            registerFeature({ id: "a", settingsPath: "styling", pages: {}, liveApplyKeys: [] });
            expect(validateSettings(structuredClone(DEFAULT_SETTINGS))).toEqual([]);
        });
    });
});
