# For coding agents

Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Its project rules are not negotiable, above all: rules only from official pages that were really opened, nothing leaves the device, and no advice.

- Run with `npm start`, test with `npm test`. Plain JavaScript, no packages, no build step.
- `src/lib.js` has no page code and is tested in Node. `src/app.js` draws the pages; put text in with `el()`, never as HTML.
- Never invent a document, limit, fee, date or address. If an official page cannot be opened, say so and leave it out.
- Make the smallest change that solves the issue. For a bug, write the failing test first.
