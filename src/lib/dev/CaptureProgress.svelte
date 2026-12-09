<script lang="ts">
    // ─────────────────────────────────────────────────────────────────────────────
    // MARK: CaptureProgress — dev-only overlay showing batch capture status
    // ─────────────────────────────────────────────────────────────────────────────
    // * Svelte 5 runes-based component. Mounted in document.body (survives YouTube SPA nav —
    //   body is not wiped by SPA route changes, unlike #content).
    // * Owns its reactive state internally. CaptureOverlay (capture.ts) calls the exported
    //   imperative methods (update/failAll/done), which mutate the internal $state.

    import { untrack } from "svelte";

    /** Status of a single selection in the capture batch. */
    export interface SelectionStatus {
        id: string;
        label: string;
        state: "pending" | "navigating" | "capturing" | "ok" | "fail" | "blocked";
        filename: string | null;
        reason: string | null;
    }

    /** Overlay rows passed at mount time (one per resolved selection). */
    let {
        items,
        transport,
        onClose,
    }: {
        items: { id: string; label: string }[];
        transport: "ingest" | "download";
        onClose: () => void;
    } = $props();

    // * Internal reactive state — owned by this component. items is captured once at mount
    //   (the selection is fixed for the run — untrack silences the svelte-check warning).
    let statuses = $state<SelectionStatus[]>(
        // eslint-disable-next-line svelte/no-unnecessary-untrack -- intentional one-time capture
        untrack(() =>
            items.map((item) => ({
                id: item.id,
                label: item.label,
                state: "pending" as const,
                filename: null,
                reason: null,
            })),
        ),
    );
    let doneFlag = $state(false);

    const ICONS: Record<SelectionStatus["state"], string> = {
        pending: "⏳",
        navigating: "🔄",
        capturing: "💾",
        ok: "✅",
        fail: "❌",
        blocked: "⛔",
    };

    let completed = $derived(
        statuses.filter((s) => s.state === "ok" || s.state === "fail" || s.state === "blocked").length,
    );
    let progressPct = $derived(statuses.length > 0 ? Math.round((completed / statuses.length) * 100) : 0);
    let okCount = $derived(statuses.filter((s) => s.state === "ok").length);
    let blockedCount = $derived(statuses.filter((s) => s.state === "blocked").length);
    let allOk = $derived(doneFlag && okCount === statuses.length && statuses.length > 0);

    // ─── Imperative API (called by CaptureOverlay in capture.ts) ───
    export function update(
        id: string,
        state: SelectionStatus["state"],
        filename: string | null = null,
        reason: string | null = null,
    ): void {
        const entry = statuses.find((s) => s.id === id);
        if (!entry) return;
        entry.state = state;
        if (filename !== null) entry.filename = filename;
        if (reason !== null) entry.reason = reason;
    }
    export function failAll(reason: string): void {
        for (const entry of statuses) {
            entry.state = "fail";
            entry.reason = reason;
        }
    }
    export function done(): void {
        doneFlag = true;
    }
</script>

<div
    style="position:fixed;top:16px;right:16px;z-index:2147483647;width:400px;max-width:95vw;background:#0f0f0f;color:#f1f1f1;border-radius:12px;box-shadow:0 10px 40px rgba(0,0,0,0.6);font-family:Roboto,Arial,sans-serif;font-size:13px;overflow:hidden;"
>
    <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;background:#212121;">
        <span style="font-weight:600;font-size:14px;">{allOk ? "Capture done" : "Fixture Capture"}</span>
        {#if doneFlag}
            <button
                style="background:transparent;border:0;color:#f1f1f1;font-size:16px;cursor:pointer;padding:2px 6px;border-radius:6px;"
                onclick={onClose}
                title="Close"
            >
                ✕
            </button>
        {/if}
    </div>

    <div style="padding:12px 16px;">
        <div style="display:flex;justify-content:space-between;margin-bottom:6px;">
            <span style="color:#aaa;font-size:12px;">{completed}/{statuses.length} done</span>
            <span style="color:#aaa;font-size:12px;">{transport === "ingest" ? "Ingest" : "Download"}</span>
        </div>
        <div style="height:6px;background:#303030;border-radius:3px;overflow:hidden;">
            <div
                style="height:100%;background:{doneFlag && (blockedCount > 0 || okCount < statuses.length)
                    ? '#f5a623'
                    : '#3ea6ff'};border-radius:3px;transition:width 0.3s ease;width:{progressPct}%;"
            ></div>
        </div>
    </div>

    <div style="padding:0 16px 8px;max-height:50vh;overflow:auto;">
        {#each statuses as s (s.id)}
            <div style="padding:4px 0;font-size:12px;">
                <div style="display:flex;align-items:center;gap:8px;">
                    <span style="font-size:14px;flex-shrink:0;">{ICONS[s.state]}</span>
                    <span style="flex:1;color:{s.state === 'fail' || s.state === 'blocked' ? '#f5a623' : '#f1f1f1'};"
                        >{s.label}</span
                    >
                    <span
                        style="color:#777;font-size:11px;text-align:right;max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"
                    >
                        {#if s.state === "ok" && s.filename}
                            {s.filename}
                        {:else if s.state === "blocked"}
                            blocked
                        {:else if s.state === "fail"}
                            failed
                        {:else if s.state === "navigating"}
                            navigating…
                        {:else if s.state === "capturing"}
                            capture…
                        {:else}
                            —
                        {/if}
                    </span>
                </div>
                {#if s.reason}
                    <div style="margin-left:22px;color:#777;font-size:11px;line-height:1.4;">{s.reason}</div>
                {/if}
            </div>
        {/each}
    </div>

    {#if doneFlag}
        <div
            style="padding:12px 16px;background:#212121;border-top:1px solid #303030;font-size:12px;color:#aaa;line-height:1.6;"
        >
            {#if allOk}
                <div style="font-weight:600;color:#3ea6ff;margin-bottom:4px;">Next steps:</div>
                {#if transport === "ingest"}
                    Fixtures were written directly to <code style="color:#f1f1f1;">src/lib/core/__fixtures__/</code>.
                    The launcher runs the fixture tests automatically.
                {:else}
                    Move downloads to <code style="color:#f1f1f1;">src/lib/core/__fixtures__/</code> (overwrite), then
                    <code style="color:#f1f1f1;">npm test</code>.
                {/if}
            {:else if statuses.length === 0}
                <div style="font-weight:600;color:#f5a623;margin-bottom:4px;">Catalog not loaded:</div>
                Check the server/catalog — nothing was written.
            {:else}
                <div style="font-weight:600;color:#f5a623;margin-bottom:4px;">
                    {okCount}/{statuses.length} OK, {blockedCount} blocked — check the reasons above.
                </div>
                {#if transport === "ingest"}
                    Blocked scenes: satisfy the prerequisite in the browser and reselect.
                {:else}
                    Move downloads to <code style="color:#f1f1f1;">__fixtures__/</code>.
                {/if}
            {/if}
        </div>
    {/if}
</div>
