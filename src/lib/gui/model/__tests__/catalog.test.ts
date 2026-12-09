import { describe, expect, it } from "vitest";
import {
    DEFAULT_SETTINGS,
    CHIP_SIZE_CUSTOM_MAX,
    CHIP_SIZE_CUSTOM_MIN,
    CHIP_SIZE_CUSTOM_STEP,
    PREVIEW_DELAY_CUSTOM_MAX,
    PREVIEW_DELAY_CUSTOM_MIN,
    PREVIEW_DELAY_CUSTOM_STEP,
    PREVIEW_DELAY_PRESET_MS,
    UNIT_GAP_VALUES,
    VIEWS_DECIMALS_OFF,
} from "../../../core/settings";
import { CATEGORIES } from "../../navigation/categories";
import { CATALOG } from "../catalog";
import {
    allFieldEntries,
    allSections,
    getAtPath,
    getFieldDescKey,
    getSection,
    isSectionBodyDisabled,
    isSectionVisible,
    ruleMatches,
    validateFieldValue,
    visibleSections,
} from "../catalog-utils";
import { hasTranslationKey } from "../../i18n.svelte";

const DYNAMIC_PREFIXES = ["guide.entries.hidden.", "guide.entries.groups.hidden."];

/** Rows rendered by DraggableRow instead of Field; they carry no description (design-contracts.md). */
const DRAG_ROW_PATHS = new Set([
    "styling.masthead.historyButton",
    "styling.masthead.subscriptionsButton",
    "styling.masthead.playlistsButton",
    "styling.masthead.watchLaterButton",
    "styling.masthead.likedVideosButton",
    "styling.masthead.myVideosButton",
    "styling.masthead.downloadsButton",
    "styling.masthead.settingsButton",
]);

function isDynamicPath(path: string): boolean {
    return DYNAMIC_PREFIXES.some((prefix) => path.startsWith(prefix));
}

function isDragRow(path: string): boolean {
    return DRAG_ROW_PATHS.has(path) || isDynamicPath(path);
}

function leafPaths(value: unknown, prefix = "", out = new Set<string>()): Set<string> {
    if (Array.isArray(value)) {
        if (prefix) out.add(prefix);
        return out;
    }
    if (value && typeof value === "object") {
        for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
            leafPaths(child, prefix ? `${prefix}.${key}` : key, out);
        }
        return out;
    }
    if (prefix) out.add(prefix);
    return out;
}

