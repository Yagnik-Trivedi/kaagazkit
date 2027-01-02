// Tells maintainers when an official page that a guide relies on may have changed. It never edits a guide.
//   node tools/check-sources.mjs fingerprints.json [--second-look]
// Without GITHUB_TOKEN and GITHUB_REPOSITORY it only prints what it would write on GitHub.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const AGENT = "KaagazKit-source-check/1.0 (+https://github.com/Yagnik-Trivedi/kaagazkit)";
const PAUSE = 5000, TIMEOUT = 30000; // milliseconds
const DAY = 86400000;
const SECOND_LOOK = 0.75 * DAY; // "a day later", with room for GitHub starting a run late
const BY_HAND = 13.5 * DAY; // the third weekly failure in a row
const ROBOTS_WAIT = 30 * DAY; // RFC 9309: stay away while robots.txt is broken, for about this long

// ---- what a page says ------------------------------------------------------
const TAG = /<(\/?)([a-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|[^<]+|</gi;
const ASIDE = /^(head|nav|header|footer|aside|template|svg)$/;
const ASIDE_ROLE = /\b(role\s*=\s*["']?(navigation|menu|menubar|banner|contentinfo|search)|id\s*=\s*["']?(header|footer|nav|navbar|menu))(?![-\w])/i;
const BLOCK = /^(address|article|blockquote|br|caption|dd|div|dl|dt|fieldset|form|h[1-6]|hr|li|main|ol|option|p|pre|section|table|tbody|tfoot|thead|tr|ul)$/;
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”" };
const decode = (s) => s.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]+));/gi, (all, dec, hex, name) => {
  const n = dec ? Number(dec) : hex ? parseInt(hex, 16) : 0;
  return name ? NAMED[name] ?? all : n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : " ";
});

// Only these two kinds of line are ignored. Any other date or number can be a rule.
const UPDATED = /^(page |site |website |content )?last (reviewed|updated|modified)( and (reviewed|updated|modified))?( date)?( (on|at)\b.{0,40}|\s*[:–|-].{0,40}|\s*\d.{0,30})?$/i;
const VISITORS = /^(total |unique |site |website )?(visitors?|page views)( (count|counter|number|no\.?))?\s*[:–|-]?\s*[\d, ]*$/i;
const ONLY_A_VALUE = /^[\s:]*(\d[\d,./: -]*|\d{1,2}[ -][a-z]{3,9}[ ,-]+\d{4})$/i;
const noise = (line) => UPDATED.test(line) || VISITORS.test(line);

