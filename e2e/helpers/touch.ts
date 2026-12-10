import type { CDPSession, Locator, Page } from "@playwright/test";

/**
 * Real touch input for Chromium-based E2E runs.
 *
 * * Playwright exposes `page.touchscreen.tap`, but not multi-step swipes or long-press
 *   gestures. This helper drives the same CDP input pipeline the browser uses, so
 *   `touch-action`, native scrolling, pointer capture and compatibility events behave like
 *   a real finger press (unlike synthetic `new PointerEvent(...)` dispatches).
 * * Only usable in a Chromium project (`hasTouch` context). The touch spec is scoped to
 *   `touch-chromium`; Firefox keeps the functional regression suite.
 */

/** Viewport point in CSS px. */
export interface TouchPoint {
    x: number;
    y: number;
}

/** Options shared by the drag/swipe helpers. */
export interface TouchDragOptions {
    /** Number of interpolated move steps (default 12). */
    steps?: number;
    /** Wait after touchStart before the first move (long-press arm time). */
    holdMs?: number;
    /** Wait after every move so the page can process the gesture (default 16 ms). */
    settleMs?: number;
}

/** A finger-sized contact radius; Chromium uses it for hit testing and touch slop. */
const TOUCH_RADIUS_PX = 8;
const MOVE_SETTLE_MS = 16;

/** One CDP session per page; creating it repeatedly is unnecessary and noisy. */
const sessions = new WeakMap<Page, CDPSession>();

/**
 * Returns the cached CDP session for a page.
 *
 * @param page - Chromium page created by the touch project.
 * @returns The page's CDP session.
 */
async function cdpSession(page: Page): Promise<CDPSession> {
    let session = sessions.get(page);
    if (!session) {
        session = await page.context().newCDPSession(page);
        sessions.set(page, session);
    }
    return session;
}

/**
 * Dispatches one raw CDP touch event.
 *
 * @param page   - Chromium page.
 * @param type   - `touchStart`, `touchMove`, `touchEnd` or `touchCancel`.
 * @param points - Active touch points (empty for `touchEnd`/`touchCancel`).
 */
type TouchEventType = "touchStart" | "touchMove" | "touchEnd" | "touchCancel";

async function dispatch(page: Page, type: TouchEventType, points: TouchPoint[]): Promise<void> {
    const session = await cdpSession(page);
    await session.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: points.map((point, index) => ({
            id: index + 1,
            x: point.x,
            y: point.y,
            radiusX: TOUCH_RADIUS_PX,
            radiusY: TOUCH_RADIUS_PX,
            force: 1,
        })),
    });
}

/** Starts a single-finger touch at `point`. */
async function touchStart(page: Page, point: TouchPoint): Promise<void> {
    await dispatch(page, "touchStart", [point]);
}

/** Moves the active finger to `point`. */
async function touchMove(page: Page, point: TouchPoint): Promise<void> {
    await dispatch(page, "touchMove", [point]);
}

/** Lifts the active finger. */
async function touchEnd(page: Page): Promise<void> {
    await dispatch(page, "touchEnd", []);
}

/**
 * Taps a viewport point through Playwright's touchscreen.
 *
 * @param page  - Chromium page.
 * @param point - Viewport coordinates.
 */
export async function tap(page: Page, point: TouchPoint): Promise<void> {
    await page.touchscreen.tap(point.x, point.y);
}

/**
 * Presses and holds a point, then lifts the finger.
 *
 * @param page   - Chromium page.
 * @param point  - Viewport coordinates.
 * @param holdMs - Hold duration (default 600 ms).
 */
export async function longPress(page: Page, point: TouchPoint, holdMs = 600): Promise<void> {
    await touchStart(page, point);
    await page.waitForTimeout(holdMs);
    await touchEnd(page);
}

/**
 * Drags one finger from `from` to `to` with interpolated moves.
 *
 * @param page    - Chromium page.
 * @param from    - Start point.
 * @param to      - End point.
 * @param options - Step count, optional initial hold and per-move settle time.
 */
export async function touchDrag(
    page: Page,
    from: TouchPoint,
    to: TouchPoint,
    options: TouchDragOptions = {},
): Promise<void> {
    const steps = Math.max(1, options.steps ?? 12);
    const settleMs = options.settleMs ?? MOVE_SETTLE_MS;
    const holdMs = options.holdMs ?? 0;
    await touchStart(page, from);
    if (holdMs > 0) await page.waitForTimeout(holdMs);
    for (let step = 1; step <= steps; step += 1) {
        const progress = step / steps;
        await touchMove(page, {
            x: from.x + (to.x - from.x) * progress,
            y: from.y + (to.y - from.y) * progress,
        });
        await page.waitForTimeout(settleMs);
    }
    await touchEnd(page);
}

/**
 * Alias for {@link touchDrag} — a horizontal/vertical swipe is the same gesture.
 *
 * @param page    - Chromium page.
 * @param from    - Start point.
 * @param to      - End point.
 * @param options - Step count and settle time.
 */
export async function touchSwipe(
    page: Page,
    from: TouchPoint,
    to: TouchPoint,
    options: TouchDragOptions = {},
): Promise<void> {
    await touchDrag(page, from, to, options);
}

/**
 * Returns the viewport center of an element's box.
 *
 * @param locator - Playwright locator already scrolled into view.
 * @returns The center point, or throws when the element has no box.
 */
export async function centerOf(locator: Locator): Promise<TouchPoint> {
    const box = await locator.boundingBox();
    if (!box) throw new Error("locator has no bounding box");
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}
