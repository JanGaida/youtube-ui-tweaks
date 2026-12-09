<script lang="ts">
    /**
     * System tab: 3 flat sections — tweaks, panel config, logging verbosity.
     * Live statistics moved to the About surface (design-contracts.md).
     */
    import Section from "../components/Section.svelte";
    import Field from "../components/Field.svelte";
    import Segmented from "../components/Segmented.svelte";
    import Slider from "../components/Slider.svelte";
    import Icon from "../components/Icon.svelte";
    import { MATERIAL_ICONS, MATERIAL_ICON_VIEWBOX } from "../icons";
    import log, { setLogLevel, LOG_LEVEL_LABELS, getRecentLogs, getLogLevel, SCOPES } from "../../core/log";
    import { detectLocale } from "../../core/locale";
    import { getPageCtx } from "../../core/page";
    import { setTweaksEnabled } from "../../core/system-toggle";
    import { setAnonymize, applyAnonymize } from "../../core/anonymize";
    import { applySystemLayers } from "../../core/system-layers";
    import { DEFAULT_SETTINGS } from "../../core/settings";
    import { t, getLocaleOptions, getGuiLocale } from "../i18n.svelte";
    import { store } from "../../stores/settings.svelte";
    import { getAtPath, getFieldDescKey } from "../model/catalog-utils";
    import { formatDelaySuffix } from "../model/delay-suffix";
    import { toast } from "../stores/toast.svelte";
    import { AUTOSAVE_SPEEDS } from "../model/autosave-speed";
    import { STATE_OPTIONS } from "../model/boolean-options";

    /* * Field descriptions are mandatory and live in the catalog/i18n; this helper
         keeps the bespoke tab on the same source as the catalog renderer. */
    const fd = (path: string): string => {
        const key = getFieldDescKey(path);
        return key ? t(key as never) : "";
    };

    const logLevelOptions = $derived(LOG_LEVEL_LABELS.map((label) => ({ value: label, label })));
    const anonymizeEnabled = $derived(Boolean(store.getByPath("system.anonymize")));
    const localeOptions = $derived(getLocaleOptions().map((option) => ({ value: option.value, label: option.label })));
    const logLevel = $derived(String(store.getByPath("debug.logLevel")));
    const autosaveOptions = $derived(
        AUTOSAVE_SPEEDS.map((step) => ({
            value: String(step.ms),
            label: t(`opt.autosave${step.id === "fast" ? "Fast" : step.id === "normal" ? "Normal" : "Slow"}` as never),
            suffix: formatDelaySuffix(step.ms, getGuiLocale()),
        })),
    );

    const stateOptions = $derived(
        STATE_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey as never) })),
    );

    // ─────────────────────────────────────────────────────────────────────────
    // MARK: Card reset — the only reset surface (reference parity)
    // ─────────────────────────────────────────────────────────────────────────
    type ResetCard = "tweaks" | "panel" | "logging";

    const CARD_PATHS: Record<ResetCard, string[]> = {
        tweaks: ["system.tweaksEnabled", "system.anonymize", "system.anonymizeBlur"],
        panel: ["gui.locale", "gui.autosaveDelayMs", "debug.autoOpen", "gui.backdropOpacity"],
        logging: ["debug.logLevel"],
    };

    /** True while every path of the card still equals its shipped default. */
    function atDefaults(card: ResetCard): boolean {
        return CARD_PATHS[card].every((path) => {
            const current = store.getByPath(path);
            const def = getAtPath(DEFAULT_SETTINGS, path);
            if (Array.isArray(current) || Array.isArray(def)) {
                return JSON.stringify(current ?? null) === JSON.stringify(def ?? null);
            }
            if (current && typeof current === "object") {
                return JSON.stringify(current) === JSON.stringify(def ?? null);
            }
            return current === def;
        });
    }

    /**
     * Resets one card to its defaults and offers an undo toast.
     *
     * * Writes through `setByPath` (no immediate save): autosave stays authoritative, exactly
     *   like the reference project — the footer shows pending, then the applied timestamp.
     * * `applySystemLayers` re-applies the kill-switch/anonymize layers after the swap.
     */
    function resetCard(card: ResetCard): void {
        const paths = CARD_PATHS[card];
        const before = paths.map((path) => [path, structuredClone(store.getByPath(path))] as const);
        for (const path of paths) {
            store.setByPath(path, structuredClone(getAtPath(DEFAULT_SETTINGS, path)));
        }
        applySystemLayers(store.settings);
        toast.show(t("msg.cardReset", { card: t(`sec.${card}` as never) }), {
            actionLabel: t("btn.undo"),
            duration: 6000,
            action: () => {
                for (const [path, value] of before) store.setByPath(path, structuredClone(value));
                applySystemLayers(store.settings);
            },
        });
    }

    const tweaksAtDefaults = $derived(atDefaults("tweaks"));
    const panelAtDefaults = $derived(atDefaults("panel"));
    const loggingAtDefaults = $derived(atDefaults("logging"));

    function onLogLevelChange(value: string | number | boolean): void {
        setLogLevel(String(value));
    }

    // * Anonymize lives OUTSIDE the FeatureRegistry (separate style layer), so there is no
    //   `liveApplyKeys` routing for `system.anonymizeBlur`. This effect is the only live
    //   re-apply wiring for the blur stepper — if the catalog field is ever rendered through
    //   a generic FieldRenderer path, the re-apply must move into the store/observer routing
    //   (WART-5).
    $effect(() => {
        store.getByPath("system.anonymizeBlur");
        if (store.getByPath("system.anonymize")) {
            applyAnonymize(true);
        }
    });

    async function onCopyDebugReport(): Promise<void> {
        const records = getRecentLogs();
        if (records.length === 0) {
            toast.show(t("msg.copyDebugReportEmpty"), { duration: 3000 });
            return;
        }
        let page = "unknown";
        try {
            page = getPageCtx().page;
        } catch {
            // * PageContext not initialized yet — keep the report usable.
        }
        const report = {
            meta: {
                generatedAt: new Date().toISOString(),
                scriptVersion: typeof GM_info !== "undefined" ? GM_info?.script?.version : undefined,
                page,
                contentLocale: detectLocale(),
                guiLocale: store.getByPath("gui.locale"),
                logLevel: getLogLevel(),
                sessionId: records[0]?.ctx.sessionId,
                userAgent: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 200) : undefined,
            },
            records,
        };
        try {
            await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
            toast.show(t("msg.copyDebugReportOk"));
        } catch (e) {
            toast.show(t("msg.copyDebugReportFailed"), { duration: 3000 });
            log.error(SCOPES.GUI, "copy debug report failed", e);
        }
    }