describe("field catalog", () => {
    it("keeps the category/section structure in sync with CATEGORIES", () => {
        for (const category of CATEGORIES) {
            const sections = CATALOG[category.id];
            expect(sections, `missing catalog for ${category.id}`).toBeDefined();
            expect(sections.map((section) => section.id)).toEqual(category.sections.map((section) => section.id));
        }
    });

    it("has no duplicate field paths", () => {
        const paths = allFieldEntries()
            .filter((entry) => entry.field.kind !== "custom")
            .flatMap((entry) => [entry.field.path, ...(entry.field.pluralPath ? [entry.field.pluralPath] : [])]);
        expect(new Set(paths).size).toBe(paths.length);
    });

    it("declares the swatch role on the ten chip color fields", () => {
        const expected = new Map([
            ["feedChips.activeColor", "active"],
            ["feedChips.inactiveColor", "inactive"],
            ["historyChips.activeColor", "active"],
            ["historyChips.inactiveColor", "inactive"],
            ["watchChips.activeColor", "active"],
            ["watchChips.inactiveColor", "inactive"],
            ["channelChips.activeColor", "active"],
            ["channelChips.inactiveColor", "inactive"],
            ["chipSettings.uniform.activeColor", "active"],
            ["chipSettings.uniform.inactiveColor", "inactive"],
        ]);
        for (const [path, role] of expected) {
            const field = allFieldEntries().find((entry) => entry.field.path === path)?.field;
            expect(field?.swatchRole, path).toBe(role);
            expect(
                field?.options?.map((option) => option.value),
                path,
            ).toEqual(["default", "red", "blue", "green", "purple", "orange", "white", "gray", "dark", "custom"]);
        }
    });

    it("uses existing settings paths (dynamic guide maps excluded)", () => {
        for (const { catId, field } of allFieldEntries()) {
            if (field.kind === "custom" || isDynamicPath(field.path)) continue;
            expect(getAtPath(DEFAULT_SETTINGS, field.path), `${catId}: ${field.path}`).not.toBeUndefined();
            if (field.pluralPath) {
                expect(
                    getAtPath(DEFAULT_SETTINGS, field.pluralPath),
                    `${catId}: ${field.pluralPath}`,
                ).not.toBeUndefined();
            }
            if (field.unitPath) {
                expect(getAtPath(DEFAULT_SETTINGS, field.unitPath), `${catId}: ${field.unitPath}`).not.toBeUndefined();
            }
        }
        for (const section of CATALOG["guide-sidebar"]) {
            for (const path of section.extraPaths ?? []) {
                expect(getAtPath(DEFAULT_SETTINGS, path), path).not.toBeUndefined();
            }
        }
    });

    it("offers the px display unit only on the seven rem steppers", () => {
        const withAlternatives = allFieldEntries()
            .filter((entry) => entry.field.unitAlternatives?.length)
            .map((entry) => entry.field.path)
            .sort();
        expect(withAlternatives).toEqual([
            "styling.avatar.margin",
            "styling.masthead.buttonSpacing",
            "styling.masthead.logoSpacing",
            "styling.masthead.rightSpacing",
            "styling.metaSize",
            "styling.metaSpacing",
            "styling.titleSize",
        ]);
        for (const { catId, field } of allFieldEntries()) {
            if (field.unitMode === "storage") {
                expect(field.kind, field.path).toBe("stepper");
                expect(field.unitAlternatives, field.path).toBeUndefined();
                expect(field.units?.length, field.path).toBeGreaterThan(1);
                expect(field.units, field.path).toContain(field.unit);
                expect(field.unitPath, field.path).toBe(`${field.path}Unit`);
                expect(getAtPath(DEFAULT_SETTINGS, field.unitPath!), field.path).toBe(field.unit);
                continue;
            }
            if (!field.unitAlternatives?.length) {
                expect(field.unitPath, `${catId}: ${field.unit}`).toBeUndefined();
                continue;
            }
            expect(field.kind, field.path).toBe("stepper");
            expect(field.unit, field.path).toBe("rem");
            expect(field.unitPath, field.path).toBe(`${field.path}Unit`);
            expect(
                field.unitAlternatives.map((alternative) => alternative.unit),
                field.path,
            ).toEqual(["px"]);
            expect(getAtPath(DEFAULT_SETTINGS, field.unitPath!), field.path).toBe("rem");
        }
    });

    it("exposes every DEFAULT_SETTINGS leaf through a field, toggle or extra path", () => {
        const covered = new Set<string>();
        for (const { section } of Object.values(CATALOG).flatMap((sections) =>
            sections.map((section) => ({ section })),
        )) {
            if (section.toggleKey) covered.add(section.toggleKey);
            for (const path of section.extraPaths ?? []) covered.add(path);
            for (const field of section.fields) {
                if (field.kind === "custom") continue;
                covered.add(field.path);
                if (field.pluralPath) covered.add(field.pluralPath);
                if (field.unitPath) covered.add(field.unitPath);
            }
        }
        const missing = [...leafPaths(DEFAULT_SETTINGS)].filter((path) => !covered.has(path));
        expect(missing).toEqual([]);
    });

    it("keeps every section toggleKey on a real boolean setting", () => {
        for (const { catId, section } of allSections()) {
            if (!section.toggleKey || isDynamicPath(section.toggleKey)) continue;
            expect(getAtPath(DEFAULT_SETTINGS, section.toggleKey), `${catId}/${section.id}`).toBeTypeOf("boolean");
        }
    });

    it("never duplicates a section toggleKey as a field", () => {
        for (const { catId, section } of allSections()) {
            if (!section.toggleKey) continue;
            expect(
                section.fields.some((field) => field.path === section.toggleKey),
                `${catId}/${section.id}: ${section.toggleKey}`,
            ).toBe(false);
        }
    });

    it("translates every section toggle label", () => {
        for (const { catId, section } of allSections()) {
            if (!section.toggleLabelKey) continue;
            expect(hasTranslationKey(section.toggleLabelKey), `${catId}/${section.id}`).toBe(true);
        }
    });

    it("gives every guide-sidebar section a real gate", () => {
        for (const section of CATALOG["guide-sidebar"]) {
            const hasToggle = Boolean(section.toggleKey);
            const dependsOnMaster =
                (section.disabledBy?.path === "guide.enabled" && section.disabledBy.equals === false) ||
                Boolean(
                    section.disabledBy?.anyOf?.some((rule) => rule.path === "guide.enabled" && rule.equals === false),
                );
            expect(hasToggle || dependsOnMaster, section.id).toBe(true);
        }
    });

    it("keeps system and about free of section toggles", () => {
        for (const catId of ["system", "about"] as const) {
            for (const section of CATALOG[catId]) expect(section.toggleKey, section.id).toBeUndefined();
        }
    });

    it("has complete de/en translations for labels, descriptions, options and group keys", () => {
        const missing: string[] = [];
        for (const { field } of allFieldEntries()) {
            if (!hasTranslationKey(field.labelKey)) missing.push(field.labelKey);
            if (field.descKey && !hasTranslationKey(field.descKey)) missing.push(field.descKey);
            if (field.groupKey && !hasTranslationKey(field.groupKey)) missing.push(field.groupKey);
            for (const option of field.options ?? []) {
                if (option.labelKey && !hasTranslationKey(option.labelKey)) missing.push(option.labelKey);
                if (option.labelSuffixKey && !hasTranslationKey(option.labelSuffixKey))
                    missing.push(option.labelSuffixKey);
                if (option.descKey && !hasTranslationKey(option.descKey)) missing.push(option.descKey);
            }
        }
        expect(missing).toEqual([]);
    });

    it("declares a unique description key for every non-drag field", () => {
        const pathsByKey = new Map<string, string>();
        for (const { field } of allFieldEntries()) {
            if (isDragRow(field.path)) continue;
            const key = getFieldDescKey(field.path);
            expect(key, `${field.path}: missing description key`).toBeTruthy();
            expect(hasTranslationKey(key!), `${field.path}: ${key}`).toBe(true);
            const other = pathsByKey.get(key!);
            expect(other, `${field.path} and ${other} share ${key}`).toBeUndefined();
            pathsByKey.set(key!, field.path);
        }
    });

    it("declares the metadata each control kind needs", () => {
        for (const { field } of allFieldEntries()) {
            if (field.kind === "select" || field.kind === "segmented") {
                expect(field.options?.length || field.optionSource, field.path).toBeTruthy();
            }
            if (field.kind === "stepper" || field.kind === "slider") {
                expect(typeof field.min, field.path).toBe("number");
                if (field.unitMode !== "storage") {
                    expect(typeof field.max, field.path).toBe("number");
                }
            }
        }
    });

    it("exposes both unit gaps plus a dedicated custom px stepper", () => {
        const byPath = new Map(allFieldEntries().map((entry) => [entry.field.path, entry.field]));
        for (const path of ["textShorten.dateGap", "textShorten.viewsGap"]) {
            const field = byPath.get(path)!;
            expect(field, path).toBeDefined();
            expect(field.kind, path).toBe("segmented");
            expect(
                field.options?.map((option) => option.value),
                path,
            ).toEqual([...UNIT_GAP_VALUES]);

            const pxPath = `${path}Px`;
            const pxField = byPath.get(pxPath)!;
            expect(pxField, pxPath).toBeDefined();
            expect(pxField.kind, pxPath).toBe("stepper");
            expect(pxField.unit, pxPath).toBe("px");
            expect(pxField.min, pxPath).toBe(1);
            expect(pxField.max, pxPath).toBe(32);
            expect(pxField.visibleWhen, pxPath).toEqual({ path, equals: "custom" });
        }
    });

    it("exposes the five-state preview-delay preset plus a conditional custom stepper", () => {
        const byPath = new Map(allFieldEntries().map((entry) => [entry.field.path, entry.field]));
        const preset = byPath.get("previewDelay.preset")!;
        expect(preset).toBeDefined();
        expect(preset.kind).toBe("select");
        expect(preset.options?.map((option) => option.value)).toEqual(["off", "short", "normal", "long", "custom"]);

        const custom = byPath.get("previewDelay.customMs")!;
        expect(custom).toBeDefined();
        expect(custom.kind).toBe("stepper");
        expect(custom.unit).toBe("ms");
        expect(custom.min).toBe(PREVIEW_DELAY_CUSTOM_MIN);
        expect(custom.max).toBe(PREVIEW_DELAY_CUSTOM_MAX);
        expect(custom.step).toBe(PREVIEW_DELAY_CUSTOM_STEP);
        expect(custom.visibleWhen).toEqual({ path: "previewDelay.preset", equals: "custom" });
    });

    it("preview-delay pills carry numeric value suffixes and a live custom value", () => {
        const preset = allFieldEntries()
            .map((entry) => entry.field)
            .find((field) => field.path === "previewDelay.preset")!;
        const byValue = new Map((preset.options ?? []).map((option) => [option.value, option]));

        for (const [value, ms] of Object.entries(PREVIEW_DELAY_PRESET_MS)) {
            expect(byValue.get(value)?.labelSuffixMs, value).toBe(ms);
            expect(byValue.get(value)?.labelSuffixPath, value).toBeUndefined();
        }

        expect(byValue.get("custom")?.labelSuffixMs).toBeUndefined();
        expect(byValue.get("custom")?.labelSuffixPath).toBe("previewDelay.customMs");
    });

    it("pairs every date unit with an optional plural path", () => {
        const byPath = new Map(allFieldEntries().map((entry) => [entry.field.path, entry.field]));
        for (const unit of ["years", "months", "weeks", "days", "hours", "minutes"]) {
            const field = byPath.get(`textShorten.dateFormats.${unit}`)!;
            expect(field, unit).toBeDefined();
            expect(field.kind, unit).toBe("text");
            expect(field.pluralPath, unit).toBe(`textShorten.dateFormats.${unit}Plural`);
        }
    });

    it("uses true/false option values for boolean segmented fields", () => {
        for (const { field } of allFieldEntries()) {
            if (field.kind !== "segmented" || !field.bool) continue;
            expect(field.options?.map((option) => option.value).sort(), field.path).toEqual(["false", "true"]);
        }
    });

    it("keeps option subtitles and suffixes homogeneous per field", () => {
        for (const { field } of allFieldEntries()) {
            if (field.kind !== "select" && field.kind !== "segmented") continue;
            const options = field.options ?? [];
            const withDesc = options.filter((option) => option.descKey).length;
            const withSuffix = options.filter(
                (option) =>
                    option.labelSuffix !== undefined ||
                    option.labelSuffixMs !== undefined ||
                    option.labelSuffixKey !== undefined ||
                    option.labelSuffixPath !== undefined,
            ).length;
            expect(
                withDesc === 0 || withDesc === options.length,
                `${field.path}: mixed descKey coverage weakens palette search`,
            ).toBe(true);
            expect(
                withSuffix === 0 || withSuffix === options.length,
                `${field.path}: mixed labelSuffix coverage causes ragged rows`,
            ).toBe(true);
        }
    });

    it("keeps literal option suffixes locale-neutral", () => {
        for (const { field } of allFieldEntries()) {
            for (const option of field.options ?? []) {
                if (!option.labelSuffix) continue;
                expect(option.labelSuffix, `${field.path}:${option.value}`).not.toMatch(/\d[.,]\d/);
            }
        }
    });

    it("renders option addenda on the pill suffix line", () => {
        const byPath = new Map(allFieldEntries().map((entry) => [entry.field.path, entry.field]));
        const addenda = (path: string) =>
            byPath
                .get(path)!
                .options!.map((option) => option.labelSuffix ?? option.labelSuffixKey ?? option.labelSuffixMs);

        expect(addenda("styling.masthead.toprowOpacityIdle")).toEqual(["(100%)", "(75%)", "(50%)", "(25%)", "(0%)"]);
        expect(addenda("styling.masthead.toprowAnimSpeed")).toEqual([
            "(0ms)",
            "(100ms)",
            "(150ms)",
            "(200ms)",
            "(400ms)",
        ]);
        expect(addenda("styling.metaLayout")).toEqual(["optsuffix.metaLayoutMixed", "optsuffix.metaLayoutSplit"]);
        expect(addenda("textShorten.views.decimals")).toEqual([
            "optsuffix.decimalsOff",
            "optsuffix.decimals0",
            "optsuffix.decimals1",
            "optsuffix.decimals2",
        ]);
        expect(addenda("guide.width")).toEqual(["(240px)", "(200px)", "(280px)"]);
        expect(addenda("gui.autosaveDelayMs")).toEqual([1000, 2000, 5000]);
    });
});

