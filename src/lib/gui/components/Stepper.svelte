<script lang="ts">
    /**
     * Stepper: a numeric cell row (− [value] unit +) bound to a numeric store dot-path.
     *
     * Layout (design-contracts.md): the segmented-control material — 1 px border, 9 px radius,
     * `--yt-tweaks-sidebar` surface, 3 px gutter and 40 px cells — so a stepper row and a
     * segmented row share one 48 px control height. The outer control is capped at 280 px
     * and sits on its own field row (label → description → control).
     *
     * The value cell carries the segmented "checked" layer permanently (the value IS the
     * current selection); focus draws the 2 px neutral ring around the whole cell, not
     * around the 5ch input. `−`/`+` stay neutral with hover/pressed states and their own
     * keyboard ring.
     *
     * The unit is its own cell. Where the catalog declares `unitAlternatives` (the four rem
     * spacing fields), the cell is a toggle chip: clicking switches rem ↔ px. Storage stays
     * canonical in `rem`; `px` is display-only (1 rem = 10 px in YouTube's page context),
     * so the switch never changes the rendered spacing. Every other unit cell is decorative
     * (no hover, no focus, cursor stays default).
     *
     * Number field is `type=text inputmode=numeric` (no native spin-buttons). Typing writes
     * the raw number LIVE but UN-clamped (clamping mid-type would truncate multi-digit
     * entry); the value is clamped to the display range on blur/Enter AND on panel close
     * (App.svelte force-blurs the active element before the autosave flush — an ESC close
     * would otherwise persist an out-of-range value). NaN is never written.
     * `.invalid` flagging only happens for paths that HAVE a feature validator — most
     * stepper paths (dimension settings, counts, widths) have none; the clamp is the only
     * guard there.
     */
    import { onDestroy } from "svelte";
    import { store } from "../../stores/settings.svelte";
    import { validation } from "../../stores/validation.svelte";
    import { t } from "../i18n.svelte";
    import { roundToStep, clampToRange } from "../model/stepper-math";
    import {
        convertUnitValue,
        resolveStepperUnit,
        scaleStepperRange,
        toCanonicalValue,
        toDisplayValue,
        type StepperUnitAlternative,
    } from "../model/stepper-units";
    import Icon from "./Icon.svelte";
    import { MATERIAL_ICONS, MATERIAL_ICON_VIEWBOX } from "../icons";

    let {
        path,
        min = 0,
        max,
        step = 1,
        unit = "",
        unitMode = "display",
        units,
        unitAlternatives,
        unitPath,
        disabled = false,
        label = "",
    }: {
        path: string;
        min?: number;
        max?: number;
        step?: number;
        unit?: string;
        unitMode?: "display" | "storage";
        units?: readonly string[];
        unitAlternatives?: readonly StepperUnitAlternative[];
        unitPath?: string;
        disabled?: boolean;
        label?: string;
    } = $props();

    const currentValue = $derived(Number(store.getByPath(path)) || 0);
    const error = $derived(validation.getError(path));
    const isInvalid = $derived(!!error);

    const isStorageUnit = $derived(unitMode === "storage");
    const storedUnit = $derived(unitPath ? store.getByPath(unitPath) : undefined);

    /* * Display-unit resolution: an alternative only applies when `unitPath` is set and the
         stored value matches; otherwise the canonical unit with factor 1 is used. */
    const displayUnit = $derived(
        resolveStepperUnit(unit, !isStorageUnit && unitPath ? unitAlternatives : undefined, storedUnit),
    );
    /* * Storage-unit steppers keep the number in the active unit (no display factor). */
    const storageUnits = $derived(units?.length ? units : unit ? [unit] : []);
    const activeUnitName = $derived(
        isStorageUnit
            ? typeof storedUnit === "string" && storageUnits.includes(storedUnit)
                ? storedUnit
                : unit || storageUnits[0] || ""
            : displayUnit.unit,
    );
    const activeFactor = $derived(isStorageUnit ? 1 : displayUnit.factor);
    /* * Selectable units: storage mode uses the declared list; display mode is the
         canonical unit plus every declared alternative (e.g. rem ↔ px). */
    const unitChoices = $derived(
        isStorageUnit
            ? storageUnits
            : unit
              ? [unit, ...(unitAlternatives ?? []).map((alternative) => alternative.unit)]
              : [],
    );
    const nextUnit = $derived(
        unitChoices.length ? (unitChoices[(unitChoices.indexOf(activeUnitName) + 1) % unitChoices.length] ?? "") : "",
    );
    const canSwitchUnit = $derived(!!unitPath && unitChoices.length > 1 && nextUnit !== "");

    /* * Every visible number, bound and step lives in display space. Display-unit steppers
         convert to the canonical value on write; storage-unit steppers write the number in
         the active unit verbatim. `max` is optional — absent means no upper bound. */
    const maxValue = $derived(typeof max === "number" ? max : Number.POSITIVE_INFINITY);
    const range = $derived(
        isStorageUnit ? { min, max: maxValue, step } : scaleStepperRange(min, maxValue, step, activeFactor),
    );
    const hasMax = $derived(Number.isFinite(range.max));
    const displayValue = $derived(
        isStorageUnit ? toDisplayValue(currentValue, 1) : toDisplayValue(currentValue, activeFactor),
    );
    const atMin = $derived(displayValue <= range.min);
    const atMax = $derived(hasMax && displayValue >= range.max);

    /* * True while the user edited the input; a plain focus/blur must not write the
         rounded display value back over a more precise stored conversion. */
    let dirty = false;

    function clampDisplay(v: number): number {
        return clampToRange(v, range.min, range.max);
    }

    /** Converts a display-space number into the value that is persisted. */
    function toStoredValue(v: number): number {
        return isStorageUnit ? v : toCanonicalValue(v, activeFactor);
    }

    function commitDisplay(v: number): void {
        if (!Number.isFinite(v)) return; // * leave invalid-state as-is; store untouched
        store.setByPath(path, toStoredValue(clampDisplay(v)));
    }

    function stepBy(dir: number): void {
        const next = roundToStep(displayValue + dir * range.step, range.step);
        store.setByPath(path, toStoredValue(clampDisplay(next)));
    }

    function onNumberInput(e: Event): void {
        const input = e.target as HTMLInputElement;
        const v = Number(input.value);
        dirty = true;
        if (!Number.isFinite(v)) return; // * mid-entry; wait for blur/Enter to clamp
        store.setByPath(path, toStoredValue(v)); // * live, but un-clamped
    }

    function onNumberBlur(e: Event): void {
        const input = e.target as HTMLInputElement;
        // * A unit switch blurs the input: keep the more precise stored value instead of
        //   committing the rounded display string back into the store.
        if (!dirty) {
            input.value = String(displayValue);
            return;
        }
        dirty = false;
        commitDisplay(Number(input.value));
        input.value = String(displayValue);
    }

    function onNumberKeydown(e: KeyboardEvent): void {
        const input = e.target as HTMLInputElement;
        if (e.key === "Enter") {
            e.preventDefault();
            input.blur();
        } else if (e.key === "ArrowUp" || e.key === "ArrowRight") {
            e.preventDefault();
            stepBy(1);
        } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
            e.preventDefault();
            stepBy(-1);
        }
    }

    /** Cycles the unit (px → rem → vw); storage mode converts the number as well. */
    function onToggleUnit(): void {
        if (!canSwitchUnit || !unitPath) return;
        if (isStorageUnit) {
            const converted = convertUnitValue(
                currentValue,
                activeUnitName,
                nextUnit,
                typeof window === "undefined" ? 0 : window.innerWidth,
            );
            // * The bounds apply numerically in the ACTIVE unit: a conversion (e.g. 96vw →
            //   1843px) can leave [min,max] even though the rendered size was valid before.
            //   Clamp before storing so the next render never shows an out-of-range value.
            commitDisplay(converted);
        }
        store.setByPath(unitPath, nextUnit);
    }

    // * Long-press acceleration: first step immediately, then after HOLD_DELAY auto-repeat
    //   with growing increments (ACCEL). Pointer-events drive start/stop; stops on
    //   pointerup/leave/cancel. Touch/pen capture the pointer so the chain survives a small
    //   finger drift instead of dying on pointerleave. Active stop-fns are tracked
    //   component-side so an unmount mid-press (category switch / panel close) tears the
    //   repeat chain down — otherwise the detached timer chain would keep calling stepBy
    //   forever.
    const ACCEL = [1, 1, 1, 2, 2, 3, 5, 8, 12];
    const HOLD_DELAY = 450; // ms until auto-repeat begins
    const HOLD_RATE = 70; // ms between repeats
    const SUPPRESS_RESET_MS = 500; // compatibility click may arrive well after pointerup
    const activeStops = new Set<() => void>();

    /* * Two activation paths, one step: pointerdown steps immediately (long-press chain),
         while keyboard activation arrives as a plain click. The pointer path therefore
         suppresses the compatibility click that follows the same press. The flag is per
         button and cleared by the suppressed click or after SUPPRESS_RESET_MS, so a later
         keyboard click still steps exactly once. */
    const suppressedClicks = new WeakSet<HTMLButtonElement>();
    const suppressionTimers = new Map<HTMLButtonElement, ReturnType<typeof setTimeout>>();

    function clearSuppressionNow(btn: HTMLButtonElement): void {
        const pending = suppressionTimers.get(btn);
        if (pending) clearTimeout(pending);
        suppressionTimers.delete(btn);
        suppressedClicks.delete(btn);
    }

    function clearSuppressionSoon(btn: HTMLButtonElement): void {
        const pending = suppressionTimers.get(btn);
        if (pending) clearTimeout(pending);
        suppressionTimers.set(
            btn,
            setTimeout(() => {
                suppressionTimers.delete(btn);
                suppressedClicks.delete(btn);
            }, SUPPRESS_RESET_MS),
        );
    }

    onDestroy(() => {
        for (const stop of activeStops) stop();
        activeStops.clear();
        for (const timer of suppressionTimers.values()) clearTimeout(timer);
        suppressionTimers.clear();
    });

    /** Applies exactly one step; shared by click and pointer activation. */
    function pressStep(dir: number): void {
        stepBy(dir);
    }

    function onStepClick(e: MouseEvent): void {
        const btn = e.currentTarget as HTMLButtonElement;
        if (suppressedClicks.has(btn)) {
            clearSuppressionNow(btn);
            return;
        }
        pressStep(Number(btn.dataset.dir));
    }

    /** Keyboard activation must never be swallowed by a recent pointer press. */
    function onStepKeydown(e: KeyboardEvent): void {
        if (e.key !== "Enter" && e.key !== " " && e.key !== "Spacebar") return;
        clearSuppressionNow(e.currentTarget as HTMLButtonElement);
    }

    function onStepPointerDown(e: PointerEvent): void {
        if (disabled) return;
        e.preventDefault();
        const btn = e.currentTarget as HTMLButtonElement;
        const dir = Number(btn.dataset.dir);
        const capturesPointer = e.pointerType === "touch" || e.pointerType === "pen";
        // * Drop any timer from a previous press before arming this one — it must not clear
        //   the new suppression flag mid-press.
        clearSuppressionNow(btn);
        suppressedClicks.add(btn);
        let count = 0;
        let timer: ReturnType<typeof setTimeout> | null = null;
        let repeater: ReturnType<typeof setTimeout> | null = null;

        const tick = (): void => {
            const inc = ACCEL[Math.min(count, ACCEL.length - 1)];
            stepBy(dir * inc);
            count++;
            repeater = setTimeout(tick, HOLD_RATE);
        };
        const stop = (): void => {
            if (timer) {
                clearTimeout(timer);
                timer = null;
            }
            if (repeater) {
                clearTimeout(repeater);
                repeater = null;
            }
            btn.removeEventListener("pointerup", stop);
            btn.removeEventListener("pointerleave", stop);
            btn.removeEventListener("pointercancel", stop);
            btn.removeEventListener("lostpointercapture", stop);
            window.removeEventListener("blur", stop);
            activeStops.delete(stop);
            clearSuppressionSoon(btn);
        };
        activeStops.add(stop);

        if (capturesPointer) {
            try {
                btn.setPointerCapture(e.pointerId);
            } catch {
                /* * Synthetic pointer events carry no capturable pointer. */
            }
        }

        pressStep(dir); // immediate single step
        timer = setTimeout(() => {
            if (!timer) return;
            timer = null;
            tick();
        }, HOLD_DELAY);
        btn.addEventListener("pointerup", stop);
        if (!capturesPointer) btn.addEventListener("pointerleave", stop);
        btn.addEventListener("pointercancel", stop);
        btn.addEventListener("lostpointercapture", stop);
        window.addEventListener("blur", stop);
    }
