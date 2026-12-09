<script lang="ts">
    /**
     * AutosaveIndicator — the header status cluster's autosave glyph slot.
     *
     * * Pending draws a small clockwise ring, paused a full amber ring, otherwise the
     *   Material Symbols Outlined `save` glyph.
     * * The glyph is green only after a write happened this session; before the first write
     *   it stays grey (nothing was written and storage is already current).
     * * `{#key pendingSeq}` restarts the CSS animation on every re-arm; the footer speed control
     *   deliberately carries NO progress animation.
     */
    import Icon from "./Icon.svelte";
    import { MATERIAL_ICONS, MATERIAL_ICON_VIEWBOX } from "../icons";
    import { autosave } from "../../stores/autosave.svelte";

    const paused = $derived(autosave.phase === "paused");
    const pending = $derived(autosave.phase === "pending");
    /** Idle after at least one successful write this session. */
    const applied = $derived(autosave.phase === "idle" && autosave.lastAppliedAt !== null);

    /** Ring geometry — 14px box, 1.5px stroke. */
    const RING_RADIUS = 5.5;
    const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
</script>

<span class="yt-tweaks-status-indicator" class:is-paused={paused} class:is-applied={applied} aria-hidden="true">
    {#if pending || paused}
        {#key autosave.pendingSeq}
            <svg
                class="yt-tweaks-status-ring"
                viewBox="0 0 14 14"
                style={`--yt-tweaks-autosave-ms:${autosave.pendingDelayMs}ms;--yt-tweaks-autosave-circumference:${RING_CIRCUMFERENCE}`}
            >
                <circle class="yt-tweaks-status-ring-track" cx="7" cy="7" r={RING_RADIUS} />
                <circle class="yt-tweaks-status-ring-progress" cx="7" cy="7" r={RING_RADIUS} />
            </svg>
        {/key}
    {:else}
        <Icon path={MATERIAL_ICONS.save} size={16} filled viewBox={MATERIAL_ICON_VIEWBOX} />
    {/if}
</span>
