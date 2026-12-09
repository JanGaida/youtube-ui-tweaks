<script lang="ts">
    /**
     * video-item preview — two home-grid video items drawn with the shared
     * `VideoItemShape`. The first item carries the red field over its whole box plus the
     * native bottom margin (`markPad`), so the tint does not end flush with the metadata
     * row; the second is unchanged context. Both use the native lockup skeleton
     * (thumbnail, avatar left, two title lines, one metadata row), so this zoomed scene
     * is literally the same video item as the home grid.
     */
    import VideoItemShape from "./VideoItemShape.svelte";
</script>

<svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet" focusable="false" aria-hidden="true">
    <VideoItemShape x={10} y={31} width={146} variant={0} marked markPad />
    <g class="yt-tweaks-pv-rest">
        <VideoItemShape x={164} y={31} width={146} variant={1} />
    </g>
</svg>
