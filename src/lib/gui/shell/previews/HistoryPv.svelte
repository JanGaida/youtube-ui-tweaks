<script lang="ts">
    /**
     * history preview — a symbolic clock anchor beside the card raster. The 60 px ring with
     * the counter-clockwise arrow and hands sits on the single signal-red disc (r 42); the
     * 3 × 2 raster shows the card layout `history.layout: grid` produces, drawn with the shared
     * `VideoItemShape` (thumbnail, avatar left, two title lines, one metadata row). The
     * clock separates the category from the home grid, whose silhouette is otherwise the
     * same. Text-free, after state only.
     */
    import VideoItemShape from "./VideoItemShape.svelte";
</script>

<svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet" focusable="false" aria-hidden="true">
    <circle class="yt-tweaks-pv-hit-signal" cx="58" cy="90" r="42" />
    <path class="yt-tweaks-pv-icon-lg" d="M45.3 62.8A30 30 0 1 1 30.8 77.3" />
    <path class="yt-tweaks-pv-bar-strong" d="M39 65.8L43.2 58.3L47.4 67.3Z" />
    <path class="yt-tweaks-pv-icon-lg" d="M58 74V90l9 5" />

    <VideoItemShape x={108} y={34} width={62} variant={1} />
    <VideoItemShape x={178} y={34} width={62} variant={0} />
    <VideoItemShape x={248} y={34} width={62} variant={3} />

    <VideoItemShape x={108} y={96} width={62} variant={2} />
    <VideoItemShape x={178} y={96} width={62} variant={3} />
    <VideoItemShape x={248} y={96} width={62} variant={1} />
</svg>
