// ─────────────────────────────────────────────────────────────────────────────
// MARK: fixtures-capture — one-command fixture capture loop (dev-only)
// ─────────────────────────────────────────────────────────────────────────────
// * Starts the local ingest server, opens YouTube in the real Firefox with a launcher hash,
//   waits for the in-page batch to finish, then runs the fixture test suites.
//
// ! Never drives the browser: YouTube's bot detection blocks automation-controlled browsers.
//   The userscript (dev build) performs the capture inside the human's normal Firefox profile —
//   cookies, login and locale stay untouched.
//
// Usage:
//   npm run fixtures:capture                       # all captureable base scenes
//   npm run fixtures:capture -- home-grid-item     # one scene
//   npm run fixtures:capture -- home-grid-item:logged-out
//   npm run fixtures:capture -- --build --no-test
//   npm run fixtures:capture -- --firefox "C:\\Program Files\\Mozilla Firefox\\firefox.exe"
//   npm run fixtures:capture -- watch-scene --start "https://www.youtube.com/watch?v=ID"
//     # open the launcher directly on a page that has no SPA anchor from the home page

import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import process from "node:process";
import { DEFAULT_CAPTURE_PORT } from "./lib/capture-port.mjs";

const DEFAULT_TIMEOUT_MS = 10 * 60 * 1000;

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Arguments
// ─────────────────────────────────────────────────────────────────────────────

const argv = process.argv.slice(2);
/** @type {{ scenes: string[], build: boolean, tests: "fixture" | "full" | "none", e2e: boolean, allowPartial: boolean, firefox: string | null, port: number | null, timeoutMs: number, start: string | null }} */
const options = {
    scenes: [],
    build: false,
    tests: "fixture",
    e2e: false,
    allowPartial: false,
    firefox: process.env.FIREFOX_PATH ?? null,
    port: null,
    timeoutMs: DEFAULT_TIMEOUT_MS,
    start: null,
};

for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--build") options.build = true;
    else if (arg === "--no-test") options.tests = "none";
    else if (arg === "--full-test") options.tests = "full";
    else if (arg === "--e2e") options.e2e = true;
    else if (arg === "--allow-partial") options.allowPartial = true;
    else if (arg === "--firefox") {
        const value = argv[++i];
        if (!value) fail("--firefox requires a path");
        options.firefox = value;
    } else if (arg === "--port") {
        const value = Number(argv[++i]);
        if (!Number.isInteger(value) || value < 1 || value > 65535) fail("--port requires a valid port");
        options.port = value;
    } else if (arg === "--timeout") {
        const seconds = Number(argv[++i]);
        if (!Number.isFinite(seconds) || seconds <= 0) fail("--timeout requires seconds");
        options.timeoutMs = seconds * 1000;
    } else if (arg === "--start") {
        const value = argv[++i];
        if (!value) fail("--start requires a YouTube URL");
        options.start = value;
    } else if (arg === "--help" || arg === "-h") {
        printUsage();
        process.exit(0);
    } else if (arg.startsWith("--")) {
        fail(`unknown option "${arg}"`);
    } else {
        options.scenes.push(arg);
    }
}

/**
 * @param {string} message
 * @returns {never}
 */
function fail(message) {
    console.error(`[fixtures] ${message}`);
    process.exit(2);
}

function printUsage() {
    console.log(`Usage: npm run fixtures:capture -- [scene[:variant] ...] [options]

Options:
  --build            run \`npm run build:dev\` first
  --no-test          skip the automatic fixture test run
  --full-test        run the full \`npm test\` instead of the fixture suites
  --e2e              run \`npm run test:e2e\` after the tests
  --allow-partial    exit 0 even when scenes were blocked
  --firefox <path>   Firefox executable (default: $FIREFOX_PATH or the OS default browser)
  --port <n>         ingest-server port (default: first free port from ${DEFAULT_CAPTURE_PORT})
  --start <url>      open the launcher on this YouTube page instead of the home page
  --timeout <s>      capture timeout in seconds (default: 600)`);
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Helpers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @param {number} ms
 * @returns {Promise<void>}
 */
const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));

/**
 * @param {string} command
 * @param {string[]} args
 * @param {object} [optionsArg]
 * @returns {number}
 */
function run(command, args, optionsArg = {}) {
    const result = spawnSync(command, args, { stdio: "inherit", shell: false, ...optionsArg });
    if (result.error) {
        console.error(`[fixtures] failed to run ${command}: ${result.error.message}`);
        return 1;
    }
    return result.status ?? 1;
}

