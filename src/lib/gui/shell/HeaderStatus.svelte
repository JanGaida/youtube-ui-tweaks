<script lang="ts">
    /**
     * Header status cluster — ready marker plus the autosave segment and conflict hint.
     *
     * * Refresh lives in the footer status bar; session undo lives in the header action group.
     * * The autosave segment shows exactly one of pending (ring + count), paused (full ring +
     *   reason), applied (save glyph + 24-hour timestamp) or the boot "saved" label.
     */
    import AutosaveIndicator from "../components/AutosaveIndicator.svelte";
    import { store } from "../../stores/settings.svelte";
    import { autosave } from "../../stores/autosave.svelte";
    import { countChanges } from "../../core/settings-diff";
    import { t } from "../i18n.svelte";

    /** Leaf-granular pending-change count (0 = nothing to persist). */
    const changesCount = $derived(store.dirty ? countChanges(store.savedSettings, store.settings) : 0);
    const pendingText = $derived(
        changesCount === 0
            ? t("autosave.pending")
            : changesCount === 1
              ? t("autosave.pending.one")
              : t("autosave.pending.other", { n: changesCount }),
    );

    // * Literal unions — with the satisfies-typed dictionaries these are checked against
    //   TranslationKey at compile time (no casts needed anymore).
    const pausedLabel = $derived(
        autosave.pausedReason === "read"
            ? ("autosave.paused.read" as const)
            : autosave.pausedReason === "write"
              ? ("autosave.paused.write" as const)
              : ("autosave.paused.invalid" as const),
    );
    const pausedHint = $derived(
        autosave.pausedReason === "read"
            ? ("autosave.paused.read.hint" as const)
            : autosave.pausedReason === "write"
              ? ("autosave.paused.write.hint" as const)
              : ("autosave.paused.invalid.hint" as const),
    );

    /** Fixed 24-hour clock (HH:MM) for the applied timestamp, independent of the locale. */
    function clock(ts: number): string {
        return new Date(ts).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23",
        });
    }

    const stateLabel = $derived.by(() => {
        if (autosave.phase === "pending") return pendingText;
        if (autosave.phase === "paused") return t(pausedLabel);
        if (autosave.lastAppliedAt !== null) {
            return t("autosave.applied", { time: clock(autosave.lastAppliedAt) });
        }
        return t("status.saved");
    });

    const stateTitle = $derived.by(() => {
        if (autosave.phase === "paused") return t(pausedHint);
        if (autosave.phase === "pending") return pendingText;
        if (autosave.lastAppliedAt !== null) {
            return t("autosave.applied", { time: clock(autosave.lastAppliedAt) });
        }
        return t("status.saved");
    });
</script>

<div class="yt-tweaks-header-status">
    <span class="yt-tweaks-status-ready" title={t("status.ready")}>
        <span class="yt-tweaks-status-dot" aria-hidden="true">●</span>
        <span class="yt-tweaks-status-ready-label">{t("status.ready")}</span>
    </span>
    <span
        class="yt-tweaks-status-state"
        class:is-paused={autosave.phase === "paused"}
        data-act="autosave-state"
        data-phase={autosave.phase}
        title={stateTitle}
        aria-live="polite"
    >
        <AutosaveIndicator />
        <span class="yt-tweaks-status-label">{stateLabel}</span>
    </span>
    {#if autosave.remoteConflict}
        <span class="yt-tweaks-status-conflict" title={t("autosave.remoteConflict.hint")}>
            {t("autosave.remoteConflict")}
        </span>
    {/if}
</div>
