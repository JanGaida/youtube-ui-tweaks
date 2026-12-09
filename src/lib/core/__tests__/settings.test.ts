import { describe, it, expect, afterEach, vi } from "vitest";
import {
    AUTOSAVE_DELAY_DEFAULT,
    DEFAULT_SETTINGS,
    MASTHEAD_SEGMENT_GATES,
    VIEWS_DECIMALS_OFF,
    deepMergeSettings,
    getPaletteHistory,
    getPanelUi,
    isSettingsObject,
    loadSettings,
    loadSettingsResult,
    migrateLegacySettings,
    readStoredLogLevel,
    sanitizeAutosaveDelay,
    sanitizeUnitFields,
    savePaletteHistory,
    savePanelUi,
    saveSettings,
} from "../settings";
import { resetLoggerState, setLogLevel } from "../log";

/**
 * Tests for the boot-time log-level pre-read. `readStoredLogLevel` must never throw and must
 * return "silent" for absent/invalid storage so boot logging never enables itself by accident.
 */
function stubRaw(raw: unknown): void {
    vi.stubGlobal("GM_getValue", () => raw);
}

describe("readStoredLogLevel", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("reads a valid stored level", () => {
        stubRaw(JSON.stringify({ debug: { logLevel: "debug" } }));
        expect(readStoredLogLevel()).toBe("debug");
    });

    it("reads every valid settings level", () => {
        for (const level of ["debug", "info", "warn", "error", "silent"]) {
            stubRaw(JSON.stringify({ debug: { logLevel: level } }));
            expect(readStoredLogLevel()).toBe(level);
        }
    });

    it("falls back to silent when the debug block is absent", () => {
        stubRaw(JSON.stringify({ styling: { enabled: true } }));
        expect(readStoredLogLevel()).toBe("silent");
    });

    it("falls back to silent for an unknown level label", () => {
        stubRaw(JSON.stringify({ debug: { logLevel: "verbose" } }));
        expect(readStoredLogLevel()).toBe("silent");
    });

    it("falls back to silent for prototype-chain keys", () => {
        for (const label of ["toString", "constructor", "__proto__"]) {
            stubRaw(JSON.stringify({ debug: { logLevel: label } }));
            expect(readStoredLogLevel()).toBe("silent");
        }
    });

    it("falls back to silent for corrupt JSON instead of throwing", () => {
        stubRaw("{not json");
        expect(() => readStoredLogLevel()).not.toThrow();
        expect(readStoredLogLevel()).toBe("silent");
    });

    it("accepts a non-string raw value (manager returning an object)", () => {
        stubRaw({ debug: { logLevel: "warn" } });
        expect(readStoredLogLevel()).toBe("warn");
    });

    it("falls back to silent for an array payload", () => {
        stubRaw(JSON.stringify([{ debug: { logLevel: "debug" } }]));
        expect(readStoredLogLevel()).toBe("silent");
    });
});

describe("settings persistence", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        setLogLevel("silent");
        resetLoggerState();
        vi.restoreAllMocks();
    });

    it("accepts plain objects and rejects null, arrays and scalars", () => {
        expect(isSettingsObject({})).toBe(true);
        expect(isSettingsObject({ a: 1 })).toBe(true);
        expect(isSettingsObject(null)).toBe(false);
        expect(isSettingsObject([])).toBe(false);
        expect(isSettingsObject("x")).toBe(false);
        expect(isSettingsObject(42)).toBe(false);
    });

    it("falls back to defaults for corrupt JSON and logs an error", () => {
        setLogLevel("error");
        const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
        vi.stubGlobal("GM_getValue", () => "{broken");

        const s = loadSettings();

        expect(s.system.tweaksEnabled).toBe(DEFAULT_SETTINGS.system.tweaksEnabled);
        expect(errorSpy).toHaveBeenCalledOnce();
        const payload = errorSpy.mock.calls[0].at(-1) as Record<string, unknown>;
        expect(payload.key).toBe("ytTweaksSettings");
        expect(payload.rawLength).toBe(7);
    });

    it("warns and uses defaults for an array payload", () => {
        setLogLevel("warn");
        const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.stubGlobal("GM_getValue", () => "[]");

        const s = loadSettings();

        expect(s).toBeTruthy();
        expect(warnSpy).toHaveBeenCalledOnce();
    });

    it("logs and rethrows when persistence fails", () => {
        setLogLevel("error");
        const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
        vi.stubGlobal("GM_setValue", () => {
            throw new Error("quota");
        });

        expect(() => saveSettings(structuredClone(DEFAULT_SETTINGS))).toThrow("quota");
        expect(errorSpy).toHaveBeenCalledOnce();
        const payload = errorSpy.mock.calls[0].at(-1) as Record<string, unknown>;
        expect(payload.error).toMatchObject({ message: "quota" });
    });

    it("logs debug on successful persistence", () => {
        setLogLevel("debug");
        const debugSpy = vi.spyOn(console, "debug").mockImplementation(() => {});
        vi.stubGlobal("GM_setValue", () => {});

        saveSettings(structuredClone(DEFAULT_SETTINGS));

        expect(debugSpy).toHaveBeenCalledOnce();
    });
});

