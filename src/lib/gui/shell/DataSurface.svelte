<script lang="ts">
    /**
     * Data surface: export/import the raw settings JSON (no envelope).
     * Import is preview-first: invalid/unknown typed values are ignored (defaults win)
     * and explained before anything is applied.
     */
    import { tick } from "svelte";
    import Icon from "../components/Icon.svelte";
    import { MATERIAL_ICONS, MATERIAL_ICON_VIEWBOX, UI_ICONS } from "../icons";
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
    type ImportMode = "file" | "text";

    interface Preview {
        source: string | null;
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
    let inputMode = $state<ImportMode>("text");
    let preview = $state<Preview | null>(null);
    let errorText = $state("");
    let importText = $state("");
    let exported = $state(false);
    let success = $state<{ applied: number; ignored: number } | null>(null);
    let headingEl: HTMLHeadingElement | null = $state(null);
    let statusEl: HTMLElement | null = $state(null);
    let fileInput: HTMLInputElement | null = $state(null);
    let chooseEl: HTMLButtonElement | null = $state(null);
    let textEl: HTMLTextAreaElement | null = $state(null);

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

    const settingCount = $derived(flatten(store.settings).size);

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

    function focusInput(): void {
        tick().then(() => {
            if (inputMode === "text") textEl?.focus({ preventScroll: true });
            else chooseEl?.focus({ preventScroll: true });
        });
    }

    function showError(message: string): void {
        step = "error";
        errorText = message;
        preview = null;
        focusStatus();
    }

    function errorMessage(error: unknown): string {
        return error instanceof SyntaxError
            ? t("data.error.invalidJson")
            : error instanceof Error
              ? error.message
              : String(error);
    }

    function handleFile(file: File): void {
        file.text()
            .then((text) => {
                if (text.trim().length === 0) {
                    showError(t("data.error.empty"));
                    return;
                }
                try {
                    parsePreview(file.name, text);
                } catch (error) {
                    showError(errorMessage(error));
                }
            })
            .catch((error) => showError(error instanceof Error ? error.message : String(error)));
    }

    function checkText(): void {
        if (importText.trim().length === 0) {
            showError(t("data.error.empty"));
            return;
        }
        try {
            parsePreview(null, importText);
        } catch (error) {
            showError(errorMessage(error));
        }
    }

    function parsePreview(source: string | null, text: string): void {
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
        preview = { source, valid, ignored, reasons, merged };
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
            success = { applied: preview.valid, ignored: preview.ignored };
            step = "success";
            preview = null;
            focusStatus();
        } catch (error) {
            showError(error instanceof Error ? error.message : String(error));
        }
    }

    function cancelPreview(): void {
        step = "idle";
        preview = null;
        errorText = "";
        focusInput();
    }

    function resetImport(): void {
        step = "idle";
        success = null;
        errorText = "";
        importText = "";
        focusInput();
    }

    function switchMode(mode: ImportMode): void {
        if (inputMode === mode) return;
        inputMode = mode;
        step = "idle";
        preview = null;
        errorText = "";
        success = null;
    }

    function onTextInput(): void {
        if (step === "error") {
            step = "idle";
            errorText = "";
        }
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
        exported = true;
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
        <div class="yt-tweaks-data" data-state={step} data-mode={inputMode}>
            <section class="yt-tweaks-card yt-tweaks-data-card">
                <div class="yt-tweaks-card-head">
                    <span class="yt-tweaks-data-cardicon" aria-hidden="true">
                        <Icon path={UI_ICONS.export} size={16} />
                    </span>
                    <div class="yt-tweaks-card-headtext">
                        <h2 class="yt-tweaks-card-title">{t("data.export.title")}</h2>
                        <p class="yt-tweaks-card-desc">{t("data.export.desc")}</p>
                    </div>
                </div>
                <div class="yt-tweaks-card-body">
                    <dl class="yt-tweaks-data-meta">
                        <div class="yt-tweaks-data-meta-row">
                            <dt class="yt-tweaks-data-meta-key">{t("data.export.version")}</dt>
                            <dd class="yt-tweaks-data-meta-val">
                                <span class="yt-tweaks-pill yt-tweaks-pill--sm">v{appVersion}</span>
                            </dd>
                        </div>
                        <div class="yt-tweaks-data-meta-row">
                            <dt class="yt-tweaks-data-meta-key">{t("data.export.scope")}</dt>
                            <dd class="yt-tweaks-data-meta-val">
                                {t("data.export.scopeValue", { n: settingCount })}
                            </dd>
                        </div>
                        <div class="yt-tweaks-data-meta-row">
                            <dt class="yt-tweaks-data-meta-key">{t("data.export.format")}</dt>
                            <dd class="yt-tweaks-data-meta-val">
                                <Icon path={MATERIAL_ICONS.fileJson} size={16} filled viewBox={MATERIAL_ICON_VIEWBOX} />
                                <span>JSON</span>
                            </dd>
                        </div>
                    </dl>
                    <div class="yt-tweaks-data-actions">
                        <button
                            type="button"
                            class="yt-tweaks-btn yt-tweaks-btn--primary yt-tweaks-data-btn"
                            data-act="export"
                            onclick={onExport}
                        >
                            <Icon path={UI_ICONS.floppy} size={14} />
                            {t("btn.export")}
                        </button>
                        {#if exported}
                            <div class="yt-tweaks-data-export-status" role="status">
                                <span class="yt-tweaks-pill is-ok">
                                    <Icon path={UI_ICONS.check} size={12} />
                                    {t("data.export.status")}
                                </span>
                            </div>
                        {/if}
                    </div>
                </div>
            </section>

            <section class="yt-tweaks-card yt-tweaks-data-card">
                <div class="yt-tweaks-card-head">
                    <span class="yt-tweaks-data-cardicon" aria-hidden="true">
                        <Icon path={UI_ICONS.import} size={16} />
                    </span>
                    <div class="yt-tweaks-card-headtext">
                        <h2 class="yt-tweaks-card-title">{t("data.import.title")}</h2>
                        <p class="yt-tweaks-card-desc">{t("data.import.desc")}</p>
                    </div>
                </div>
                <div class="yt-tweaks-card-body">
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

                    {#if step === "idle" || step === "error"}
                        <div class="yt-tweaks-data-mode-switch">
                            <div class="yt-tweaks-segfield" role="radiogroup" aria-label={t("data.import.mode.label")}>
                                <div class="yt-tweaks-segtrack">
                                    <div class="yt-tweaks-seginner">
                                        <label class="yt-tweaks-segopt" data-act="import-mode-file">
                                            <input
                                                type="radio"
                                                name="yt-import-mode"
                                                value="file"
                                                checked={inputMode === "file"}
                                                onchange={() => switchMode("file")}
                                            />
                                            <span class="yt-tweaks-segopt-label has-icon">
                                                <span class="yt-tweaks-segopt-icon" aria-hidden="true">
                                                    <Icon path={UI_ICONS.file} size={18} strokeWidth="1.8" />
                                                </span>
                                                <span class="yt-tweaks-segopt-stack">
                                                    <span class="yt-tweaks-segopt-text">
                                                        {t("data.import.mode.file")}
                                                    </span>
                                                </span>
                                            </span>
                                        </label>
                                        <label class="yt-tweaks-segopt" data-act="import-mode-text">
                                            <input
                                                type="radio"
                                                name="yt-import-mode"
                                                value="text"
                                                checked={inputMode === "text"}
                                                onchange={() => switchMode("text")}
                                            />
                                            <span class="yt-tweaks-segopt-label has-icon">
                                                <span class="yt-tweaks-segopt-icon" aria-hidden="true">
                                                    <Icon path={UI_ICONS.code} size={18} strokeWidth="1.8" />
                                                </span>
                                                <span class="yt-tweaks-segopt-stack">
                                                    <span class="yt-tweaks-segopt-text">
                                                        {t("data.import.mode.text")}
                                                    </span>
                                                </span>
                                            </span>
                                        </label>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {#if inputMode === "file"}
                            <div class="yt-tweaks-data-file">
                                <Icon path={UI_ICONS.file} size={16} />
                                <span class="yt-tweaks-data-file-name">{t("data.import.noFile")}</span>
                                <button
                                    type="button"
                                    class="yt-tweaks-btn yt-tweaks-btn--sm yt-tweaks-data-btn"
                                    data-act="import-choose"
                                    bind:this={chooseEl}
                                    onclick={() => fileInput?.click()}
                                >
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
                                    <Icon path={UI_ICONS.warning} size={14} />
                                    <span>{errorText}</span>
                                </p>
                            {/if}
                        {:else}
                            <textarea
                                class="yt-tweaks-data-textarea"
                                rows="6"
                                spellcheck="false"
                                aria-label={t("data.import.text.label")}
                                placeholder={t("data.import.text.placeholder")}
                                bind:value={importText}
                                bind:this={textEl}
                                oninput={onTextInput}></textarea>
                            <div class="yt-tweaks-data-actions">
                                <button
                                    type="button"
                                    class="yt-tweaks-btn yt-tweaks-btn--secondary yt-tweaks-data-btn"
                                    data-act="import-check-text"
                                    onclick={checkText}
                                >
                                    <Icon path={UI_ICONS.search} size={14} />
                                    {t("btn.checkPreview")}
                                </button>
                                {#if step === "error"}
                                    <span
                                        class="yt-tweaks-pill is-error"
                                        tabindex="-1"
                                        bind:this={statusEl}
                                        role="alert"
                                    >
                                        <Icon path={UI_ICONS.warning} size={14} />
                                        {errorText}
                                    </span>
                                {/if}
                            </div>
                        {/if}
                    {:else if step === "preview" && preview}
                        <div class="yt-tweaks-import-preview">
                            <div class="yt-tweaks-import-preview-head">
                                <h3 class="yt-tweaks-import-preview-title" tabindex="-1" bind:this={headingEl}>
                                    {t("data.preview.title")}
                                </h3>
                            </div>
                            <p class="yt-tweaks-data-preview-source">
                                {preview.source ?? t("data.preview.source.text")}
                            </p>
                            <div class="yt-tweaks-data-pills yt-tweaks-data-summary">
                                <span class="yt-tweaks-pill is-ok">
                                    {t("data.preview.validChip", { n: preview.valid })}
                                </span>
                                {#if preview.ignored > 0}
                                    <span class="yt-tweaks-pill is-warn">
                                        {t("data.preview.ignoredChip", { n: preview.ignored })}
                                    </span>
                                {/if}
                            </div>
                            {#if preview.reasons.length > 0}
                                <ul class="yt-tweaks-import-reasons">
                                    {#each preview.reasons as reason (reason)}
                                        <li>{reason}</li>
                                    {/each}
                                </ul>
                            {/if}
                            <div class="yt-tweaks-data-actions">
                                <button
                                    type="button"
                                    class="yt-tweaks-btn yt-tweaks-btn--secondary yt-tweaks-data-btn"
                                    data-act="import-cancel"
                                    onclick={cancelPreview}
                                >
                                    <Icon path={UI_ICONS.close} size={14} />
                                    {t("btn.cancel")}
                                </button>
                                <button
                                    type="button"
                                    class="yt-tweaks-btn yt-tweaks-btn--primary yt-tweaks-data-btn"
                                    data-act="import-confirm"
                                    onclick={confirmImport}
                                >
                                    <Icon path={UI_ICONS.import} size={14} />
                                    {t("data.import.confirm")}
                                </button>
                            </div>
                        </div>
                    {:else if step === "success" && success}
                        <div class="yt-tweaks-data-actions">
                            <button
                                type="button"
                                class="yt-tweaks-btn yt-tweaks-btn--secondary yt-tweaks-data-btn"
                                data-act="import-again"
                                onclick={resetImport}
                            >
                                <Icon path={UI_ICONS.import} size={14} />
                                {t("data.import.again")}
                            </button>
                            <div
                                class="yt-tweaks-data-success-chips yt-tweaks-data-success"
                                role="status"
                                tabindex="-1"
                                bind:this={statusEl}
                            >
                                <span class="yt-tweaks-pill is-ok">
                                    <Icon path={UI_ICONS.check} size={12} />
                                    {t("data.success.appliedChip", { n: success.applied })}
                                </span>
                                {#if success.ignored > 0}
                                    <span class="yt-tweaks-pill is-warn">
                                        {t("data.preview.ignoredChip", { n: success.ignored })}
                                    </span>
                                {/if}
                            </div>
                        </div>
                    {/if}
                </div>
            </section>
        </div>
    </div>
</div>
