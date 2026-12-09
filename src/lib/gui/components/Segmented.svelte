<script lang="ts">
    /**
     * Segmented: the v12 selection control for ALL select-like fields.
     *
     * Every option renders at once on a SINGLE row; native radios (keyboard arrow navigation
     * comes for free) sit behind pill labels. The label stacks a primary text line with an
     * optional dim suffix line (e.g. "1.35/1.85rem"). The setting description is rendered by
     * the surrounding Field (before the control); option descriptions are search metadata
     * only and are no longer shown here (design-contracts.md).
     *
     * The row never wraps: when the options exceed the track, the track scrolls horizontally
     * and two chevron buttons appear at the ends for one-row navigation.
     *
     * `num`: store the selected value as a number.
     * `bool`: store the selected value as a boolean (`"true"` / `"false"` option values).
     *   `num` and `bool` are mutually exclusive; `bool` wins.
     * `disabled`: blocks input and dims the pills (group Super-Switch off).
     * `onChange`: optional side-effect callback after `store.setByPath`.
     */
    import { getContext } from "svelte";
    import { store } from "../../stores/settings.svelte";
    import Icon from "./Icon.svelte";
    import { UI_ICONS } from "../icons";
    import { t } from "../i18n.svelte";
    import { motionBehavior } from "../shell/motion";
    import { chipRevealTarget } from "../shell/chip-reveal";
    import { attachPanScroll } from "../shell/pan-scroll";
    import { FIELD_DESC_ID } from "./field-desc-context";
    import type { OptionSwatch } from "../model/field.types";

    /** Option entry for the segmented control. */
    export interface SegmentedOption {
        value: string;
        label: string;
        /** Optional secondary line under the label (size/spacing hints). */
        suffix?: string;
        /** Decorative curve/shape glyph rendered before the label; the label stays the text. */
        icon?: string;
        /** Decorative color swatch rendered before the label (chip color fields). */
        swatch?: OptionSwatch;
    }

    let {
        path,
        options,
        num = false,
        bool = false,
        disabled = false,
        ariaLabel,
        onChange,
    }: {
        path: string;
        options: SegmentedOption[];
        num?: boolean;
        bool?: boolean;
        disabled?: boolean;
        /** Accessible name for the radiogroup. */
        ariaLabel?: string;
        /** Optional side-effect callback (fires after setByPath, with the resolved value). */
        onChange?: (value: string | number | boolean) => void;
    } = $props();

    /* * Boolean paths can be absent (the dynamic guide maps default to `{}`), so boolean
         controls must coerce `undefined` to the off option — otherwise neither pill is
         checked and the roving tab stop disagrees with the visible state. */
    const currentValue = $derived(bool ? String(Boolean(store.getByPath(path))) : String(store.getByPath(path)));
    const describedById = getContext<(() => string | undefined) | undefined>(FIELD_DESC_ID);
    const groupId = $props.id();
    const groupName = `yt-seg-${groupId}`;
    const trackId = `${groupId}-track`;

    /* * Roving tab stop: an unknown stored value (e.g. from an older version) must not make
         the whole group unreachable by keyboard — fall back to the first option. */
    const tabStop = $derived(options.some((o) => o.value === currentValue) ? currentValue : (options[0]?.value ?? ""));

    // ─────────────────────────────────────────────────────────────────────
    // MARK: Single-row scroller — overflow measurement, arrow paging, reveal
    // ─────────────────────────────────────────────────────────────────────
    /*  .yt-tweaks-segfield
          ┌──────┬──────────────────────────────────────────────┬──────┐
          │ [<]  │ .yt-tweaks-segtrack  (scrollport)             │ [>]  │
          │      │   └ .yt-tweaks-seginner  (max-content row)    │      │
          └──────┴──────────────────────────────────────────────┴──────┘
        * Arrow pair exists only while the track overflows; the track itself is the
          `role="radiogroup"` owner, because a radiogroup must not own buttons. */
    let trackEl = $state<HTMLDivElement | null>(null);
    let scrollable = $state(false);
    let canPrev = $state(false);
    let canNext = $state(false);
    /* * Plain local (NOT $state): only distinguishes the mount reveal from later ones. */
    let revealed = false;

    /**
     * Re-measures the track and updates the arrow affordances (1 px end thresholds).
     */
    function updateScrollState(): void {
        const el = trackEl;
        if (!el) return;
        const max = el.scrollWidth - el.clientWidth;
        scrollable = max > 1;
        canPrev = scrollable && el.scrollLeft > 1;
        canNext = scrollable && el.scrollLeft < max - 1;
    }

    /**
     * Scrolls one page in the given direction (mirrors the section-chip bar step).
     *
     * @param direction - `-1` for previous, `1` for next.
     */
    function scrollPage(direction: -1 | 1): void {
        const el = trackEl;
        if (!el) return;
        el.scrollBy({
            left: direction * Math.max(120, el.clientWidth * 0.8),
            behavior: motionBehavior(),
        });
    }

    /**
     * Scrolls the track only when the checked option crosses the padded edge.
     *
     * @param value - Selected option value; a value without an option node is ignored.
     */
    function revealOption(value: string): void {
        const track = trackEl;
        if (!track) return;
        const option = track.querySelector<HTMLElement>(`[data-seg-value="${value}"]`);
        if (!option) return;
        const target = chipRevealTarget(
            track.getBoundingClientRect(),
            option.getBoundingClientRect(),
            track.scrollLeft,
        );
        if (target === null) return;
        track.scrollTo({ left: Math.max(0, target), behavior: revealed ? motionBehavior() : "auto" });
    }

    /* * Measure after every DOM update; the observers catch container and content width
         changes (panel resize, locale switch). This effect never reads the state it writes,
         so it cannot re-run on its own measurement. */
    $effect(() => {
        const el = trackEl;
        if (!el) return;
        updateScrollState();
        const onScroll = (): void => updateScrollState();
        el.addEventListener("scroll", onScroll, { passive: true });
        const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => updateScrollState()) : null;
        observer?.observe(el);
        const inner = el.firstElementChild;
        if (inner) observer?.observe(inner);
        return () => {
            el.removeEventListener("scroll", onScroll);
            observer?.disconnect();
        };
    });

    /* * A stored value outside the visible window (e.g. "integriert (ende)") must be visible
         when the panel opens. The mount reveal is instant, later changes animate. */
    $effect(() => {
        const value = currentValue;
        if (!trackEl) return;
        revealOption(value);
        revealed = true;
    });

    /**
     * Persists the selected option value to the store (num/bool-aware) and fires onChange.
     */
    function select(option: SegmentedOption): void {
        const value = bool ? option.value === "true" : num ? Number(option.value) : option.value;
        store.setByPath(path, value);
        onChange?.(value);
    }

    // ─────────────────────────────────────────────────────────────────────
    // MARK: Drag-to-scroll — left-button panning without changing the value
    // ─────────────────────────────────────────────────────────────────────
    /* * Shared with the section-chip track (`shell/pan-scroll.ts`): mouse and pen pan the
         row, while touch keeps the native scroll gesture. The helper captures the pointer
         only after its 4 px threshold and swallows the click that ends a pan, so a plain
         click still selects its pill and panning never changes the selection. */
    let dragging = $state(false);

    $effect(() => {
        const el = trackEl;
        if (!el) return;
        return attachPanScroll(el, {
            onDragChange: (value) => {
                dragging = value;
            },
        });
    });