describe("masthead segment gate migration", () => {
    it("maps a legacy off gate to all five segment gates off", () => {
        const legacy = JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as {
            styling: { masthead: Record<string, unknown> };
        };
        const masthead = legacy.styling.masthead;
        for (const gate of MASTHEAD_SEGMENT_GATES) delete masthead[gate];
        masthead.enabled = false;

        const applied = migrateLegacySettings(legacy as unknown as Record<string, unknown>);

        expect(applied).toEqual(["masthead.enabled→segment gates"]);
        expect("enabled" in masthead).toBe(false);
        for (const gate of MASTHEAD_SEGMENT_GATES) expect(masthead[gate], gate).toBe(false);
    });

    it("keeps the shipped on defaults for a legacy on gate", () => {
        const legacy = JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as {
            styling: { masthead: Record<string, unknown> };
        };
        const masthead = legacy.styling.masthead;
        for (const gate of MASTHEAD_SEGMENT_GATES) delete masthead[gate];
        masthead.enabled = true;

        migrateLegacySettings(legacy as unknown as Record<string, unknown>);
        const merged = deepMergeSettings(DEFAULT_SETTINGS, legacy);

        expect("enabled" in masthead).toBe(false);
        for (const gate of MASTHEAD_SEGMENT_GATES) expect(merged.styling.masthead[gate], gate).toBe(true);
    });

    it("leaves a current payload untouched", () => {
        const current = { styling: { masthead: { leftEnabled: false } } };
        expect(migrateLegacySettings(current)).toEqual([]);
        expect(current.styling.masthead).toEqual({ leftEnabled: false });
    });
});

describe("chipSize native/normal → standard migration", () => {
    const paths = ["feedChips", "watchChips", "channelChips"] as const;

    it.each(paths)("maps %s native and normal to standard", (key) => {
        for (const legacy of ["native", "normal"]) {
            const saved: Record<string, unknown> = { [key]: { chipSize: legacy } };
            const applied = migrateLegacySettings(saved);
            expect(applied).toContain("chipSize native/normal→standard");
            expect((saved[key] as Record<string, unknown>).chipSize).toBe("standard");
        }
    });

    it("maps the uniform slice too", () => {
        const saved: Record<string, unknown> = { chipSettings: { uniform: { chipSize: "native" } } };
        expect(migrateLegacySettings(saved)).toContain("chipSize native/normal→standard");
        expect((saved.chipSettings as { uniform: Record<string, unknown> }).uniform.chipSize).toBe("standard");
    });

    it("deletes unknown values so the shipped default applies", () => {
        const saved: Record<string, unknown> = { feedChips: { chipSize: "huge" } };
        expect(migrateLegacySettings(saved)).toContain("chipSize unknown→default");
        expect("chipSize" in (saved.feedChips as Record<string, unknown>)).toBe(false);
        expect(deepMergeSettings(DEFAULT_SETTINGS, saved).feedChips.chipSize).toBe("standard");
    });

    it("leaves current values untouched and is idempotent", () => {
        for (const value of ["small", "standard", "large", "custom"] as const) {
            const saved: Record<string, unknown> = { watchChips: { chipSize: value } };
            expect(migrateLegacySettings(saved)).toEqual([]);
            expect((saved.watchChips as Record<string, unknown>).chipSize).toBe(value);
        }
    });
});

