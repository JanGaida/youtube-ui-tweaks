<script lang="ts">
    /**
     * feed-chips preview — the active chip carries the signal-red field with the single-ink
     * label on top; six chips sit evenly across the row, and the inactive chips stay neutral,
     * as they do on YouTube. The feed below is context, four shared `VideoItemShape` cards per
     * row (thumbnail, avatar left, two title lines, one metadata row).
     */
    import VideoItemShape from "./VideoItemShape.svelte";
</script>

<svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet" focusable="false" aria-hidden="true">
    <rect class="yt-tweaks-pv-hit-signal" x="10" y="20" width="42" height="18" rx="9" />
    <rect class="yt-tweaks-pv-bar-strong" x="18" y="27" width="26" height="4" rx="2" />
    <rect class="yt-tweaks-pv-surface-2" x="64" y="20" width="34" height="18" rx="9" />
    <rect class="yt-tweaks-pv-bar-soft" x="72" y="27" width="18" height="4" rx="2" />
    <rect class="yt-tweaks-pv-surface-2" x="110" y="20" width="46" height="18" rx="9" />
    <rect class="yt-tweaks-pv-bar-soft" x="118" y="27" width="30" height="4" rx="2" />
    <rect class="yt-tweaks-pv-surface-2" x="168" y="20" width="38" height="18" rx="9" />
    <rect class="yt-tweaks-pv-bar-soft" x="176" y="27" width="22" height="4" rx="2" />
    <rect class="yt-tweaks-pv-surface-2" x="218" y="20" width="44" height="18" rx="9" />
    <rect class="yt-tweaks-pv-bar-soft" x="226" y="27" width="28" height="4" rx="2" />
    <rect class="yt-tweaks-pv-surface-2" x="274" y="20" width="36" height="18" rx="9" />
    <rect class="yt-tweaks-pv-bar-soft" x="282" y="27" width="20" height="4" rx="2" />

    <g class="yt-tweaks-pv-rest">
        <VideoItemShape x={32} y={56} width={58} variant={3} />
        <VideoItemShape x={98} y={56} width={58} variant={0} />
        <VideoItemShape x={164} y={56} width={58} variant={1} />
        <VideoItemShape x={230} y={56} width={58} variant={2} />

        <VideoItemShape x={32} y={112} width={58} variant={1} />
        <VideoItemShape x={98} y={112} width={58} variant={2} />
        <VideoItemShape x={164} y={112} width={58} variant={3} />
        <VideoItemShape x={230} y={112} width={58} variant={0} />
    </g>
</svg>
