<script lang="ts">
    /**
     * FieldRenderer: maps a catalog FieldDef to the v12 control primitives.
     *
     * * `visibleWhen` hides the field; `disabledBy` disables it while the rule matches and
     *   `dependsOn` inactivates it while the rule does not match (native `disabled` on every
     *   control). Dependency reasons render as an amber hint line; the field description stays
     *   in the muted footnote.
     * * ALL select-like fields (`select` and `segmented`) render as the full-width
     *   segmented control — the dropdown no longer exists.
     * * Effects (tweaks/anonymize/logLevel) run immediately after the store write.
     */
    import Field from "./Field.svelte";
    import Segmented from "./Segmented.svelte";
    import Stepper from "./Stepper.svelte";
    import Slider from "./Slider.svelte";
    import TextInput from "./TextInput.svelte";
    import { store } from "../../stores/settings.svelte";
    import { t, getGuiLocale, getLocaleOptions } from "../i18n.svelte";
    import { LOG_LEVEL_LABELS } from "../../core/log";
    import { setTweaksEnabled } from "../../core/system-toggle";
    import { setAnonymize } from "../../core/anonymize";
    import { setLogLevel } from "../../core/log";
    import { getFieldDescKey, matchesRule } from "../model/catalog-utils";
    import { buildChipSwatch } from "../model/chip-swatch";
    import { formatDelaySuffix } from "../model/delay-suffix";
    import { LOG_DESC_KEYS } from "../model/option-sources";
    import type { Dependency, FieldDef, FieldOption, OptionSwatch } from "../model/field.types";

    let { field, disabled = false }: { field: FieldDef; disabled?: boolean } = $props();

    /** Reads a settings dot-path for dependency rules (single implementation in catalog-utils). */
    function valueAt(path: string): unknown {
        return store.getByPath(path);
    }

    function ruleMatches(rule?: Dependency): boolean {
        return matchesRule(rule, valueAt);
    }

    function optionLabel(option: FieldOption): string {
        return option.label ?? (option.labelKey ? t(option.labelKey as never, option.labelParams) : option.value);
    }

    /**
     * Resolves the pill's second line: a live millisecond value wins over a fixed one,
     * which wins over a localized key, which wins over a literal suffix (size/spacing/unit).
     */
    function optionSuffix(option: FieldOption): string | undefined {
        if (option.labelSuffixPath) {
            return formatDelaySuffix(Number(store.getByPath(option.labelSuffixPath)), getGuiLocale());
        }
        if (option.labelSuffixMs !== undefined) {
            return formatDelaySuffix(option.labelSuffixMs, getGuiLocale());
        }
        if (option.labelSuffixKey) {
            return t(option.labelSuffixKey as never);
        }
        return option.labelSuffix;
    }

    const sourceOptions = $derived.by(
        (): { value: string; label: string; suffix?: string; icon?: string; swatch?: OptionSwatch }[] => {
            if (field.optionSource === "locale") {
                return getLocaleOptions().map((option) => ({
                    value: option.value,
                    label: option.label,
                }));
            }
            if (field.optionSource === "logLevel") {
                return LOG_LEVEL_LABELS.map((label) => ({
                    value: label,
                    label,
                }));
            }
            const swatchRole = field.swatchRole;
            const customHex = swatchRole ? String(store.getByPath(`${field.path}Hex`) ?? "") : "";
            return (field.options ?? []).map((option) => ({
                value: option.value,
                label: optionLabel(option),
                suffix: optionSuffix(option),
                icon: option.icon,
                swatch: swatchRole ? buildChipSwatch(option.value, swatchRole, customHex) : undefined,
            }));
        },
    );

    const label = $derived(t(field.labelKey as never));
    const active = $derived(ruleMatches(field.dependsOn));
    const visible = $derived(ruleMatches(field.visibleWhen));
    const disabledBy = $derived(field.disabledBy ? ruleMatches(field.disabledBy) : false);
    const isDisabled = $derived(disabled || disabledBy || !active);
    const desc = $derived(t(getFieldDescKey(field.path) as never));
    const hint = $derived(!active && field.dependsOn?.reasonKey ? t(field.dependsOn.reasonKey as never) : "");
    const variant = $derived(
        field.kind === "select" || field.kind === "segmented" || field.kind === "stepper" ? "select" : "default",
    );

    function onControlChange(value: string | number | boolean): void {
        if (field.effect === "tweaks") setTweaksEnabled(Boolean(value));
        else if (field.effect === "anonymize") setAnonymize(Boolean(value));
        else if (field.effect === "logLevel") setLogLevel(String(value));
    }
</script>

{#if visible}
    <Field {label} {desc} disabled={isDisabled} {variant} {hint}>
        {#if field.kind === "select" || field.kind === "segmented"}
            <Segmented
                path={field.path}
                options={sourceOptions}
                num={field.num}
                bool={field.bool}
                disabled={isDisabled}
                ariaLabel={label}
                onChange={onControlChange}
            />
        {:else if field.kind === "text"}
            {#if field.pluralPath}
                <div class="yt-tweaks-pair">
                    <TextInput
                        path={field.path}
                        ariaLabel={t("field.singularAria", { label })}
                        placeholder={t("field.singular")}
                        disabled={isDisabled}
                    />
                    <TextInput
                        path={field.pluralPath}
                        ariaLabel={t("field.pluralAria", { label })}
                        placeholder={t("field.pluralOptional")}
                        disabled={isDisabled}
                    />
                </div>
            {:else}
                <TextInput path={field.path} ariaLabel={label} disabled={isDisabled} />
            {/if}
        {:else if field.kind === "stepper"}
            <Stepper
                path={field.path}
                min={field.min}
                max={field.max}
                step={field.step}
                unit={field.unit}
                unitMode={field.unitMode}
                units={field.units}
                unitAlternatives={field.unitAlternatives}
                unitPath={field.unitPath}
                disabled={isDisabled}
                {label}
            />
        {:else if field.kind === "slider"}
            <Slider
                path={field.path}
                min={field.min}
                max={field.max}
                step={field.step}
                unit={field.unit}
                disabled={isDisabled}
                {label}
            />
        {/if}
    </Field>
{/if}