describe("spacing → rem number migration", () => {
    afterEach(() => vi.unstubAllGlobals());

    type Legacy = {
        styling: {
            avatar?: { margin?: unknown };
            masthead?: Record<string, unknown>;
        };
    };

    it("converts px/rem/unitless strings (px uses the 10px YouTube root)", () => {
        const legacy: Legacy = {
            styling: {
                avatar: { margin: "12px" },
                masthead: { logoSpacing: "1.3rem", buttonSpacing: "0.25rem", rightSpacing: "2px" },
            },
        };

        const applied = migrateLegacySettings(legacy as unknown as Record<string, unknown>);

        expect(applied).toContain("styling spacing→rem numbers");
        expect(legacy.styling.avatar?.margin).toBe(1.2);
        expect(legacy.styling.masthead).toMatchObject({
            logoSpacing: 1.3,
            buttonSpacing: 0.25,
            rightSpacing: 0.2,
        });
    });

    it("converts without a legacy masthead gate (early-return guard)", () => {
        const legacy: Legacy = {
            styling: { avatar: { margin: "16px" }, masthead: { logoSpacing: "1.5rem" } },
        };

        migrateLegacySettings(legacy as unknown as Record<string, unknown>);

        expect(legacy.styling.avatar?.margin).toBe(1.6);
        expect(legacy.styling.masthead?.logoSpacing).toBe(1.5);
    });

    it("deletes invalid units so the shipped default applies", () => {
        const legacy: Legacy = {
            styling: {
                avatar: { margin: "1em" },
                masthead: { logoSpacing: "abc", buttonSpacing: "1.3rem", rightSpacing: "12 %" },
            },
        };

        migrateLegacySettings(legacy as unknown as Record<string, unknown>);

        expect(legacy.styling.avatar && "margin" in legacy.styling.avatar).toBe(false);
        expect(legacy.styling.masthead && "logoSpacing" in legacy.styling.masthead).toBe(false);
        expect(legacy.styling.masthead?.buttonSpacing).toBe(1.3);
        expect(legacy.styling.masthead && "rightSpacing" in legacy.styling.masthead).toBe(false);
        const merged = deepMergeSettings(DEFAULT_SETTINGS, legacy);
        expect(merged.styling.avatar.margin).toBe(1.2);
        expect(merged.styling.masthead.logoSpacing).toBe(1.3);
        expect(merged.styling.masthead.rightSpacing).toBe(1.3);
    });

    it("is idempotent and leaves numeric values untouched", () => {
        const saved: Legacy = {
            styling: { avatar: { margin: 2 }, masthead: { logoSpacing: 1.3 } },
        };

        expect(migrateLegacySettings(saved as unknown as Record<string, unknown>)).toEqual([]);
        expect(saved.styling.avatar?.margin).toBe(2);
        expect(saved.styling.masthead?.logoSpacing).toBe(1.3);
    });

    it("loads legacy spacing strings as numbers", () => {
        stubRaw(
            JSON.stringify({
                styling: { avatar: { margin: "12px" }, masthead: { logoSpacing: "1.3rem" } },
            }),
        );

        const settings = loadSettings();

        expect(settings.styling.avatar.margin).toBe(1.2);
        expect(settings.styling.masthead.logoSpacing).toBe(1.3);
    });
});

describe("dynamic boolean maps", () => {
    afterEach(() => vi.unstubAllGlobals());
    it("restores hidden guide entries and groups on load", () => {
        vi.stubGlobal("GM_getValue", (key: string, def: unknown) =>
            key === "ytTweaksSettings"
                ? JSON.stringify({
                      guide: {
                          entries: {
                              hidden: { home: true, shorts: true },
                              groups: { hidden: { main: true, subscriptions: false } },
                          },
                      },
                  })
                : def,
        );

        const s = loadSettings();

        expect(s.guide.entries.hidden).toEqual({ home: true, shorts: true });
        expect(s.guide.entries.groups.hidden).toEqual({ main: true, subscriptions: false });
    });

    it("restores hidden maps on import (deepMergeSettings)", () => {
        const merged = deepMergeSettings(DEFAULT_SETTINGS, {
            guide: { entries: { hidden: { live: true } } },
        });

        expect(merged.guide.entries.hidden.live).toBe(true);
    });

    it("copies unknown boolean keys but ignores non-boolean junk in dynamic maps", () => {
        const merged = deepMergeSettings(DEFAULT_SETTINGS, {
            guide: {
                entries: {
                    hidden: { customEntry: true, broken: "yes" },
                },
            },
        });

        expect(merged.guide.entries.hidden.customEntry).toBe(true);
        expect("broken" in merged.guide.entries.hidden).toBe(false);
    });

    it("still drops unknown keys outside the dynamic maps (schema safety)", () => {
        const merged = deepMergeSettings(DEFAULT_SETTINGS, {
            guide: { entries: { bogus: true } },
        });

        expect("bogus" in merged.guide.entries).toBe(false);
    });
});