describe("system conditional fields", () => {
    const byPath = new Map(allFieldEntries().map((entry) => [entry.field.path, entry.field]));

    it("hides the blur-strength row unless the anonymize layer is on", () => {
        const field = byPath.get("system.anonymizeBlur")!;
        expect(field.visibleWhen).toEqual({ path: "system.anonymize", truthy: true });
        expect(field.disabledBy).toBeUndefined();
    });

    it("hides the debug-report row unless the log level is debug", () => {
        const field = byPath.get("debug.report")!;
        expect(field.visibleWhen).toEqual({ path: "debug.logLevel", equals: "debug" });
    });
});

describe("import validation", () => {
    const fields = allFieldEntries().map((entry) => entry.field);
    const byPath = new Map(fields.map((field) => [field.path, field]));

    it("rejects select values outside the options", () => {
        const field = byPath.get("styling.titleAlign")!;
        expect(validateFieldValue(field, "gigantic")).toEqual({ code: "notOption", params: { value: "gigantic" } });
        expect(validateFieldValue(field, "center")).toBeNull();
    });

    it("rejects numbers for text-valued selects and numbers for numeric selects as strings", () => {
        // * Text-valued selects store strings only; a JSON number is the wrong type.
        const titleAlign = byPath.get("styling.titleAlign")!;
        expect(validateFieldValue(titleAlign, 1)).toEqual({ code: "text" });

        // * Numeric selects store numbers; a JSON string is rejected instead of coerced.
        const progress = byPath.get("dimWatched.progressSteps")!;
        expect(progress.num).toBe(true);
        expect(validateFieldValue(progress, 2)).toBeNull();
        expect(validateFieldValue(progress, "2")).toEqual({ code: "number" });
        expect(validateFieldValue(progress, 2.5)).toEqual({ code: "notOption", params: { value: "2.5" } });
    });

    it("reports UI-only custom widgets as unknown keys instead of valid", () => {
        // * `debug.report` is a custom UI control, not a settings leaf. The merge drops it, so
        //   the import must not claim it was accepted.
        const custom = byPath.get("debug.report")!;
        expect(custom.kind).toBe("custom");
        expect(validateFieldValue(custom, "anything")).toEqual({ code: "unknownKey" });
    });

    it("rejects numbers outside the range", () => {
        const field = byPath.get("system.anonymizeBlur")!;
        expect(validateFieldValue(field, 100)).toMatchObject({ code: "max" });
        expect(validateFieldValue(field, 10)).toBeNull();
    });

    it("renders dimension settings as unit steppers", () => {
        const expected: [string, string][] = [
            ["styling.titleSize", "rem"],
            ["styling.metaSize", "rem"],
            ["styling.metaSpacing", "rem"],
            ["styling.avatar.margin", "rem"],
            ["styling.masthead.logoSpacing", "rem"],
            ["styling.masthead.buttonSpacing", "rem"],
            ["styling.masthead.rightSpacing", "rem"],
            ["textShorten.icons.sizeEm", "em"],
            ["watchSecondary.width", "px"],
        ];
        for (const [path, unit] of expected) {
            const field = byPath.get(path);
            expect(field, path).toBeDefined();
            expect(field!.kind, path).toBe("stepper");
            expect(field!.unit, path).toBe(unit);
            expect(typeof field!.min, path).toBe("number");
            if (field!.unitMode !== "storage") {
                expect(typeof field!.max, path).toBe("number");
            }
        }
    });

    it("rejects string/out-of-range values for unit steppers and invalid hex", () => {
        const margin = byPath.get("styling.avatar.margin")!;
        expect(validateFieldValue(margin, "1.3rem")).toEqual({ code: "number" });
        expect(validateFieldValue(margin, 1.3)).toBeNull();
        expect(validateFieldValue(margin, 99)).toMatchObject({ code: "max" });
        const hex = byPath.get("feedChips.activeColorHex")!;
        expect(validateFieldValue(hex, "red")).toEqual({ code: "hex" });
        expect(validateFieldValue(hex, "#ff0033")).toBeNull();
    });

    it("validates the secondary-column width as an unbounded unit stepper", () => {
        const field = byPath.get("watchSecondary.width")!;
        expect(field.kind).toBe("stepper");
        expect(field.unit).toBe("px");
        expect(field.min).toBe(0);
        expect(field.max).toBeUndefined();
        expect(field.step).toBe(1);
        expect(field.unitMode).toBe("storage");
        expect(field.units).toEqual(["px", "rem", "vw"]);
        expect(field.unitPath).toBe("watchSecondary.widthUnit");
        expect(field.unitAlternatives).toBeUndefined();
        expect(validateFieldValue(field, 0)).toBeNull();
        expect(validateFieldValue(field, 402)).toBeNull();
        expect(validateFieldValue(field, 5000)).toBeNull();
        expect(validateFieldValue(field, -1)).toMatchObject({ code: "min" });
        expect(validateFieldValue(field, "402")).toEqual({ code: "number" });
    });

    it("gates the secondary-column width on the arrangement mode", () => {
        const mode = byPath.get("watchSecondary.layoutMode")!;
        expect(mode.kind).toBe("select");
        expect(mode.options?.map((option) => option.value)).toEqual(["dynamic", "vertical", "horizontal", "tabs"]);
        // * Every option carries a description — mixed coverage weakens palette search.
        expect(mode.options?.every((option) => option.descKey)).toBe(true);
        expect(validateFieldValue(mode, "vertical")).toBeNull();
        expect(validateFieldValue(mode, "tabs")).toBeNull();
        expect(validateFieldValue(mode, "diagonal")).toEqual({ code: "notOption", params: { value: "diagonal" } });

        const width = byPath.get("watchSecondary.width")!;
        expect(width.visibleWhen).toEqual({
            path: "watchSecondary.layoutMode",
            equals: "horizontal",
        });
    });

    it("gates the action-bar gap on left alignment", () => {
        const align = byPath.get("watchPage.actionsAlign")!;
        expect(align.kind).toBe("select");
        expect(align.options?.map((option) => option.value)).toEqual(["left", "right"]);

        const gap = byPath.get("watchPage.actionsGap")!;
        expect(gap.kind).toBe("stepper");
        expect([gap.min, gap.max, gap.step]).toEqual([0, 48, 1]);
        expect(gap.unit).toBe("px");
        expect(gap.visibleWhen).toEqual({ path: "watchPage.actionsAlign", equals: "left" });
        expect(validateFieldValue(gap, 0)).toBeNull();
        expect(validateFieldValue(gap, 48)).toBeNull();
        expect(validateFieldValue(gap, 49)).toMatchObject({ code: "max" });
        expect(validateFieldValue(gap, -1)).toMatchObject({ code: "min" });
    });

    it("shows the extras placement only in the tab view", () => {
        const extras = byPath.get("watchSecondary.extrasMode")!;
        expect(extras.kind).toBe("select");
        expect(extras.options?.map((option) => option.value)).toEqual(["above", "tab"]);
        expect(extras.options?.every((option) => option.descKey)).toBe(true);
        expect(extras.visibleWhen).toEqual({ path: "watchSecondary.layoutMode", equals: "tabs" });
        expect(validateFieldValue(extras, "above")).toBeNull();
        expect(validateFieldValue(extras, "tab")).toBeNull();
        expect(validateFieldValue(extras, "below")).toEqual({ code: "notOption", params: { value: "below" } });
    });

    it("gates the recommendation item limit on the arrangement mode", () => {
        const count = byPath.get("watchSecondary.itemCount")!;
        expect(count.kind).toBe("stepper");
        expect([count.min, count.max, count.step]).toEqual([1, 10, 1]);
        expect(count.unit).toBeUndefined();
        expect(count.visibleWhen).toEqual({
            path: "watchSecondary.layoutMode",
            oneOf: ["vertical", "tabs"],
        });
        expect(validateFieldValue(count, 9)).toBeNull();
        expect(validateFieldValue(count, 0)).toEqual({ code: "min", params: { min: 1 } });
        expect(validateFieldValue(count, 11)).toEqual({ code: "max", params: { max: 10 } });

        const mode = byPath.get("watchSecondary.itemCountMode")!;
        expect(mode.kind).toBe("select");
        expect(mode.options?.map((option) => option.value)).toEqual(["static", "dynamic"]);
        expect(mode.visibleWhen).toEqual({
            path: "watchSecondary.layoutMode",
            oneOf: ["vertical", "tabs"],
        });

        const ref = byPath.get("watchSecondary.itemBaseWidth")!;
        expect(ref.kind).toBe("stepper");
        expect(ref.visibleWhen).toEqual({
            allOf: [
                { path: "watchSecondary.layoutMode", oneOf: ["vertical", "tabs"] },
                { path: "watchSecondary.itemCountMode", equals: "dynamic" },
            ],
        });
    });

    it("treats allOf as an AND rule", () => {
        const settings = structuredClone(DEFAULT_SETTINGS);
        const rule = {
            allOf: [
                { path: "watchSecondary.layoutMode", oneOf: ["vertical", "tabs"] },
                { path: "watchSecondary.itemCountMode", equals: "dynamic" },
            ],
        };
        expect(ruleMatches(rule, settings)).toBe(false);
        settings.watchSecondary.layoutMode = "vertical";
        expect(ruleMatches(rule, settings)).toBe(false);
        settings.watchSecondary.itemCountMode = "dynamic";
        expect(ruleMatches(rule, settings)).toBe(true);
        settings.watchSecondary.layoutMode = "horizontal";
        expect(ruleMatches(rule, settings)).toBe(false);
    });

    it("validates guide visibility rows as boolean segments", () => {
        const field = byPath.get("guide.entries.hidden.home")!;
        expect(field.kind).toBe("segmented");
        expect(field.bool).toBe(true);
        expect(field.options?.map((option) => option.value).sort()).toEqual(["false", "true"]);
        expect(validateFieldValue(field, "yes")).toEqual({ code: "boolean" });
        expect(validateFieldValue(field, false)).toBeNull();
        expect(validateFieldValue(field, true)).toBeNull();
    });

    it("accepts booleans for boolean segmented fields", () => {
        const field = byPath.get("styling.avatar.hide")!;
        expect(field.kind).toBe("segmented");
        expect(field.bool).toBe(true);
        expect(validateFieldValue(field, true)).toBeNull();
        expect(validateFieldValue(field, false)).toBeNull();
        expect(validateFieldValue(field, "yes")).toEqual({ code: "boolean" });
    });

    it("accepts only the canonical autosave speed steps", () => {
        const field = byPath.get("gui.autosaveDelayMs")!;
        expect(field.kind).toBe("segmented");
        expect(field.num).toBe(true);
        expect(validateFieldValue(field, 1000)).toBeNull();
        expect(validateFieldValue(field, 3000)).toEqual({ code: "notOption", params: { value: "3000" } });
    });

    it("validates locale option-source fields against auto/de/en", () => {
        const field = fields.find((candidate) => candidate.optionSource === "locale")!;
        expect(field, "locale option source").toBeDefined();
        expect(field.path).toBe("gui.locale");

        expect(validateFieldValue(field, "auto")).toBeNull();
        expect(validateFieldValue(field, "de")).toBeNull();
        expect(validateFieldValue(field, "en")).toBeNull();
        expect(validateFieldValue(field, "fr")).toEqual({ code: "notLanguage", params: { value: "fr" } });
        expect(validateFieldValue(field, 1)).toEqual({ code: "text" });
    });

    it("validates logLevel option-source fields against the known levels", () => {
        const field = fields.find((candidate) => candidate.optionSource === "logLevel")!;
        expect(field, "logLevel option source").toBeDefined();
        expect(field.path).toBe("debug.logLevel");

        expect(validateFieldValue(field, "debug")).toBeNull();
        expect(validateFieldValue(field, "silent")).toBeNull();
        expect(validateFieldValue(field, "verbose")).toEqual({ code: "notLogLevel", params: { value: "verbose" } });
        expect(validateFieldValue(field, 1)).toEqual({ code: "text" });
    });
});

