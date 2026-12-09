// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

/**
 * Autosave state machine: debounce re-arm, gate at fire time, flush, session undo and multi-tab
 * adoption. Fake timers only — no DOM, no registry features.
 *
 * ! `validateSettings` and `applySystemLayers` are mocked: the gate and the post-adoption DOM
 *   re-apply are asserted as call contracts, not behaviour.
 */

const mocks = vi.hoisted(() => ({
    validateSettings: vi.fn((_settings: unknown) => [] as { path: string; message: string }[]),
    applySystemLayers: vi.fn(),
}));

vi.mock("../../core/registry", () => ({ validateSettings: mocks.validateSettings }));
vi.mock("../../core/system-layers", () => ({ applySystemLayers: mocks.applySystemLayers }));
vi.mock("../../core/observer", () => ({
    scheduleLiveApply: vi.fn(),
    flushLiveApply: vi.fn(),
    applyAllLive: vi.fn(),
    setCurrentSettings: vi.fn(),
    restoreAndRunAll: vi.fn(),
}));

import {
    autosave,
    captureSessionSnapshot,
    commit,
    flush,
    isSessionCurrent,
    onRemoteSettingsChange,
    refreshFromStorage,
    restoreSession,
    schedule,
} from "../autosave.svelte";
import { store } from "../settings.svelte";
import { DEFAULT_SETTINGS, type Settings } from "../../core/settings";
import { resetLoggerState, setLogLevel } from "../../core/log";

let gmValue: unknown = "{}";
let readThrows = false;
let writeThrows = false;
let writes: string[] = [];

/** Installs the GM storage stubs (write-through). */
function installGm(): void {
    vi.stubGlobal("GM_getValue", (_key: string, def: unknown) => {
        if (readThrows) throw new Error("manager down");
        return gmValue;
    });
    vi.stubGlobal("GM_setValue", (_key: string, value: string) => {
        if (writeThrows) throw new Error("quota");
        writes.push(value);
        gmValue = value;
    });
}

/** A valid dirty change on a real settings path. */
function edit(): void {
    store.setByPath("styling.titleMaxLines", "4");
}

/** The persisted settings (null when the stored value is not parseable). */
function stored(): Settings | null {
    try {
        return JSON.parse(String(gmValue)) as Settings;
    } catch {
        return null;
    }
}

beforeEach(() => {
    vi.useFakeTimers();
    gmValue = "{}";
    readThrows = false;
    writeThrows = false;
    writes = [];
    installGm();
    setLogLevel("silent");
    mocks.validateSettings.mockReturnValue([]);
    mocks.applySystemLayers.mockClear();
    store.load();
    autosave.phase = "idle";
    autosave.pausedReason = null;
    autosave.lastAppliedAt = null;
    autosave.pendingSeq = 0;
    autosave.pendingDelayMs = 0;
    autosave.remoteConflict = false;
    captureSessionSnapshot();
    vi.clearAllTimers();
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    resetLoggerState();
});

describe("debounce", () => {
    it("does nothing for a clean store", () => {
        schedule();
        expect(autosave.phase).toBe("idle");
        vi.advanceTimersByTime(5000);
        expect(writes).toHaveLength(0);
    });

    it("persists after the configured delay and records the applied timestamp", () => {
        edit();
        schedule();
        expect(autosave.phase).toBe("pending");
        expect(autosave.pendingDelayMs).toBe(2000);

        vi.advanceTimersByTime(1999);
        expect(writes).toHaveLength(0);

        vi.advanceTimersByTime(1);
        expect(writes).toHaveLength(1);
        expect(stored()?.styling.titleMaxLines).toBe("4");
        expect(autosave.phase).toBe("idle");
        expect(autosave.lastAppliedAt).not.toBeNull();
        expect(store.dirty).toBe(false);
    });

    it("restarts the debounce on every change and bumps the ring key", () => {
        edit();
        schedule();
        const seqAfterFirst = autosave.pendingSeq;

        vi.advanceTimersByTime(1500);
        store.setByPath("styling.metaSize", "large");
        schedule();
        expect(autosave.pendingSeq).toBeGreaterThan(seqAfterFirst);

        vi.advanceTimersByTime(1500);
        expect(writes).toHaveLength(0);

        vi.advanceTimersByTime(500);
        expect(writes).toHaveLength(1);
    });

    it("uses the newly selected speed for the next debounce", () => {
        store.setByPath("gui.autosaveDelayMs", 5000);
        edit();
        schedule();
        expect(autosave.pendingDelayMs).toBe(5000);
        vi.advanceTimersByTime(4999);
        expect(writes).toHaveLength(0);
        vi.advanceTimersByTime(1);
        expect(writes).toHaveLength(1);
    });

    it("falls back to the default delay for a junk value", () => {
        (store.settings.gui as { autosaveDelayMs: number }).autosaveDelayMs = Number.NaN;
        edit();
        schedule();
        expect(autosave.pendingDelayMs).toBe(2000);
    });
});