/**
 * Regression: autosave must never overwrite good storage with served defaults. A read that
 * THROWS, unparseable JSON and a non-object payload all mark the state as untrusted; a missing
 * value ("{}") does not.
 */
describe("loadSettingsResult (trusted baseline)", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        setLogLevel("silent");
        resetLoggerState();
        vi.restoreAllMocks();
    });

    it("reports ok for a readable stored object", () => {
        vi.stubGlobal("GM_getValue", () => JSON.stringify({ styling: { titleMaxLines: "2" } }));
        const result = loadSettingsResult();
        expect(result.ok).toBe(true);
        expect(result.error).toBeUndefined();
        expect(result.settings.styling.titleMaxLines).toBe("2");
    });

    it("reports ok for a missing value (first boot)", () => {
        vi.stubGlobal("GM_getValue", (_key: string, def: unknown) => def);
        const result = loadSettingsResult();
        expect(result.ok).toBe(true);
        expect(result.settings.gui.autosaveDelayMs).toBe(AUTOSAVE_DELAY_DEFAULT);
    });

    it("reports not-ok when the storage read throws and never throws", () => {
        setLogLevel("error");
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.stubGlobal("GM_getValue", () => {
            throw new Error("manager down");
        });
        const result = loadSettingsResult();
        expect(result.ok).toBe(false);
        expect(result.error).toContain("manager down");
        expect(result.settings).toEqual(DEFAULT_SETTINGS);
    });

    it("reports not-ok for corrupt JSON", () => {
        setLogLevel("error");
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.stubGlobal("GM_getValue", () => "{broken");
        expect(loadSettingsResult().ok).toBe(false);
    });

    it("reports not-ok for an array payload", () => {
        setLogLevel("warn");
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.stubGlobal("GM_getValue", () => "[]");
        expect(loadSettingsResult().ok).toBe(false);
    });

    it("keeps loadSettings() backward compatible", () => {
        vi.stubGlobal("GM_getValue", () => JSON.stringify({ gui: { backdropOpacity: 55 } }));
        expect(loadSettings().gui.backdropOpacity).toBe(55);
    });
});

describe("sanitizeAutosaveDelay", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        setLogLevel("silent");
        resetLoggerState();
    });

    it("keeps valid in-range values (custom steps survive)", () => {
        expect(sanitizeAutosaveDelay(1000)).toBe(1000);
        expect(sanitizeAutosaveDelay(3000)).toBe(3000);
        expect(sanitizeAutosaveDelay(30000)).toBe(30000);
    });

    it("falls back to the default for junk and out-of-range values", () => {
        expect(sanitizeAutosaveDelay(undefined)).toBe(AUTOSAVE_DELAY_DEFAULT);
        expect(sanitizeAutosaveDelay("2000")).toBe(AUTOSAVE_DELAY_DEFAULT);
        expect(sanitizeAutosaveDelay(Number.NaN)).toBe(AUTOSAVE_DELAY_DEFAULT);
        expect(sanitizeAutosaveDelay(0)).toBe(AUTOSAVE_DELAY_DEFAULT);
        expect(sanitizeAutosaveDelay(60000)).toBe(AUTOSAVE_DELAY_DEFAULT);
    });

    it("sanitizes a persisted out-of-range delay during load", () => {
        vi.stubGlobal("GM_getValue", () => JSON.stringify({ gui: { autosaveDelayMs: 20 } }));
        expect(loadSettings().gui.autosaveDelayMs).toBe(AUTOSAVE_DELAY_DEFAULT);
    });

    it("keeps a persisted custom delay during load", () => {
        vi.stubGlobal("GM_getValue", () => JSON.stringify({ gui: { autosaveDelayMs: 3000 } }));
        expect(loadSettings().gui.autosaveDelayMs).toBe(3000);
    });
});

