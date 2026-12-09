<script lang="ts">
    /**
     * About status card: live userscript diagnostics as a quiet KPI hero (design-contracts.md).
     *
     * All ten legacy status values remain, regrouped into:
     * hero counters (active features, shortened texts, hidden elements), on/off signals
     * (tweaks, anonymize, CSS, observer) and page context (level, locale, page).
     * Tones come from the structured `DebugStats` snapshot, never from localized text.
     */
    import { t, type TranslationKey } from "../i18n.svelte";
    import type { DebugStats, StatusContextId, StatusSignalId } from "../types";

    let { stats }: { stats: DebugStats } = $props();

    const SIGNAL_LABELS: Record<StatusSignalId, TranslationKey> = {
        tweaks: "status.tweaksEnabled",
        anonymize: "status.anonymize",
        css: "status.cssMounted",
        observer: "status.observer",
    };

    const CONTEXT_LABELS: Record<StatusContextId, TranslationKey> = {
        level: "status.activeLevel",
        locale: "status.locale",
        page: "status.page",
    };
</script>

<section class="yt-tweaks-card yt-tweaks-stat-card" aria-labelledby="yt-tweaks-stat-title">
    <header class="yt-tweaks-card-head">
        <div class="yt-tweaks-card-headtext">
            <h2 class="yt-tweaks-card-title yt-tweaks-stat-cardtitle" id="yt-tweaks-stat-title">
                {t("about.status.title")}
            </h2>
            <p class="yt-tweaks-card-desc">{t("about.status.desc")}</p>
        </div>
        <span
            class="yt-tweaks-card-meta yt-tweaks-stat-live"
            title={t("about.status.liveHint")}
            aria-label={t("about.status.liveHint")}
        >
            <span class="yt-tweaks-stat-livedot" aria-hidden="true"></span>
        </span>
    </header>
    <div class="yt-tweaks-card-body yt-tweaks-stat-body">
        <div class="yt-tweaks-stat-hero">
            <div class="yt-tweaks-stat-kpi yt-tweaks-stat-kpi--hero">
                <b class="yt-tweaks-stat-value yt-tweaks-stat-value--hero">{stats.activeFeatures}</b>
                <span class="yt-tweaks-stat-label">{t("status.activeFeatures")}</span>
                <span class="yt-tweaks-stat-hint">{t("about.status.heroHint")}</span>
            </div>
            <div class="yt-tweaks-stat-kpi">
                <b class="yt-tweaks-stat-value">{stats.textsShortened}</b>
                <span class="yt-tweaks-stat-label">{t("status.textsShortened")}</span>
            </div>
            <div class="yt-tweaks-stat-kpi">
                <b class="yt-tweaks-stat-value">{stats.elementsHidden}</b>
                <span class="yt-tweaks-stat-label">{t("status.elementsHidden")}</span>
            </div>
        </div>

        <div class="yt-tweaks-stat-signals">
            {#each stats.signals as signal (signal.id)}
                <span class="yt-tweaks-stat-signal" class:is-on={signal.on}>
                    <span class="yt-tweaks-stat-dot" aria-hidden="true"></span>
                    <span class="yt-tweaks-stat-signal-label">{t(SIGNAL_LABELS[signal.id])}</span>
                    <b class="yt-tweaks-stat-signal-value">{signal.value}</b>
                </span>
            {/each}
        </div>

        <div class="yt-tweaks-stat-context">
            {#each stats.context as item (item.id)}
                <span class="yt-tweaks-stat-contextitem">
                    <span class="yt-tweaks-stat-contextlabel">{t(CONTEXT_LABELS[item.id])}</span>
                    <b class="yt-tweaks-stat-tag">{item.value}</b>
                </span>
            {/each}
        </div>
    </div>
</section>