</script>

<Section
    id="tweaks"
    title={t("sec.tweaks")}
    desc={t("sec.tweaks.desc")}
    onReset={() => resetCard("tweaks")}
    resetDisabled={tweaksAtDefaults}
>
    <Field label={t("field.tweaksEnabled")} desc={fd("system.tweaksEnabled")} variant="select"
        ><Segmented
            path="system.tweaksEnabled"
            options={stateOptions}
            bool
            ariaLabel={t("field.tweaksEnabled")}
            onChange={(v) => setTweaksEnabled(Boolean(v))}
        /></Field
    >
    <Field label={t("field.anonymize")} desc={fd("system.anonymize")} variant="select"
        ><Segmented
            path="system.anonymize"
            options={stateOptions}
            bool
            ariaLabel={t("field.anonymize")}
            onChange={(v) => setAnonymize(Boolean(v))}
        /></Field
    >
    {#if anonymizeEnabled}
        <Field label={t("field.anonymizeBlur")} desc={fd("system.anonymizeBlur")}
            ><Slider
                path="system.anonymizeBlur"
                min={2}
                max={50}
                step={1}
                unit="px"
                label={t("field.anonymizeBlur")}
            /></Field
        >
    {/if}
</Section>

<Section
    id="panel"
    title={t("sec.panel")}
    desc={t("sec.panel.desc")}
    onReset={() => resetCard("panel")}
    resetDisabled={panelAtDefaults}
>
    <Field label={t("field.language")} desc={fd("gui.locale")} variant="select"
        ><Segmented path="gui.locale" options={localeOptions} ariaLabel={t("field.language")} /></Field
    >
    <Field label={t("field.autosaveDelay")} desc={fd("gui.autosaveDelayMs")} variant="select">
        <Segmented path="gui.autosaveDelayMs" options={autosaveOptions} num ariaLabel={t("field.autosaveDelay")} />
    </Field>
    <Field label={t("field.autoOpen")} desc={fd("debug.autoOpen")} variant="select"
        ><Segmented path="debug.autoOpen" options={stateOptions} bool ariaLabel={t("field.autoOpen")} /></Field
    >
    <Field label={t("field.backdropOpacity")} desc={fd("gui.backdropOpacity")}
        ><Slider
            path="gui.backdropOpacity"
            min={0}
            max={100}
            step={5}
            unit="%"
            label={t("field.backdropOpacity")}
        /></Field
    >
</Section>

<Section
    id="logging"
    title={t("sec.logging")}
    desc={t("sec.logging.desc")}
    onReset={() => resetCard("logging")}
    resetDisabled={loggingAtDefaults}
>
    <Field label={t("field.verbosityLevel")} desc={fd("debug.logLevel")} variant="select">
        <Segmented
            path="debug.logLevel"
            options={logLevelOptions}
            ariaLabel={t("field.verbosityLevel")}
            onChange={onLogLevelChange}
        />
    </Field>
    {#if logLevel === "debug"}
        <Field label={t("field.debugReport")} desc={fd("debug.report")}>
            <button
                class="yt-tweaks-btn yt-tweaks-btn--sm"
                type="button"
                data-act="copy-debug-report"
                data-field="debug.report"
                onclick={onCopyDebugReport}
            >
                <Icon path={MATERIAL_ICONS.contentCopy} viewBox={MATERIAL_ICON_VIEWBOX} size={14} filled />
                {t("btn.copyDebugReport")}
            </button>
        </Field>
    {/if}
</Section>