</script>

<div class="yt-tweaks-segfield" data-field={path}>
    {#if scrollable}
        <button
            type="button"
            class="yt-tweaks-segarrow"
            data-act="seg-prev"
            aria-label={t("a11y.segPrev")}
            aria-controls={trackId}
            disabled={!canPrev}
            onclick={() => scrollPage(-1)}
        >
            <Icon path={UI_ICONS.back} size={14} strokeWidth="1.7" />
        </button>
    {/if}
    <div
        class="yt-tweaks-segtrack"
        class:is-scrollable={scrollable}
        class:is-dragging={dragging}
        id={trackId}
        role="radiogroup"
        tabindex="-1"
        aria-label={ariaLabel}
        aria-disabled={disabled}
        aria-describedby={describedById?.()}
        bind:this={trackEl}
    >
        <div class="yt-tweaks-seginner">
            {#each options as option (option.value)}
                <label class="yt-tweaks-segopt" data-seg-value={option.value}>
                    <input
                        type="radio"
                        name={groupName}
                        value={option.value}
                        checked={option.value === currentValue}
                        tabindex={option.value === tabStop ? 0 : -1}
                        {disabled}
                        onchange={() => select(option)}
                    />
                    <span class="yt-tweaks-segopt-label" class:has-swatch={option.swatch} class:has-icon={option.icon}>
                        {#if option.swatch}
                            <span
                                class="yt-tweaks-segopt-swatch"
                                data-swatch={option.swatch.kind}
                                style:background={option.swatch.kind === "striped" ? undefined : option.swatch.color}
                                aria-hidden="true"
                            ></span>
                        {/if}
                        {#if option.icon}
                            <span class="yt-tweaks-segopt-icon" aria-hidden="true">
                                <Icon path={option.icon} size={18} strokeWidth="1.8" />
                            </span>
                        {/if}
                        <span class="yt-tweaks-segopt-stack">
                            <span class="yt-tweaks-segopt-text">{option.label}</span>
                            {#if option.suffix}
                                <span class="yt-tweaks-segopt-suffix">{option.suffix}</span>
                            {/if}
                        </span>
                    </span>
                </label>
            {/each}
        </div>
    </div>
    {#if scrollable}
        <button
            type="button"
            class="yt-tweaks-segarrow"
            data-act="seg-next"
            aria-label={t("a11y.segNext")}
            aria-controls={trackId}
            disabled={!canNext}
            onclick={() => scrollPage(1)}
        >
            <Icon path={UI_ICONS.chevron} size={14} strokeWidth="1.7" />
        </button>
    {/if}
</div>
