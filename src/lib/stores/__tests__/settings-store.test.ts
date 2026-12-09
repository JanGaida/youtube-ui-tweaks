// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

/**
 * Settings-store persistence contract.
 *
 * Covers the pieces autosave depends on: the trusted-baseline flag (`initialReadOk`), the
 * persisted snapshot/dirty pair, `persist()` (write-only, no DOM), remote adoption, and the
 * explicit recovery path (import clears the lock, snapshot restore does not).
 *
 * ! The observer module is mocked: these tests assert storage semantics, not DOM application.
 */

vi.mock("../../core/observer", () => ({
    scheduleLiveApply: vi.fn(),
    flushLiveApply: vi.fn(),
    applyAllLive: vi.fn(),
    setCurrentSettings: vi.fn(),
    restoreAndRunAll: vi.fn(),
}));

import { store } from "../settings.svelte";
import { DEFAULT_SETTINGS } from "../../core/settings";
import { registerFeature, resetRegistry } from "../../core/registry";
import { resetLoggerState, setLogLevel } from "../../core/log";
import * as observerMock from "../../core/observer";

const setCurrentSettings = vi.mocked(observerMock.setCurrentSettings);

let gmValue: unknown = "{}";
let readThrows = false;
let writeThrows = false;
let writes: string[] = [];

/** Installs the GM storage stubs (write-through, so the next read sees the persisted value). */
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

beforeEach(() => {
    gmValue = "{}";
    readThrows = false;
    writeThrows = false;
    writes = [];
    installGm();
    setLogLevel("silent");
    store.load();
});

afterEach(() => {
    vi.unstubAllGlobals();
    resetLoggerState();
});

describe("load", () => {
    it("marks the baseline trusted and clean", () => {
        gmValue = JSON.stringify({ styling: { titleMaxLines: "2" } });
        store.load();
        expect(store.initialReadOk).toBe(true);
        expect(store.settings.styling.titleMaxLines).toBe("2");
        expect(store.dirty).toBe(false);
    });

    it("serves defaults and clears the trust flag when the read throws", () => {
        readThrows = true;
        store.load();
        expect(store.initialReadOk).toBe(false);
        expect(store.settings.styling.titleSize).toBe(DEFAULT_SETTINGS.styling.titleSize);
        expect(store.dirty).toBe(false);
    });
});

describe("persist", () => {
    it("writes the current tree and refreshes the snapshot", () => {
        store.setByPath("styling.titleMaxLines", "4");
        expect(store.dirty).toBe(true);
        expect(store.persist()).toBe(true);
        expect(writes).toHaveLength(1);
        expect(JSON.parse(writes[0]).styling.titleMaxLines).toBe("4");
        expect(store.dirty).toBe(false);
    });

    it("refuses while the read lock is active", () => {
        readThrows = true;
        store.load();
        store.setByPath("styling.titleMaxLines", "4");
        expect(store.persist()).toBe(false);
        expect(writes).toHaveLength(0);
        expect(store.dirty).toBe(true);
    });

    it("returns false and stays dirty when the write throws", () => {
        writeThrows = true;
        store.setByPath("styling.titleMaxLines", "4");
        expect(store.persist()).toBe(false);
        expect(store.dirty).toBe(true);
    });

    it("keeps the saved mirror at the last persisted state", () => {
        store.setByPath("styling.titleMaxLines", "4");
        expect(store.savedSettings.styling.titleMaxLines).toBe(DEFAULT_SETTINGS.styling.titleMaxLines);
        store.persist();
        expect(store.savedSettings.styling.titleMaxLines).toBe("4");
    });
});

describe("adoptRemote", () => {
    it("adopts a remote value and ends up clean without writing", () => {
        expect(store.adoptRemote(JSON.stringify({ styling: { titleMaxLines: "2" } }))).toBe(true);
        expect(store.settings.styling.titleMaxLines).toBe("2");
        expect(store.dirty).toBe(false);
        expect(writes).toHaveLength(0);
        expect(store.initialReadOk).toBe(true);
    });

    it("ignores invalid JSON and non-object payloads", () => {
        expect(store.adoptRemote("{broken")).toBe(false);
        expect(store.adoptRemote("[]")).toBe(false);
        expect(store.dirty).toBe(false);
    });

    it("recovers a failed read (a good remote value is a trusted baseline)", () => {
        readThrows = true;
        store.load();
        expect(store.adoptRemote({ styling: { titleMaxLines: "2" } })).toBe(true);
        expect(store.initialReadOk).toBe(true);
    });

    it("keeps a px spacing unit and normalizes an unknown one", () => {
        expect(
            store.adoptRemote({
                styling: { masthead: { logoSpacingUnit: "px", buttonSpacingUnit: "em" } },
            }),
        ).toBe(true);
        expect(store.settings.styling.masthead.logoSpacingUnit).toBe("px");
        expect(store.settings.styling.masthead.buttonSpacingUnit).toBe("rem");
    });
});

describe("explicit recovery paths", () => {
    it("import merges over defaults, persists, and clears the lock", () => {
        readThrows = true;
        store.load();
        store.importJson(JSON.stringify({ styling: { titleMaxLines: "4" } }));
        expect(store.settings.styling.titleMaxLines).toBe("4");
        expect(store.settings.guide.enabled).toBe(DEFAULT_SETTINGS.guide.enabled);
        expect(store.initialReadOk).toBe(true);
        expect(store.dirty).toBe(false);
    });

    it("import rejects a non-object payload", () => {
        expect(() => store.importJson("[]")).toThrow("not an object");
    });

    it("import keeps a px spacing unit", () => {
        store.importJson(JSON.stringify({ styling: { avatar: { marginUnit: "px" } } }));
        expect(store.settings.styling.avatar.marginUnit).toBe("px");
    });
});