/**
 * Runs an npm script.
 *
 * ! Windows: spawning `npm.cmd` with `shell: false` throws EINVAL on current Node. Route through
 *   cmd.exe instead (`/d /s /c`), which is what a shell invocation would do.
 *
 * @param {string[]} args
 * @param {object} [optionsArg]
 * @returns {number}
 */
function runNpm(args, optionsArg = {}) {
    if (process.platform === "win32") {
        const comspec = process.env.ComSpec || "cmd.exe";
        const command = args.map((arg) => (/\s/.test(arg) ? `"${arg}"` : arg)).join(" ");
        return run(comspec, ["/d", "/s", "/c", `npm ${command}`], optionsArg);
    }
    return run("npm", args, optionsArg);
}

/**
 * Checks whether a loopback port is free.
 *
 * @param {number} port
 * @returns {Promise<boolean>}
 */
function portIsFree(port) {
    return new Promise((resolvePromise) => {
        const probe = createServer();
        probe.once("error", () => resolvePromise(false));
        probe.listen(port, "127.0.0.1", () => probe.close(() => resolvePromise(true)));
    });
}

/**
 * @param {number} start
 * @returns {Promise<number>}
 */
async function findFreePort(start) {
    for (let port = start; port < start + 50; port += 1) {
        if (await portIsFree(port)) return port;
    }
    throw new Error(`no free port in ${start}..${start + 49}`);
}

/**
 * @returns {string}
 */
function currentBuildSha() {
    try {
        return execFileSync("git", ["rev-parse", "--short=12", "HEAD"], {
            cwd: process.cwd(),
            stdio: ["ignore", "pipe", "ignore"],
            encoding: "utf8",
        }).trim();
    } catch {
        return "unknown";
    }
}

/**
 * Opens the launcher URL in the configured browser.
 *
 * @param {string} url
 */
