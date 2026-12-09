<script lang="ts">
    /**
     * Start page: the 10 navigable categories as cards (replaces the sidebar).
     * Each card shows a schematic scene of the affected YouTube region, the category
     * icon + description, and the change tag.
     */
    import { CATEGORIES, type CategoryId } from "../navigation/categories";
    import { CAT_ICONS, CHEVRON_PATH } from "../icons";
    import Icon from "../components/Icon.svelte";
    import { t, type TranslationKey } from "../i18n.svelte";
    import CatPreview from "./previews/CatPreview.svelte";
    import { fitScene } from "./previews/fit-scene";

    let { onOpen }: { onOpen: (catId: CategoryId) => void } = $props();

    const DESCRIPTION_KEYS: Record<string, TranslationKey> = {
        "video-item": "start.video-item.desc",
        menubar: "start.menubar.desc",
        "guide-sidebar": "start.guide-sidebar.desc",
        "feed-chips": "start.feed-chips.desc",
        startpage: "start.startpage.desc",
        history: "start.history.desc",
        "watch-page": "start.watch-page.desc",
        "ads-promotions": "start.ads-promotions.desc",
        custom: "start.custom.desc",
        system: "start.system.desc",
    };

    /** Short label on the scene: names the one change the diagram outlines. */
    const PREVIEW_TAGS: Record<string, TranslationKey> = {
        "video-item": "start.video-item.tag",
        menubar: "start.menubar.tag",
        "guide-sidebar": "start.guide-sidebar.tag",
        "feed-chips": "start.feed-chips.tag",
        startpage: "start.startpage.tag",
        history: "start.history.tag",
        "watch-page": "start.watch-page.tag",
        "ads-promotions": "start.ads-promotions.tag",
        custom: "start.custom.tag",
        system: "start.system.tag",
    };

    const categories = $derived(CATEGORIES.filter((category) => category.id !== "about"));
</script>

<section class="yt-tweaks-page yt-tweaks-page--atelier yt-tweaks-start">
    <header class="yt-tweaks-start-head">
        <h1 class="yt-tweaks-start-title" tabindex="-1">{t("start.title")}</h1>
        <p class="yt-tweaks-start-sub">{t("start.subtitle")}</p>
    </header>

    <div class="yt-tweaks-cats">
        {#each categories as category (category.id)}
            <button
                type="button"
                class="yt-tweaks-cat-card"
                data-act="cat-open"
                data-cat={category.id}
                onclick={() => onOpen(category.id)}
            >
                <span class="yt-tweaks-cat-media" aria-hidden="true">
                    <span class="yt-tweaks-cat-scene" use:fitScene><CatPreview cat={category.id} /></span>
                </span>
                <span class="yt-tweaks-cat-body">
                    <span class="yt-tweaks-cat-icon" aria-hidden="true">
                        <Icon path={CAT_ICONS[category.id]} size={18} />
                    </span>
                    <span class="yt-tweaks-cat-text">
                        <span class="yt-tweaks-cat-namerow">
                            <span class="yt-tweaks-cat-name">{t(category.labelKey as never)}</span>
                        </span>
                        <span class="yt-tweaks-cat-desc">{t(DESCRIPTION_KEYS[category.id])}</span>
                        <span class="yt-tweaks-cat-meta">
                            <span class="yt-tweaks-cat-tag">{t(PREVIEW_TAGS[category.id])}</span>
                        </span>
                    </span>
                    <span class="yt-tweaks-cat-chev" aria-hidden="true">
                        <Icon path={CHEVRON_PATH} size={16} />
                    </span>
                </span>
            </button>
        {/each}
    </div>
</section>
