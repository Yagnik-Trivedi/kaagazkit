import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { allowed, issues, linesOf, prints, run, sourcesOf } from "../tools/check-sources.mjs";

// Made-up pages and answers only. Nothing here uses the network.
const URL1 = "https://www.example.gov.in/rules", PDF = "https://www.example.gov.in/list.pdf";
const guideFor = (...sources) => [{ id: "pan", guide: { title: "Apply for PAN", checked: "2026-12-29", items: sources.map((source, i) => ({ text: `Paper ${i + 1}`, source })) } }];
const page = (...lines) => `<html><head><title>x</title></head><body><nav>Menu</nav><main>${lines.map((l) => `<p>${l}</p>`).join("")}</main></body></html>`;
const html = (...lines) => new Response(page(...lines), { headers: { "content-type": "text/html" } });
const pdf = (text) => new Response(`%PDF-1.4 ${text}`);

/** A website, a GitHub and a calendar. Day 0 is a Monday. */
function world(...sources) {
  const w = { state: {}, robots: () => new Response("", { status: 404 }), pages: {}, asked: [], open: [], log: [] };
  const write = (kind) => async (n, body) => {
    w.log.push(kind);
    const issue = w.open.find((i) => i.number === n);
    if (kind === "comment") issue.comments.push(body);
    if (kind === "edit") issue.body = body;
    if (kind === "close") w.open.splice(w.open.indexOf(issue), 1);
  };
  w.github = {
    find: async (text) => w.open.find((i) => i.body.includes(text)),
    create: async (title, body) => { w.log.push("create"); w.open.push({ number: w.log.length, title, body, comments: [] }); },
    comment: write("comment"), edit: write("edit"), close: write("close"),
  };
  w.on = (day, options = {}) => run({
    guides: guideFor(...sources), state: w.state, github: w.github, pause: 0, log: () => {}, now: new Date(Date.UTC(2027, 0, 4 + day, 4, 23)),
    fetch: async (url, { headers }) => {
      if (url.endsWith("/robots.txt")) return w.robots();
      w.asked.push({ url, headers });
      return w.pages[url]();
    }, ...options,
  });
  // A Monday and its Tuesday
  w.week = async (n) => { await w.on(7 * n); await w.on(7 * n + 1, { secondLook: true }); };
  return w;
}

test("only the main part of a page counts", () => {
  const text = `<!DOCTYPE html><head><title>T</title></head><header>Call 10:00 hrs</header>
    <div role="main"><ul role="menu"><li>Home<ul role="menu"><li>Sub</ul></ul><div id="header">Logo</div>
    <div><p>Born on or after 1 October&nbsp;2023: birth
      certificate &amp; photo</p><!-- <p>old</p> --><script>if (1 < 2) "</div>"</script></div><div id="header-note">Keep</div></div><footer>Visitors</footer>`;
  assert.deepEqual(linesOf(text), ["Born on or after 1 October 2023: birth certificate & photo", "Keep"]);
  assert.deepEqual(linesOf("<body><nav>never closed<p>A rule</p></body>"), ["never closed", "A rule"]); // nothing is lost
  assert.deepEqual(linesOf("<p>1 < 2 &#8377;50 &#x20B9;60 &unknown;</p>"), ["1 < 2 ₹50 ₹60 &unknown;"]);
});

test("a table row stays together", () => {
  const row = (...cells) => `<tr>${cells.map((c) => `<td>\n ${c} </td>`).join("")}</tr>`;
  assert.deepEqual(linesOf(`<table>${row("Size", "20 KB", "10 KB")}${row("", "Type", "")}</table>`), ["Size | 20 KB | 10 KB", "Type"]);
});

test("update dates and visitor counters are ignored, other dates are not", () => {
  for (const line of ["Last updated on 2 January 2027", "Last reviewed and updated on : current time", "Page last modified: 02/01/2027", "Last Updated", "Visitors: 12,345", "Visitor count 99", "Total visitors"])
    assert.deepEqual(linesOf(`<p>${line}</p><p>Rule</p>`), ["Rule"], line);
  assert.deepEqual(linesOf("<p>Total visitors</p><p>1,234</p><p>50</p>"), ["50"]); // only the number that belongs to it
  for (const line of ["Born on or after 1 October 2023", "Last date: 31 December 2026", "Last modified return must be filed by 31 July", "Visitors need a photo ID", "Updated PAN cards are accepted", "50"])
    assert.deepEqual(linesOf(`<p>${line}</p>`), [line], line);
});

