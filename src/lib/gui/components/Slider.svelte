<script lang="ts">
    /**
     * Slider: native range bound to a numeric store dot-path.
     *
     * * New primitive for the v12 shell (panel width/height/backdrop). The prod previously only
     *   had the Stepper; continuous ranges are easier to scan with a slider. Writes live and
     *   clamps to [min, max]. Step comes from the field definition.
     */
    import { store } from "../../stores/settings.svelte";

    let {
        path,
        min = 0,
        max = 100,
        step = 1,
        unit = "",
        label = "",
        disabled = false,
    }: {
        path: string;
        min?: number;
        max?: number;
        step?: number;
        unit?: string;
        label?: string;
        disabled?: boolean;
    } = $props();

    const value = $derived(Number(store.getByPath(path)) || 0);
    const pct = $derived(max > min ? ((value - min) / (max - min)) * 100 : 0);

    function onInput(e: Event): void {
        const next = Number((e.target as HTMLInputElement).value);
        if (!Number.isFinite(next)) return;
        store.setByPath(path, Math.max(min, Math.min(max, next)));
    }
</script>

<div class="yt-tweaks-slider" class:disabled data-field={path}>
    <input
        class="yt-tweaks-slider-input"
        type="range"
        {min}
        {max}
        {step}
        {disabled}
        {value}
        aria-label={label}
        aria-valuetext={`${value}${unit}`}
        style={`--pct:${pct}%`}
        oninput={onInput}
    />
    <span class="yt-tweaks-slider-val" aria-hidden="true">{value}{unit}</span>
</div>
