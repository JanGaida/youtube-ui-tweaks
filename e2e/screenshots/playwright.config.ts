import { defineConfig } from "@playwright/test";

/**
 * Screenshot capture config — produces the committed README asset.
 *
 * * Lives next to its spec (`capture.spec.ts`): `testDir: "."` resolves to this directory, so
 *   the root `playwright.config.ts` (which only picks up `e2e/tests`) never runs it.
 * ! All relative paths here (`testDir`, `outputDir`) resolve against THIS file's directory,
 *   not the repository root.
 * * No fixture server: the spec fulfills `https://www.youtube.com/` with a minimal
 *   synthetic shell, so a fresh clone can regenerate the shot without the gitignored
 *   captured DOM.
 * * Chromium, not the E2E Firefox: Firefox does not implement `omitBackground`, which
 *   the capture needs for true alpha around the panel's rounded corners.
 * * Requires a prior `npm run build`; run with `npm run screenshots`.
 */
export default defineConfig({
    testDir: ".",
    outputDir: "../../test-results/screenshots",
    fullyParallel: false,
    workers: 1,
    timeout: 60000,
    reporter: "list",
    use: {
        colorScheme: "dark",
        locale: "en-US",
    },
    projects: [
        {
            name: "chromium",
            use: {
                browserName: "chromium",
                viewport: { width: 1440, height: 1300 },
            },
        },
    ],
});
