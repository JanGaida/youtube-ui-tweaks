<script lang="ts">
    /** Field: the v12 field grid (label + description | control).
     *
     * Anatomy (design-contracts.md): label → description → control. The description always sits
     * before the control, both visually and in DOM order.
     *
     * `variant`:
     * - `default` — label/description left, control right (text, stepper, slider)
     * - `select`  — full-width stack: label, description, segmented control
     *
     * `disabled`: dependency/group disabled; dims the label and is paired with the
     * native `disabled` attributes from FieldRenderer.
     * `hint` / `error`: amber dependency hint and red validation line, both span
     * the full field width below the control.
     */
    import type { Snippet } from "svelte";
    import { setContext } from "svelte";
    import { FIELD_DESC_ID } from "./field-desc-context";

    let {
        label,
        desc = "",
        disabled = false,
        variant = "default",
        hint = "",
        error = "",
        children,
    }: {
        label: string;
        desc?: string;
        disabled?: boolean;
        variant?: "default" | "select";
        hint?: string;
        error?: string;
        children?: Snippet;
    } = $props();

    const fieldId = $props.id();
    const descId = `${fieldId}-desc`;

    /* * Controls (e.g. Segmented) read this getter for their `aria-describedby`. The
         getter keeps the context value current without capturing `desc` eagerly. */
    setContext(FIELD_DESC_ID, () => (desc ? descId : undefined));
</script>

<div
    class="yt-tweaks-field"
    class:yt-tweaks-field--select={variant === "select"}
    class:is-dependency-disabled={disabled}
>
    <span class="yt-tweaks-field-text">
        <span class="yt-tweaks-field-label">{label}</span>
    </span>
    {#if desc}<p class="yt-tweaks-field-desc" id={descId}>{desc}</p>{/if}
    <div class="yt-tweaks-field-control">
        {@render children?.()}
    </div>
    {#if hint}<p class="yt-tweaks-dep-hint">{hint}</p>{/if}
    {#if error}<p class="yt-tweaks-field-error">{error}</p>{/if}
</div>
