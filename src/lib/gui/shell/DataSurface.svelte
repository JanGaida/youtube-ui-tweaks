<script lang="ts">
    /**
     * Data surface: export/import the raw settings JSON (no envelope).
     * Import is preview-first: invalid/unknown typed values are ignored (defaults win)
     * and explained before anything is applied.
     */
    import { tick } from "svelte";
    import Icon from "../components/Icon.svelte";
    import { UI_ICONS } from "../icons";
    import { store } from "../../stores/settings.svelte";
    import {
        DEFAULT_SETTINGS,
        deepMergeSettings,
        isSettingsObject,
        migrateLegacySettings,
        type Settings,
    } from "../../core/settings";
    import { applySystemLayers } from "../../core/system-layers";
    import {
        allFieldEntries,
        getAtPath,
        setAtPath,
        validateFieldValue,
        type ValidationIssue,
    } from "../model/catalog-utils";
    import { getValidationMessage, t } from "../i18n.svelte";

    type Step = "idle" | "preview" | "error" | "success";

    interface Preview {
        fileName: string;
        valid: number;
        ignored: number;
        reasons: string[];
        merged: Settings;
    }

    let { onClose }: { onClose: () => void } = $props();

    /* * Plural paths share the owning field's metadata — import validation must not treat
         them as unknown leaves (they are text values validated against the same kind). */
    const fieldsByPath = new Map(
        allFieldEntries().flatMap((entry) => {
            const pairs: [string, (typeof entry)["field"]][] = [[entry.field.path, entry.field]];
            if (entry.field.pluralPath) pairs.push([entry.field.pluralPath, entry.field]);
            return pairs;
        }),
    );

    let step = $state<Step>("idle");
    let preview = $state<Preview | null>(null);
    let errorText = $state("");
    let successText = $state("");
    let exportText = $state("");
    let headingEl: HTMLHeadingElement | null = $state(null);
    let statusEl: HTMLParagraphElement | null = $state(null);
    let fileInput: HTMLInputElement | null = $state(null);
    let chooseEl: HTMLButtonElement | null = $state(null);

    const appVersion = $derived(typeof GM_info !== "undefined" ? (GM_info?.script?.version ?? "dev") : "dev");

    function flatten(value: unknown, prefix = "", out: Map<string, unknown> = new Map()): Map<string, unknown> {
        if (Array.isArray(value)) {
            if (prefix) out.set(prefix, value);
            return out;
        }
        if (value && typeof value === "object") {
            for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
                flatten(child, prefix ? `${prefix}.${key}` : key, out);
            }
            return out;
        }
        out.set(prefix, value);
        return out;
    }

    function isDynamicGuidePath(path: string): boolean {
        return path.startsWith("guide.entries.hidden.") || path.startsWith("guide.entries.groups.hidden.");
    }

    function issueFor(path: string, value: unknown): ValidationIssue | null {
        const field = fieldsByPath.get(path);
        if (field) return validateFieldValue(field, value);
        if (isDynamicGuidePath(path)) return typeof value === "boolean" ? null : { code: "boolean" };
        if (path === "guide.entries.order" || path === "guide.entries.groups.order") {
            return Array.isArray(value) && value.every((entry) => typeof entry === "string")
                ? null
                : { code: "stringArray" };
        }
        const def = getAtPath(DEFAULT_SETTINGS, path);
        if (def === undefined) return { code: "unknownKey" };
        if (Array.isArray(def)) return Array.isArray(value) ? null : { code: "array" };
        if (def && typeof def === "object") return value && typeof value === "object" ? null : { code: "object" };
        return typeof value === typeof def ? null : { code: "type", params: { type: typeof def } };
    }

    function focusStatus(): void {
        tick().then(() => statusEl?.focus({ preventScroll: true }));
    }

    function handleFile(file: File): void {
        file.text()
            .then((text) => {
                if (text.trim().length === 0) {
                    step = "error";
                    errorText = t("data.error.empty");
                    preview = null;
                    focusStatus();
                    return;
                }
                try {
                    parsePreview(file.name, text);
                } catch (error) {
                    step = "error";
                    errorText =
                        error instanceof SyntaxError
                            ? t("data.error.invalidJson")
                            : error instanceof Error
                              ? error.message
                              : String(error);
                    preview = null;
                    focusStatus();
                }
            })
            .catch((error) => {
                step = "error";
                errorText = error instanceof Error ? error.message : String(error);
                preview = null;
                focusStatus();
            });
    }

    function parsePreview(fileName: string, text: string): void {
        const parsed = JSON.parse(text);
        if (!isSettingsObject(parsed)) throw new Error(t("data.error.notObject"));
        migrateLegacySettings(parsed);
        const merged = deepMergeSettings(DEFAULT_SETTINGS, parsed) as Settings;
        const leaves = flatten(parsed);
        const reasons: string[] = [];
        let valid = 0;
        let ignored = 0;
        for (const [path, value] of leaves) {
            const issue = issueFor(path, value);
            if (issue) {
                ignored++;
                if (reasons.length < 8) {
                    const field = fieldsByPath.get(path);
                    reasons.push(`${field ? t(field.labelKey as never) : path}: ${getValidationMessage(issue)}`);
                }
                const def = getAtPath(DEFAULT_SETTINGS, path);
                if (def !== undefined) {
                    setAtPath(merged as unknown as Record<string, unknown>, path, structuredClone(def));
                } else if (isDynamicGuidePath(path)) {
                    setAtPath(merged as unknown as Record<string, unknown>, path, false);
                }
            } else {
                valid++;
            }
        }
        if (valid === 0) {
            step = "error";
            errorText = t("data.error.noValid");
            preview = null;
            focusStatus();
            return;
        }
        preview = { fileName, valid, ignored, reasons, merged };
        step = "preview";
        tick().then(() => headingEl?.focus({ preventScroll: true }));
    }

    function confirmImport(): void {
        if (!preview) return;
        try {
            store.importJson(JSON.stringify(preview.merged));
            // * Import is a whole-tree swap: the kill-switch/anonymize layers must follow the
            //   imported values (an explicit import also clears the autosave read lock).
            applySystemLayers(store.settings);
            successText = t("data.success", { applied: preview.valid, ignored: preview.ignored });
            step = "success";
            preview = null;
            focusStatus();
        } catch (error) {
            step = "error";
            errorText = error instanceof Error ? error.message : String(error);
            focusStatus();
        }
    }

    function cancelPreview(): void {
        step = "idle";
        preview = null;
        tick().then(() => chooseEl?.focus({ preventScroll: true }));
    }

    function onExport(): void {
        const json = store.exportJson();
        const blob = new Blob([json], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const fileName = `youtube-ui-tweaks-settings-v${appVersion}-${new Date().toISOString().slice(0, 10)}.json`;
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = fileName;
        anchor.click();
        URL.revokeObjectURL(url);
        exportText = t("data.export.status", { file: fileName });
    }

    function onRootKeydown(event: KeyboardEvent): void {
        if (event.key === "Escape" && step === "preview") {
            event.preventDefault();
            event.stopPropagation();
            cancelPreview();
        }
    }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div class="yt-tweaks-catpage" role="region" aria-label={t("data.title")} onkeydown={onRootKeydown}>
    <div class="yt-tweaks-catbar">
        <header class="yt-tweaks-cathead yt-tweaks-cathead--info">
            <button
                type="button"
                class="yt-tweaks-cat-back"
                data-act="surface-back"
                aria-label={t("nav.back")}
                onclick={onClose}
            >
                <Icon path={UI_ICONS.arrowBack} size={20} filled />
            </button>
            <h1 class="yt-tweaks-cat-title yt-tweaks-surface-title" tabindex="-1">
                {t("data.title")}
            </h1>
        </header>
    </div>

    <div class="yt-tweaks-page">
        <div class="yt-tweaks-data">
            <section class="yt-tweaks-card yt-tweaks-data-card">
                <div class="yt-tweaks-card-head">
                    <div class="yt-tweaks-card-headtext">
                        <h2 class="yt-tweaks-card-title">{t("data.export.title")}</h2>
                        <p class="yt-tweaks-card-desc">{t("data.export.desc")}</p>
                    </div>
                </div>
                <div class="yt-tweaks-card-body">
                    <div class="yt-tweaks-data-actions">
                        <button
                            type="button"
                            class="yt-tweaks-btn yt-tweaks-btn--primary yt-tweaks-data-btn"
                            data-act="export"
                            onclick={onExport}
                        >
                            <Icon path={UI_ICONS.export} size={14} />
                            {t("btn.export")}
                        </button>
                    </div>
                    {#if exportText}
                        <p class="yt-tweaks-data-status" role="status">{exportText}</p>
                    {/if}
                </div>
            </section>

            <section class="yt-tweaks-card yt-tweaks-data-card">
                <div class="yt-tweaks-card-head">
                    <div class="yt-tweaks-card-headtext">
                        <h2 class="yt-tweaks-card-title">{t("data.import.title")}</h2>
                        <p class="yt-tweaks-card-desc">{t("data.import.desc")}</p>
                    </div>
                </div>
                <div class="yt-tweaks-card-body">
                    {#if step === "idle" || step === "error"}
                        <p class="yt-tweaks-data-note">
                            <Icon path={UI_ICONS.warning} size={14} />
                            <span>{t("data.import.note")}</span>
                        </p>
                        <input
                            bind:this={fileInput}
                            class="yt-tweaks-file-input"
                            type="file"
                            accept="application/json,.json"
                            tabindex="-1"
                            onchange={(event) => {
                                const input = event.currentTarget as HTMLInputElement;
                                const file = input.files?.[0];
                                input.value = "";
                                if (file) handleFile(file);
                            }}
                        />
                        <div class="yt-tweaks-data-actions">
                            <button
                                type="button"
                                class="yt-tweaks-btn yt-tweaks-data-btn"
                                data-act="import-choose"
                                bind:this={chooseEl}
                                onclick={() => fileInput?.click()}
                            >
                                <Icon path={UI_ICONS.import} size={14} />
                                {t("btn.chooseFile")}
                            </button>
                        </div>
                        {#if step === "error"}
                            <p
                                class="yt-tweaks-data-status yt-tweaks-data-status--error"
                                tabindex="-1"
                                bind:this={statusEl}
                                role="alert"
                            >
                                {errorText}
                            </p>
                        {/if}
                    {:else if step === "preview" && preview}
                        <div class="yt-tweaks-import-preview">
                            <h3 class="yt-tweaks-import-preview-title" tabindex="-1" bind:this={headingEl}>
                                {t("data.preview.file", { file: preview.fileName })}
                            </h3>
                            <ul class="yt-tweaks-data-summary">
                                <li>{t("data.preview.valid", { n: preview.valid })}</li>
                                {#if preview.ignored > 0}
                                    <li>
                                        {t("data.preview.ignored", { n: preview.ignored })}
                                        {#if preview.reasons.length > 0}
                                            <ul class="yt-tweaks-import-reasons">
                                                {#each preview.reasons as reason (reason)}
                                                    <li>{reason}</li>
                                                {/each}
                                            </ul>
                                        {/if}
                                    </li>
                                {/if}
                            </ul>
                            <div class="yt-tweaks-data-actions">
                                <button
                                    type="button"
                                    class="yt-tweaks-btn yt-tweaks-btn--sm yt-tweaks-data-btn"
                                    data-act="import-cancel"
                                    onclick={cancelPreview}
                                >
                                    {t("btn.cancel")}
                                </button>
                                <button
                                    type="button"
                                    class="yt-tweaks-btn yt-tweaks-btn--danger yt-tweaks-btn--sm yt-tweaks-data-btn"
                                    data-act="import-confirm"
                                    onclick={confirmImport}
                                >
                                    <Icon path={UI_ICONS.warning} size={14} />
                                    {t("data.import.confirm")}
                                </button>
                            </div>
                        </div>
                    {:else if step === "success"}
                        <p
                            class="yt-tweaks-data-status yt-tweaks-data-status--success yt-tweaks-data-success"
                            tabindex="-1"
                            bind:this={statusEl}
                            role="status"
                        >
                            {successText}
                        </p>
                        <div class="yt-tweaks-data-actions">
                            <button
                                type="button"
                                class="yt-tweaks-btn yt-tweaks-data-btn"
                                data-act="import-again"
                                onclick={() => (step = "idle")}
                            >
                                {t("data.import.again")}
                            </button>
                        </div>
                    {/if}
                </div>
            </section>
        </div>
    </div>
</div>