test("changing one of several equal lines is seen", () => {
  const was = new Set(prints(["200 DPI", "200 DPI", "200 DPI"]));
  assert.equal(was.size, 3);
  assert.equal(prints(["200 DPI", "300 DPI", "200 DPI"]).filter((p) => !was.has(p)).length, 1);
});

test("robots.txt is followed", () => {
  const rules = "User-agent: other\nDisallow: /\n\nUser-agent: a\nUser-agent: *\nDisallow: /private # no\nAllow: /private/ok\nDisallow: /*.pdf$\nDisallow:";
  for (const [path, ok] of [["/", true], ["/private/x", false], ["/private/ok/1", true], ["/a/b.pdf", false], ["/a/b.pdf?v=1", true]]) assert.equal(allowed(rules, path), ok, path);
  assert.equal(allowed("User-agent: *\nAllow: /\n\nUser-agent: KaagazKit-source-check\nDisallow: /", "/x"), false);
  assert.equal(allowed("<html>not found</html>", "/x"), true);
});

test("each page is visited once, and named with all its papers", () => {
  const found = sourcesOf([...guideFor(URL1, PDF, URL1), { ...guideFor(URL1)[0], id: "b" }]);
  assert.deepEqual([...found.keys()], [URL1, PDF]);
  assert.deepEqual(found.get(URL1).map((u) => [u.id, u.papers]), [["pan", ["Paper 1", "Paper 3"]], ["b", ["Paper 1"]]]);
});

test("a real change opens one issue, and a further change becomes a comment", async () => {
  const w = world(URL1);
  w.pages[URL1] = () => html("Photo: 20 KB", "Last updated on 1 January 2027");
  await w.week(0);
  w.pages[URL1] = () => html("Photo: 20 KB", "Last updated on 9 January 2027");
  await w.week(1);
  assert.deepEqual(w.log, []); // learned, then only a new date

  w.pages[URL1] = () => html("Photo: 30 KB", "@someone <b>&lt;img src=x&gt;</b> ```", "Last updated on 15 January 2027");
  await w.on(14);
  assert.deepEqual(w.log, []); // one look is not enough
  await w.on(15, { secondLook: true });
  assert.deepEqual(w.log, ["create"]);
  const [{ title, body }] = w.open;
  assert.equal(title, "Official page may have changed: rules (www.example.gov.in)");
  assert.ok(body.includes("````text\nPhoto: 30 KB\n@someone <img src=x> ```\n````"), body); // it can't leave the block
  for (const part of [URL1, "different on 2027-01-18 and still on 2027-01-19", "guides/pan.json", "Paper 1", "disappeared: 1**"]) assert.ok(body.includes(part), part);

  await w.week(3);
  assert.deepEqual(w.log, ["create"]); // the same change is not reported again
  w.pages[URL1] = () => html("Photo: 40 KB");
  await w.week(4);
  assert.deepEqual(w.log, ["create", "comment"]);
  assert.match(w.open[0].comments[0], /Photo: 40 KB/);
  w.open = [];
  w.pages[URL1] = () => html("Photo: 50 KB");
  await w.week(5);
  assert.deepEqual(w.log, ["create", "comment", "create"]); // the first issue was closed
});

test("a banner that rotates or leaves is not a change", async () => {
  const w = world(URL1);
  let visit = 0;
  w.pages[URL1] = () => html("Rule", `Banner ${++visit}`);
  for (let n = 0; n < 4; n++) await w.week(n);
  w.pages[URL1] = () => html("Rule");
  await w.week(4);
  assert.deepEqual(w.log, []);
});

test("a line that is missing on one of the two days only is not a change", async () => {
  for (const [monday, tuesday] of [[["One", "Two", "New"], ["One"]], [["One"], ["One", "Two", "New"]]]) {
    const w = world(URL1);
    w.pages[URL1] = () => html("One", "Two");
    await w.week(0);
    w.pages[URL1] = () => html(...monday);
    await w.on(7);
    w.pages[URL1] = () => html(...tuesday);
    await w.on(8, { secondLook: true });
    assert.deepEqual(w.log, []);
  }
});

