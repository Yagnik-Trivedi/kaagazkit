import { applies, fit, isOld, pdf, pixels, problems, setDpi } from "./lib.js";

const $ = (s, at = document) => at.querySelector(s);
const main = $("#main");
const say = (words) => ($("#live").textContent = words);

// text only, never HTML
function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in e ? (e[k] = v) : e.setAttribute(k, v);
  e.append(...children.flat().filter((c) => c != null && c !== false));
  return e;
}
const out = (words, href) => el("a", { href, target: "_blank", rel: "noopener noreferrer" }, words);
const day = (iso) => new Date(iso).toLocaleDateString(language === "en" ? "en-IN" : language, { day: "numeric", month: "long", year: "numeric" });

// replaceChildren writes "undefined" and "false" as words, so leave those out
const show = (...parts) => main.replaceChildren(...parts.filter(Boolean));

async function json(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`${path} could not be loaded`);
  return r.json();
}

// Internationalisation. English is the source of truth and lives in the markup
// and in this file, so the app always works with no translation at all. Every
// other language is one JSON file in lang/ named after its code, plus one line
// in lang/index.json, so adding a language needs no code change.
// A string with no translation falls back to the English one.
let language = "en";
let languages = [{ code: "en", name: "English" }];
let translations = {};

const t = (words) => language === "en" ? words : (translations[words] ?? words);

const chosen = (() => {
  try { return localStorage.getItem("kaagazkit:language"); } catch { return null; }
})();

async function loadLanguages() {
  try {
    const listed = await json("lang/index.json");
    if (Array.isArray(listed)) {
      languages = listed.filter((l) => l && typeof l.code === "string" && typeof l.name === "string" && /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i.test(l.code));
    }
  } catch { /* English on its own is still a working app. */ }
  if (!languages.some((l) => l.code === "en")) languages.unshift({ code: "en", name: "English" });
  // Their last choice wins, otherwise the language their browser asks for.
  const saved = chosen && languages.find((l) => String(chosen).toLowerCase() === l.code.toLowerCase());
  const asked = (navigator.languages ?? [navigator.language ?? ""]).filter(Boolean).map((w) => String(w).toLowerCase());
  const match = saved ?? languages.find((l) => asked.some((w) => w === l.code.toLowerCase() || w.startsWith(`${l.code.toLowerCase()}-`)));
  language = match ? match.code : "en";
}

async function loadTranslations() {
  if (language === "en") {
    translations = {};
    return;
  }
  try {
    const loaded = await json(`lang/${language}.json`);
    translations = loaded && typeof loaded === "object" && !Array.isArray(loaded) ? loaded : {};
  } catch {
    // A missing or broken translation file must never stop the English app working.
    translations = {};
  }
}

function languagePicker() {
  if (languages.length < 2) return;
  const select = el("select", {
    id: "language",
    onchange: async (event) => {
      language = languages.some((l) => l.code === event.target.value) ? event.target.value : "en";
      try { localStorage.setItem("kaagazkit:language", language); } catch { /* not kept */ }
      await loadTranslations();
      select.setAttribute("aria-label", t("Language"));
      translateStaticContent();
      document.documentElement.lang = language;
      await route();
    }
  }, ...languages.map((l) => el("option", { value: l.code }, l.name)));
  select.value = language;
  select.setAttribute("aria-label", t("Language"));
  const host = $("header") ?? document.body;
  if (!$("#language")) host.append(
  el("label", { className: "language-picker" },
    el("span", { "data-i18n": "Language" }, t("Language")),
    select
  )
);
}
function translateStaticContent() {
  document.querySelectorAll("[data-i18n]").forEach((element) => {
    const key = element.dataset.i18n;
    element.textContent = t(key);
  });
}

const load = async (id) => {
  const g = await json(`guides/${id}.json`);
  const wrong = problems(g);
  if (wrong.length) throw new Error(`This guide has a mistake: ${wrong.join("; ")}`);
  return { id, ...g };
};

