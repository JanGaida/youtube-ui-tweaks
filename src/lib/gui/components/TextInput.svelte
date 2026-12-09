<script lang="ts">
    /**
     * TextInput: binds to a store dot-path, with validation and dirty tracking.
     *
     * Validation is feature-driven via the ValidationStore (registry.validateSettings). When a
     * feature registers a validator covering this path, its error drives the `invalid` class.
     * Unit-bearing numbers are Stepper fields (design-contracts.md) — text inputs only carry non-numeric
     * strings (suffixes, date tokens, divider) or validated hex colors. Validity state is
     * reflected via the `valid`/`invalid` CSS classes.
     */
    import { store } from "../../stores/settings.svelte";
    import { validation } from "../../stores/validation.svelte";

    let {
        path,
        ariaLabel,
        placeholder,
        disabled = false,
    }: {
        path: string;
        /** Accessible name; the visible Field label lives outside this component. */
        ariaLabel?: string;
        /** Optional placeholder (e.g. "Plural (optional)"). */
        placeholder?: string;
        disabled?: boolean;
    } = $props();

    let dirty = $state(false);
    const errorId = $derived(`yt-tweaks-err-${path.replace(/[^a-z0-9]+/gi, "-")}`);

    const currentValue = $derived(store.getByPath(path) as string);

    const featureError = $derived(validation.getError(path));
    const valid = $derived(dirty ? !featureError : null);

    function onInput(e: Event): void {
        const input = e.target as HTMLInputElement;
        dirty = true;
        store.setByPath(path, input.value.trim());
    }

    function onBlur(e: Event): void {
        // * Keep the field in sync with the persisted value (external updates/undo).
        (e.target as HTMLInputElement).value = String(store.getByPath(path) ?? "");
    }

    function onKeydown(e: KeyboardEvent): void {
        // * v12: a clean field lets Escape bubble (panel/category ladder); a dirty or invalid
        //   field cancels the edit and stops propagation.
        if (e.key !== "Escape") return;
        const input = e.target as HTMLInputElement;
        const stored = String(store.getByPath(path) ?? "");
        if (input.value === stored && !featureError) return;
        input.value = stored;
        input.blur();
        e.preventDefault();
        e.stopPropagation();
    }
</script>

<input
    type="text"
    value={currentValue}
    data-field={path}
    aria-label={ariaLabel ?? path}
    placeholder={placeholder ?? ""}
    aria-invalid={featureError ? "true" : undefined}
    aria-describedby={featureError ? errorId : undefined}
    {disabled}
    class="yt-tweaks-input"
    class:invalid={valid === false}
    class:valid={valid === true}
    title={featureError?.message ?? ""}
    oninput={onInput}
    onblur={onBlur}
    onkeydown={onKeydown}
/>
{#if featureError}
    <span class="yt-tweaks-text-error" id={errorId} role="alert">{featureError.message}</span>
{/if}
