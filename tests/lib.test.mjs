import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { applies, fit, isOld, pdf, pixels, problems, searchGuides, setDpi } from "../src/lib.js";

const json = async (f) => JSON.parse(await readFile(new URL(`../guides/${f}`, import.meta.url), "utf8"));

test("every guide is listed, and none has a problem", async () => {
  const files = (await readdir(new URL("../guides/", import.meta.url))).filter((f) => f !== "index.json");
  assert.deepEqual((await json("index.json")).map((id) => `${id}.json`).sort(), files.sort());
  for (const f of files) assert.deepEqual(problems(await json(f)), [], f);
});

test("a guide without an official source or with a wrong answer is refused", async () => {
  const g = await json("pan-new.json");
  for (const source of ["https://some-blog.in/pan", "http://www.incometaxindia.gov.in/pan", "https://gov.in.example.com/x", "https://notproteantech.in/x", undefined])
    assert.match(problems({ ...g, items: [{ text: "x", source }] }).join(), /official website/, String(source));
  assert.match(problems({ ...g, items: [{ ...g.items[0], when: { way: "post" } }] }).join(), /no question/);
  assert.match(problems({ ...g, checked: "yesterday" }).join(), /date/);
  assert.match(problems({ ...g, files: { photo: { label: "x", kind: "image", dpi: 200 } } }).join(), /size limits/);
});

test("the list follows the answers", async () => {
  const g = await json("pan-new.json");
  const texts = (a) => g.items.filter((i) => applies(i, a)).map((i) => i.text).join("|");
  assert.match(texts({ way: "scan", born: "before" }), /signature/);
  assert.doesNotMatch(texts({ way: "ekyc", born: "before" }), /signature|Birth/);
});

test("centimetres become pixels", () => assert.deepEqual([pixels(2.5, 200), pixels(3.5, 200)], [197, 276]));

test("the DPI is written with and without a JFIF header", () => {
  const plain = Uint8Array.from([0xff, 0xd8, 0xff, 0xdb, 1, 2]);
  const made = setDpi(plain, 300);
  assert.deepEqual([...made.slice(13, 18)], [1, 1, 44, 1, 44]);
  assert.deepEqual([...made.slice(20)], [0xff, 0xdb, 1, 2]);
  const again = setDpi(made, 200);
  assert.deepEqual([...again.slice(13, 18)], [1, 0, 200, 0, 200]);
  assert.equal(again.length, made.length);
  assert.throws(() => setDpi(Uint8Array.from([1, 2]), 200), /JPEG/);
});

test("the best quality under the limit is found, or none", async () => {
  const encode = async (q) => new Uint8Array(Math.round(q * 1000));
  const got = await fit(encode, 600);
  assert.ok(got.length <= 600 && got.length > 580, String(got.length));
  assert.equal((await fit(encode, 2000)).length, 950);
  assert.equal(await fit(encode, 100), null);
});

test("the PDF points at its own objects", () => {
  const text = Buffer.from(pdf([{ jpeg: Uint8Array.from([255, 216, 1]), width: 200, height: 400 }, { jpeg: Uint8Array.from([255, 216]), width: 400, height: 200 }], 200)).toString("latin1");
  const table = Number(text.match(/startxref\n(\d+)/)[1]);
  assert.equal(text.slice(table, table + 4), "xref");
  [...text.slice(table).matchAll(/(\d{10}) 00000 n/g)].forEach((m, i) => assert.ok(text.slice(Number(m[1])).startsWith(`${i + 1} 0 obj`)));
  assert.match(text, /\/Count 2/);
  assert.match(text, /MediaBox \[0 0 72\.00 144\.00\]/);
});

test("a guide gets old", () => {
  assert.equal(isOld("2026-12-29", new Date("2027-03-01")), false);
  assert.equal(isOld("2026-12-29", new Date("2027-08-01")), true);
});

test("Maharashtra asks for age and medical documents independently", async () => {
  const g = await json("income-maharashtra.json");
  for (const minor of ["yes", "no"]) {
    for (const medical of ["yes", "no"]) {
      const items = g.items.filter((item) => applies(item, { minor, medical }));
      assert.equal(items.some((item) => item.when?.minor), minor === "yes");
      assert.equal(items.some((item) => item.when?.medical), medical === "yes");
      assert.equal(items.filter((item) => !item.when).length, 4);
    }
  }
});

test("guide search finds papers and notes, ranking title matches first", async () => {
  const tax = await json("income-tax-itr1.json");
  const title = { title: "Form 16", summary: "", items: [] };
  const note = { title: "Checklist", summary: "Salary", items: [{ text: "Slip", note: "Form 16" }] };
  const guides = [tax, note, title];
  assert.deepEqual(searchGuides(guides, "  FORM  16 "), [title, tax, note]);
  assert.deepEqual(searchGuides([note], "salary 16"), [note]);
  assert.deepEqual(searchGuides(guides, " "), [tax, note, title]);
  assert.deepEqual(searchGuides(guides, "missing-term"), []);
});
