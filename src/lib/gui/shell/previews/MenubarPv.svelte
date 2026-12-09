<script lang="ts">
    /**
     * menubar preview — the whole top row is marked: the masthead strip carries the single
     * red field and every element on it (hamburger, logo, search pill, right buttons) is
     * neutral white on top. The feed below is unchanged context, three shared
     * `VideoItemShape` cards (thumbnail, avatar left, two title lines, one metadata row).
     */
    import VideoItemShape from "./VideoItemShape.svelte";
</script>

<svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet" focusable="false" aria-hidden="true">
    <rect class="yt-tweaks-pv-hit" x="0" y="22" width="320" height="36" />
    <path class="yt-tweaks-pv-icon" d="M16 34h14 M16 40h14 M16 46h14" />
    <rect class="yt-tweaks-pv-surface-2" x="40" y="33" width="52" height="14" rx="3" />
    <rect class="yt-tweaks-pv-surface-2" x="104" y="31" width="104" height="18" rx="9" />

    <circle class="yt-tweaks-pv-surface-2" cx="248" cy="40" r="9" />
    <circle class="yt-tweaks-pv-surface-2" cx="272" cy="40" r="9" />
    <circle class="yt-tweaks-pv-surface-2" cx="296" cy="40" r="9" />

    <g class="yt-tweaks-pv-rest">
        <VideoItemShape x={14} y={82} width={92} variant={0} />
        <VideoItemShape x={114} y={82} width={92} variant={1} />
        <VideoItemShape x={214} y={82} width={92} variant={2} />
    </g>
</svg>
