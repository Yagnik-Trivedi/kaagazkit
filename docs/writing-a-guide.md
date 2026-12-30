# Writing a guide

A guide is one JSON file in `guides/`. The easiest start is to copy `guides/pan-new.json`.

## Rules

1. Use only official websites. The tests refuse any address that does not end in `.gov.in` or `.nic.in`. (Protean is allowed too, because the Income Tax Department sends PAN applicants there. Ask before adding another exception.)
2. Open every source yourself, on the day you write. A blog that quotes the rule is not enough, and neither is an AI answer.
3. If two official pages disagree, use the stricter rule and say so in a `note`.
4. If you cannot find an official page, leave the paper out and mention it in the pull request.
5. Write short sentences in your own words. Do not copy the official text.
6. No real names, numbers or documents.

## Fields

| Field | Meaning |
|---|---|
| `title`, `summary` | What it is, and who it is for |
| `official` | Name and address of the website where people finish |
| `checked` | The day you compared everything, such as `2026-12-29` |
| `questions` | Only those that change the list. `options` is a list of `value: words` |
| `items` | The papers: `text`, an optional `note`, `source`, and `when` to show it only for some answers |
| `file` in an item | The name of a rule in `files`; adds a link to the tool |
| `files` | `kind: "image"` needs `widthCm`, `heightCm`, `dpi` and `maxKB`; `kind: "pdf"` needs `dpi` and `maxKBPerPage` |
| `caption` in an image rule | `true` when the form wants the name or date printed under the photo |
| `steps`, `warnings` | What to do next, and what often goes wrong |

Add the file name, without `.json`, to `guides/index.json` and run `npm test`. It names every mistake.

## Checking a guide

Open each source, compare it with the guide, and write in the pull request which pages you opened and when. After 180 days the page itself tells people that a guide is old. To renew one, compare everything again and change `checked`. Never change only the date.
