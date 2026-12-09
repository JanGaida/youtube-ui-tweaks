<script lang="ts">
    /**
     * Info surface: v12 catbar + the About content (version, status, changelog, GitHub link).
     */
    import Icon from "../components/Icon.svelte";
    import { UI_ICONS } from "../icons";
    import AboutTab from "../tabs/AboutTab.svelte";
    import { t } from "../i18n.svelte";
    import type { DebugStats } from "../types";

    let { onClose, stats }: { onClose: () => void; stats: DebugStats } = $props();
</script>

<div class="yt-tweaks-catpage">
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
            <h1 class="yt-tweaks-cat-title yt-tweaks-surface-title" tabindex="-1">{t("about.title")}</h1>
        </header>
    </div>
    <div class="yt-tweaks-page">
        <div class="yt-tweaks-info">
            <AboutTab {stats} />
        </div>
    </div>
</div>
