import { MAX_BLUEPRINT_BYTES } from "@/core/blueprints/blueprintFormat";

/**
 * Getting a blueprint from outside (0.17 scene A5). The browser fetches the link or reads the file,
 * HomeAce's backend never goes to the internet. Only http(s), the size limited before and while
 * reading, a time limit, no cookies, no referrer. The backend checks the text in its gate; nothing
 * here replaces that check.
 */

export const FETCH_PROBLEM = {
  /** Not an http(s) link. */
  notHttp: "notHttp",
  /** A forum post: browsers may not load it; the text has to be copied. */
  forum: "forum",
  /** A Home Assistant link ("Import Blueprint") that carries no blueprint link HomeAce can use. */
  haLink: "haLink",
  tooLarge: "tooLarge",
  timeout: "timeout",
  /** The browser was not allowed to load it (CORS) or the network failed. */
  blocked: "blocked",
  /** The server answered with an error status. */
  status: "status",
  empty: "empty",
} as const;
export type FetchProblem = (typeof FETCH_PROBLEM)[keyof typeof FETCH_PROBLEM];

export type FetchResult =
  | { isOk: true; text: string; sourceUrl: string | null }
  | { isOk: false; problem: FetchProblem; status?: number };

export const FETCH_TIME_LIMIT_MS = 15_000;

const FORUM_HOST = "community.home-assistant.io";
const MY_HOST = "my.home-assistant.io";
const IMPORT_REDIRECT = "blueprint_import";
const BLUEPRINT_URL_PARAM = "blueprint_url";
/** Where an "Import Blueprint" link lands in one's own HA (address bar after the click). */
const OWN_HA_IMPORT_PATHS = [
  "/_my_redirect/blueprint_import",
  "/config/blueprint/dashboard/import",
];

/** What `unpackImportLink` found: not such a link, its inner link, or why it cannot be used. */
export type UnpackedLink =
  { kind: "plain" } | { kind: "inner"; link: string } | { kind: "refused"; problem: FetchProblem };

/**
 * An "Import Blueprint" link (the button of most blueprints in the forum and on GitHub) points to
 * my.home-assistant.io, a web page the browser may not load. The blueprint's own link is its
 * `blueprint_url`; it is taken out and then treated like a link pasted by hand. Also the address
 * the button leads to in one's own HA, and the link maker page `create-link/?redirect=…`.
 * Only one level: an inner link that is such a link again is refused. Any other my link
 * (another redirect, no or a repeated `blueprint_url`) is refused without loading the page.
 *
 * @example unpackImportLink("https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2Fa%2Fb%2Fblob%2Fmain%2Fx.yaml")
 * // { kind: "inner", link: "https://github.com/a/b/blob/main/x.yaml" }
 */
export function unpackImportLink(link: string): UnpackedLink {
  const outer = importLinkParts(link);
  if (outer.kind !== "inner") return outer;
  // One level only: a wrapped wrapper is nothing HA's own button makes
  if (importLinkParts(outer.link).kind !== "plain") {
    return { kind: "refused", problem: FETCH_PROBLEM.haLink };
  }
  return outer;
}

function importLinkParts(link: string): UnpackedLink {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return { kind: "plain" };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { kind: "plain" };
  const path = url.pathname.replace(/\/+$/, "");
  const params = url.searchParams;

  if (url.hostname === MY_HOST) {
    const redirect =
      path === "/create-link" ? params.get("redirect") : path.match(/^\/redirect\/([^/]+)$/)?.[1];
    if (redirect !== IMPORT_REDIRECT) return { kind: "refused", problem: FETCH_PROBLEM.haLink };
    return innerOf(params);
  }
  if (OWN_HA_IMPORT_PATHS.includes(path)) return innerOf(params);
  return { kind: "plain" };
}

function innerOf(params: URLSearchParams): UnpackedLink {
  // URLSearchParams decodes the value; two values would leave it open which one is meant
  const values = params.getAll(BLUEPRINT_URL_PARAM);
  const inner = values.length === 1 ? (values[0] ?? "").trim() : "";
  return inner !== ""
    ? { kind: "inner", link: inner }
    : { kind: "refused", problem: FETCH_PROBLEM.haLink };
}

/** A single line that starts like a link; anything else is the blueprint text itself. */
export function linkIn(input: string): string | null {
  const trimmed = input.trim();
  return /^[a-z][a-z0-9+.-]*:\/\/\S+$/i.test(trimmed) ? trimmed : null;
}