function openBrowser(url) {
    /** @type {{ command: string, args: string[] }} */
    let target;
    if (options.firefox) {
        target = { command: options.firefox, args: [url] };
    } else if (process.platform === "win32") {
        // * No cmd.exe shell parsing: `cmd /c start "" <url>` re-parses `&|<>%` in the URL.
        //   rundll32 hands the URL to the registered protocol handler as a single argument.
        target = { command: "rundll32", args: ["url.dll,FileProtocolHandler", url] };
    } else if (process.platform === "darwin") {
        target = { command: "open", args: ["-a", "Firefox", url] };
    } else {
        target = { command: "firefox", args: [url] };
    }
    const child = spawn(target.command, target.args, { detached: true, stdio: "ignore" });
    child.on("error", (error) => {
        console.error(`[fixtures] could not open the browser (${error.message})`);
        console.error(`[fixtures] open this URL manually: ${url}`);
    });
    child.unref();
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Run
// ─────────────────────────────────────────────────────────────────────────────

const root = resolve(process.cwd());
const reportPath = join(root, "logs", "fixtures-report.json");

if (options.build) {
    console.log("[fixtures] building the dev userscript…");
    if (runNpm(["run", "build:dev"]) !== 0) fail("build:dev failed");
}

mkdirSync(join(root, "logs"), { recursive: true });
rmSync(reportPath, { force: true });

// * The batch runs inside the DEV build (capture code + GM_xmlhttpRequest + @connect).
//   A missing or stale dev artifact is the #1 reason a run waits and then dies silently.
const devArtifact = join(root, "dist", "youtube-ui-tweaks.dev.user.js");
if (existsSync(devArtifact)) {
    console.log(`[fixtures] dev artifact ${devArtifact} (${statSync(devArtifact).mtime.toISOString()})`);
    console.log("[fixtures] this exact build must be installed in Tampermonkey (npm run install:dev)");
} else {
    console.warn(
        "[fixtures] WARNING: dist/youtube-ui-tweaks.dev.user.js is missing — install it first:\n" +
            "  npm run build:dev && npm run install:dev",
    );
}

const port = options.port ?? (await findFreePort(DEFAULT_CAPTURE_PORT));
const token = randomBytes(16).toString("hex");
const buildSha = currentBuildSha();

const serverArgs = [
    join("scripts", "fixtures-serve.mjs"),
    "--port",
    String(port),
    "--token",
    token,
    "--build-sha",
    buildSha,
];
if (options.scenes.length > 0) serverArgs.push("--selection", options.scenes.join(","));

const server = spawn(process.execPath, serverArgs, { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
let serverExited = false;
server.on("exit", () => {
    serverExited = true;
});

/**
 * Pipes a child stream to the parent with a prefix.
 *
 * @param {NodeJS.ReadableStream | null} stream
 */
function pipeWithPrefix(stream) {
    stream?.setEncoding("utf8");
    stream?.on("data", (chunk) => process.stdout.write(`[ingest] ${chunk}`));
}
pipeWithPrefix(server.stdout);
server.stderr?.setEncoding("utf8");
server.stderr?.on("data", (chunk) => process.stderr.write(`[ingest] ${chunk}`));

// * Wait for the server to bind before opening the browser (a missing server would silently fall
//   back to downloads and leave the report absent).
const listening = await new Promise((resolvePromise) => {
    const timer = setTimeout(() => resolvePromise(false), 15000);
    server.stdout?.on("data", (chunk) => {
        if (String(chunk).includes("listening http://127.0.0.1")) {
            clearTimeout(timer);
            resolvePromise(true);
        }
    });
    server.once("exit", () => {
        clearTimeout(timer);
        resolvePromise(false);
    });
});
if (!listening) {
    server.kill();
    fail("ingest server did not start");
}

let launcherBase;
try {
    launcherBase = new URL(options.start ?? "https://www.youtube.com/");
} catch {
    fail("--start requires a valid URL");
}
if (launcherBase.protocol !== "https:" || launcherBase.hostname !== "www.youtube.com") {
    fail("--start must be a https://www.youtube.com/ URL");
}
// * The capture token lives in the hash; a direct page load on a watch URL keeps the batch alive
// * (no SPA anchor required for the first scene). See capture.ts `samePage` (hash is ignored).
launcherBase.hash = `yt-tweaks-capture=${port}.${token}`;
const url = launcherBase.toString();
console.log(`[fixtures] opening ${url}`);
if (!options.firefox && process.platform !== "win32") {
    console.log("[fixtures] hint: pass --firefox <path> if Firefox is not the default browser");
}
openBrowser(url);

console.log("[fixtures] waiting for the capture batch (dev build must be installed in Tampermonkey)…");
const deadline = Date.now() + options.timeoutMs;
const waitStart = Date.now();
let waitHinted = false;
while (Date.now() < deadline) {
    if (existsSync(reportPath)) break;
    if (serverExited) break;
    if (!waitHinted && Date.now() - waitStart > 25000) {
        waitHinted = true;
        console.warn(
            "[fixtures] still no batch after 25 s — is the dev build installed and ENABLED for youtube.com?\n" +
                "  npm run build:dev && npm run install:dev",
        );
    }
    await sleep(500);
}

server.kill();

if (!existsSync(reportPath)) {
    console.error("[fixtures] no report written.");
    console.error(
        "[fixtures] checklist: dev build installed? (npm run install:dev) · ingest grant approved? · logged in?",
    );
    process.exit(1);
}

/** @type {any} */
const report = JSON.parse(readFileSync(reportPath, "utf8"));
console.log("");
console.log(`[fixtures] report ${report.runId} — ${reportPath}`);
for (const entry of report.results) {
    const detail = entry.filename ?? entry.reason ?? "";
    console.log(`  ${entry.status.toUpperCase().padEnd(8)} ${entry.key}${detail ? ` — ${detail}` : ""}`);
}
const { summary } = report;
console.log(
    `[fixtures] ${summary.ok} ok, ${summary.fail} fail, ${summary.blocked} blocked, ${summary.skipped} skipped`,
);

if (report.artifactStale) {
    console.warn(
        `[fixtures] WARNING: installed dev script is from ${report.artifactSha}, repo is at ${report.buildSha}.` +
            " Run `npm run install:dev` to update.",
    );
}

let exitCode = 0;
if (summary.fail > 0) exitCode = 1;
else if (summary.blocked > 0 && !options.allowPartial) exitCode = 2;

if (options.tests !== "none") {
    const testArgs = options.tests === "full" ? ["test"] : ["test", "--", "fixture.test"];
    console.log(`[fixtures] running ${options.tests === "full" ? "full test suite" : "fixture test suites"}…`);
    const testExit = runNpm(testArgs);
    if (testExit !== 0) exitCode = 1;
}

if (options.e2e) {
    console.log("[fixtures] running E2E against the current prod build…");
    const e2eExit = runNpm(["run", "test:e2e"]);
    if (e2eExit !== 0) exitCode = 1;
}

process.exit(exitCode);
