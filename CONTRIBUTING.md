# Contributing to KaagazKit

Thank you for helping. Code, design, translations, docs and testing all count. Taking part in Social Winter of Code? Read [docs/swoc.md](docs/swoc.md) too.

## Before you start

1. Run the project on your computer, as described below.
2. Pick an issue. `good first issue` and `Easy` are good places to begin.
3. For an `Easy` issue, comment `/assign` and it is yours if it is free. For the others, comment and wait until you are assigned. **At most three open issues at a time, counted across all four SWoC projects.**
4. For a `Hard` issue, post a short plan first, so that nobody builds the wrong thing.

An assigned issue with no news for seven days gets a reminder, then goes back to the pool.

## Run it

You need [Node.js](https://nodejs.org/) 22 or newer. There is nothing to install.

```bash
npm start      # http://127.0.0.1:8080
```

## Test it

```bash
npm test
```

Then try your change in a browser, with the keyboard only, and at the width of a phone.

## Open the pull request

- Link the issue: `Closes #123`. Say what you changed and how you tested it.
- Change only what the issue asks for. Mention other problems you find; do not fix them in the same pull request.
- Fixing a bug? Add a test that fails without your fix.
- No new dependency without asking first.
- For anything people see: before and after screenshots, on a computer and on a phone.

## Rules of the project

- **Rules come only from official websites.** Not from blogs, videos, or an AI answer. Each paper in a guide links to the official page that asks for it.
- **A second person opens every source** and compares it with the guide before it is merged.
- **Nothing leaves the device.** No accounts, no tracking, no fonts or scripts from other websites. The page's own security rule blocks them.
- **Never ask for** Aadhaar or PAN numbers, passwords or one-time codes, not even in an example.
- **Explain, never decide.** No tax calculation and no advice on what to claim.
- **We do not submit forms** for people or sign in for them. The last step is always the official website.
- **Never look like a government website.** No emblem, no flag, no official logo.
- **Plain HTML, CSS and JavaScript**, with no build step and no packages.

## Where things are

| You want to | Look at |
|---|---|
| Add or correct a guide | [docs/writing-a-guide.md](docs/writing-a-guide.md), `guides/` |
| Change how files are made | `src/lib.js`, `tests/lib.test.mjs` |
| Change the pages | `src/app.js`, `src/style.css` |

## Using AI tools

They are allowed. If you use one, say so in your pull request: which tool, and for what. The template has a place for it. You must understand your change, have tested it, and be able to explain it. Pull requests that are clearly generated and unread will be closed.

## Licence

By contributing you agree that your work is published under the [MIT licence](LICENSE). Only add work that is yours or whose licence allows it.