/** The lines of a page's main part, without menus, header, footer and scripts. */
export function linesOf(html) {
  const tokens = [...html.replace(/<!--[\s\S]*?-->|<[!?][^>]*>/g, " ").replace(/<(script|style|noscript)\b[\s\S]*?<\/\1\s*>/gi, " ").matchAll(TAG)]
    .map(([text, close, name, attrs]) => ({ text, close: !!close, name: name?.toLowerCase(), attrs: attrs ?? "" }));
  // Where an element ends, or -1 if it is never closed
  const end = (i) => {
    for (let j = i, depth = 0; j < tokens.length; j++) {
      if (tokens[j].name !== tokens[i].name || tokens[j].attrs.endsWith("/")) continue;
      depth += tokens[j].close ? -1 : 1;
      if (!depth) return j;
    }
    return -1;
  };
  const read = (from, to) => {
    let out = "";
    for (let i = from; i < to; i++) {
      const { text, close, name, attrs } = tokens[i];
      if (!name) { out += decode(text.replace(/\s+/g, " ")); continue; }
      if (!close && i > from && (ASIDE.test(name) || ASIDE_ROLE.test(attrs))) i = Math.max(i, end(i));
      // A table row is one line, so that a number keeps its place in the table
      out += name === "td" || name === "th" ? " | " : BLOCK.test(name) ? "\n" : "";
    }
    const lines = out.normalize("NFC").replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, "").split("\n")
      .map((l) => l.replace(/\s+/g, " ").replace(/( ?\| ?)+/g, " | ").replace(/^ ?\| | \| ?$/g, "").trim())
      .filter((l) => /[\p{L}\p{N}]/u.test(l));
    return lines.filter((l, i) => !noise(l) && !(i && noise(lines[i - 1]) && !/\d/.test(lines[i - 1]) && ONLY_A_VALUE.test(l)));
  };
  const main = tokens.findIndex((t) => !t.close && (t.name === "main" || /\brole\s*=\s*["']?main\b/i.test(t.attrs)));
  const inside = main < 0 ? [] : read(main, end(main));
  return inside.length ? inside : read(0, tokens.length);
}

/** A fingerprint for each line. A repeated line counts each time, so changing one of three "200 DPI" is seen. */
export function prints(lines) {
  const seen = new Map();
  return lines.map((l) => {
    seen.set(l, (seen.get(l) ?? 0) + 1);
    return createHash("sha256").update(`${seen.get(l)} ${l}`).digest("hex").slice(0, 12);
  });
}

// ---- visiting --------------------------------------------------------------
/** Whether a robots.txt lets this script open a path. The longest rule that fits decides. */
export function allowed(robots, path) {
  const groups = [];
  let naming = false;
  for (const line of robots.split(/\r\n?|\n/)) {
    const [, key, value] = line.replace(/#.*/, "").match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/) ?? [];
    if (/^user-agent$/i.test(key)) {
      if (!naming) groups.push({ agents: [], rules: [] });
      naming = true;
      groups.at(-1).agents.push(value.toLowerCase());
    } else if (/^(dis)?allow$/i.test(key) && groups.length) {
      naming = false;
      if (value) groups.at(-1).rules.push({ allow: /^allow$/i.test(key), value });
    }
  }
  const fits = ({ value }) => {
    const pattern = value.replace(/\$$/, "").split(/\*+/).map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
    return new RegExp(`^${pattern}${value.endsWith("$") ? "$" : ""}`).test(path);
  };
  const mine = groups.filter((g) => g.agents.includes("kaagazkit-source-check"));
  const rules = (mine.length ? mine : groups.filter((g) => g.agents.includes("*"))).flatMap((g) => g.rules).filter(fits);
  return rules.sort((a, b) => b.value.length - a.value.length || b.allow - a.allow)[0]?.allow ?? true;
}

const REFUSED = /access denied|captcha|request (was )?(rejected|blocked)|forbidden|not a robot|unusual traffic|attention required|under maintenance|(temporarily|service) unavailable/i;
const why = (e) => (e.name === "TimeoutError" ? "no answer in time" : `no connection (${e.cause?.code ?? e.message})`);

/** One visit: { fail } when it says nothing about the page, { same }, or what the page says now. */
async function look(url, known, get) {
  const headers = {};
  if (known.etag) headers["If-None-Match"] = known.etag;
  if (known.modified) headers["If-Modified-Since"] = known.modified;
  let r, bytes;
  try {
    r = await get(url, headers);
    bytes = Buffer.from(await r.arrayBuffer());
  } catch (e) {
    return { fail: why(e) };
  }
  if (r.status === 304) return { same: true };
  if (r.status === 404 || r.status === 410) return { kind: "gone", lines: ["page not found"] };
  if (r.status !== 200) return { fail: `the website answered ${r.status}` };
  const version = { etag: r.headers.get("etag") ?? undefined, modified: r.headers.get("last-modified") ?? undefined };
  if (bytes.subarray(0, 1024).includes("%PDF-")) return { ...version, kind: "pdf", lines: [createHash("sha256").update(bytes).digest("hex")] };
  if (known.kind === "pdf" || /\.pdf$/i.test(new URL(url).pathname)) return { fail: "the website sent something else instead of the PDF" };
  const charset = `${r.headers.get("content-type")} ${bytes.subarray(0, 2048).toString("latin1")}`.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1];
  let html;
  try { html = new TextDecoder(charset).decode(bytes); } catch { html = bytes.toString("utf8"); }
  const lines = linesOf(html), text = lines.join("\n");
  if (!lines.length) return { fail: "the page was empty" };
  if (text.length < 2000 && REFUSED.test(text)) return { fail: "the website showed a block or maintenance page" };
  return { ...version, kind: "html", lines };
}

// ---- what maintainers read ---------------------------------------------------
const day = (t) => new Date(t).toISOString().slice(0, 10);
const mark = (what) => `<!-- source-check: ${what} -->`;
const usedBy = (uses) => uses.map((u) => [`- **${u.title}** (\`guides/${u.id}.json\`, checked ${u.checked})`, ...u.papers.map((p) => `  - ${p}`)].join("\n")).join("\n");
const nameOf = (url) => {
  const { hostname, pathname } = new URL(url);
  let last = pathname.split("/").filter(Boolean).at(-1) ?? "";
  try { last = decodeURIComponent(last); } catch { /* keep it as it is */ }
  return last ? `${last} (${hostname})` : hostname;
};

/** Text from a website, kept in a block so that it can't become a link, a mention or HTML. */
function quote(lines) {
  const shown = lines.slice(0, 8).map((l) => (l.length > 200 ? `${l.slice(0, 200)}…` : l)).join("\n");
  const fence = "`".repeat(Math.max(2, ...[...shown.matchAll(/`+/g)].map((m) => m[0].length)) + 1);
  return `${fence}text\n${shown}\n${fence}${lines.length > 8 ? `\nand ${lines.length - 8} more` : ""}`;
}

function changeText({ url, uses, kind, added, gone, days }) {
  const what = kind === "gone" ? "**The page is gone.** The website answers “not found”."
    : kind === "pdf" ? "**The PDF was replaced.** The script only compares the file, so it can't say what is different."
    : [added.length && `**New or reworded lines: ${added.length}**\n\n${quote(added)}`, gone && `**Lines that disappeared: ${gone}**`].filter(Boolean).join("\n\n");
  return `An official page behind our guides may have changed. It was different on ${days[0]} and still on ${days[1]}.

**Page:** ${url}

**Used by**
${usedBy(uses)}

${what}

**What to do:** open the page and compare it with the papers above, as in [Checking a guide](../blob/HEAD/docs/writing-a-guide.md#checking-a-guide). This can be a false alarm: if no rule changed, just close the issue. No guide was edited.

${mark(url)}`;
}

const byHandText = (pages) => `The script could not open these official pages for at least two weeks, so it can't tell if they changed. Please open them in a browser and compare them with the guides.

${pages.map(({ url, uses, failing }) => `### ${url}\n\nSince ${day(failing.since)}: ${failing.why}\n\n${usedBy(uses)}`).join("\n\n")}

You can close this issue once you have looked. It comes back only when another page can't be opened.

${mark("by hand")}`;

// ---- one run -----------------------------------------------------------------
/** Every page used as a source, once, with the papers that rely on it. */
export function sourcesOf(guides) {
  const found = new Map();
  for (const { id, guide } of guides) for (const { text, source } of guide.items) {
    if (!found.has(source)) found.set(source, []);
    const uses = found.get(source);
    if (uses.at(-1)?.id !== id) uses.push({ id, title: guide.title, checked: guide.checked, papers: [] });
    uses.at(-1).papers.push(text);
  }
  return found;
}

/** Look at the pages and report changes. Updates `state`, and returns what could not be written on GitHub. */
export async function run({ guides, state, github, secondLook = false, now = new Date(), fetch = globalThis.fetch, pause = PAUSE, log = console.log }) {
  const sources = sourcesOf(guides), errors = [], robots = new Map();
  const at = now.toISOString(), age = (t) => now - new Date(t);
  state.pages ??= {};
  state.robots ??= {}; // since when a website's robots.txt can't be read
  for (const url of Object.keys(state.pages)) if (!sources.has(url)) delete state.pages[url];

  let visits = 0;
  const get = async (url, headers) => {
    if (visits++) await new Promise((done) => setTimeout(done, pause));
    return fetch(url, { headers: { "User-Agent": AGENT, ...headers }, signal: AbortSignal.timeout(TIMEOUT) });
  };
  const readRobots = async (origin) => {
    let problem;
    try {
      const r = await get(`${origin}/robots.txt`), text = await r.text();
      const none = r.status >= 400 && r.status < 500 && r.status !== 429;
      if (r.status === 200 || none) {
        delete state.robots[origin];
        return { text: none ? "" : text };
      }
      problem = `robots.txt can't be read (the website answered ${r.status}), so the script stays away for up to 30 days`;
    } catch (e) {
      problem = why(e);
    }
    state.robots[origin] ??= at;
    return age(state.robots[origin]) >= ROBOTS_WAIT ? { text: "" } : { problem };
  };
  /** Why robots.txt keeps the script out, or null. */
  const keptOut = async (url) => {
    const { origin, pathname, search } = new URL(url);
    if (!robots.has(origin)) robots.set(origin, await readRobots(origin));
    const { text, problem } = robots.get(origin);
    if (problem) return problem;
    return allowed(text, pathname + search) ? null : "robots.txt asks scripts to stay away";
  };

  for (const [url, uses] of sources) {
    const page = state.pages[url] ??= {};
    const { first } = page;
    if (first ? age(first.at) < SECOND_LOOK : secondLook) continue;
    const failed = (reason) => {
      page.failing = { since: at, ...page.failing, why: reason };
      log(`?  ${url}: ${reason}`);
    };
    const closed = await keptOut(url);
    const seen = closed ? { fail: closed } : await look(url, page, get);
    if (seen.fail) { failed(seen.fail); continue; }

    const known = new Set(page.lines), fresh = seen.same ? page.lines : prints(seen.lines);
    if (page.lines && fresh.length === known.size && fresh.every((p) => known.has(p))) {
      if (!seen.same) Object.assign(page, { etag: seen.etag, modified: seen.modified });
      delete page.first;
      delete page.failing;
      log(`=  ${url}`);
      continue;
    }
    if (!first) {
      page.first = { at, lines: fresh };
      delete page.failing;
      log(`…  ${url}: ${page.lines ? "looks different" : "new here"}, needs a second look`);
      continue;
    }

    // The second look. Only what was there both times counts, so a banner that rotates drops out.
    const before = new Set(first.lines), both = new Set(fresh.filter((p) => before.has(p)));
    if (!both.size) {
      page.first = { at, lines: fresh };
      failed("it was completely different on each visit");
      continue;
    }
    const added = seen.lines.filter((_, i) => both.has(fresh[i]) && !known.has(fresh[i]));
    const gone = page.lines ? page.lines.filter((p) => !before.has(p) && !fresh.includes(p)).length : 0;
    const changed = page.lines ? added.length + gone > 0 : seen.kind === "gone";
    if (changed) {
      try {
        const body = changeText({ url, uses, kind: seen.kind, added, gone, days: [day(first.at), day(at)] });
        const open = await github.find(mark(url));
        if (open) await github.comment(open.number, body);
        else await github.create(`Official page may have changed: ${nameOf(url)}`, body);
      } catch (e) {
        errors.push(`${url}: ${e.message}`); // nothing is remembered, so the next run tries again
        continue;
      }
    }
    if (changed || !page.lines) {
      const whole = both.size === fresh.length; // the website's own version mark is only right for the whole page
      Object.assign(page, { kind: seen.kind, lines: [...both], etag: whole ? seen.etag : undefined, modified: whole ? seen.modified : undefined });
    }
    delete page.first;
    delete page.failing;
    log(`${changed ? "!" : "="}  ${url}${changed ? ": changed" : ""}`);
  }

  const stuck = [...sources].map(([url, uses]) => ({ url, uses, failing: state.pages[url].failing })).filter((p) => p.failing && age(p.failing.since) >= BY_HAND);
  try {
    const open = await github.find(mark("by hand")), text = byHandText(stuck);
    if (open && !stuck.length) await github.close(open.number, "The script can open all of these pages again.");
    else if (open && open.body !== text) await github.edit(open.number, text);
    else if (!open && stuck.some((p) => !p.failing.told)) await github.create("Official pages to check by hand", text);
    for (const p of stuck) p.failing.told = true;
  } catch (e) {
    errors.push(`pages to check by hand: ${e.message}`);
  }
  return errors;
}

/** The few things the script does on GitHub. All of them are about issues. */
export function issues(repo, token, fetch = globalThis.fetch) {
  const call = async (method, path, body) => {
    const r = await fetch(`https://api.github.com/repos/${repo}/issues${path}`, {
      method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT),
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": AGENT },
    });
    if (!r.ok) throw new Error(`GitHub answered ${r.status} to ${method} issues${path}`);
    return r.json();
  };
  const comment = (n, body) => call("POST", `/${n}/comments`, { body });
  return {
    comment,
    // Only its own issues, because anyone can copy the mark into theirs
    async find(text) {
      for (let page = 1; ; page++) {
        const list = await call("GET", `?state=open&creator=github-actions%5Bbot%5D&per_page=100&page=${page}`);
        const found = list.find((i) => i.user?.login === "github-actions[bot]" && i.body?.includes(text));
        if (found || list.length < 100) return found;
      }
    },
    create: (title, body) => call("POST", "", { title, body, labels: ["guide"] }),
    edit: (n, body) => call("PATCH", `/${n}`, { body }),
    async close(n, why) {
      await comment(n, why);
      await call("PATCH", `/${n}`, { state: "closed" });
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [file, flag] = process.argv.slice(2);
  if (!file || (flag && flag !== "--second-look")) throw new Error("Use: node tools/check-sources.mjs fingerprints.json [--second-look]");
  const folder = new URL("../guides/", import.meta.url);
  const json = async (f) => JSON.parse(await readFile(f, "utf8"));
  const guides = await Promise.all((await json(new URL("index.json", folder))).map(async (id) => ({ id, guide: await json(new URL(`${id}.json`, folder)) })));
  const state = await json(file).catch((e) => { if (e.code === "ENOENT") return {}; throw e; });
  const { GITHUB_TOKEN: token, GITHUB_REPOSITORY: repo } = process.env;
  const github = token && repo ? issues(repo, token) : {
    find: async () => undefined,
    create: async (title, body) => console.log(`\nWould open an issue: ${title}\n\n${body}\n`),
  };
  const errors = await run({ guides, state, secondLook: !!flag, github });
  await writeFile(file, `${JSON.stringify(state, null, 1)}\n`);
  for (const e of errors) console.error(e);
  if (errors.length) process.exitCode = 1;
}