describe("section body disabling (disabledBy = disabled when matched)", () => {
    it("keeps the four ads sections toggle-free and body-interactive", () => {
        const settings = structuredClone(DEFAULT_SETTINGS);
        for (const sectionId of ["promo-hide", "shelves", "survey", "membership"]) {
            const section = getSection("ads-promotions", sectionId)!;
            expect(section.toggleKey, sectionId).toBeUndefined();
            expect(section.disabledBy, sectionId).toBeUndefined();
            expect(isSectionBodyDisabled(section, settings), sectionId).toBe(false);
        }
    });

    it("offers the three-state mode as the first field of every ads section", () => {
        const sections = [
            ["promo-hide", "promo"],
            ["shelves", "shelves"],
            ["survey", "survey"],
            ["membership", "membership"],
        ] as const;
        for (const [sectionId, group] of sections) {
            const section = getSection("ads-promotions", sectionId)!;
            const mode = section.fields[0]!;
            expect(mode.path, sectionId).toBe(`ads.${group}.mode`);
            expect(mode.kind, sectionId).toBe("segmented");
            expect(mode.bool, sectionId).toBeUndefined();
            expect(
                mode.options?.map((option) => option.value),
                sectionId,
            ).toEqual(["show", "hide", "granular"]);
        }
    });

    it("hides every ads item row unless its group is granular", () => {
        for (const group of ["promo", "membership", "shelves", "survey"] as const) {
            for (const { field } of allFieldEntries()) {
                if (!field.path.startsWith(`ads.${group}.`) || field.path === `ads.${group}.mode`) continue;
                expect(field.visibleWhen, field.path).toEqual({ path: `ads.${group}.mode`, equals: "granular" });
            }
        }
    });

    it("gates a switch-less guide section on the matched master rule", () => {
        const section = getSection("guide-sidebar", "guide-ausgeklappt")!;
        const settings = structuredClone(DEFAULT_SETTINGS);
        settings.guide.enabled = true;
        expect(isSectionBodyDisabled(section, settings)).toBe(false);
        settings.guide.enabled = false;
        expect(isSectionBodyDisabled(section, settings)).toBe(true);
    });

    it("keeps inverted group switches independent of the master gate", () => {
        const section = getSection("guide-sidebar", "guide-group-main")!;
        const settings = structuredClone(DEFAULT_SETTINGS);
        // * Stored false (default) = group visible → ON, master enabled → body interactive.
        expect(isSectionBodyDisabled(section, settings)).toBe(false);
        settings.guide.entries.groups.hidden = { main: true };
        expect(isSectionBodyDisabled(section, settings)).toBe(true);
    });
});