async function home() {
  const guides = await Promise.all((await json("guides/index.json")).map(load));
  const find = el("input", { type: "search", id: "find", placeholder: t("PAN, passport, scholarship…") });
  const list = el("ul", { className: "guides" });
  const draw = () => {
    const words = find.value.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = guides.filter((g) => words.every((w) =>
      `${g.title} ${g.summary} ${t(g.title)} ${t(g.summary)}`.toLowerCase().includes(w)));
    list.replaceChildren(...hits.map((g) => el("li", {}, el("a", { href: `#${g.id}` }, el("b", {}, t(g.title)), el("span", {}, t(g.summary))))));
    if (!hits.length) list.append(el("li", {}, t("No guide for that yet.")));
    say(t("{count} guides").replace("{count}", hits.length));
  };
  find.oninput = draw;
  show(el("h1", {}, t("Get your paperwork right the first time")),
    el("p", { className: "lead" }, t("Pick what you need. You get a list of papers to collect, files in the right size, and the official website to finish on.")),
    el("label", { htmlFor: "find" }, t("What do you want to do?")), find, list,
    el("h2", {}, t("Only need to fix a file?")),
    el("ul", { className: "guides" }, el("li", {}, el("a", { href: "#photo" }, el("b", {}, t("Resize a photo or signature")), el("span", {}, t("To a width, a height and a limit in KB")))),
      el("li", {}, el("a", { href: "#pdf" }, el("b", {}, t("Turn photos into one PDF")), el("span", {}, t("With a limit for each page"))))));
  draw();
  document.title = "KaagazKit";
}

// Only on this device. Private windows and strict settings may refuse; the page then works without it.
const kept = (id) => { try { return JSON.parse(localStorage.getItem(`kaagazkit:${id}`)) ?? {}; } catch { return {}; } };
const keep = (id, what) => { try { what ? localStorage.setItem(`kaagazkit:${id}`, JSON.stringify(what)) : localStorage.removeItem(`kaagazkit:${id}`); } catch { /* not kept */ } };

function guide(g) {
  const before = kept(g.id), ticked = new Set(before.ticked);
  // a guide can change: drop answers it no longer offers
  const answers = Object.fromEntries((g.questions ?? []).map((q) => [q.id, before.answers?.[q.id]]).filter(([id, a]) => g.questions.find((q) => q.id === id).options[a]));
  const save = () => keep(g.id, { answers, ticked: [...ticked] });
  const list = el("ol", { className: "papers" }), count = el("p", { className: "count", role: "status" });
  const draw = () => {
    const waiting = (g.questions ?? []).filter((q) => !answers[q.id]);
    if (waiting.length) {
      list.replaceChildren();
      count.textContent = t(waiting.length === 1 ? "Answer one more question to see your list." : "Answer {count} questions to see your list.").replace("{count}", waiting.length);
      return;
    }
    const mine = g.items.filter((i) => applies(i, answers));
    const tell = () => (count.textContent = t("{ready} of {total} ready")
      .replace("{ready}", mine.filter((i) => ticked.has(i.text)).length)
      .replace("{total}", mine.length));
    list.replaceChildren(...mine.map((i) => {
      const file = i.file && g.files[i.file];
      return el("li", {}, el("label", {}, el("input", { type: "checkbox", checked: ticked.has(i.text), onchange: (e) => { ticked[e.target.checked ? "add" : "delete"](i.text); save(); tell(); } }), el("span", {}, t(i.text))),
        i.note && el("p", {}, t(i.note)),
        file && el("p", {}, `${limits(file)} `, el("a", { href: `#${g.id}/${i.file}` }, t("Make this file"))),
        el("p", { className: "source" }, out(t("Official source"), i.source)));
    }));
    tell();
  };
  show(el("p", {}, el("a", { href: "#" }, t("All guides"))), el("h1", {}, t(g.title)), el("p", { className: "lead" }, t(g.summary)),
    el("p", { className: "checked" }, t("Checked on {date} against the official pages.").replace("{date}", day(g.checked))),
    isOld(g.checked) && el("p", { className: "warn" }, t("This was checked a long time ago. Compare it with the official website first.")),
    ...(g.warnings ?? []).map((w) => el("p", { className: "warn" }, t(w))),
    ...(g.questions ?? []).map((q) => el("fieldset", {}, el("legend", {}, t(q.ask)),
      ...Object.entries(q.options).map(([v, words]) => el("label", { className: "choice" }, el("input", { type: "radio", name: q.id, value: v, checked: answers[q.id] === v, onchange: () => { answers[q.id] = v; save(); draw(); } }), t(words))))),
    el("h2", {}, t("Your papers")), count, list, el("button", { type: "button", className: "print", onclick: () => print() }, t("Print this list")), " ",
    el("button", { type: "button", className: "print", onclick: () => { keep(g.id); guide(g); say(t("Cleared")); } }, t("Clear my answers")),
    el("p", { className: "source" }, t("Your answers and ticks are kept on this device only. Clear them if others use it too.")),
    el("h2", {}, t("Then")), el("ol", {}, ...g.steps.map((s) => el("li", {}, t(s)))),
    el("p", {}, el("a", { className: "button", href: g.official.url, target: "_blank", rel: "noopener noreferrer" }, t("Go to {name}").replace("{name}", g.official.name))),
    el("p", { className: "source" }, t("Never give your password or a one-time code to anyone, and check that the address is the official one.")));
  document.title = `${t(g.title)} | KaagazKit`;
  draw();
}

