import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(
  new URL("../src/app.js", import.meta.url),
  "utf8"
);

// Extract the actual translation function from app.js.
const match = app.match(
  /const t = \(words\) => language === "en" \? words : \(translations\[words\] \?\? words\);/
);

assert.ok(match, "Translation function was not found in src/app.js");

function getTranslator(language, translations = {}) {
  return new Function(
    "language",
    "translations",
    `${match[0]}; return t;`
  )(language, translations);
}

test("returns translated text when available", () => {
  const t = getTranslator("hi", {
    Language: "भाषा",
  });

  assert.equal(t("Language"), "भाषा");
});

test("falls back to English for missing translations", () => {
  const t = getTranslator("hi", {
    Language: "भाषा",
  });

  assert.equal(t("Save file"), "Save file");
});

test("returns English text when English is selected", () => {
  const t = getTranslator("en", {
    Language: "भाषा",
  });

  assert.equal(t("Language"), "Language");
});

test("handles empty translation objects", () => {
  const t = getTranslator("hi", {});

  assert.equal(t("Save file"), "Save file");
});

test("handles missing translation values", () => {
  const t = getTranslator("hi", {
    Language: undefined,
  });

  assert.equal(t("Language"), "Language");
});

test("preserves translated strings containing placeholders", () => {
  const t = getTranslator("hi", {
    "{count} guides": "{count} मार्गदर्शिकाएँ",
  });

  assert.equal(
    t("{count} guides").replace("{count}", 3),
    "3 मार्गदर्शिकाएँ"
  );
});
