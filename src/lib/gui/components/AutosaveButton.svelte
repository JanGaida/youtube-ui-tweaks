<script lang="ts">
    /**
     * Autosave speed control — labeled status-bar utility row.
     *
     * * Click cycles fast → normal → slow (`gui.autosaveDelayMs`).
     * * Speed and progress are deliberately separate signals: the countdown ring, paused state
     *   and applied timestamp live in the header status line (`HeaderStatus.svelte`).
     * * Renders as the same `yt-tweaks-util-row` anatomy as the data/info surfaces: icon plus
     *   the bare speed name (the delay in seconds lives in the System segmented control).
     */
    import { store } from "../../stores/settings.svelte";
    import { nearestAutosaveSpeed, nextAutosaveDelay, type AutosaveSpeedId } from "../model/autosave-speed";
    import { UI_ICONS } from "../icons";
    import Icon from "./Icon.svelte";
    import { t, type TranslationKey } from "../i18n.svelte";

    /** Footer-only short labels — the option keys keep the `Schnell (1s)` notation. */
    const SPEED_LABEL_KEYS: Record<AutosaveSpeedId, TranslationKey> = {
        fast: "autosave.speed.fast",
        normal: "autosave.speed.normal",
        slow: "autosave.speed.slow",
    };

    const speed = $derived(nearestAutosaveSpeed(store.settings.gui.autosaveDelayMs));
    const iconPath = $derived(
        speed.id === "fast" ? UI_ICONS.bolt : speed.id === "slow" ? UI_ICONS.hourglass : UI_ICONS.timer,
    );
    const speedLabel = $derived(t(SPEED_LABEL_KEYS[speed.id]));
    const ariaLabel = $derived(`${t("autosave.speed")}: ${speedLabel}`);

    /** Advances to the next canonical autosave delay. */
    function cycle(): void {
        store.setByPath("gui.autosaveDelayMs", nextAutosaveDelay(store.settings.gui.autosaveDelayMs));
    }
</script>

<button
    type="button"
    class="yt-tweaks-util-row yt-tweaks-autosave"
    data-act="autosave-speed"
    data-speed={speed.id}
    aria-label={ariaLabel}
    onclick={cycle}
>
    <span class="yt-tweaks-util-icon"><Icon path={iconPath} size={16} /></span>
    <span class="yt-tweaks-util-name">{speedLabel}</span>
</button>