const limits = (f) => f.kind === "image"
  ? t("JPEG, {height} cm high, {width} cm wide, {dpi} DPI, at most {kb} KB.").replace("{height}", f.heightCm).replace("{width}", f.widthCm).replace("{dpi}", f.dpi).replace("{kb}", f.maxKB)
  : t("PDF, {dpi} DPI, at most {kb} KB for each page{grey}.").replace("{dpi}", f.dpi).replace("{kb}", f.maxKBPerPage).replace("{grey}", f.grey ? t(", black and white") : "");
const number = (id, words, value, min, max, step = "any") => el("label", {}, words, el("input", { type: "number", id, value, min, max, step, required: true }));
const bytes = (canvas, quality) => new Promise((ok, no) => canvas.toBlob((b) => b ? b.arrayBuffer().then((a) => ok(new Uint8Array(a)), no) : no(new Error(t("The picture could not be saved."))), "image/jpeg", quality));
const picture = async (file) => {
  try { return await createImageBitmap(file); } catch { throw new Error(t("{name} is not a picture this browser can open. Try a JPG or PNG.").replace("{name}", file.name)); }
};
let link;
function download(data, type, name) {
  if (link) URL.revokeObjectURL(link);
  link = URL.createObjectURL(new Blob([data], { type }));
  return el("a", { className: "button", href: link, download: name }, t("Save {name} ({size} KB)").replace("{name}", name).replace("{size}", Math.ceil(data.length / 1000)));
}
const back = (from) => el("p", {}, el("a", { href: from ? `#${from.id}` : "#" }, from ? t('Back to "{title}"').replace("{title}", t(from.title)) : t("All guides")));