describe("spacing display units (design-contracts.md)", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        setLogLevel("silent");
        resetLoggerState();
    });

    it("ships rem as the default display unit", () => {
        expect(DEFAULT_SETTINGS.styling.avatar.marginUnit).toBe("rem");
        expect(DEFAULT_SETTINGS.styling.titleSizeUnit).toBe("rem");
        expect(DEFAULT_SETTINGS.styling.metaSizeUnit).toBe("rem");
        expect(DEFAULT_SETTINGS.styling.metaSpacingUnit).toBe("rem");
        expect(DEFAULT_SETTINGS.styling.masthead.logoSpacingUnit).toBe("rem");
        expect(DEFAULT_SETTINGS.styling.masthead.buttonSpacingUnit).toBe("rem");
        expect(DEFAULT_SETTINGS.styling.masthead.rightSpacingUnit).toBe("rem");
        expect(DEFAULT_SETTINGS.watchSecondary).toEqual({
            enabled: true,
            layoutMode: "dynamic",
            width: 402,
            widthUnit: "px",
            itemCount: 9,
            itemCountMode: "static",
            itemBaseWidth: 1920,
            extrasMode: "above",
            enforce: true,
            extraWidth: 0,
            extraWidthUnit: "px",
        });
    });

    it("keeps only rem/px and normalizes everything else", () => {
        const settings = structuredClone(DEFAULT_SETTINGS);
        settings.styling.avatar.marginUnit = "px";
        settings.styling.titleSizeUnit = "px";
        settings.styling.metaSizeUnit = "em" as never;
        settings.styling.metaSpacingUnit = 42 as never;
        settings.styling.masthead.logoSpacingUnit = "em" as never;
        settings.styling.masthead.buttonSpacingUnit = 42 as never;
        settings.styling.masthead.rightSpacingUnit = null as never;
        settings.watchSecondary.widthUnit = "vw";
        settings.watchSecondary.width = 640;

        sanitizeUnitFields(settings);

        expect(settings.styling.avatar.marginUnit).toBe("px");
        expect(settings.styling.titleSizeUnit).toBe("px");
        expect(settings.styling.metaSizeUnit).toBe("rem");
        expect(settings.styling.metaSpacingUnit).toBe("rem");
        expect(settings.styling.masthead.logoSpacingUnit).toBe("rem");
        expect(settings.styling.masthead.buttonSpacingUnit).toBe("rem");
        expect(settings.styling.masthead.rightSpacingUnit).toBe("rem");
        expect(settings.watchSecondary.widthUnit).toBe("vw");

        settings.watchSecondary.widthUnit = "em" as never;
        sanitizeUnitFields(settings);
        expect(settings.watchSecondary.widthUnit).toBe("px");
        expect(settings.watchSecondary.width).toBe(640);
    });

    it("clamps the watch action gap into 0–48px", () => {
        const settings = structuredClone(DEFAULT_SETTINGS);
        for (const [value, expected] of [
            [99, 48],
            [-5, 0],
            [7.6, 8],
        ] as const) {
            settings.watchPage.actionsGap = value;
            sanitizeUnitFields(settings);
            expect(settings.watchPage.actionsGap, `gap ${value}`).toBe(expected);
        }

        settings.watchPage.actionsGap = "8" as never;
        sanitizeUnitFields(settings);
        expect(settings.watchPage.actionsGap).toBe(16);
    });

    it("keeps a valid secondary layout mode and falls back to dynamic", () => {
        const settings = structuredClone(DEFAULT_SETTINGS);
        for (const layoutMode of ["dynamic", "vertical", "horizontal", "tabs"] as const) {
            settings.watchSecondary.layoutMode = layoutMode;
            sanitizeUnitFields(settings);
            expect(settings.watchSecondary.layoutMode).toBe(layoutMode);
        }

        settings.watchSecondary.layoutMode = "diagonal" as never;
        sanitizeUnitFields(settings);
        expect(settings.watchSecondary.layoutMode).toBe("dynamic");

        settings.watchSecondary.layoutMode = 42 as never;
        sanitizeUnitFields(settings);
        expect(settings.watchSecondary.layoutMode).toBe("dynamic");
    });

    it("keeps a valid secondary extras mode and falls back to above", () => {
        const settings = structuredClone(DEFAULT_SETTINGS);
        for (const extrasMode of ["above", "tab"] as const) {
            settings.watchSecondary.extrasMode = extrasMode;
            sanitizeUnitFields(settings);
            expect(settings.watchSecondary.extrasMode).toBe(extrasMode);
        }

        settings.watchSecondary.extrasMode = "below" as never;
        sanitizeUnitFields(settings);
        expect(settings.watchSecondary.extrasMode).toBe("above");

        settings.watchSecondary.extrasMode = 42 as never;
        sanitizeUnitFields(settings);
        expect(settings.watchSecondary.extrasMode).toBe("above");
    });

    it("keeps a valid home chip scroll mode and falls back to sticky", () => {
        const settings = structuredClone(DEFAULT_SETTINGS);
        for (const mode of ["sticky", "scroll"] as const) {
            settings.chipSettings.homeScroll = mode;
            sanitizeUnitFields(settings);
            expect(settings.chipSettings.homeScroll).toBe(mode);
        }

        settings.chipSettings.homeScroll = "float" as never;
        sanitizeUnitFields(settings);
        expect(settings.chipSettings.homeScroll).toBe("sticky");

        settings.chipSettings.homeScroll = 42 as never;
        sanitizeUnitFields(settings);
        expect(settings.chipSettings.homeScroll).toBe("sticky");
    });

    it("normalizes the secondary item count, mode and reference width", () => {
        const settings = structuredClone(DEFAULT_SETTINGS);
        for (const itemCountMode of ["static", "dynamic"] as const) {
            settings.watchSecondary.itemCountMode = itemCountMode;
            sanitizeUnitFields(settings);
            expect(settings.watchSecondary.itemCountMode).toBe(itemCountMode);
        }

        settings.watchSecondary.itemCountMode = "auto" as never;
        sanitizeUnitFields(settings);
        expect(settings.watchSecondary.itemCountMode).toBe("static");

        const cases: Array<[number, number]> = [
            [0, 1],
            [42, 10],
            [7.6, 8],
            [Number.NaN, 9],
        ];
        for (const [input, expected] of cases) {
            settings.watchSecondary.itemCount = input;
            sanitizeUnitFields(settings);
            expect(settings.watchSecondary.itemCount, String(input)).toBe(expected);
        }

        settings.watchSecondary.itemBaseWidth = 0;
        sanitizeUnitFields(settings);
        expect(settings.watchSecondary.itemBaseWidth).toBe(1920);
        settings.watchSecondary.itemBaseWidth = 1440.4;
        sanitizeUnitFields(settings);
        expect(settings.watchSecondary.itemBaseWidth).toBe(1440);
    });

    it("clamps typography and custom-gap numbers (design-contracts.md)", () => {
        const settings = structuredClone(DEFAULT_SETTINGS);
        settings.styling.titleSize = 99;
        settings.styling.metaSize = -1;
        settings.styling.metaSpacing = Number.NaN;
        settings.textShorten.viewsGapPx = 99;
        settings.textShorten.dateGapPx = 0;

        sanitizeUnitFields(settings);

        expect(settings.styling.titleSize).toBe(2.5);
        expect(settings.styling.metaSize).toBe(0.7);
        expect(settings.styling.metaSpacing).toBe(DEFAULT_SETTINGS.styling.metaSpacing);
        expect(settings.textShorten.viewsGapPx).toBe(32);
        expect(settings.textShorten.dateGapPx).toBe(1);
    });

    it("keeps the decimals off sentinel and resets junk decimals", () => {
        const settings = structuredClone(DEFAULT_SETTINGS);
        settings.textShorten.views.decimals = VIEWS_DECIMALS_OFF;
        sanitizeUnitFields(settings);
        expect(settings.textShorten.views.decimals).toBe(VIEWS_DECIMALS_OFF);

        settings.textShorten.views.decimals = 7 as never;
        sanitizeUnitFields(settings);
        expect(settings.textShorten.views.decimals).toBe(DEFAULT_SETTINGS.textShorten.views.decimals);
    });

    it("keeps a persisted px unit across load (and normalizes junk)", () => {
        vi.stubGlobal("GM_getValue", () =>
            JSON.stringify({
                styling: {
                    avatar: { marginUnit: "px" },
                    masthead: { logoSpacingUnit: "px", buttonSpacingUnit: "em" },
                },
            }),
        );
        const settings = loadSettings();
        expect(settings.styling.avatar.marginUnit).toBe("px");
        expect(settings.styling.masthead.logoSpacingUnit).toBe("px");
        expect(settings.styling.masthead.buttonSpacingUnit).toBe("rem");
        expect(settings.styling.masthead.rightSpacingUnit).toBe("rem");
    });

    it("keeps a px unit through the deep merge", () => {
        const merged = deepMergeSettings(DEFAULT_SETTINGS, { styling: { avatar: { marginUnit: "px" } } });
        expect(merged.styling.avatar.marginUnit).toBe("px");
        expect(merged.styling.avatar.margin).toBe(DEFAULT_SETTINGS.styling.avatar.margin);
    });
});