</script>

<div class="yt-tweaks-stepper" class:disabled data-field={path}>
    <button
        class="yt-tweaks-step-btn"
        type="button"
        data-dir="-1"
        disabled={disabled || atMin}
        aria-label={t("field.stepDecrement")}
        onpointerdown={onStepPointerDown}
        onclick={onStepClick}
        onkeydown={onStepKeydown}
        ><Icon path={MATERIAL_ICONS.remove} viewBox={MATERIAL_ICON_VIEWBOX} size={18} filled /></button
    >
    <label class="yt-tweaks-stepper-val">
        <input
            class="yt-tweaks-stepper-num"
            type="text"
            inputmode="decimal"
            min={range.min}
            max={hasMax ? range.max : undefined}
            step={range.step}
            value={displayValue}
            {disabled}
            class:invalid={isInvalid}
            aria-label={label || t("field.stepperValue")}
            title={error?.message ?? ""}
            oninput={onNumberInput}
            onkeydown={onNumberKeydown}
            onblur={onNumberBlur}
        />
    </label>
    {#if activeUnitName}
        {#if canSwitchUnit}
            <button
                class="yt-tweaks-stepper-unit"
                type="button"
                {disabled}
                aria-label={`${t("field.unitSwitch")}: ${activeUnitName} → ${nextUnit}`}
                title={`${t("field.unitSwitch")}: ${activeUnitName} → ${nextUnit}`}
                onclick={onToggleUnit}>{activeUnitName}</button
            >
        {:else}
            <span class="yt-tweaks-stepper-unit">{activeUnitName}</span>
        {/if}
    {/if}
    <button
        class="yt-tweaks-step-btn"
        type="button"
        data-dir="1"
        disabled={disabled || atMax}
        aria-label={t("field.stepIncrement")}
        onpointerdown={onStepPointerDown}
        onclick={onStepClick}
        onkeydown={onStepKeydown}
        ><Icon path={MATERIAL_ICONS.add} viewBox={MATERIAL_ICON_VIEWBOX} size={18} filled /></button
    >
</div>
