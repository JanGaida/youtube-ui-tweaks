<script lang="ts">
    /**
     * Shared grid video-item shape for the start-page scenes.
     *
     * Mirrors the native YouTube lockup skeleton at any zoom: 16:9 thumbnail, avatar
     * left of the text column, two title lines, one inline metadata row. `marked`
     * paints the single red field behind the whole item box — there is no outer card
     * plate and no thumbnail overlay. `markPad` adds the native bottom margin below the
     * item box, so the tint does not end flush with the metadata row. Decorative only;
     * the caller keeps the scene's `aria-hidden` and the `.yt-tweaks-pv-rest` wrapper
     * for context items.
     */
    import { videoItemGeometry } from "./video-item-geometry";

    let {
        x = 0,
        y = 0,
        width,
        variant = 0,
        marked = false,
        markPad = false,
    }: {
        x?: number;
        y?: number;
        width: number;
        variant?: number;
        marked?: boolean;
        markPad?: boolean;
    } = $props();

    const geometry = $derived(videoItemGeometry(width, variant));
</script>

<g transform="translate({x} {y})">
    {#if marked}
        <rect
            class="yt-tweaks-pv-hit"
            width={geometry.width}
            height={markPad ? geometry.markHeight : geometry.height}
        />
    {/if}
    <rect class="yt-tweaks-pv-surface-2" width={geometry.width} height={geometry.thumbH} rx={geometry.thumbR} />
    <circle class="yt-tweaks-pv-surface-2" cx={geometry.avatarCx} cy={geometry.avatarCy} r={geometry.avatarR} />
    <rect
        class="yt-tweaks-pv-bar"
        x={geometry.textX}
        y={geometry.title1Y}
        width={geometry.title1W}
        height={geometry.titleH}
        rx={geometry.titleR}
    />
    <rect
        class="yt-tweaks-pv-bar"
        x={geometry.textX}
        y={geometry.title2Y}
        width={geometry.title2W}
        height={geometry.titleH}
        rx={geometry.titleR}
    />
    <rect
        class="yt-tweaks-pv-bar-soft"
        x={geometry.textX}
        y={geometry.metaY}
        width={geometry.metaW}
        height={geometry.metaH}
        rx={geometry.metaR}
    />
</g>