function photo(rule = { widthCm: 3.5, heightCm: 4.5, dpi: 200, maxKB: 50 }, from) {
  const error = el("p", { className: "error", role: "alert" }), done = el("div", { ariaLive: "polite" });
  const canvas = el("canvas", { width: 1, height: 1, role: "img", ariaLabel: t("How the picture will be cut") });
  const choose = el("input", { type: "file", id: "file", accept: "image/*" });
  const slide = (id, words, value, min, max) => el("label", {}, words, el("input", { type: "range", id, value, min, max, step: 1, oninput: () => draw() }));
  const settings = el("div", { className: "row" }, number("w", t("Width in cm"), rule.widthCm, 0.5, 30), number("h", t("Height in cm"), rule.heightCm, 0.5, 30), number("dpi", t("DPI"), rule.dpi, 72, 600, 1), number("kb", t("At most KB"), rule.maxKB, 3, 5000, 1));
  const place = el("div", { className: "row", hidden: true }, slide("zoom", t("Zoom"), 100, 100, 400), slide("x", t("Left or right"), 50, 0, 100), slide("y", t("Up or down"), 50, 0, 100));
  // Some exams want these printed under the face. In a guide, only when its rule says so.
  const caption = el("div", { className: "row", hidden: Boolean(from) && !rule.caption },
    el("label", {}, t("Name under the photo, if the form wants it"), el("input", { id: "name", maxLength: 60, autocomplete: "off" })),
    el("label", {}, t("Date the photo was taken, if the form wants it"), el("input", { id: "taken", type: "date" })));
  const make = el("button", { type: "submit" }, t("Make the file"));
  let img;
  const v = (id) => Number($(`#${id}`).value);
  function draw() {
    done.replaceChildren();
    if (!img) return;
    const w = pixels(v("w"), v("dpi")), h = pixels(v("h"), v("dpi"));
    if (!(w > 0 && h > 0 && w * h < 4e7)) return;
    [canvas.width, canvas.height] = [w, h];
    const c = canvas.getContext("2d");
    c.fillStyle = "#fff"; // a transparent PNG would turn black
    c.fillRect(0, 0, w, h);
    c.imageSmoothingQuality = "high";
    const lines = [$("#name").value.trim(), $("#taken").value.split("-").reverse().join("-")].filter(Boolean);
    const line = Math.round(h * 0.08), strip = lines.length ? Math.round(line * (lines.length + 0.4)) : 0, top = h - strip;
    const scale = Math.max(w / img.width, top / img.height) * (v("zoom") / 100), sw = w / scale, sh = top / scale;
    c.drawImage(img, (img.width - sw) * (v("x") / 100), (img.height - sh) * (v("y") / 100), sw, sh, 0, 0, w, top);
    c.fillStyle = "#000";
    c.textAlign = "center";
    c.textBaseline = "middle";
    lines.forEach((words, i) => {
      c.font = `600 ${line * 0.8}px system-ui, sans-serif`;
      const wide = c.measureText(words).width, room = w * 0.94;
      if (wide > room) c.font = `600 ${line * 0.8 * (room / wide)}px system-ui, sans-serif`;
      c.fillText(words, w / 2, top + line * (i + 0.7));
    });
  }
  settings.oninput = caption.oninput = draw;
  choose.onchange = async () => {
    error.textContent = "";
    try { img = choose.files[0] && await picture(choose.files[0]); place.hidden = !img; draw(); } catch (e) { img = null; error.textContent = e.message; }
  };
  const title = rule.label ? t(rule.label) : t("Resize a photo or signature");
  show(back(from), el("h1", {}, title),
    rule.label && el("p", { className: "lead" }, limits(rule)), rule.note && el("p", {}, t(rule.note)),
    el("form", { onsubmit: async (e) => {
      e.preventDefault();
      error.textContent = "";
      if (!img) return void (error.textContent = t("Choose a picture first."), choose.focus());
      make.disabled = true;
      try {
        const data = await fit(async (q) => setDpi(await bytes(canvas, q), v("dpi")), v("kb") * 1000);
        if (!data) throw new Error(t("It cannot be made that small at this size and still be readable. Check the limit, or lower the DPI if the form allows it."));
        done.replaceChildren(el("p", {}, t("{width} × {height} pixels. Open it and check that it is clear.").replace("{width}", canvas.width).replace("{height}", canvas.height)), download(data, "image/jpeg", from ? `${from.id}-${rule.name}.jpg` : "picture.jpg"));
      } catch (x) { error.textContent = x.message; }
      make.disabled = false;
    } }, el("label", {}, t("Your picture. It stays on this device."), choose), settings, caption, place, canvas, error, make, done));
  document.title = `${title} | KaagazKit`;
}

