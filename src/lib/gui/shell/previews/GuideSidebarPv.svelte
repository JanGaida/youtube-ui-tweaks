<script lang="ts">
    /**
     * guide-sidebar preview — page with the left guide column. The column carries a red
     * background: its entries, groups and order are what the tweak filters and reorders;
     * the content area on the right is context, a 3 × 2 grid of the shared
     * `VideoItemShape` (thumbnail, avatar left, two title lines, one metadata row).
     */
    import VideoItemShape from "./VideoItemShape.svelte";
</script>

<svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet" focusable="false" aria-hidden="true">
    <rect class="yt-tweaks-pv-hit" x="0" y="0" width="88" height="180" />

    <circle class="yt-tweaks-pv-surface-2" cx="16" cy="22" r="5" />
    <rect class="yt-tweaks-pv-bar-soft" x="30" y="19" width="44" height="6" rx="3" />
    <circle class="yt-tweaks-pv-surface-2" cx="16" cy="44" r="5" />
    <rect class="yt-tweaks-pv-bar-soft" x="30" y="41" width="38" height="6" rx="3" />
    <circle class="yt-tweaks-pv-surface-2" cx="16" cy="66" r="5" />
    <rect class="yt-tweaks-pv-bar-soft" x="30" y="63" width="46" height="6" rx="3" />
    <circle class="yt-tweaks-pv-surface-2" cx="16" cy="88" r="5" />
    <rect class="yt-tweaks-pv-bar-soft" x="30" y="85" width="34" height="6" rx="3" />
    <circle class="yt-tweaks-pv-surface-2" cx="16" cy="110" r="5" />
    <rect class="yt-tweaks-pv-bar-soft" x="30" y="107" width="42" height="6" rx="3" />
    <circle class="yt-tweaks-pv-surface-2" cx="16" cy="132" r="5" />
    <rect class="yt-tweaks-pv-bar-soft" x="30" y="129" width="40" height="6" rx="3" />
    <rect class="yt-tweaks-pv-bar-soft" x="12" y="150" width="62" height="1.5" />
    <circle class="yt-tweaks-pv-surface-2" cx="16" cy="164" r="5" />
    <rect class="yt-tweaks-pv-bar-soft" x="30" y="161" width="36" height="6" rx="3" />

    <g class="yt-tweaks-pv-rest">
        <VideoItemShape x={100} y={30} width={66} variant={0} />
        <VideoItemShape x={174} y={30} width={66} variant={1} />
        <VideoItemShape x={248} y={30} width={66} variant={2} />

        <VideoItemShape x={100} y={96} width={66} variant={2} />
        <VideoItemShape x={174} y={96} width={66} variant={0} />
        <VideoItemShape x={248} y={96} width={66} variant={1} />
    </g>
</svg>
