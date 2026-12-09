import { expect, type Locator } from "@playwright/test";

/**
 * Selects a segmented option through its radio input.
 *
 * The visible pill is a `<label>` forwarding clicks to a `pointer-events: none` radio. Under
 * parallel load that label activation is occasionally lost, so this focuses the input and
 * presses Space instead — the exact activation path a keyboard user takes.
 *
 * @param control - The field row (or scoped root) containing the segmented control.
 * @param value   - The option's `data-seg-value`.
 */
export async function selectSegmented(control: Locator, value: string): Promise<void> {
    const input = control.locator(`[data-seg-value="${value}"] input[type="radio"]`);
    await input.focus();
    await input.press("Space");
    await expect(input).toBeChecked();
}