/**
 * Where the browser can read the file itself: a GitHub page becomes its raw file, a gist its raw
 * text. Null for anything not http(s).
 */
export function rawUrlOf(link: string): URL | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  url.username = "";
  url.password = "";

  if (url.hostname === "github.com") {
    const [owner, repo, kind, ...rest] = url.pathname.split("/").filter(Boolean);
    if (owner && repo && (kind === "blob" || kind === "raw") && rest.length > 1) {
      return new URL(`https://raw.githubusercontent.com/${owner}/${repo}/${rest.join("/")}`);
    }
  }
  if (url.hostname === "gist.github.com") {
    const [owner, id] = url.pathname.split("/").filter(Boolean);
    if (owner && id && !url.pathname.includes("/raw")) {
      return new URL(`https://gist.githubusercontent.com/${owner}/${id}/raw`);
    }
  }
  return url;
}

/**
 * The link as the blueprint keeps it (`source_url`): without user, password, query and fragment, so
 * no access token (`?token=…` of a private GitHub file) lands in HA's file, its backups or a repo.
 *
 * @example storedSourceUrl("https://me:secret@example.com/a.yaml?token=abc#x") // "https://example.com/a.yaml"
 */
export function storedSourceUrl(link: string): string | null {
  try {
    const url = new URL(link);
    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}

export function isForumLink(link: string): boolean {
  try {
    return new URL(link).hostname === FORUM_HOST;
  } catch {
    return false;
  }
}

/**
 * Fetches the text of a link, at most `MAX_BLUEPRINT_BYTES`, within the time limit. An "Import
 * Blueprint" link is unpacked first; its inner link is fetched and kept as the source, as HA does.
 */
export async function fetchBlueprintText({
  link: given,
  fetchFn = fetch,
  timeLimitMs = FETCH_TIME_LIMIT_MS,
}: {
  link: string;
  fetchFn?: typeof fetch;
  timeLimitMs?: number;
}): Promise<FetchResult> {
  const unpacked = unpackImportLink(given);
  if (unpacked.kind === "refused") return { isOk: false, problem: unpacked.problem };
  const link = unpacked.kind === "inner" ? unpacked.link : given;

  if (isForumLink(link)) return { isOk: false, problem: FETCH_PROBLEM.forum };
  const url = rawUrlOf(link);
  if (!url) return { isOk: false, problem: FETCH_PROBLEM.notHttp };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeLimitMs);
  try {
    const response = await fetchFn(url.href, {
      signal: controller.signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "follow",
    });
    if (!response.ok) {
      return { isOk: false, problem: FETCH_PROBLEM.status, status: response.status };
    }
    const declared = Number(response.headers.get("content-length") ?? 0);
    if (declared > MAX_BLUEPRINT_BYTES) return { isOk: false, problem: FETCH_PROBLEM.tooLarge };

    const text = await readLimited(response, controller);
    if (text === null) return { isOk: false, problem: FETCH_PROBLEM.tooLarge };
    if (text.trim() === "") return { isOk: false, problem: FETCH_PROBLEM.empty };
    return { isOk: true, text, sourceUrl: storedSourceUrl(link) };
  } catch {
    return {
      isOk: false,
      problem: controller.signal.aborted ? FETCH_PROBLEM.timeout : FETCH_PROBLEM.blocked,
    };
  } finally {
    clearTimeout(timer);
  }
}

/** The body as text; null as soon as it grows past the limit (the rest is never read). */
async function readLimited(
  response: Response,
  controller: AbortController,
): Promise<string | null> {
  const reader = response.body?.getReader();
  if (!reader) {
    const text = await response.text();
    return new TextEncoder().encode(text).length > MAX_BLUEPRINT_BYTES ? null : text;
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BLUEPRINT_BYTES) {
      controller.abort();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.byteLength;
  }
  return new TextDecoder().decode(all);
}

/** A file dropped or chosen: the size is checked before it is read; only its text is used. */
export async function readBlueprintFile(file: Blob): Promise<FetchResult> {
  if (file.size > MAX_BLUEPRINT_BYTES) return { isOk: false, problem: FETCH_PROBLEM.tooLarge };
  const text = await file.text();
  if (text.trim() === "") return { isOk: false, problem: FETCH_PROBLEM.empty };
  return { isOk: true, text, sourceUrl: null };
}
