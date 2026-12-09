// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../settings";
import type { PageCtx } from "../page";
import {
    applyNow,
    registerNextFeature,
    resetNextCore,
    resetNextRegistry,
    startNextCore,
    stopNextCore,
} from "../next/core";
import { bumpSettingsRevision } from "../settings-revision";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: next core — reconcile lifecycle + dirty-scope routing
// ─────────────────────────────────────────────────────────────────────────────

function makeCtx(): PageCtx {
    return { page: "home", locale: "de", settings: structuredClone(DEFAULT_SETTINGS) };
}

beforeEach(() => {
    document.body.innerHTML = `
      <ytd-app>
        <ytd-masthead></ytd-masthead>
        <ytd-mini-guide-renderer></ytd-mini-guide-renderer>
        <div id="content"></div>
      </ytd-app>`;
});

afterEach(() => {
    stopNextCore();
    resetNextCore(true);
    resetNextRegistry();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
});

describe("next core lifecycle", () => {
    it("applies active features, injects CSS, and disposes once when inactive", () => {
        const apply = vi.fn();
        const dispose = vi.fn();
        const css = vi.fn(() => [".test-rule { color: red; }"]);
        registerNextFeature({
            id: "test",
            scopes: ["guide"],
            active: (ctx) => ctx.settings.guide.enabled,
            css,
            apply,
            dispose,
        });

        const ctx = makeCtx();
        applyNow(ctx);
        expect(apply).toHaveBeenCalledOnce();
        expect(document.getElementById("yt-tweaks-next-css")?.textContent).toContain(".test-rule");

        apply.mockClear();
        ctx.settings.guide.enabled = false;
        bumpSettingsRevision();
        applyNow(ctx);
        expect(apply).not.toHaveBeenCalled();
        expect(dispose).toHaveBeenCalledOnce();

        applyNow(ctx);
        expect(dispose).toHaveBeenCalledOnce();
        expect(document.getElementById("yt-tweaks-next-css")?.textContent).toBe("");
    });

    it("reuses the CSS key for identical settings and regenerates after a revision bump", () => {
        const css = vi.fn(() => [".cache-rule { color: red; }"]);
        registerNextFeature({
            id: "cache-test",
            scopes: ["guide"],
            active: () => true,
            css,
        });
        const ctx = makeCtx();
        applyNow(ctx);
        expect(css).toHaveBeenCalledTimes(1);

        const style = document.getElementById("yt-tweaks-next-css")!;
        style.textContent = "";
        // * Same settings/revision → the key matches and the stylesheet is not re-injected.
        applyNow(ctx);
        expect(css).toHaveBeenCalledTimes(1);
        expect(style.textContent).toBe("");

        // * A store mutation bumps the revision → the next apply regenerates the stylesheet.
        bumpSettingsRevision();
        applyNow(ctx);
        expect(css).toHaveBeenCalledTimes(2);
        expect(style.textContent).toContain(".cache-rule");
    });

    it("respects the page restriction", () => {
        const apply = vi.fn();
        registerNextFeature({
            id: "watch-only",
            scopes: ["guide"],
            pages: ["watch"],
            active: () => true,
            apply,
        });
        const ctx = makeCtx();
        applyNow(ctx);
        expect(apply).not.toHaveBeenCalled();
        applyNow({ ...ctx, page: "watch" });
        expect(apply).toHaveBeenCalledOnce();
    });
});