describe("chip settings scope sections", () => {
    it("shows the four per-surface cards only in separate mode", () => {
        expect(visibleSections("feed-chips", DEFAULT_SETTINGS).map((section) => section.id)).toEqual([
            "chips-mode",
            "chips-home-scroll",
            "chips-home",
            "chips-watch",
            "chips-channel",
            "chips-history",
        ]);

        const uniform = structuredClone(DEFAULT_SETTINGS);
        uniform.chipSettings.mode = "uniform";
        expect(visibleSections("feed-chips", uniform).map((section) => section.id)).toEqual([
            "chips-mode",
            "chips-home-scroll",
            "chips-uniform",
        ]);
    });

    it("gates the home scroll card on the effective home slice", () => {
        const section = getSection("feed-chips", "chips-home-scroll")!;
        expect(isSectionVisible(section, DEFAULT_SETTINGS)).toBe(true);

        const separateOff = structuredClone(DEFAULT_SETTINGS);
        separateOff.feedChips.enabled = false;
        expect(isSectionVisible(section, separateOff)).toBe(false);

        const uniform = structuredClone(DEFAULT_SETTINGS);
        uniform.chipSettings.mode = "uniform";
        expect(isSectionVisible(section, uniform)).toBe(true);
        uniform.chipSettings.uniform.enabled = false;
        expect(isSectionVisible(section, uniform)).toBe(false);
    });

    it("exposes the two home scroll values in order", () => {
        const field = allFieldEntries().find((entry) => entry.field.path === "chipSettings.homeScroll")?.field;
        expect(field?.kind).toBe("segmented");
        expect(field?.options?.map((option) => option.value)).toEqual(["sticky", "scroll"]);
        expect(field?.options?.every((option) => Boolean(option.descKey))).toBe(true);
    });

    it("gates the uniform card on its own enable switch", () => {
        const section = getSection("feed-chips", "chips-uniform")!;
        const settings = structuredClone(DEFAULT_SETTINGS);
        settings.chipSettings.mode = "uniform";
        settings.chipSettings.uniform.enabled = false;
        expect(isSectionBodyDisabled(section, settings)).toBe(true);
        settings.chipSettings.uniform.enabled = true;
        expect(isSectionBodyDisabled(section, settings)).toBe(false);
    });

    it("keeps the mode field on the two scope values", () => {
        const field = allFieldEntries().find((entry) => entry.field.path === "chipSettings.mode")?.field;
        expect(field?.options?.map((option) => option.value)).toEqual(["separate", "uniform"]);
        expect(isSectionVisible(getSection("feed-chips", "chips-mode")!, DEFAULT_SETTINGS)).toBe(true);
        expect(isSectionVisible(getSection("feed-chips", "chips-home")!, DEFAULT_SETTINGS)).toBe(true);
        expect(isSectionVisible(getSection("feed-chips", "chips-history")!, DEFAULT_SETTINGS)).toBe(true);
        const uniform = structuredClone(DEFAULT_SETTINGS);
        uniform.chipSettings.mode = "uniform";
        expect(isSectionVisible(getSection("feed-chips", "chips-home")!, uniform)).toBe(false);
        expect(isSectionVisible(getSection("feed-chips", "chips-history")!, uniform)).toBe(false);
    });

    it("exposes exactly the four chip-size presets in order", () => {
        const byPath = new Map(allFieldEntries().map((entry) => [entry.field.path, entry.field]));
        for (const slice of ["feedChips", "historyChips", "watchChips", "channelChips", "chipSettings.uniform"]) {
            const path = `${slice}.chipSize`;
            const field = byPath.get(path)!;
            expect(field, path).toBeDefined();
            expect(
                field.options?.map((option) => option.value),
                path,
            ).toEqual(["small", "standard", "large", "custom"]);
        }
    });

    it("hides the custom chip size stepper unless the size is custom", () => {
        const byPath = new Map(allFieldEntries().map((entry) => [entry.field.path, entry.field]));
        for (const slice of ["feedChips", "historyChips", "watchChips", "channelChips", "chipSettings.uniform"]) {
            const path = `${slice}.chipSizeCustom`;
            const field = byPath.get(path)!;
            expect(field, path).toBeDefined();
            expect(field.kind, path).toBe("stepper");
            expect(field.unit, path).toBe("px");
            expect(field.min, path).toBe(CHIP_SIZE_CUSTOM_MIN);
            expect(field.max, path).toBe(CHIP_SIZE_CUSTOM_MAX);
            expect(field.step, path).toBe(CHIP_SIZE_CUSTOM_STEP);
            expect(field.visibleWhen, path).toEqual({ path: `${slice}.chipSize`, equals: "custom" });
        }
    });
});