test("a rule that disappears is a change", async () => {
  const w = world(URL1);
  w.pages[URL1] = () => html("One", "Two");
  await w.week(0);
  w.pages[URL1] = () => html("One");
  await w.week(1);
  assert.match(w.open[0].body, /Lines that disappeared: 1/);
  assert.doesNotMatch(w.open[0].body, /New or reworded/);
});

test("Tuesday opens only what looked different, and never the same day", async () => {
  const w = world(URL1, PDF);
  w.pages = { [URL1]: () => html("One"), [PDF]: () => pdf("a") };
  await w.week(0);
  w.asked.length = 0;
  w.pages[PDF] = () => pdf("b");
  await w.on(7);
  await w.on(7.1); // started again by hand
  assert.deepEqual(w.asked.map((a) => a.url), [URL1, PDF, URL1]);
  await w.on(8, { secondLook: true });
  assert.deepEqual(w.asked.slice(3).map((a) => a.url), [PDF]);
  assert.match(w.open[0].body, /The PDF was replaced/);
});

test("an unchanged page is asked for politely", async () => {
  const w = world(URL1);
  w.pages[URL1] = () => new Response(page("One"), { headers: { etag: '"v1"', "last-modified": "Fri, 01 Jan 2027 00:00:00 GMT" } });
  await w.week(0);
  w.pages[URL1] = () => new Response(null, { status: 304 });
  await w.on(7);
  const { headers } = w.asked.at(-1);
  assert.equal(headers["If-None-Match"], '"v1"');
  assert.equal(headers["If-Modified-Since"], "Fri, 01 Jan 2027 00:00:00 GMT");
  assert.match(headers["User-Agent"], /^KaagazKit-source-check.*github\.com/);
  assert.deepEqual([w.state.pages[URL1].first, w.state.pages[URL1].failing], [undefined, undefined]);
});

test("a block is never a change, and ends on one shared issue", async () => {
  const blocks = [
    () => new Response("no", { status: 403 }), () => new Response("slow down", { status: 429 }), () => new Response("", { status: 503 }),
    () => html("Access Denied", "Reference 123"), () => html("Please solve the CAPTCHA"), () => html(),
    () => { throw Object.assign(new Error("fetch failed"), { cause: { code: "ENOTFOUND" } }); },
    () => { throw new DOMException("late", "TimeoutError"); },
  ];
  for (const block of blocks) {
    const w = world(URL1);
    w.pages[URL1] = () => html("One");
    await w.week(0);
    const { lines } = w.state.pages[URL1];
    w.pages[URL1] = block;
    await w.week(1);
    await w.week(2);
    assert.deepEqual(w.log, [], String(block));
    await w.week(3);
    await w.week(4);
    assert.deepEqual([w.log, w.open[0].title], [["create"], "Official pages to check by hand"], String(block));
    assert.ok(w.open[0].body.includes(URL1) && w.open[0].body.includes("Since 2027-01-11"));
    assert.equal(w.state.pages[URL1].lines, lines); // the last good version is kept
  }
});

test("the shared issue follows the pages, and does not nag", async () => {
  const w = world(URL1, PDF);
  const blocked = () => new Response("", { status: 403 });
  w.pages = { [URL1]: blocked, [PDF]: () => pdf("a") };
  for (let n = 0; n < 3; n++) await w.week(n);
  assert.deepEqual(w.log, ["create"]);
  w.open = []; // a maintainer looked and closed it
  await w.week(3);
  assert.deepEqual(w.log, ["create"]);
  w.pages[PDF] = () => html("Moved"); // not the PDF any more
  for (let n = 4; n < 7; n++) await w.week(n);
  assert.deepEqual(w.log, ["create", "create"]);
  w.pages[URL1] = () => html("One");
  await w.week(7);
  assert.equal(w.log.at(-1), "edit");
  assert.ok(!w.open[0].body.includes(URL1) && w.open[0].body.includes(PDF));
  w.pages[PDF] = () => pdf("a");
  await w.week(8);
  assert.deepEqual([w.log.at(-1), w.open], ["close", []]);
});

