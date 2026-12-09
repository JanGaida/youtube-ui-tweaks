<script lang="ts">
    /**
     * About content: version (GM_info), author, repository, license, build provenance and
     * the changelog as release cards — v12 cards.
     * ! Metadata must be kept in sync with the `vite.config.ts` userscript block.
     */
    import Icon from "../components/Icon.svelte";
    import StatusCard from "../components/StatusCard.svelte";
    import { EXTERNAL_ICON, MATERIAL_ICON_VIEWBOX, MATERIAL_ICONS, SUB_ICONS, UI_ICONS } from "../icons";
    import {
        changelogFor,
        decodeChangelog,
        formatReleaseDate,
        parseChangelog,
        releaseCounts,
        type ChangelogGroup,
        type ChangelogType,
    } from "../about-changelog";
    import { getGuiLocale, t, type TranslationKey } from "../i18n.svelte";
    import log, { isDebugEnabled, SCOPES } from "../../core/log";
    import { toast } from "../stores/toast.svelte";
    import type { DebugStats } from "../types";

    let { stats }: { stats: DebugStats } = $props();

    // * GM_info fields read beyond the typed subset (diagnostic snapshot only — optional
    //   per the Tampermonkey docs, absent under some handlers).
    interface ScriptInfo {
        version?: string;
        name?: string;
        namespace?: string | null;
        header?: string | null;
        fileURL?: string | null;
        updateURL?: string | null;
        downloadURL?: string | null;
        lastModified?: number;
    }
    interface GMInfoSnapshot {
        scriptHandler?: string;
        version?: string;
        script?: ScriptInfo;
    }

    // * Version: the userscript header version — `GM_info.script.version` is REQUIRED
    //   in the Tampermonkey GM_info type and carries the header @version; the top-level
    //   `GM_info.version` is optional and observed to return the script-handler (TM
    //   extension) version on some TM builds (5.5.0) — fall back to it only when the
    //   handler exposes no script object (e2e polyfill). See ADR 0010.
    const VERSION =
        typeof GM_info !== "undefined" ? (GM_info.script?.version ?? GM_info.version ?? "unknown") : "unknown";
    const AUTHOR = "Jan Gaida";
    const REPOSITORY_URL = "https://github.com/JanGaida/youtube-ui-tweaks";
    const REPOSITORY_LABEL = "youtube-ui-tweaks";
    const LICENSE = "GPL-3.0";
    const LICENSE_URL = `${REPOSITORY_URL}/blob/main/LICENSE`;
    const CHANGELOG_URL = `${REPOSITORY_URL}/blob/main/CHANGELOG.md`;

    // * Build provenance baked in by vite.config.ts (design-contracts.md). `unknown` means the build
    //   ran outside a git checkout — the commit link is hidden, the hash stays copyable.
    const BUILD_SHA = __BUILD_SHA__;
    const BUILD_DATE = __BUILD_DATE__;
    const COMMIT_URL = `${REPOSITORY_URL}/commit/${BUILD_SHA}`;
    const COMMIT_LINKABLE = /^[0-9a-f]{7,40}$/i.test(BUILD_SHA);

    const changelog = parseChangelog(decodeChangelog(__CHANGELOG_B64__));
    const entry = changelogFor(changelog, VERSION);
    const mismatch = entry !== undefined && entry.version !== VERSION;
    const locale = $derived(getGuiLocale() === "de" ? "de-DE" : "en-US");

    const TYPE_LABELS: Record<ChangelogType, TranslationKey> = {
        feat: "about.changelogType.features",
        fix: "about.changelogType.fixes",
        perf: "about.changelogType.performance",
        revert: "about.changelogType.reverts",
        docs: "about.changelogType.docs",
        other: "about.changelogType.other",
    };

    const GROUP_ICONS: Record<ChangelogType, { path: string; viewBox: string }> = {
        feat: { path: MATERIAL_ICONS.add, viewBox: MATERIAL_ICON_VIEWBOX },
        fix: { path: MATERIAL_ICONS.bugReport, viewBox: MATERIAL_ICON_VIEWBOX },
        perf: { path: MATERIAL_ICONS.bolt, viewBox: MATERIAL_ICON_VIEWBOX },
        revert: { path: UI_ICONS.undo, viewBox: "0 0 24 24" },
        docs: { path: MATERIAL_ICONS.developerGuide, viewBox: MATERIAL_ICON_VIEWBOX },
        other: { path: MATERIAL_ICONS.info, viewBox: MATERIAL_ICON_VIEWBOX },
    };

    function versionLabel(version: string): string {
        return /^v/i.test(version) ? version : `v${version}`;
    }

    /** Known groups use the localized label; unknown sections keep their original title. */
    function groupLabel(group: ChangelogGroup): string {
        return group.type === "other" ? (group.label ?? "") : t(TYPE_LABELS[group.type]);
    }

    function typeLabel(type: ChangelogType): string {
        return t(TYPE_LABELS[type]);
    }

    async function copyBuildSha(): Promise<void> {
        try {
            await navigator.clipboard.writeText(BUILD_SHA);
            log.debug(SCOPES.GUI, "build sha copied", { sha: BUILD_SHA });
            toast.show(t("about.buildCopied"));
        } catch (error) {
            log.warn(SCOPES.GUI, "build sha copy failed", { error: String(error) });
            toast.show(t("about.buildCopyFailed"));
        }
    }

    // * Diagnostic snapshot when the About surface opens (debug-gated, ADR 0005).
    $effect(() => {
        if (!isDebugEnabled()) return;
        const gm = typeof GM_info !== "undefined" ? (GM_info as Partial<GMInfoSnapshot>) : null;
        const payload = {
            panelVersion: VERSION,
            panelVersionSource:
                gm?.script?.version !== undefined
                    ? "GM_info.script.version"
                    : gm?.version !== undefined
                      ? "GM_info.version (fallback)"
                      : "none",
            changelogBuildEntry: entry?.version ?? null,
            mismatch,
            buildSha: BUILD_SHA,
            buildDate: BUILD_DATE,
            gmInfo: {
                scriptHandler: gm?.scriptHandler,
                version_topLevel: gm?.version,
                script_version: gm?.script?.version,
                script_name: gm?.script?.name,
                script_namespace: gm?.script?.namespace,
                script_header: gm?.script?.header,
                script_fileURL: gm?.script?.fileURL,
                script_updateURL: gm?.script?.updateURL,
                script_downloadURL: gm?.script?.downloadURL,
                script_lastModified: gm?.script?.lastModified,
            },
            serialized: JSON.stringify(gm, null, 2),
        };
        log.debug(SCOPES.GUI, "GM_info snapshot (About opened)", { feature: "about", ...payload });
    });
