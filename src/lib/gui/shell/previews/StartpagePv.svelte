<script lang="ts">
    /**
     * startpage preview — home feed at the changed column count (4 × 2). Every tile is
     * the shared `VideoItemShape`, i.e. the native lockup skeleton: thumbnail, avatar
     * left of the text column, two title lines and one metadata row. The guide strip is
     * unchanged context: icon plus label per entry, one divider and a footer.
     */
    import VideoItemShape from "./VideoItemShape.svelte";
</script>

<svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet" focusable="false" aria-hidden="true">
    <g class="yt-tweaks-pv-rest">
        <rect class="yt-tweaks-pv-surface" x="0" y="0" width="52" height="180" />
        <circle class="yt-tweaks-pv-surface-2" cx="14" cy="22" r="4.5" />
        <rect class="yt-tweaks-pv-bar" x="23" y="19" width="24" height="6" rx="3" />
        <circle class="yt-tweaks-pv-surface-2" cx="14" cy="44" r="4.5" />
        <rect class="yt-tweaks-pv-bar-soft" x="23" y="41" width="20" height="6" rx="3" />
        <circle class="yt-tweaks-pv-surface-2" cx="14" cy="66" r="4.5" />
        <rect class="yt-tweaks-pv-bar-soft" x="23" y="63" width="26" height="6" rx="3" />
        <circle class="yt-tweaks-pv-surface-2" cx="14" cy="88" r="4.5" />
        <rect class="yt-tweaks-pv-bar-soft" x="23" y="85" width="18" height="6" rx="3" />
        <circle class="yt-tweaks-pv-surface-2" cx="14" cy="110" r="4.5" />
        <rect class="yt-tweaks-pv-bar-soft" x="23" y="107" width="22" height="6" rx="3" />
        <circle class="yt-tweaks-pv-surface-2" cx="14" cy="132" r="4.5" />
        <rect class="yt-tweaks-pv-bar-soft" x="23" y="129" width="24" height="6" rx="3" />
        <rect class="yt-tweaks-pv-bar-soft" x="10" y="148" width="32" height="1.5" />
        <circle class="yt-tweaks-pv-surface-2" cx="14" cy="164" r="4.5" />
        <rect class="yt-tweaks-pv-bar-soft" x="23" y="161" width="20" height="6" rx="3" />
    </g>

    <rect class="yt-tweaks-pv-hit" x="56" y="22" width="260" height="136" />

    <VideoItemShape x={62} y={37} width={58} variant={0} />
    <VideoItemShape x={126} y={37} width={58} variant={1} />
    <VideoItemShape x={190} y={37} width={58} variant={2} />
    <VideoItemShape x={254} y={37} width={58} variant={3} />

    <VideoItemShape x={62} y={95} width={58} variant={3} />
    <VideoItemShape x={126} y={95} width={58} variant={0} />
    <VideoItemShape x={190} y={95} width={58} variant={1} />
    <VideoItemShape x={254} y={95} width={58} variant={2} />
</svg>