describe("gate", () => {
    it("pauses at fire time when validation fails, then recovers", () => {
        mocks.validateSettings.mockReturnValue([{ path: "styling.titleSize", message: "bad" }]);
        edit();
        schedule();
        vi.advanceTimersByTime(2000);

        expect(autosave.phase).toBe("paused");
        expect(autosave.pausedReason).toBe("invalid");
        expect(writes).toHaveLength(0);
        expect(store.dirty).toBe(true);

        mocks.validateSettings.mockReturnValue([]);
        schedule();
        vi.advanceTimersByTime(2000);
        expect(writes).toHaveLength(1);
        expect(autosave.phase).toBe("idle");
    });

    it("pauses on a failed write and retries on demand", () => {
        writeThrows = true;
        edit();
        schedule();
        vi.advanceTimersByTime(2000);

        expect(autosave.phase).toBe("paused");
        expect(autosave.pausedReason).toBe("write");
        expect(store.dirty).toBe(true);

        writeThrows = false;
        expect(commit()).toBe(true);
        expect(autosave.phase).toBe("idle");
        expect(store.dirty).toBe(false);
    });

    it("refuses to write while the initial read failed, until an explicit import", () => {
        readThrows = true;
        store.load();
        edit();
        schedule();
        vi.advanceTimersByTime(2000);

        expect(autosave.pausedReason).toBe("read");
        expect(writes).toHaveLength(0);

        store.importJson(JSON.stringify(DEFAULT_SETTINGS));
        expect(store.initialReadOk).toBe(true);
        expect(writes).toHaveLength(1);

        edit();
        schedule();
        vi.advanceTimersByTime(2000);
        expect(writes).toHaveLength(2);
    });
});

describe("flush", () => {
    it("persists a dirty state immediately", () => {
        edit();
        expect(flush()).toBe(true);
        expect(writes).toHaveLength(1);
        expect(autosave.phase).toBe("idle");
    });

    it("clears a stale paused/conflict state on a clean store", () => {
        autosave.phase = "paused";
        autosave.pausedReason = "invalid";
        autosave.remoteConflict = true;

        expect(flush()).toBe(true);
        expect(autosave.phase).toBe("idle");
        expect(autosave.pausedReason).toBeNull();
        expect(autosave.remoteConflict).toBe(false);
    });

    it("reports false when the gate still blocks the write", () => {
        mocks.validateSettings.mockReturnValue([{ path: "styling.titleSize", message: "bad" }]);
        edit();
        expect(flush()).toBe(false);
        expect(autosave.phase).toBe("paused");
    });
});

describe("refresh", () => {
    it("reloads the stored state and discards local edits", () => {
        const storedSettings = structuredClone(DEFAULT_SETTINGS);
        storedSettings.styling.titleMaxLines = "2";
        gmValue = JSON.stringify(storedSettings);
        store.load();
        captureSessionSnapshot();
        edit();
        expect(store.dirty).toBe(true);

        refreshFromStorage();
        expect(store.settings.styling.titleMaxLines).toBe("2");
        expect(store.dirty).toBe(false);
        expect(autosave.phase).toBe("idle");
        expect(autosave.pausedReason).toBeNull();
        expect(writes).toHaveLength(0);
    });

    it("keeps the opening snapshot so undo can revert the refresh", () => {
        const opening = structuredClone(DEFAULT_SETTINGS);
        opening.styling.titleMaxLines = "2";
        gmValue = JSON.stringify(opening);
        store.load();
        captureSessionSnapshot();
        edit();

        const external = structuredClone(DEFAULT_SETTINGS);
        external.styling.titleMaxLines = "4";
        gmValue = JSON.stringify(external);
        refreshFromStorage();

        expect(store.settings.styling.titleMaxLines).toBe("4");
        expect(isSessionCurrent()).toBe(false);
        restoreSession();
        expect(store.settings.styling.titleMaxLines).toBe("2");
    });

    it("pauses with the read reason and leaves the state untouched when the read fails", () => {
        edit();
        readThrows = true;
        refreshFromStorage();

        expect(autosave.phase).toBe("paused");
        expect(autosave.pausedReason).toBe("read");
        expect(store.settings.styling.titleMaxLines).toBe("4");
        expect(writes).toHaveLength(0);
    });
});

describe("session snapshot", () => {
    it("tracks the state from panel open and restores it", () => {
        expect(isSessionCurrent()).toBe(true);
        edit();
        expect(isSessionCurrent()).toBe(false);

        restoreSession();
        expect(store.settings.styling.titleMaxLines).toBe(DEFAULT_SETTINGS.styling.titleMaxLines);
        expect(isSessionCurrent()).toBe(true);
        expect(store.dirty).toBe(false);
        expect(mocks.applySystemLayers).toHaveBeenCalled();
    });

    it("has no undo baseline when the initial read failed", () => {
        readThrows = true;
        store.load();
        captureSessionSnapshot();
        edit();
        expect(isSessionCurrent()).toBe(true);

        restoreSession();
        expect(store.settings.styling.titleMaxLines).toBe("4");
    });

    it("restores the opening state even after a successful autosave", () => {
        edit();
        schedule();
        vi.advanceTimersByTime(2000);
        expect(store.dirty).toBe(false);
        expect(isSessionCurrent()).toBe(false);

        restoreSession();
        expect(store.settings.styling.titleMaxLines).toBe(DEFAULT_SETTINGS.styling.titleMaxLines);
        expect(store.dirty).toBe(false);
    });
});

describe("multi-tab", () => {
    it("adopts a clean remote write and recaptures the session baseline", () => {
        const remote = structuredClone(DEFAULT_SETTINGS);
        remote.styling.titleMaxLines = "2";

        expect(onRemoteSettingsChange(JSON.stringify(remote))).toBe(true);
        expect(store.settings.styling.titleMaxLines).toBe("2");
        expect(store.dirty).toBe(false);
        expect(isSessionCurrent()).toBe(true);
        expect(autosave.remoteConflict).toBe(false);
        expect(mocks.applySystemLayers).toHaveBeenCalledOnce();
    });

    it("keeps local edits and raises the conflict hint while dirty", () => {
        edit();
        expect(onRemoteSettingsChange(JSON.stringify({ styling: { titleMaxLines: "2" } }))).toBe(false);
        expect(store.settings.styling.titleMaxLines).toBe("4");
        expect(autosave.remoteConflict).toBe(true);

        flush();
        expect(autosave.remoteConflict).toBe(false);
    });
});