describe("save() validation gate (STA-1)", () => {
    afterEach(() => resetRegistry());

    /** Stub feature whose validator reports the given errors. */
    function stubFeature(errors: Array<{ path: string; message: string }>) {
        return {
            id: "stub-validator",
            settingsPath: "styling",
            pages: {},
            liveApplyKeys: [],
            validate: () => errors,
        };
    }

    it("refuses to persist an invalid tree via the immediate path", () => {
        registerFeature(stubFeature([{ path: "styling.titleSize", message: "stub invalid" }]));
        store.setByPath("system.tweaksEnabled", false);

        expect(store.save()).toBe(false);
        // * Nothing reached GM storage — the autosave gate and save() now agree.
        expect(writes).toHaveLength(0);
    });

    it("persists a valid tree", () => {
        registerFeature(stubFeature([]));
        store.setByPath("system.tweaksEnabled", false);

        expect(store.save()).toBe(true);
        expect(writes).toHaveLength(1);
    });
});

describe("payload migrations on every entry path (STA-2)", () => {
    it("import runs the payload migrations (titleMaxLines number→string)", () => {
        // ! Regression: these blocks used to live inline in loadSettingsResult only, so an
        //   old export import silently dropped/mismatched the key (display ≠ effect).
        store.importJson(JSON.stringify({ styling: { titleMaxLines: 3 } }));
        expect(store.settings.styling.titleMaxLines).toBe("3");
    });

    it("import maps legacy highlightUnseen → dimWatched", () => {
        store.importJson(JSON.stringify({ highlightUnseen: { enabled: true, brightness: "strong" } }));
        expect(store.settings.dimWatched.brightness).toBe("strong");
        expect("highlightUnseen" in (store.settings as unknown as Record<string, unknown>)).toBe(false);
    });

    it("import maps legacy searchButton → hideSearchButton", () => {
        store.importJson(JSON.stringify({ styling: { masthead: { searchButton: "hide" } } }));
        expect(store.settings.styling.masthead.hideSearchButton).toBe(true);
    });

    it("import maps legacy guide.width object → preset", () => {
        store.importJson(JSON.stringify({ guide: { width: { mini: 180, full: 200 } } }));
        expect(store.settings.guide.width).toBe("compact");
    });

    it("adoptRemote runs the payload migrations too", () => {
        expect(store.adoptRemote({ styling: { titleMaxLines: 4 } })).toBe(true);
        expect(store.settings.styling.titleMaxLines).toBe("4");
    });
});

describe("restoreSnapshot", () => {
    it("persists the snapshot but does NOT clear the read lock", () => {
        readThrows = true;
        store.load();
        store.restoreSnapshot(structuredClone(DEFAULT_SETTINGS));
        expect(writes).toHaveLength(0);
        expect(store.initialReadOk).toBe(false);
    });

    it("sanitizes a junk autosave delay in the snapshot", () => {
        const snap = structuredClone(DEFAULT_SETTINGS);
        (snap.gui as { autosaveDelayMs: number }).autosaveDelayMs = 999999;
        store.restoreSnapshot(snap);
        expect(store.settings.gui.autosaveDelayMs).toBe(DEFAULT_SETTINGS.gui.autosaveDelayMs);
    });

    it("sanitizes a junk spacing unit in the snapshot", () => {
        const snap = structuredClone(DEFAULT_SETTINGS);
        (snap.styling.masthead as { logoSpacingUnit: string }).logoSpacingUnit = "em";
        store.restoreSnapshot(snap);
        expect(store.settings.styling.masthead.logoSpacingUnit).toBe("rem");
    });
});

describe("settings-revision choke point", () => {
    // * The next-core CSS key invalidates on the revision bumped inside setCurrentSettings.
    //   Every whole-tree or leaf mutation path must pass through it, otherwise CSS stays stale.
    it("routes setByPath through setCurrentSettings", () => {
        setCurrentSettings.mockClear();
        store.setByPath("styling.titleMaxLines", "4");
        expect(setCurrentSettings).toHaveBeenCalledOnce();
    });

    it("routes importJson through setCurrentSettings", () => {
        setCurrentSettings.mockClear();
        store.importJson(JSON.stringify({ styling: { titleMaxLines: "4" } }));
        expect(setCurrentSettings).toHaveBeenCalled();
    });

    it("routes restoreSnapshot (undo path) through setCurrentSettings", () => {
        setCurrentSettings.mockClear();
        store.restoreSnapshot(structuredClone(DEFAULT_SETTINGS));
        expect(setCurrentSettings).toHaveBeenCalledOnce();
    });

    it("routes adoptRemote through setCurrentSettings", () => {
        setCurrentSettings.mockClear();
        expect(store.adoptRemote({ styling: { titleMaxLines: "2" } })).toBe(true);
        expect(setCurrentSettings).toHaveBeenCalledOnce();
    });

    it("routes load through setCurrentSettings", () => {
        setCurrentSettings.mockClear();
        store.load();
        expect(setCurrentSettings).toHaveBeenCalledOnce();
    });
});

describe("getByPath", () => {
    it("reads a valid leaf", () => {
        expect(store.getByPath("styling.titleSize")).toBe(DEFAULT_SETTINGS.styling.titleSize);
    });

    it("returns undefined for missing paths and non-object intermediates instead of throwing", () => {
        expect(store.getByPath("styling.missing.deep")).toBeUndefined();

        const styling = store.settings.styling as unknown as Record<string, unknown>;
        styling.metaSize = null;
        expect(store.getByPath("styling.metaSize.value")).toBeUndefined();
        styling.metaSize = DEFAULT_SETTINGS.styling.metaSize;
    });
});
