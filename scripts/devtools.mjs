// Shared helpers for scripts that drive a headless Edge or Chrome through the DevTools protocol
// (screenshots.mjs, recordings.mjs). No extra packages: Node 22+ has a WebSocket built in.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

export const SETTLE_MS = 700;
const BROWSER_START_ATTEMPTS = 50;
const CLICK_ATTEMPTS = 25;
const CLICK_RETRY_MS = 200;
/** One question to the browser's own HTTP endpoint (/json/list, /json/version). */
const ENDPOINT_LIMIT_MS = 2_000;
/** Opening the DevTools connection. */
const CONNECT_LIMIT_MS = 10_000;
/**
 * The longest any one command may take (a screenshot of a long page takes seconds). Without it a
 * probe whose browser went away waited for ever (07.12.2026, probe 25).
 */
const COMMAND_LIMIT_MS = 120_000;
/** How long open() waits for the page after navigating or reloading. */
const PAGE_LIMIT_MS = 20_000;
const PAGE_POLL_MS = 100;

const BROWSER_CANDIDATES = [
  process.env.BROWSER_PATH,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/microsoft-edge",
].filter(Boolean);

/**
 * A browser that only shows the page. Without these, Edge starts its own extensions, updates and
 * sync next to it, and after about 15 seconds a screenshot takes seconds to minutes (measured with
 * Edge 158 on Windows, even on an empty page). The last three keep a window nobody looks at awake.
 */
