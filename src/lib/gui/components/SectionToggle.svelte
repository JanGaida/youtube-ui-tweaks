<script lang="ts">
    /**
     * SectionToggle: the section-header gate (toggle-1) as a Material switch with the
     * "An/Aus" label on the track — the thumb and the track share one height, and the
     * label sits in the free track half opposite the thumb. Bound to a boolean store
     * dot-path; `inverted` flips the displayed state for hide-semantics gates
     * (`guide.entries.groups.hidden.<id>` → ON = group visible).
     *
     * A11y: `role="switch"` + `aria-checked` carry the state; `ariaLabel` carries the
     * accessible name (section title or `toggleLabelKey`). The visible An/Aus text is a
     * state indicator, not the name. See design-contracts.md.
     */
    import { t } from "../i18n.svelte";
    import { store } from "../../stores/settings.svelte";

    let {
        path,
        inverted = false,
        ariaLabel,
    }: {
        path: string;
        /** Displayed state ON = stored `false` (hide-semantics). */
        inverted?: boolean;
        /** Accessible name (section title or i18n label). */
        ariaLabel: string;
    } = $props();

    const on = $derived(inverted ? !Boolean(store.getByPath(path)) : Boolean(store.getByPath(path)));

    function toggle(): void {
        store.setByPath(path, inverted ? on : !on);
    }
</script>

<button
    type="button"
    role="switch"
    class="yt-tweaks-section-toggle"
    class:is-on={on}
    aria-checked={on}
    aria-label={ariaLabel}
    data-act="section-toggle"
    onclick={toggle}
>
    <span class="yt-tweaks-section-toggle-track" aria-hidden="true">
        <span class="yt-tweaks-section-toggle-label">{on ? t("toggle.on") : t("toggle.off")}</span>
        <span class="yt-tweaks-section-toggle-thumb"></span>
    </span>
</button>