describe("leaf type conflicts (SEC boundary)", () => {
    it("a saved leaf of a different JS type never overrides the default", () => {
        const merged = deepMergeSettings(DEFAULT_SETTINGS, {
            system: { anonymizeBlur: "4px}html{outline:10px solid red" },
        });
        expect(merged.system.anonymizeBlur).toBe(DEFAULT_SETTINGS.system.anonymizeBlur);
    });

    it("a null saved value never overrides an array default", () => {
        const merged = deepMergeSettings(DEFAULT_SETTINGS, { guide: { entries: { hidden: null } } });
        // * groups/hidden are dynamic maps; the static order list stays an array.
        expect(Array.isArray(merged.guide.entries.order)).toBe(true);
    });

    it("matching leaf types still override", () => {
        const merged = deepMergeSettings(DEFAULT_SETTINGS, { system: { anonymizeBlur: 12 } });
        expect(merged.system.anonymizeBlur).toBe(12);
    });
});

describe("sanitizeUnitFields — anonymize blur", () => {
    it("clamps out-of-range values and falls back for junk", () => {
        const settings = structuredClone(DEFAULT_SETTINGS);
        settings.system.anonymizeBlur = 999;
        sanitizeUnitFields(settings);
        expect(settings.system.anonymizeBlur).toBe(50);
        settings.system.anonymizeBlur = 1;
        sanitizeUnitFields(settings);
        expect(settings.system.anonymizeBlur).toBe(2);
        (settings.system as unknown as { anonymizeBlur: unknown }).anonymizeBlur = "junk";
        sanitizeUnitFields(settings);
        expect(settings.system.anonymizeBlur).toBe(4);
    });
});

