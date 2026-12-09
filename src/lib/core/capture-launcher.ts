/**
 * Capture-launcher contract, shared by the dev capture batch and the prod guard.
 *
 * `npm run fixtures:capture` opens `<origin>/#yt-tweaks-capture=<port>.<token>`:
 * - the DEV build reads the coordinates at document-start and runs the batch (`dev/capture.ts`);
 * - the PROD build has no capture code, so it shows a visible hint instead of doing nothing —
 *   the reason a capture run silently waits 10 minutes and dies (reported 2026-11-23: the dev
 *   build was simply not installed).
 */

/** DOM id of the prod hint banner (never rendered by the dev build). */
export const CAPTURE_HINT_ID = "yt-tweaks-capture-hint";

/**
 * `#yt-tweaks-capture=<1-5 digit port>.<16-64 hex token>` — single source of truth for the
 * launcher format (dev capture + prod guard must never drift).
 *
 * ! Anchored on purpose: an unanchored pattern accepts a truncated/over-long token
 *   (`…4175.<32 hex>Z`) because `{16,64}` would stop early and still match.
 */
export const CAPTURE_HASH_RE = /^#yt-tweaks-capture=(\d{1,5})\.([0-9a-f]{16,64})$/;

/**
 * True when the page was opened by the fixture-capture launcher.
 *
 * @param hash - Location hash read at document-start (the SPA may rewrite it later).
 */
export function hasCaptureRequest(hash = location.hash): boolean {
    return CAPTURE_HASH_RE.test(hash);
}

/**
 * Shows the prod-build "install the dev build" hint (banner + console error).
 *
 * Idempotent and document-start safe (`document.body` may still be null). Inline styles only —
 * the hint must render even when the tweak stylesheet is disabled or absent.
 */
export function showProdCaptureHint(): void {
    const doc = document;
    if (doc.getElementById(CAPTURE_HINT_ID)) return;

    const el = doc.createElement("div");
    el.id = CAPTURE_HINT_ID;
    el.setAttribute("role", "alert");
    el.style.cssText = [
        "position:fixed",
        "top:16px",
        "left:50%",
        "transform:translateX(-50%)",
        "z-index:2147483600",
        "max-width:min(720px, calc(100vw - 32px))",
        "padding:14px 18px",
        "border:2px solid #ff4e45",
        "border-radius:12px",
        "background:#212121",
        "color:#f1f1f1",
        "font:500 14px/1.45 Roboto, Arial, sans-serif",
        "text-align:left",
        "box-shadow:0 8px 24px rgba(0,0,0,0.5)",
    ].join(";");

    const title = doc.createElement("div");
    title.textContent = "Fixture capture requested, but the prod build is running.";
    title.style.cssText = "font-weight:700;font-size:15px;margin-bottom:6px;color:#ff8a80";

    const body = doc.createElement("div");
    body.textContent = "The capture code only exists in the dev build. Install the dev build, then repeat the run:";

    const cmd = doc.createElement("code");
    cmd.textContent = "npm run build:dev && npm run install:dev";
    cmd.style.cssText = [
        "display:block",
        "margin-top:8px",
        "padding:8px 10px",
        "border-radius:8px",
        "background:#0f0f0f",
        "color:#8ab4f8",
        "font:600 13px/1.3 Consolas, monospace",
        "user-select:all",
    ].join(";");

    el.append(title, body, cmd);
    (doc.body ?? doc.documentElement).append(el);

    console.error(
        "[yt-tweaks] Fixture capture requested, but the capture code only exists in the dev build. " +
            "Install it with `npm run build:dev && npm run install:dev` and reload the page.",
    );
}
