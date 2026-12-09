<script lang="ts">
    /**
     * Renders the schematic scene for a category card. Decorative only — the caller
     * wraps it in an `aria-hidden` container, so the scenes carry no text.
     */
    import type { CategoryId } from "../../navigation/categories";
    import { PREVIEWS, type PreviewCategoryId } from "./index";

    let { cat }: { cat: CategoryId } = $props();

    const preview = $derived(cat === "about" ? null : PREVIEWS[cat as PreviewCategoryId]);
</script>

{#if preview}
    {@const Scene = preview}
    <Scene />
{/if}
