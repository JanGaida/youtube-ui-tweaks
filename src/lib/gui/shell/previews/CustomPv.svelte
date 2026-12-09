<script lang="ts">
    /**
     * custom preview — symbolic two-piece module motif, no page context: a neutral module
     * with a socket on its right edge on the left, and the user's custom module (red field)
     * with a tab, a plus and label lines on the right. The gap shows the piece plugs into the
     * system; red is only the field, all content on it uses the neutral layers.
     */
</script>

<svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet" focusable="false" aria-hidden="true">
    <!-- Neutral module (socket cut into its right edge) -->
    <path
        class="yt-tweaks-pv-surface-2"
        d="M56 32H132A18 18 0 0 1 150 50V74A16 16 0 0 0 150 106V130A18 18 0 0 1 132 148H56A18 18 0 0 1 38 130V50A18 18 0 0 1 56 32Z"
    />
    <rect class="yt-tweaks-pv-bar" x="56" y="56" width="54" height="7" rx="3.5" />
    <rect class="yt-tweaks-pv-bar-soft" x="56" y="72" width="76" height="6" rx="3" />
    <rect class="yt-tweaks-pv-bar-soft" x="56" y="86" width="62" height="6" rx="3" />
    <rect class="yt-tweaks-pv-surface" x="56" y="106" width="24" height="24" rx="6" />
    <rect class="yt-tweaks-pv-bar-soft" x="88" y="111" width="44" height="5" rx="2.5" />
    <rect class="yt-tweaks-pv-bar-soft" x="88" y="121" width="32" height="4" rx="2" />

    <!-- Custom module (red field, tab on its left edge) -->
    <path
        class="yt-tweaks-pv-hit"
        d="M188 32H264A18 18 0 0 1 282 50V130A18 18 0 0 1 264 148H188A18 18 0 0 1 170 130V106A16 16 0 0 1 170 74V50A18 18 0 0 1 188 32Z"
    />
    <!-- Plus stays a filled symbol, but its arms follow the 7.7 % glyph weight. -->
    <rect class="yt-tweaks-pv-bar-strong" x="224.25" y="50" width="3.5" height="44" rx="1.75" />
    <rect class="yt-tweaks-pv-bar-strong" x="204" y="70.25" width="44" height="3.5" rx="1.75" />
    <rect class="yt-tweaks-pv-bar" x="196" y="110" width="60" height="6" rx="3" />
    <rect class="yt-tweaks-pv-bar-soft" x="196" y="122" width="44" height="6" rx="3" />
</svg>