describe("startpage column fields", () => {
    const byPath = new Map(allFieldEntries().map((entry) => [entry.field.path, entry.field]));

    it("hides the custom-columns stepper unless the preset is custom", () => {
        const field = byPath.get("startpage.customColumns")!;
        expect(field.visibleWhen).toEqual({ path: "startpage.columnsPreset", equals: "custom" });
        expect(field.disabledBy).toBeUndefined();
    });

    it("exposes the reference width as a px stepper only in dynamic mode", () => {
        const field = byPath.get("startpage.baseWidth")!;
        expect(field.kind).toBe("stepper");
        expect(field.unit).toBe("px");
        expect(field.visibleWhen).toEqual({ path: "startpage.columnMode", equals: "dynamic" });
    });

    it("gates the column mode on a non-default preset with a reason hint", () => {
        const field = byPath.get("startpage.columnMode")!;
        const rule = field.dependsOn!;
        expect(field.kind).toBe("select");
        expect(rule.path).toBe("startpage.columnsPreset");
        expect(rule.notEquals).toBe("default");
        expect(rule.reasonKey).toBeTruthy();
        expect(hasTranslationKey(rule.reasonKey!)).toBe(true);
        expect(field.options?.map((option) => option.value)).toEqual(["static", "dynamic"]);
    });
});

