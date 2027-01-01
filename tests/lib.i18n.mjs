import test from "node:test";
import assert from "node:assert/strict";

function createTranslator(language, translations = {}) {
  return (words) =>
    language === "en" ? words : (translations[words] ?? words);
}

test("returns translated text when available", () => {
  const t = createTranslator("hi", {
    "Language": "भाषा"
  });

  assert.equal(t("Language"), "भाषा");
});

test("falls back to English for missing translations", () => {
  const t = createTranslator("hi", {
    "Language": "भाषा"
  });

  assert.equal(t("Save file"), "Save file");
});

test("returns English text when English is selected", () => {
  const t = createTranslator("en", {
    "Language": "भाषा"
  });

  assert.equal(t("Language"), "Language");
});

test("handles empty translation files", () => {
  const t = createTranslator("hi", {});

  assert.equal(t("Save file"), "Save file");
});
