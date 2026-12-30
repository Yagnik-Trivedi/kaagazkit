# KaagazKit

**Get your paperwork right the first time.**

[![Tests](https://github.com/Yagnik-Trivedi/kaagazkit/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/Yagnik-Trivedi/kaagazkit/actions/workflows/tests.yml) [![MIT licence](https://img.shields.io/badge/licence-MIT-blue)](LICENSE) [![Good first issues](https://img.shields.io/github/issues/Yagnik-Trivedi/kaagazkit/good%20first%20issue?label=good%20first%20issues&color=0e8a16)](https://github.com/Yagnik-Trivedi/kaagazkit/labels/good%20first%20issue)

### [Open KaagazKit](https://yagnik-trivedi.github.io/kaagazkit/)

Pick what you want to apply for, answer a question or two, and get the papers to collect, files in the exact size the form accepts, and the official website to finish on.

> KaagazKit is **not a government website**. Rules change, and the official website always counts. It gives no legal or tax advice.

![The guide for a new PAN card: two questions, then the papers to collect with exact file sizes and official sources](docs/images/guide.png)

## What it does

- **Guides** for a new PAN card, a first passport, the scholarship registration number (OTR), and the papers for a simple income tax return. Every paper links to the official page that asks for it, and every guide shows when it was last checked.
- **Photo and signature**: exact size in centimetres, DPI and a limit in KB. With the name and date under it, when an exam wants that.
- **Photos to one PDF**, with a limit for each page.

Everything happens on your own device. There is no account and no tracking, and the page is not allowed to send anything to another website.

## Run it yourself

You need [Node.js](https://nodejs.org/) 22 or newer. There is nothing to install.

```bash
npm start      # http://127.0.0.1:8080
npm test
```

It is plain HTML, CSS and JavaScript with no build step. Every change on `main` goes online through GitHub Pages.

## Contributing

The most useful thing you can do is write or check a guide. You do not need to be a programmer: [docs/writing-a-guide.md](docs/writing-a-guide.md). For everything else, see [CONTRIBUTING.md](CONTRIBUTING.md), the [roadmap](ROADMAP.md) and the notes for [Social Winter of Code](docs/swoc.md).

## Licence

[MIT](LICENSE)
