<script lang="ts">
    /**
     * Status bar: v12 footer — refresh, autosave speed, data/info utilities and the version pill.
     *
     * * The ready/autosave summary and the session-undo action live in the header
     *   (`HeaderStatus.svelte` plus the header action group); the footer keeps the refresh row,
     *   the compact speed control and the surfaces.
     * * Refresh and undo open an inline confirmation in the footer (same conditions as the
     *   reference: refresh only while dirty, undo only while the session differs; close only
     *   when the flush is blocked).
     * * While the reload feedback runs, the refresh row keeps the hover layer and its
     *   autorenew glyph turns once (`refreshing` prop, design-contracts.md).
     */
    import { tick } from "svelte";
    import Icon from "../components/Icon.svelte";
    import AutosaveButton from "../components/AutosaveButton.svelte";
    import { UI_ICONS } from "../icons";
    import { t } from "../i18n.svelte";

    export type StatusConfirmMode = "close" | "undo" | "refresh";

    let {
        confirmMode,
        surface,
        version,
        refreshing = false,
        inert = false,
        onCancelConfirm,
        onConfirm,
        onRequestRefresh,
        onOpenSurface,
        onCloseSurface,
    }: {
        /** Active inline confirmation (null = normal bar). */
        confirmMode: StatusConfirmMode | null;
        surface: "data" | "info" | null;
        version: string;
        /** True while the reload feedback runs (glyph spin + hover layer). */
        refreshing?: boolean;
        /** True while the command palette is open (background is inert). */
        inert?: boolean;
        onCancelConfirm: () => void;
        onConfirm: () => void;
        onRequestRefresh: () => void;
        onOpenSurface: (surface: "data" | "info") => void;
        onCloseSurface: () => void;
    } = $props();

    const confirmText = $derived(
        confirmMode === "refresh"
            ? t("status.refreshConfirm")
            : confirmMode === "undo"
              ? t("status.undoConfirm")
              : t("msg.confirmDiscard"),
    );
    const cancelLabel = $derived(confirmMode === "close" ? t("btn.keepEditing") : t("btn.cancel"));
    const confirmLabel = $derived(
        confirmMode === "close" ? t("btn.discard") : confirmMode === "undo" ? t("btn.undo") : t("btn.refresh"),
    );
    const confirmAction = $derived(
        confirmMode === "refresh" ? "refresh-confirm" : confirmMode === "undo" ? "undo-confirm" : "close-discard",
    );
    const cancelAction = $derived(
        confirmMode === "refresh" ? "refresh-cancel" : confirmMode === "undo" ? "undo-cancel" : "close-cancel",
    );

    let cancelEl: HTMLButtonElement | null = $state(null);

    $effect(() => {
        if (!confirmMode) return;
        tick().then(() => cancelEl?.focus({ preventScroll: true }));
    });
</script>

<footer
    class="yt-tweaks-statusbar"
    class:yt-tweaks-statusbar--confirm={confirmMode !== null}
    class:is-confirm={confirmMode !== null}
    {inert}
>
    {#if confirmMode}
        <span class="yt-tweaks-status-confirm-text">
            {confirmText}
        </span>
        <button
            type="button"
            class="yt-tweaks-btn yt-tweaks-btn--sm yt-tweaks-status-btn"
            bind:this={cancelEl}
            data-act={cancelAction}
            onclick={onCancelConfirm}
        >
            {cancelLabel}
        </button>
        <button
            type="button"
            class="yt-tweaks-btn yt-tweaks-btn--danger yt-tweaks-btn--sm yt-tweaks-status-btn is-danger"
            data-act={confirmAction}
            onclick={onConfirm}
        >
            <Icon path={UI_ICONS.warning} size={14} />
            {confirmLabel}
        </button>
    {:else}
        <div class="yt-tweaks-footnav">
            <button
                type="button"
                class="yt-tweaks-util-row"
                class:is-refreshing={refreshing}
                data-act="refresh"
                aria-label={t("btn.refresh")}
                aria-busy={refreshing ? "true" : undefined}
                onclick={onRequestRefresh}
            >
                <span class="yt-tweaks-util-icon"><Icon path={UI_ICONS.autorenew} size={16} filled /></span>
                <span class="yt-tweaks-util-name">{t("btn.refresh")}</span>
            </button>
            <AutosaveButton />
            <button
                type="button"
                class="yt-tweaks-util-row yt-tweaks-status-link"
                class:is-active={surface === "data"}
                data-act="surface-data"
                aria-current={surface === "data" ? "page" : undefined}
                onclick={() => (surface === "data" ? onCloseSurface() : onOpenSurface("data"))}
            >
                <span class="yt-tweaks-util-icon"><Icon path={UI_ICONS.transfer} size={16} /></span>
                <span class="yt-tweaks-util-name">{t("btn.data")}</span>
            </button>
            <button
                type="button"
                class="yt-tweaks-util-row yt-tweaks-status-link"
                class:is-active={surface === "info"}
                data-act="surface-info"
                aria-current={surface === "info" ? "page" : undefined}
                onclick={() => (surface === "info" ? onCloseSurface() : onOpenSurface("info"))}
            >
                <span class="yt-tweaks-util-icon"><Icon path={UI_ICONS.info} size={16} /></span>
                <span class="yt-tweaks-util-name">{t("btn.about")}</span>
                <span class="yt-tweaks-pill yt-tweaks-pill--sm">v{version}</span>
            </button>
        </div>
    {/if}
</footer>