describe("next core dirty-scope routing", () => {
    it("dispatches a guide mutation to guide-scoped features only", async () => {
        const apply = vi.fn();
        registerNextFeature({
            id: "guide-test",
            scopes: ["guide"],
            active: () => true,
            apply,
        });
        vi.useFakeTimers();
        startNextCore(() => makeCtx());
        apply.mockClear();

        document.querySelector("ytd-mini-guide-renderer")!.appendChild(document.createElement("span"));
        await Promise.resolve();
        vi.advanceTimersByTime(250);

        expect(apply).toHaveBeenCalledOnce();
        expect(apply).toHaveBeenCalledWith("guide", expect.objectContaining({ page: "home" }));
    });

    it("routes filtered guide attribute changes to the masthead scope", async () => {
        const apply = vi.fn();
        registerNextFeature({
            id: "attr-test",
            scopes: ["masthead"],
            active: () => true,
            apply,
        });
        vi.useFakeTimers();
        startNextCore(() => makeCtx());
        apply.mockClear();

        document.querySelector("ytd-masthead")!.setAttribute("guide-persistent-and-visible", "");
        await Promise.resolve();
        vi.advanceTimersByTime(250);

        expect(apply).toHaveBeenCalledWith("masthead", expect.objectContaining({ page: "home" }));
    });

    it("does not dispatch a content mutation to guide-scoped features", async () => {
        const apply = vi.fn();
        registerNextFeature({
            id: "guide-test",
            scopes: ["guide"],
            active: () => true,
            apply,
        });
        vi.useFakeTimers();
        startNextCore(() => makeCtx());
        apply.mockClear();

        document.querySelector("#content")!.appendChild(document.createElement("div"));
        await Promise.resolve();
        vi.advanceTimersByTime(250);

        expect(apply).not.toHaveBeenCalled();
    });

    it("does not dispatch while the feature is inactive", async () => {
        const apply = vi.fn();
        const ctx = makeCtx();
        registerNextFeature({
            id: "guide-test",
            scopes: ["guide"],
            active: (c) => c.settings.guide.enabled,
            apply,
        });
        vi.useFakeTimers();
        startNextCore(() => ctx);
        apply.mockClear();
        ctx.settings.guide.enabled = false;

        document.querySelector("ytd-mini-guide-renderer")!.appendChild(document.createElement("span"));
        await Promise.resolve();
        vi.advanceTimersByTime(250);

        expect(apply).not.toHaveBeenCalled();
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// MARK: branch coverage — lifecycle guards, router edge cases, reset
// ─────────────────────────────────────────────────────────────────────────────

interface CapturedNextObserver {
    callback: MutationCallback;
    disconnect: ReturnType<typeof vi.fn>;
}

let capturedNext: CapturedNextObserver | null = null;

/** Installs a MutationObserver stub that exposes the router callback for direct invocation. */
function installNextObserver(): void {
    capturedNext = null;
    class FakeMutationObserver {
        readonly disconnect = vi.fn();
        constructor(callback: MutationCallback) {
            capturedNext = { callback, disconnect: this.disconnect };
        }
        observe(): void {
            /* no-op */
        }
        takeRecords(): MutationRecord[] {
            return [];
        }
    }
    vi.stubGlobal("MutationObserver", FakeMutationObserver);
}

/** Minimal MutationRecord for the router (it only reads `target`). */
function mutationRecord(target: Node): MutationRecord {
    return {
        target,
        addedNodes: [] as unknown as NodeList,
        removedNodes: [] as unknown as NodeList,
    } as unknown as MutationRecord;
}

function guideElement(): HTMLElement {
    return document.querySelector<HTMLElement>("ytd-mini-guide-renderer")!;
}

describe("next core lifecycle guards", () => {
    it("rejects a duplicate feature id", () => {
        const feature = { id: "dup", scopes: ["guide"] as const, active: () => true };
        registerNextFeature({ ...feature, scopes: [...feature.scopes] });
        expect(() => registerNextFeature({ ...feature, scopes: [...feature.scopes] })).toThrow(/already registered/);
    });

    it("starts exactly one observer when called twice", () => {
        vi.useFakeTimers();
        const addSpy = vi.spyOn(window, "addEventListener");
        startNextCore(() => makeCtx());
        startNextCore(() => makeCtx());

        const navAdds = addSpy.mock.calls.filter(([type]) => type === "yt-navigate-finish");
        expect(navAdds).toHaveLength(1);
    });

    it("makes stopNextCore a no-op before start", () => {
        expect(() => stopNextCore()).not.toThrow();
    });

    it("returns from applyNow when no context is available", () => {
        resetNextCore(true);
        expect(() => applyNow()).not.toThrow();
        expect(document.getElementById("yt-tweaks-next-css")).toBeNull();
    });

    it("treats a throwing active() as inactive", () => {
        const apply = vi.fn();
        registerNextFeature({
            id: "throws",
            scopes: ["guide"],
            active: () => {
                throw new Error("active failed");
            },
            apply,
        });

        expect(() => applyNow(makeCtx())).not.toThrow();
        expect(apply).not.toHaveBeenCalled();
    });

    it("removes the stylesheet with resetNextCore(true) and clears it otherwise", () => {
        registerNextFeature({
            id: "css",
            scopes: ["guide"],
            active: () => true,
            css: () => [".reset-rule { color: red; }"],
        });
        applyNow(makeCtx());
        const style = document.getElementById("yt-tweaks-next-css")!;
        expect(style.textContent).toContain(".reset-rule");

        resetNextCore(false);
        expect(document.getElementById("yt-tweaks-next-css")).not.toBeNull();
        expect(document.getElementById("yt-tweaks-next-css")!.textContent).toBe("");

        resetNextCore(true);
        expect(document.getElementById("yt-tweaks-next-css")).toBeNull();
    });
});

describe("next core router edge cases", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        installNextObserver();
    });

    it("marks every scope dirty for ytd-app and documentElement targets", () => {
        const apply = vi.fn();
        registerNextFeature({ id: "content", scopes: ["content"], active: () => true, apply });
        startNextCore(() => makeCtx());
        apply.mockClear();

        capturedNext!.callback([mutationRecord(document.documentElement)], {} as MutationObserver);
        vi.runOnlyPendingTimers();
        expect(apply).toHaveBeenCalledWith("content", expect.objectContaining({ page: "home" }));

        apply.mockClear();
        capturedNext!.callback([mutationRecord(document.querySelector("ytd-app")!)], {} as MutationObserver);
        vi.runOnlyPendingTimers();
        expect(apply).toHaveBeenCalledWith("content", expect.objectContaining({ page: "home" }));
    });

    it("skips non-element targets", () => {
        const apply = vi.fn();
        registerNextFeature({ id: "guide", scopes: ["guide"], active: () => true, apply });
        startNextCore(() => makeCtx());
        apply.mockClear();

        capturedNext!.callback([mutationRecord(document.createTextNode("text"))], {} as MutationObserver);
        vi.advanceTimersByTime(250);

        expect(apply).not.toHaveBeenCalled();
    });

    it("caches the scope resolution per target element", () => {
        const apply = vi.fn();
        registerNextFeature({ id: "guide", scopes: ["guide"], active: () => true, apply });
        startNextCore(() => makeCtx());
        apply.mockClear();

        const target = guideElement();
        const closest = vi.spyOn(target, "closest");

        capturedNext!.callback([mutationRecord(target)], {} as MutationObserver);
        const afterFirst = closest.mock.calls.length;
        expect(afterFirst).toBeGreaterThan(0);

        capturedNext!.callback([mutationRecord(target)], {} as MutationObserver);
        expect(closest.mock.calls.length).toBe(afterFirst);

        vi.runOnlyPendingTimers();
        expect(apply).toHaveBeenCalledTimes(1);
    });

    it("returns from flush without a context", () => {
        const apply = vi.fn();
        registerNextFeature({ id: "guide", scopes: ["guide"], active: () => true, apply });
        startNextCore(() => null);
        apply.mockClear();

        capturedNext!.callback([mutationRecord(guideElement())], {} as MutationObserver);
        vi.runOnlyPendingTimers();

        expect(apply).not.toHaveBeenCalled();
    });

    it("skips features without an apply callback during flush", () => {
        const apply = vi.fn();
        registerNextFeature({ id: "with-apply", scopes: ["guide"], active: () => true, apply });
        registerNextFeature({ id: "without-apply", scopes: ["guide"], active: () => true });
        startNextCore(() => makeCtx());
        apply.mockClear();

        capturedNext!.callback([mutationRecord(guideElement())], {} as MutationObserver);
        vi.runOnlyPendingTimers();

        expect(apply).toHaveBeenCalledTimes(1);
    });
});