describe("panel UI state", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("round-trips view, scroll position and geometry", () => {
        let stored = "";
        vi.stubGlobal("GM_setValue", (_key: string, value: string) => {
            stored = value;
        });
        vi.stubGlobal("GM_getValue", () => stored);

        savePanelUi({
            view: "category",
            activeCategory: "video-item",
            scrollTop: 120,
            left: 40,
            top: 60,
            width: 800,
            height: 600,
        });

        expect(getPanelUi()).toEqual({
            view: "category",
            activeCategory: "video-item",
            scrollTop: 120,
            left: 40,
            top: 60,
            width: 800,
            height: 600,
        });
    });

    it("drops non-finite geometry while keeping the legacy state", () => {
        vi.stubGlobal("GM_getValue", () =>
            JSON.stringify({
                activeCategory: "video-item",
                scrollTop: 10,
                left: "x",
                top: null,
                width: Number.NaN,
                height: 600,
            }),
        );

        expect(getPanelUi()).toEqual({ activeCategory: "video-item", scrollTop: 10, height: 600 });
    });

    it("rejects malformed state", () => {
        vi.stubGlobal("GM_getValue", () => JSON.stringify({ activeCategory: 3, scrollTop: 0 }));
        expect(getPanelUi()).toBeNull();
    });

    it("returns null when the storage read throws", () => {
        vi.stubGlobal("GM_getValue", () => {
            throw new Error("manager down");
        });
        expect(getPanelUi()).toBeNull();
    });

    it("does not throw when the write fails (quota)", () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.stubGlobal("GM_setValue", () => {
            throw new Error("quota");
        });

        expect(() => savePanelUi({ view: "category", activeCategory: "video-item", scrollTop: 0 })).not.toThrow();
        warn.mockRestore();
    });
});

