import { startFixtureServer, FIXTURE_SERVER_PORT, type FixtureServer } from "./helpers/fixture-server";

/**
 * Playwright globalSetup — starts the fixture server and exposes its handle via a module
 * global so tests + teardown can read the base URL.
 *
 * ! Runs once before all tests. The server serves `__fixtures__/*.fixture.html` wrapped as
 *   renderable HTML documents at http://127.0.0.1:4174. A missing fixtures directory does
 *   not throw — the server starts with an empty route map (fresh clone).
 */

let server: FixtureServer | null = null;

export default async function globalSetup(): Promise<void> {
    server = await startFixtureServer(FIXTURE_SERVER_PORT);
    console.log(`[e2e] fixture server ready at ${server.base}`);
}

/** Returns the running fixture server (throws if globalSetup hasn't run). */
export function getFixtureServer(): FixtureServer {
    if (!server) throw new Error("fixture server not started — globalSetup missing?");
    return server;
}