</script>

<div class="yt-tweaks-info-stack">
    <section class="yt-tweaks-card yt-tweaks-info-card">
        <header class="yt-tweaks-card-head">
            <div class="yt-tweaks-card-headtext">
                <h2 class="yt-tweaks-card-title yt-tweaks-info-cardtitle">{t("about.general.title")}</h2>
                <p class="yt-tweaks-card-desc">{t("about.general.desc")}</p>
            </div>
        </header>
        <div class="yt-tweaks-card-body yt-tweaks-info-rows">
            <div class="yt-tweaks-info-row">
                <span class="yt-tweaks-info-key">{t("about.version")}</span>
                <span class="yt-tweaks-info-val">
                    <span class="yt-tweaks-pill">v{VERSION}</span>
                </span>
            </div>
            <div class="yt-tweaks-info-row">
                <span class="yt-tweaks-info-key">{t("about.author")}</span>
                <span class="yt-tweaks-info-val">{AUTHOR}</span>
            </div>
            <div class="yt-tweaks-info-row">
                <span class="yt-tweaks-info-key">{t("about.repository")}</span>
                <span class="yt-tweaks-info-val">
                    <a class="yt-tweaks-info-link" href={REPOSITORY_URL} target="_blank" rel="noreferrer">
                        <Icon path={SUB_ICONS.github} size={14} filled />
                        {REPOSITORY_LABEL}
                    </a>
                </span>
            </div>
            <div class="yt-tweaks-info-row">
                <span class="yt-tweaks-info-key">{t("about.license")}</span>
                <span class="yt-tweaks-info-val">
                    <a class="yt-tweaks-info-link" href={LICENSE_URL} target="_blank" rel="noreferrer">
                        <Icon path={MATERIAL_ICONS.balance} viewBox={MATERIAL_ICON_VIEWBOX} size={14} filled />
                        {LICENSE}
                    </a>
                </span>
            </div>
            <div class="yt-tweaks-info-row">
                <span class="yt-tweaks-info-key">{t("about.build")}</span>
                <span class="yt-tweaks-info-val yt-tweaks-info-build">
                    <code class="yt-tweaks-info-code">{BUILD_SHA}</code>
                    <button
                        type="button"
                        class="yt-tweaks-info-iconbtn"
                        data-act="build-copy"
                        aria-label={t("about.buildCopy")}
                        title={t("about.buildCopy")}
                        onclick={copyBuildSha}
                    >
                        <Icon path={MATERIAL_ICONS.contentCopy} viewBox={MATERIAL_ICON_VIEWBOX} size={14} filled />
                    </button>
                    {#if COMMIT_LINKABLE}
                        <a
                            class="yt-tweaks-info-iconbtn"
                            href={COMMIT_URL}
                            target="_blank"
                            rel="noreferrer"
                            data-act="build-commit"
                            aria-label={t("about.buildView")}
                            title={t("about.buildView")}
                        >
                            <Icon path={MATERIAL_ICONS.openInNew} viewBox={MATERIAL_ICON_VIEWBOX} size={14} filled />
                        </a>
                    {/if}
                </span>
            </div>
            <div class="yt-tweaks-info-row">
                <span class="yt-tweaks-info-key">{t("about.buildDate")}</span>
                <span class="yt-tweaks-info-val">{BUILD_DATE}</span>
            </div>
        </div>
    </section>

    <StatusCard {stats} />

    {#if entry}
        <section class="yt-tweaks-card yt-tweaks-cl-card">
            <header class="yt-tweaks-card-head">
                <h2 class="yt-tweaks-card-title yt-tweaks-cl-cardtitle">{t("about.changelog")}</h2>
            </header>
            {#if mismatch}
                <p class="yt-tweaks-cl-mismatch">{t("about.changelogMismatch")}</p>
            {/if}
            <div class="yt-tweaks-cl">
                {#each changelog as release (release.version)}
                    <details class="yt-tweaks-cl-release" class:is-current={release === entry}>
                        <summary class="yt-tweaks-cl-head">
                            <span class="yt-tweaks-cl-version">{versionLabel(release.version)}</span>
                            {#if release.date}
                                <time class="yt-tweaks-cl-date" datetime={release.date}>
                                    {formatReleaseDate(release.date, locale)}
                                </time>
                            {/if}
                            {#if release === entry}
                                <span class="yt-tweaks-cl-current">{t("about.changelogCurrent")}</span>
                            {/if}
                            <span class="yt-tweaks-cl-side">
                                <span class="yt-tweaks-cl-counts">
                                    {#each releaseCounts(release) as counter (counter.type)}
                                        <span
                                            class="yt-tweaks-cl-count"
                                            aria-label={`${typeLabel(counter.type)}: ${counter.count}`}
                                            title={`${typeLabel(counter.type)}: ${counter.count}`}
                                        >
                                            <span
                                                class="yt-tweaks-cl-dot yt-tweaks-cl-dot--{counter.type}"
                                                aria-hidden="true"
                                            ></span>{counter.count}
                                        </span>
                                    {/each}
                                </span>
                                <span class="yt-tweaks-cl-chevron" aria-hidden="true"></span>
                            </span>
                        </summary>
                        <div class="yt-tweaks-cl-body">
                            {#each release.groups as group (group.type + (group.label ?? ""))}
                                <div class="yt-tweaks-cl-group yt-tweaks-cl-tone--{group.type}">
                                    <div class="yt-tweaks-cl-grouphead">
                                        <span class="yt-tweaks-cl-grouptitle">
                                            <Icon
                                                path={GROUP_ICONS[group.type].path}
                                                viewBox={GROUP_ICONS[group.type].viewBox}
                                                size={14}
                                                filled
                                            />
                                            {groupLabel(group)}
                                        </span>
                                        <span class="yt-tweaks-cl-groupcount">{group.items.length}</span>
                                    </div>
                                    <ul class="yt-tweaks-cl-notes">
                                        {#each group.items as item, itemIndex (itemIndex)}
                                            <li class="yt-tweaks-cl-note">
                                                {#if item.scope}
                                                    <span class="yt-tweaks-cl-scope">{item.scope}</span>
                                                {/if}
                                                {#each item.nodes as node, nodeIndex (nodeIndex)}
                                                    {#if node.kind === "link"}
                                                        <a
                                                            class="yt-tweaks-cl-link"
                                                            href={node.href}
                                                            target="_blank"
                                                            rel="noreferrer">{node.text}</a
                                                        >
                                                    {:else if node.kind === "code"}
                                                        <code>{node.text}</code>
                                                    {:else if node.kind === "strong"}
                                                        <strong>{node.text}</strong>
                                                    {:else}
                                                        {node.text}
                                                    {/if}
                                                {/each}
                                            </li>
                                        {/each}
                                    </ul>
                                </div>
                            {/each}
                        </div>
                    </details>
                {/each}
            </div>
            <div class="yt-tweaks-cl-footer">
                <a class="yt-tweaks-cl-full" href={CHANGELOG_URL} target="_blank" rel="noreferrer">
                    <Icon path={EXTERNAL_ICON} size={12} />
                    {t("about.changelogFull")}
                </a>
            </div>
        </section>
    {/if}
</div>
