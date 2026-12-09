import type { Page } from "@playwright/test";

/**
 * Test-only mirror of the live YouTube `kevlar_base` lockup layout rules (fetched 2026-12-07).
 *
 * ! Captured `.fixture.html` files carry only the page/shell computed-style comments and markup —
 *   they do NOT contain the lockup-host CSS. Without this sheet the menu wrapper keeps its UA
 *   inline layout and the absolute-position/reserve tests would validate the wrong model (the
 *   exact defect that shipped on 2026-12-07). This is NOT production CSS; it only recreates the
 *   native box model the userscript must override.
 *
 * * Host: flex row + `position:relative` (containing block). Text container: flex column, grows.
 * * Wrapper: ABSOLUTE `top:-6px; right:-10px` — it reserves no flow space.
 * * Native space reservation = `HasMenuButton → Title padding-right:24px`.
 * * `ShowMenuButtonOnHover` rests at opacity 0; `Visible` / `:focus-within` reveal it.
 * * `MoveLockupOverflowMenuToBottomRight` moves the host out of `position:relative` and pins the
 *   wrapper to the bottom-right; the userscript must beat both rules.
 */
export const NATIVE_LOCKUP_CSS = `
.ytLockupMetadataViewModelHost {
    display: flex;
    position: relative;
    flex-direction: row;
    min-width: 0;
}
.ytLockupMetadataViewModelTextContainer {
    display: flex;
    flex-direction: column;
    min-width: 0;
    flex-grow: 1;
}
.ytLockupMetadataViewModelMenuButton {
    position: absolute;
    top: -6px;
    right: -10px;
}
.ytLockupMetadataViewModelHasMenuButton .ytLockupMetadataViewModelTitle {
    padding-right: 24px;
}
.ytLockupMetadataViewModelMenuButton.ytLockupMetadataViewModelShowMenuButtonOnHover {
    opacity: 0;
    transition: opacity .2s;
}
.ytLockupMetadataViewModelMenuButton.ytLockupMetadataViewModelVisible,
.ytLockupMetadataViewModelMenuButton:focus-within {
    opacity: 1;
}
.ytLockupMetadataViewModelHost.ytLockupMetadataViewModelMoveLockupOverflowMenuToBottomRight {
    position: static;
}
.ytLockupMetadataViewModelMoveLockupOverflowMenuToBottomRight .ytLockupMetadataViewModelTextContainer,
.ytLockupMetadataViewModelMoveLockupOverflowMenuToBottomRight .ytLockupMetadataViewModelTitle {
    padding-right: 0;
}
.ytLockupMetadataViewModelMoveLockupOverflowMenuToBottomRight .ytLockupMetadataViewModelMenuButton {
    position: absolute;
    top: unset;
    right: 0;
    bottom: 0;
}
`;

/**
 * Injects {@link NATIVE_LOCKUP_CSS} into the current fixture page.
 *
 * Must run AFTER `page.goto` and before the userscript is evaluated (the fixture has no native
 * lockup CSS of its own).
 *
 * @param page - The Playwright page showing a captured fixture.
 */
export async function injectNativeLockupCss(page: Page): Promise<void> {
    await page.addStyleTag({ content: NATIVE_LOCKUP_CSS });
}