describe("dim-watched brightness enum (design-contracts.md)", () => {
    const byPath = new Map(allFieldEntries().map((entry) => [entry.field.path, entry.field]));

    it("merges the off state into the brightness enum", () => {
        const field = byPath.get("dimWatched.brightness")!;
        expect(field).toBeDefined();
        expect(field.options?.map((option) => option.value)).toEqual(["off", "subtle", "light", "medium", "strong"]);
        expect(allFieldEntries().some((entry) => entry.field.path === "dimWatched.enabled")).toBe(false);
    });

    it("offers the step counts 1–10 ascending, stored as numbers", () => {
        const field = byPath.get("dimWatched.progressSteps")!;
        expect(field.num).toBe(true);
        expect(field.options?.map((option) => option.value)).toEqual([
            "1",
            "2",
            "3",
            "4",
            "5",
            "6",
            "7",
            "8",
            "9",
            "10",
        ]);
        expect(field.options?.map((option) => option.labelKey)).toEqual([
            "opt.dimSteps1",
            "opt.dimSteps2",
            "opt.dimSteps3",
            "opt.dimSteps4",
            "opt.dimSteps5",
            "opt.dimSteps6",
            "opt.dimSteps7",
            "opt.dimSteps8",
            "opt.dimSteps9",
            "opt.dimSteps10",
        ]);
    });

    it("evaluates anyOf as an OR-composition", () => {
        const rule = {
            anyOf: [
                { path: "dimWatched.brightness", equals: "off" },
                { path: "dimWatched.progressSteps", equals: 1 },
            ],
        };
        const settings = structuredClone(DEFAULT_SETTINGS);

        settings.dimWatched.brightness = "off";
        settings.dimWatched.progressSteps = 3;
        expect(ruleMatches(rule, settings)).toBe(true);

        settings.dimWatched.brightness = "medium";
        settings.dimWatched.progressSteps = 1;
        expect(ruleMatches(rule, settings)).toBe(true);

        settings.dimWatched.progressSteps = 3;
        expect(ruleMatches(rule, settings)).toBe(false);
    });

    it("disables stepIntensity when dimming is off or only 1 step is active", () => {
        const field = byPath.get("dimWatched.stepIntensity")!;
        const settings = structuredClone(DEFAULT_SETTINGS);
        settings.dimWatched.progressSteps = 3;
        settings.dimWatched.brightness = "medium";
        expect(ruleMatches(field.disabledBy, settings)).toBe(false);

        settings.dimWatched.brightness = "off";
        expect(ruleMatches(field.disabledBy, settings)).toBe(true);

        settings.dimWatched.brightness = "medium";
        settings.dimWatched.progressSteps = 1;
        expect(ruleMatches(field.disabledBy, settings)).toBe(true);
    });

    it("gives every stepIntensity option a distinct curve icon", () => {
        const field = byPath.get("dimWatched.stepIntensity")!;
        const icons = field.options?.map((option) => option.icon) ?? [];
        expect(icons).toHaveLength(3);
        for (const icon of icons) expect(icon).toBeTruthy();
        expect(new Set(icons).size).toBe(3);
    });

    it("disables progressSteps while dimming is off", () => {
        const field = byPath.get("dimWatched.progressSteps")!;
        const settings = structuredClone(DEFAULT_SETTINGS);
        expect(ruleMatches(field.disabledBy, settings)).toBe(false);
        settings.dimWatched.brightness = "off";
        expect(ruleMatches(field.disabledBy, settings)).toBe(true);
    });
});

