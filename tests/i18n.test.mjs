import assert from "node:assert/strict";
import test from "node:test";
import { createTranslator, preferredLanguage, searchGuides } from "../src/lib.js";

test("returns translated text when available", () => {
  const t = createTranslator("hi", { Language: "भाषा" });
  assert.equal(t("Language"), "भाषा");
});

test("falls back to English for missing or empty translations", () => {
  const t = createTranslator("hi", { Language: undefined, Empty: "" });
  assert.equal(t("Save file"), "Save file");
  assert.equal(t("Language"), "Language");
  assert.equal(t("Empty"), "");
});

test("returns English text when English is selected", () => {
  const t = createTranslator("en", { Language: "भाषा" });
  assert.equal(t("Language"), "Language");
});

test("preserves placeholders in translated strings", () => {
  const t = createTranslator("hi", { "{count} guides": "{count} मार्गदर्शिकाएँ" });
  assert.equal(t("{count} guides").replace("{count}", 3), "3 मार्गदर्शिकाएँ");
});

test("uses the browser's preferred language order", () => {
  const languages = [{ code: "en", name: "English" }, { code: "hi", name: "हिन्दी" }];
  assert.equal(preferredLanguage(languages, ["hi-IN", "en-US"]).code, "hi");
  assert.equal(preferredLanguage(languages, ["fr-FR", "en-US"]).code, "en");
  assert.equal(preferredLanguage(languages, []).code, "en");
});

test("searches translated guide titles, summaries, papers and notes", () => {
  const guides = [
    { title: "Passport", summary: "Travel", items: [{ text: "Proof", note: "Address" }] },
  ];
  const translated = { Passport: "पासपोर्ट", Travel: "यात्रा", Proof: "प्रमाण", Address: "पता" };
  const t = createTranslator("hi", translated);
  assert.deepEqual(searchGuides(guides, "पासपोर्ट", t), guides);
  assert.deepEqual(searchGuides(guides, "यात्रा", t), guides);
  assert.deepEqual(searchGuides(guides, "प्रमाण", t), guides);
  assert.deepEqual(searchGuides(guides, "पता", t), guides);
});