const QUIET_BROWSER = [
  "--disable-extensions",
  "--disable-component-extensions-with-background-pages",
  "--disable-component-update",
  "--disable-background-networking",
  "--disable-sync",
  "--disable-default-apps",
  "--no-default-browser-check",
  "--metrics-recording-only",
  "--no-pings",
  "--mute-audio",
  "--disable-client-side-phishing-detection",
  "--disable-domain-reliability",
  "--disable-breakpad",
  "--disable-hang-monitor",
  "--disable-background-timer-throttling",
  "--disable-renderer-backgrounding",
  "--disable-backgrounding-occluded-windows",
];

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** The value after `--name` on the command line, or `fallback`. */
export function argument(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

/** Minimal DevTools protocol client for one page; `on` listens to protocol events. */
async function connect(wsUrl) {
  const socket = new WebSocket(wsUrl);
  const pending = new Map();
  const listeners = new Map();
  let nextId = 1;
  let isClosed = false;

  // The browser went away (ended from outside, crashed): every open question fails instead of waiting
  socket.addEventListener("close", () => {
    isClosed = true;
    for (const waiter of pending.values())
      waiter.reject(new Error("The browser connection closed."));
    pending.clear();
  });
  socket.addEventListener("message", (message) => {
    const data = JSON.parse(String(message.data));
    if (data.method) {
      for (const listener of listeners.get(data.method) ?? []) listener(data.params);
      return;
    }
    const waiter = pending.get(data.id);
    if (!waiter) return;
    pending.delete(data.id);
    if (data.error) waiter.reject(new Error(data.error.message));
    else waiter.resolve(data.result);
  });
  await withLimit(
    new Promise((done, fail) => {
      socket.addEventListener("open", done, { once: true });
      socket.addEventListener(
        "error",
        () => fail(new Error("The browser refused the connection.")),
        {
          once: true,
        },
      );
    }),
    CONNECT_LIMIT_MS,
    "The browser did not accept the connection",
  ).catch((error) => {
    socket.close();
    throw error;
  });

  return {
    send(method, params = {}) {
      if (isClosed) return Promise.reject(new Error(`The browser connection closed (${method}).`));
      const id = nextId++;
      const answer = new Promise((done, fail) => pending.set(id, { resolve: done, reject: fail }));
      socket.send(JSON.stringify({ id, method, params }));
      return withLimit(answer, COMMAND_LIMIT_MS, `No answer to ${method}`).finally(() =>
        pending.delete(id),
      );
    },
    /** Listens to a protocol event; returns a function that stops listening. */
    on(method, listener) {
      listeners.set(method, [...(listeners.get(method) ?? []), listener]);
      return () =>
        listeners.set(
          method,
          listeners.get(method).filter((known) => known !== listener),
        );
    },
    close: () => socket.close(),
  };
}

/** The promise, or an error after `ms`. */
function withLimit(promise, ms, what) {
  let timer;
  const limit = new Promise((_, fail) => {
    timer = setTimeout(() => fail(new Error(`${what} within ${ms / 1000} s.`)), ms);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

/** JSON from the browser's own HTTP endpoint; a busy or foreign port does not hold us up. */
async function endpoint(debugPort, path) {
  const answer = await fetch(`http://127.0.0.1:${debugPort}${path}`, {
    signal: AbortSignal.timeout(ENDPOINT_LIMIT_MS),
  });
  return answer.json();
}

/**
 * Ends the browsers of this profile folder and nothing else, synchronously: it runs while Node
 * exits. Never by port: another tool may use the same port (07.12.2026). On Windows the started
 * process is not always the browser, so the profile folder in the command line decides.
 */
function endOwnBrowser({ browser, profile }) {
  if (process.platform !== "win32") {
    browser.kill("SIGKILL");
    return;
  }
  // The folder's own name is unique (mkdtemp) and has no quotes or backslashes to escape
  const folder = basename(profile);
  spawnSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" | ` +
        `Where-Object { $_.CommandLine -and $_.CommandLine.Contains('${folder}') } | ` +
        `ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`,
    ],
    { stdio: "ignore", timeout: 15_000 },
  );
}

function findBrowser() {
  const path = BROWSER_CANDIDATES.find((candidate) => existsSync(candidate));
  if (!path) throw new Error("No Edge or Chrome found; set BROWSER_PATH.");
  return path;
}

/**
 * Starts a headless browser with a fresh profile and connects to its page.
 * Call `stop()` at the end; it also removes the profile. `windowSize` should match the emulated
 * view when recording. `extraArgs` are more start switches (maus.mjs: `--blink-settings` for a mouse).
 */
export async function startBrowser({ debugPort, windowSize = "1440,900", extraArgs = [] }) {
  // A browser that already answers on this port is someone else's: using it would drive (and at the
  // end close) another tool's browser
  const isTaken = await endpoint(debugPort, "/json/version").then(
    () => true,
    () => false,
  );
  if (isTaken) throw new Error(`Port ${debugPort} is used by another browser; pick another port.`);

  const profile = mkdtempSync(join(tmpdir(), "homeace-browser-"));
  const browser = spawn(findBrowser(), [
    "--headless=new",
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profile}`,
    "--hide-scrollbars",
    "--no-first-run",
    ...QUIET_BROWSER,
    "--lang=en-US",
    `--window-size=${windowSize}`,
    ...extraArgs,
    "about:blank",
  ]);
  // A script that ends before stop() (an error, process.exit, Ctrl+C) takes its browser along
  const onExit = () => endOwnBrowser({ browser, profile });
  const onSignal = () => process.exit(130);
  const signals = ["SIGINT", "SIGTERM", "SIGBREAK"];
  process.once("exit", onExit);
  for (const signal of signals) process.once(signal, onSignal);

  let page;
  const stop = async () => {
    process.off("exit", onExit);
    for (const signal of signals) process.off(signal, onSignal);
    // On Windows kill() may end only the process that started the browser; the browser itself kept
    // running and its open DevTools connection kept Node alive (07.12.2026). Ask it to quit first.
    page?.close();
    await closeBrowser(debugPort);
    browser.kill();
    await sleep(500);
    // Still answering on its port (a busy page ignored Browser.close, 07.12.2026 probe 25): the port
    // was checked free at the start, so this is ours; end it by its profile folder
    const isStillThere = await endpoint(debugPort, "/json/version").then(
      () => true,
      () => false,
    );
    if (isStillThere) endOwnBrowser({ browser, profile });
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
    } catch {
      // The browser may still hold a file for a moment; the temp folder is cleaned up later anyway.
    }
  };

  let target;
  for (let attempt = 0; attempt < BROWSER_START_ATTEMPTS && !target; attempt++) {
    await sleep(200);
    try {
      const targets = await endpoint(debugPort, "/json/list");
      target = targets.find((item) => item.type === "page");
    } catch {
      // The browser is still starting.
    }
  }
  if (!target) {
    await stop();
    throw new Error("The browser did not start.");
  }
  try {
    page = await connect(target.webSocketDebuggerUrl);
  } catch (error) {
    await stop();
    throw error;
  }
  // "Leave the page?" for unsaved edits would block the next reload; scripts always leave.
  page.on("Page.javascriptDialogOpening", () =>
    page.send("Page.handleJavaScriptDialog", { accept: true }),
  );
  await page.send("Page.enable");
  return { page, stop };
}

/** Quits the browser through its own DevTools connection; waits at most two seconds. */
async function closeBrowser(debugPort) {
  try {
    const version = await endpoint(debugPort, "/json/version");
    const browser = await connect(version.webSocketDebuggerUrl);
    await Promise.race([browser.send("Browser.close").catch(() => {}), sleep(2000)]);
    browser.close();
  } catch {
    // Already gone, or it never started.
  }
}

/** Runs code in the page and returns its result. */
export async function evaluate(page, expression) {
  const { result, exceptionDetails } = await page.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? expression);
  return result.value;
}

const OLD_PAGE_MARK = "__homeaceOldPage";

/** Marks the page that is about to go: the old document also says "complete" for a moment. */
async function markOldPage(page) {
  await evaluate(page, `window.${OLD_PAGE_MARK} = true`).catch(() => {});
}

/**
 * Waits for the new document of `appUrl`, loaded and with its head, instead of a fixed time: a slow
 * reload in a full run left open() writing into a page that was not there yet (08.12.2026).
 */
async function waitForNewPage(page, appUrl) {
  const origin = JSON.stringify(new URL(appUrl).origin);
  const isThere = `!window.${OLD_PAGE_MARK} && document.readyState === "complete" &&
    Boolean(document.head) && location.origin === ${origin}`;
  for (const end = Date.now() + PAGE_LIMIT_MS; Date.now() < end; await sleep(PAGE_POLL_MS)) {
    // Between two documents the question itself may fail; that is "not yet"
    if (await evaluate(page, isThere).catch(() => false)) return;
  }
  throw new Error(`The page ${appUrl} did not load within ${PAGE_LIMIT_MS / 1000} s.`);
}

/** Clicks the first element matching `selector` whose text contains `text`. */
export async function click(page, selector, text) {
  // The data loads after the page; try again for a few seconds before giving up.
  for (let attempt = 0; attempt < CLICK_ATTEMPTS; attempt++) {
    if (await tryClick(page, selector, text)) {
      await sleep(SETTLE_MS);
      return;
    }
    await sleep(CLICK_RETRY_MS);
  }
  throw new Error(`Nothing to click: ${selector} "${text ?? ""}"`);
}

function tryClick(page, selector, text) {
  return evaluate(
    page,
    `(() => {
      const el = [...document.querySelectorAll(${JSON.stringify(selector)})]
        .find((node) => node.textContent.includes(${JSON.stringify(text ?? "")}));
      if (!el) return false;
      // No scrollIntoView: it would also shift containers with overflow: hidden.
      el.click();
      return true;
    })()`,
  );
}

/**
 * Opens the app fresh: viewport, colour scheme, language and kept preferences.
 * `stored` holds extra localStorage entries (e.g. the chosen list filters).
 */
export async function open(page, { appUrl, view, locale, stored = {}, keepMotion = false }) {
  const { width, height, scale, isMobile, isDark } = view;
  await page.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: scale,
    mobile: isMobile,
  });
  await page.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-color-scheme", value: isDark ? "dark" : "light" }],
  });
  await markOldPage(page);
  await page.send("Page.navigate", { url: appUrl });
  await waitForNewPage(page, appUrl);
  const entries = { "homeace.locale": locale, ...stored };
  await evaluate(
    page,
    `localStorage.clear();
     for (const [key, value] of Object.entries(${JSON.stringify(entries)})) localStorage.setItem(key, value);`,
  );
  await markOldPage(page);
  await page.send("Page.reload");
  await waitForNewPage(page, appUrl);
  // The page is there; its data comes a moment later (callers wait for what they need on top)
  await sleep(SETTLE_MS);
  if (keepMotion) return;
  // Slide-ins must be finished on the picture, whatever the browser's frame timing.
  await evaluate(
    page,
    `document.head.insertAdjacentHTML("beforeend",
      "<style>*,*::before,*::after{transition:none!important;animation:none!important}</style>")`,
  );
}