describe("palette history", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("returns an empty list for absent, corrupt or non-array storage", () => {
        vi.stubGlobal("GM_getValue", () => null);
        expect(getPaletteHistory()).toEqual([]);
        vi.stubGlobal("GM_getValue", () => "{broken");
        expect(getPaletteHistory()).toEqual([]);
        vi.stubGlobal("GM_getValue", () => JSON.stringify({ entries: [] }));
        expect(getPaletteHistory()).toEqual([]);
    });

    it("drops malformed entries and dedupes by section", () => {
        vi.stubGlobal("GM_getValue", () =>
            JSON.stringify([
                { catId: "video-item", secId: "views", lastVisit: 10, count: 2 },
                { catId: "video-item", secId: "views", lastVisit: 20, count: 5 },
                { catId: "video-item", secId: 3, lastVisit: 30, count: 1 },
                { catId: "video-item", secId: "date", lastVisit: Number.NaN, count: 1 },
                { catId: "video-item", secId: "avatar", lastVisit: 5, count: 0 },
            ]),
        );

        expect(getPaletteHistory()).toEqual([{ catId: "video-item", secId: "views", lastVisit: 20, count: 5 }]);
    });

    it("persists the newest 20 entries and round-trips them", () => {
        const entries = Array.from({ length: 25 }, (_, index) => ({
            catId: "video-item",
            secId: `s${index}`,
            lastVisit: index,
            count: 1,
        }));
        let stored = "";
        vi.stubGlobal("GM_setValue", (_key: string, value: string) => {
            stored = value;
        });

        savePaletteHistory(entries);
        expect(JSON.parse(stored)).toHaveLength(20);

        vi.stubGlobal("GM_getValue", () => stored);
        const roundTrip = getPaletteHistory();
        expect(roundTrip).toHaveLength(20);
        expect(roundTrip[0].secId).toBe("s24");
        expect(roundTrip[19].secId).toBe("s5");
    });
});

describe("watchSecondary offset/enum → absolute width migration", () => {
    const migrate = (watchSecondary: Record<string, unknown>): Record<string, unknown> => {
        const saved = { watchSecondary };
        migrateLegacySettings(saved);
        return saved.watchSecondary;
    };

    it("maps the interim offset to an absolute px width (0 → 402, not hide)", () => {
        const expected: Record<string, number> = { "-80": 322, "-40": 362, "0": 402, "40": 442, "240": 642 };
        for (const [offset, width] of Object.entries(expected)) {
            const migrated = migrate({ enabled: true, offset: Number(offset) });
            expect(migrated, offset).toEqual({ enabled: true, width, widthUnit: "px" });
        }
    });

    it("maps every legacy preset string to its absolute px width", () => {
        const expected: Record<string, number> = {
            "322": 322,
            "362": 362,
            default: 402,
            "442": 442,
            "482": 482,
            "522": 522,
            "562": 562,
            "602": 602,
            "642": 642,
        };
        for (const [legacy, width] of Object.entries(expected)) {
            const migrated = migrate({ enabled: true, width: legacy });
            expect(migrated, legacy).toEqual({ enabled: true, width, widthUnit: "px" });
        }
    });

    it("keeps a current width+unit payload and drops a stale offset", () => {
        expect(migrate({ width: 500, widthUnit: "rem", offset: 40 })).toEqual({ width: 500, widthUnit: "rem" });
    });

    it("treats a numeric width without a valid unit as absolute px", () => {
        expect(migrate({ width: 640 })).toEqual({ width: 640, widthUnit: "px" });
        expect(migrate({ width: 640, widthUnit: "em" })).toEqual({ width: 640, widthUnit: "px" });
    });

    it("drops unknown/absent values so the shipped 402 px default applies", () => {
        expect(migrate({ enabled: false, width: "999" })).toEqual({ enabled: false });
        expect(migrate({ widthUnit: "vw" })).toEqual({});
    });

    it("prefers the current offset over a stale legacy enum width", () => {
        expect(migrate({ width: "322", offset: 40 })).toEqual({ width: 442, widthUnit: "px" });
    });

    it("migrates without a styling object (early-return guard)", () => {
        const saved: Record<string, unknown> = { watchSecondary: { offset: -40 } };
        const applied = migrateLegacySettings(saved);
        expect(applied).toContain("watchSecondary.offset→width");
        expect(saved.watchSecondary).toEqual({ width: 362, widthUnit: "px" });
    });

    it("leaves a current payload untouched", () => {
        expect(migrateLegacySettings({ watchSecondary: { enabled: true, width: 402, widthUnit: "px" } })).toEqual([]);
    });
});
