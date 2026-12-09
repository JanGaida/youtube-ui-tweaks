<script lang="ts">
    /**
     * Section: a flat titled region (no collapse) — v12 card renderer.
     *
     * The `id` becomes the `data-section` anchor for the category chip bar + scroll-spy.
     * The optional enable gate stays in the header as a Material switch (design-contracts.md);
     * the optional card reset button is rendered only when `onReset` is provided (System
     * cards) and is disabled at defaults. An off section dims its title and inert body —
     * the "Aus" label on the toggle carries the state (no separate badge).
     *
     * `disabled`: group/dependency disabled (body inert + dimmed; the header toggle
     * itself stays clickable so the group can be re-enabled).
     *
     * `toggleInverted`: the header toggle shows ON for a stored `false` (hide-semantics,
     * e.g. `guide.entries.groups.hidden.<id>` → ON = group visible).
     */
    import type { Snippet } from "svelte";
    import SectionToggle from "./SectionToggle.svelte";
    import Icon from "./Icon.svelte";
    import { UI_ICONS } from "../icons";
    import { t } from "../i18n.svelte";
    import { store } from "../../stores/settings.svelte";

    let {
        id,
        title,
        desc,
        toggleKey,
        toggleInverted = false,
        toggleLabelKey,
        disabled = false,
        onReset,
        resetDisabled = false,
        children,
    }: {
        id: string;
        title: string;
        desc?: string;
        toggleKey?: string;
        /** Toggle ON = stored `false` (hide-semantics). */
        toggleInverted?: boolean;
        /** i18n key for the toggle's accessible name (fallback: title). */
        toggleLabelKey?: string;
        disabled?: boolean;
        /** Card reset handler (System cards only); the button is hidden when omitted. */
        onReset?: () => void;
        /** True while the card already equals its shipped defaults. */
        resetDisabled?: boolean;
        children?: Snippet;
    } = $props();

    const rawToggle = $derived(toggleKey ? Boolean(store.getByPath(toggleKey)) : true);
    const toggleOn = $derived(toggleInverted ? !rawToggle : rawToggle);
    const isOff = $derived(!!toggleKey && !toggleOn);
    const bodyDisabled = $derived(disabled || isOff);
    const titleId = $derived(`yt-tweaks-sec-${id}-title`);
    const descId = $derived(`yt-tweaks-sec-${id}-desc`);
</script>

<section
    class="yt-tweaks-section"
    class:is-off={isOff}
    class:is-dep-disabled={disabled}
    data-section={id}
    aria-labelledby={titleId}
    aria-describedby={desc ? descId : undefined}
>
    <div class="yt-tweaks-section-head">
        <div class="yt-tweaks-section-headtext">
            <div class="yt-tweaks-section-titlerow">
                <h2 class="yt-tweaks-section-title" id={titleId}>{title}</h2>
            </div>
            {#if desc}<p class="yt-tweaks-section-desc" id={descId}>{desc}</p>{/if}
        </div>
        <div class="yt-tweaks-section-actions">
            {#if onReset}
                <button
                    type="button"
                    class="yt-tweaks-section-reset"
                    data-act="card-reset"
                    data-card={id}
                    disabled={resetDisabled}
                    aria-label={t("btn.resetCard")}
                    title={t("btn.resetCard")}
                    onclick={onReset}
                >
                    <Icon path={UI_ICONS.reset} size={14} />
                    <span>{t("btn.resetCard")}</span>
                </button>
            {/if}
            {#if toggleKey}
                <SectionToggle
                    path={toggleKey}
                    inverted={toggleInverted}
                    ariaLabel={toggleLabelKey ? t(toggleLabelKey as never) : title}
                />
            {/if}
        </div>
    </div>
    <div class="yt-tweaks-section-body" inert={bodyDisabled} aria-disabled={bodyDisabled}>
        {@render children?.()}
    </div>
</section>
