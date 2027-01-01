// The parts without a page: they run in the browser and in the tests.

/** Translate a source string, falling back to English when it is missing. */
export const createTranslator = (language, translations = {}) =>
  (words) => language === "en" ? words : (translations[words] ?? words);

/** Respect the browser's language preference order, not the app's language list order. */
export function preferredLanguage(languages, requested) {
  for (const preference of requested) {
    const wanted = String(preference).toLowerCase();
    const match = languages.find(({ code }) => {
      const available = code.toLowerCase();
      return wanted === available || wanted.startsWith(`${available}-`);
    });
    if (match) return match;
  }
  return languages.find(({ code }) => code.toLowerCase() === "en") ?? languages[0];
}

export const pixels = (cm, dpi) => Math.round((cm / 2.54) * dpi);

/** Which items of a guide apply to these answers. */
export const applies = (item, answers) => Object.entries(item.when ?? {}).every(([q, a]) => answers[q] === a);

/** Writes the resolution into a JPEG. A canvas saves without one, and some forms check it. */
export function setDpi(jpeg, dpi) {
  const out = new Uint8Array(jpeg);
  if (out[0] !== 0xff || out[1] !== 0xd8) throw new Error("not a JPEG");
  const jfif = out[2] === 0xff && out[3] === 0xe0 && String.fromCharCode(...out.slice(6, 10)) === "JFIF";
  const density = [1, dpi >> 8, dpi & 255, dpi >> 8, dpi & 255]; // 1: dots per inch
  if (jfif) {
    out.set(density, 13);
    return out;
  }
  const head = [0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, ...density, 0, 0];
  const longer = new Uint8Array(head.length + out.length - 2);
  longer.set(head);
  longer.set(out.subarray(2), head.length);
  return longer;
}

/** The best quality whose file still fits. encode(quality) resolves to bytes. Null when even the lowest is too large. */
export async function fit(encode, maxBytes, low = 0.3, high = 0.95) {
  let best = await encode(high);
  if (best.length <= maxBytes) return best;
  best = null;
  for (let i = 0; i < 7; i++) {
    const middle = (low + high) / 2;
    const bytes = await encode(middle);
    if (bytes.length <= maxBytes) [best, low] = [bytes, middle];
    else high = middle;
  }
  if (!best) {
    const last = await encode(low);
    if (last.length <= maxBytes) best = last;
  }
  return best;
}

/** A PDF with one JPEG on each page. pages: [{ jpeg, width, height }] in pixels. */
export function pdf(pages, dpi) {
  const parts = [], at = [];
  let size = 0;
  const add = (x) => { const b = typeof x === "string" ? new TextEncoder().encode(x) : x; parts.push(b); size += b.length; };
  const object = (n, write) => { at[n] = size; add(`${n} 0 obj\n`); write(); add("\nendobj\n"); };
  add("%PDF-1.4\n");
  object(1, () => add("<< /Type /Catalog /Pages 2 0 R >>"));
  object(2, () => add(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}] >>`));
  pages.forEach(({ jpeg, width, height }, i) => {
    const n = 3 + i * 3, w = ((width / dpi) * 72).toFixed(2), h = ((height / dpi) * 72).toFixed(2), draw = `q ${w} 0 0 ${h} 0 0 cm /I Do Q`;
    object(n, () => add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Contents ${n + 1} 0 R /Resources << /XObject << /I ${n + 2} 0 R >> >> >>`));
    object(n + 1, () => add(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
    object(n + 2, () => {
      add(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
      add(jpeg);
      add("\nendstream");
    });
  });
  const table = size;
  add(`xref\n0 ${at.length}\n0000000000 65535 f \n${at.slice(1).map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}`);
  add(`trailer\n<< /Size ${at.length} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const b of parts) { out.set(b, offset); offset += b.length; }
  return out;
}

/** Problems of a guide, in words. An empty list means that it can be shown. */
export function problems(g) {
  const found = [], need = (ok, what) => ok || found.push(what);
  const link = (u) => { try { return new URL(u).protocol === "https:"; } catch { return false; } };
  const host = (u) => { try { return new URL(u).hostname; } catch { return ""; } };
  // Protean runs one of the two official PAN websites that the Income Tax Department links to
  const official = (u) => link(u) && (/\.(gov|nic)\.in$/.test(host(u)) || /(^|\.)proteantech\.in$/.test(host(u)));
  for (const k of ["title", "summary"]) need(typeof g[k] === "string" && g[k].trim(), `${k} is missing`);
  need(official(g.official?.url) && g.official?.name, "official: a name and an https address of an official website are needed");
  need(/^\d{4}-\d{2}-\d{2}$/.test(g.checked ?? "") && !Number.isNaN(Date.parse(g.checked)), "checked: a date like 2026-12-29 is needed");
  need(g.items?.length, "items: at least one is needed");
  need(g.steps?.length, "steps: at least one is needed");
  const asked = Object.fromEntries((g.questions ?? []).map((q) => [q.id, q.options]));
  for (const i of g.items ?? []) {
    need(i.text, "an item has no text");
    need(official(i.source), `"${i.text}": source must be a page of an official website`);
    for (const [q, a] of Object.entries(i.when ?? {})) need(asked[q]?.[a], `"${i.text}": no question "${q}" with the answer "${a}"`);
    if (i.file) need(g.files?.[i.file], `"${i.text}": there is no file rule "${i.file}"`);
  }
  for (const [name, f] of Object.entries(g.files ?? {})) {
    need(f.label && f.dpi > 0, `file "${name}": label and dpi are needed`);
    need(f.kind === "image" ? f.widthCm > 0 && f.heightCm > 0 && f.maxKB > 0 : f.kind === "pdf" && f.maxKBPerPage > 0, `file "${name}": the size limits are incomplete`);
  }
  return found;
}

export const OLD_AFTER_DAYS = 180;
export const isOld = (checked, today = new Date()) => (today - new Date(checked)) / 86400000 > OLD_AFTER_DAYS;

/** Keep guide order within each group while putting title matches first. */
export function searchGuides(guides, query, translate = (text) => text) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (text) => words.every((word) => text.includes(word));
  const titles = [];
  const other = [];
  for (const guide of guides) {
    const title = translate(guide.title);
    const summary = translate(guide.summary);
    if (matches(title.toLowerCase())) {
      titles.push(guide);
      continue;
    }
    const papers = guide.items.map((item) => [translate(item.text), translate(item.note ?? "")].join(" "));
    if (matches([title, summary, ...papers].join(" ").toLowerCase())) other.push(guide);
  }
  return titles.concat(other);
}
