<script lang="ts">
    /**
     * ads-promotions preview — home grid with the promoted slot marked for removal.
     * The ad slot keeps the lighter red field (`.yt-tweaks-pv-hit-light`) and the original ban
     * icon (ring + diagonal, centered in the field), but not the video anatomy, because an ad
     * is not a video. Every other card is the shared
     * `VideoItemShape` (thumbnail, avatar left, two title lines, one metadata row) and stays
     * unchanged context.
     */
    import VideoItemShape from "./VideoItemShape.svelte";
    import { videoItemGeometry } from "./video-item-geometry";

    const adGeometry = videoItemGeometry(62);
    const adCenterX = 94 + adGeometry.width / 2;
    const adCenterY = 34 + adGeometry.height / 2;
</script>

<svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet" focusable="false" aria-hidden="true">
    <g class="yt-tweaks-pv-rest">
        <VideoItemShape x={24} y={34} width={62} variant={0} />
        <VideoItemShape x={164} y={34} width={62} variant={2} />
        <VideoItemShape x={234} y={34} width={62} variant={3} />

        <VideoItemShape x={24} y={96} width={62} variant={1} />
        <VideoItemShape x={94} y={96} width={62} variant={3} />
        <VideoItemShape x={164} y={96} width={62} variant={0} />
        <VideoItemShape x={234} y={96} width={62} variant={2} />
    </g>

    <rect class="yt-tweaks-pv-hit-light" x={94} y={34} width={adGeometry.width} height={adGeometry.height} />
    <g transform="translate({adCenterX} {adCenterY})">
        <circle class="yt-tweaks-pv-icon" cx="0" cy="0" r="8.06" />
        <path class="yt-tweaks-pv-icon" d="M-5.7 -5.7L5.7 5.7" />
    </g>
</svg>