function documents(rule = { dpi: 200, maxKBPerPage: 300, grey: false }, from) {
  const error = el("p", { className: "error", role: "alert" }), done = el("div", { ariaLive: "polite" });
  const choose = el("input", { type: "file", id: "file", accept: "image/*", multiple: true, onchange: () => done.replaceChildren() });
  const grey = el("input", { type: "checkbox", id: "grey", checked: Boolean(rule.grey) });
  const make = el("button", { type: "submit" }, t("Make the PDF"));
  const title = rule.label ? t(rule.label) : t("Turn photos into one PDF");
  show(back(from), el("h1", {}, title), rule.label && el("p", { className: "lead" }, limits(rule)),
    el("form", { onsubmit: async (e) => {
      e.preventDefault();
      error.textContent = "";
      const files = [...choose.files];
      if (!files.length) return void (error.textContent = t("Choose at least one picture."), choose.focus());
      make.disabled = true;
      try {
        const dpi = Number($("#dpi").value), max = Number($("#kb").value) * 1000, pages = [];
        for (const f of files) {
          const img = await picture(f), long = pixels(29.7, dpi), short = pixels(21, dpi);
          const [w, h] = img.width > img.height ? [long, short] : [short, long]; // A4, lying or standing
          const canvas = el("canvas", { width: w, height: h }), c = canvas.getContext("2d");
          c.fillStyle = "#fff";
          c.fillRect(0, 0, w, h);
          if (grey.checked) c.filter = "grayscale(1)";
          const s = Math.min(w / img.width, h / img.height);
          c.drawImage(img, (w - img.width * s) / 2, (h - img.height * s) / 2, img.width * s, img.height * s);
          const jpeg = await fit((q) => bytes(canvas, q), max - 1500); // room for the PDF around it
          if (!jpeg) throw new Error(t("{name} cannot be made that small and still be readable.").replace("{name}", f.name));
          pages.push({ jpeg, width: w, height: h });
        }
        done.replaceChildren(el("p", {}, t("{count} page(s), A4. Open it and check that every word can be read.").replace("{count}", pages.length)), download(pdf(pages, dpi), "application/pdf", from ? `${from.id}-${rule.name}.pdf` : "documents.pdf"));
      } catch (x) { error.textContent = x.message; }
      make.disabled = false;
    } }, el("label", {}, t("Pictures of the pages, in order. They stay on this device."), choose),
    el("div", { className: "row" }, number("dpi", t("DPI"), rule.dpi, 72, 300, 1), number("kb", t("At most KB for each page"), rule.maxKBPerPage, 20, 5000, 1)),
    el("label", { className: "choice" }, grey, t("Without colour")), error, make, done));
  document.title = `${title} | KaagazKit`;
}

async function route() {
  const [id, file] = decodeURIComponent(location.hash.slice(1)).split("/");
  try {
    if (!id) await home();
    else if (id === "photo") photo();
    else if (id === "pdf") documents();
    else if (!/^[a-z0-9-]+$/.test(id) || !(await json("guides/index.json")).includes(id)) throw new Error("There is no such guide.");
    else {
      const g = await load(id), rule = g.files?.[file];
      if (rule) (rule.kind === "image" ? photo : documents)({ name: file, ...rule }, g);
      else guide(g);
    }
  } catch (e) {
    show(el("h1", {}, t("That did not work")), el("p", { className: "error", role: "alert" }, t(e.message)), el("a", { href: "#" }, t("All guides")));
  }
  scrollTo(0, 0);
}
async function start() {
  await loadLanguages();
  await loadTranslations();
  document.documentElement.lang = language;
  languagePicker();
  translateStaticContent();
  await route();
}
addEventListener("hashchange", async () => { await route(); main.focus(); });
$(".skip").onclick = (e) => { e.preventDefault(); main.focus(); }; // the address holds the open guide
start();