test("not found on both days counts as a change, also for a page never seen before", async () => {
  for (const learn of [true, false]) {
    const w = world(PDF);
    w.pages[PDF] = () => pdf("a");
    if (learn) await w.week(0);
    w.pages[PDF] = () => new Response("", { status: 404 });
    await w.on(7);
    assert.deepEqual(w.log, []);
    await w.on(8, { secondLook: true });
    await w.week(2);
    assert.deepEqual(w.log, ["create"]);
    assert.match(w.open[0].body, /The page is gone/);
  }
});

test("not found on one day only is not a change", async () => {
  const w = world(URL1);
  w.pages[URL1] = () => html("One");
  await w.week(0);
  w.pages[URL1] = () => new Response("", { status: 404 });
  await w.on(7);
  w.pages[URL1] = () => html("One");
  await w.on(8, { secondLook: true });
  assert.deepEqual([w.log, w.state.pages[URL1].first], [[], undefined]);
});

test("a file that differs on each visit can't be compared", async () => {
  const w = world(PDF);
  let visit = 0;
  w.pages[PDF] = () => pdf(++visit);
  for (let n = 0; n < 4; n++) await w.week(n);
  assert.deepEqual(w.log, ["create"]);
  assert.match(w.open[0].body, /completely different on each visit/);
});

test("the script stays away when robots.txt says so or is broken, but not for ever", async () => {
  const w = world(URL1);
  w.pages[URL1] = () => html("One");
  w.robots = () => new Response("User-agent: *\nDisallow: /rules");
  await w.week(0);
  assert.equal(w.asked.length, 0);
  assert.match(w.state.pages[URL1].failing.why, /asks scripts to stay away/);
  w.robots = () => new Response("", { status: 503 });
  for (let n = 1; n < 5; n++) await w.week(n);
  assert.equal(w.asked.length, 0);
  assert.match(w.open[0].body, /robots\.txt can't be read \(the website answered 503\)/);
  w.robots = () => { throw Object.assign(new Error("fetch failed"), { cause: { code: "ENOTFOUND" } }); };
  await w.on(35.5);
  assert.equal(w.asked.length, 0);
  assert.equal(w.state.pages[URL1].failing.why, "no connection (ENOTFOUND)");
  w.robots = () => new Response("", { status: 503 });
  await w.week(6); // 35 days after it broke
  assert.equal(w.asked.length, 2);
});

test("when GitHub does not answer, the change is reported on the next run", async () => {
  const w = world(URL1);
  w.pages[URL1] = () => html("One");
  await w.week(0);
  w.pages[URL1] = () => html("Two");
  await w.on(7);
  const broken = { ...w.github, create: async () => { throw new Error("GitHub answered 502"); } };
  assert.match((await w.on(8, { secondLook: true, github: broken })).join(), /502/);
  assert.deepEqual(await w.on(14), []);
  assert.deepEqual(w.log, ["create"]);
});

test("a page that no guide uses any more is forgotten", async () => {
  const w = world(URL1);
  w.pages[URL1] = () => html("One");
  w.state.pages = { "https://old.example.gov.in/": { lines: ["x"] } };
  await w.on(0);
  assert.deepEqual(Object.keys(w.state.pages), [URL1]);
});

test("only the script's own open issues are found", async () => {
  const calls = [], body = "<!-- source-check: by hand -->";
  const pages = [Array.from({ length: 100 }, () => ({ number: 1, user: { login: "someone" }, body })), [{ number: 7, user: { login: "github-actions[bot]" }, body }]];
  const github = issues("a/b", "token", async (url, options) => { calls.push([options.method, url]); return Response.json(pages[calls.length - 1]); });
  assert.equal((await github.find(body)).number, 7);
  assert.ok(calls.every(([method, url]) => method === "GET" && url.startsWith("https://api.github.com/repos/a/b/issues?state=open")));
  await assert.rejects(issues("a/b", "t", async () => new Response("", { status: 403 })).create("t", "b"), /403/);
});

test("the workflow never starts from a pull request", async () => {
  const text = await readFile(new URL("../.github/workflows/check-sources.yml", import.meta.url), "utf8");
  const on = text.match(/^on:\n((?: .*\n)+)/m)[1];
  assert.deepEqual([...on.matchAll(/^ {2}(\w+):/gm)].map((m) => m[1]), ["schedule", "workflow_dispatch"]);
  assert.match(text, /^permissions: \{\}$/m);
  // The second cron decides which run is the second look
  assert.equal(text.split("23 4 * * 2").length, 3);
});