describe("views shortening off folded into decimals", () => {
    const byPath = new Map(allFieldEntries().map((entry) => [entry.field.path, entry.field]));

    it("removes the standalone shortenViews row", () => {
        expect(allFieldEntries().some((entry) => entry.field.path === "textShorten.shortenViews")).toBe(false);
    });

    it("offers off first, then 0/1/2 decimals", () => {
        const field = byPath.get("textShorten.views.decimals")!;
        expect(field).toBeDefined();
        expect(field.options?.map((option) => option.value)).toEqual([String(VIEWS_DECIMALS_OFF), "0", "1", "2"]);
        expect(field.options?.[0]?.labelKey).toBe("opt.decimalsOff");
        expect(field.options?.[0]?.descKey).toBe("optdesc.decimalsOff");
    });

    it("disables the dependent views fields while shortening is off", () => {
        const dependent = [
            "textShorten.viewsWordMode",
            "textShorten.viewsGap",
            "textShorten.viewsGapPx",
            "textShorten.icons.viewsIcon",
            "textShorten.views.roundMode",
            "textShorten.views.suffixes.k",
            "textShorten.views.suffixes.M",
            "textShorten.views.suffixes.B",
            "textShorten.views.suffixes.T",
        ];
        const settings = structuredClone(DEFAULT_SETTINGS);
        for (const path of dependent) {
            const field = byPath.get(path)!;
            expect(field.disabledBy, path).toEqual({
                path: "textShorten.views.decimals",
                equals: VIEWS_DECIMALS_OFF,
            });
            expect(ruleMatches(field.disabledBy, settings), path).toBe(false);
            settings.textShorten.views.decimals = VIEWS_DECIMALS_OFF;
            expect(ruleMatches(field.disabledBy, settings), path).toBe(true);
            settings.textShorten.views.decimals = 1;
        }
    });
});

describe("3-dot menu axes", () => {
    const byPath = new Map(allFieldEntries().map((entry) => [entry.field.path, entry.field]));

    it("offers the native default size first and rejects unknown sizes", () => {
        const field = byPath.get("styling.menuButton.size")!;
        expect(field.options?.map((option) => option.value)).toEqual([
            "default",
            "xsmall",
            "small",
            "medium",
            "large",
            "xlarge",
        ]);
        expect(validateFieldValue(field, "default")).toBeNull();
        expect(validateFieldValue(field, "giant")).toEqual({ code: "notOption", params: { value: "giant" } });
    });

    it("exposes visible / hidden / on-hover visibility", () => {
        const field = byPath.get("styling.menuButton.visibility")!;
        expect(field.options?.map((option) => option.value)).toEqual(["visible", "hidden", "hover"]);
        expect(field.options?.map((option) => option.labelKey)).toEqual([
            "opt.visible",
            "opt.hidden",
            "opt.menuVisibilityHover",
        ]);
    });

    it("exposes vertical/horizontal and top/bottom selectors", () => {
        expect(byPath.get("styling.menuButton.arrangement")?.options?.map((option) => option.value)).toEqual([
            "vertical",
            "horizontal",
        ]);
        expect(byPath.get("styling.menuButton.position")?.options?.map((option) => option.value)).toEqual([
            "top",
            "bottom",
        ]);
    });

    it("keeps space reservation editable while the button is always visible", () => {
        const field = byPath.get("styling.menuButton.reserveSpace")!;
        expect(field.disabledBy).toBeUndefined();
        expect(field.visibleWhen).toBeUndefined();
        expect(field.kind).toBe("segmented");
        expect(field.bool).toBe(true);
    });
});
