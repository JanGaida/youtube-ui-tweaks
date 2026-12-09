<script lang="ts">
    /**
     * Toast: single live region for transient messages and the optional undo action.
     * Pauses on hover/focus (WCAG 2.2.1); the store returns focus before removal.
     */
    import { toast } from "../stores/toast.svelte";
</script>

{#if toast.current}
    <div
        class="yt-tweaks-toast"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        onpointerenter={() => toast.pause()}
        onpointerleave={() => toast.resume()}
        onfocusin={() => toast.pause()}
        onfocusout={() => toast.resume()}
    >
        <span class="yt-tweaks-toast-msg">{toast.current.message}</span>
        {#if toast.current.actionLabel}
            <button type="button" class="yt-tweaks-toast-action" onclick={() => toast.runAction()}>
                {toast.current.actionLabel}
            </button>
        {/if}
    </div>
{/if}
