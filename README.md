<h1 align="center"><a name="youtube-ui-tweaks-icon"><img src="https://cdn.jsdelivr.net/gh/JanGaida/youtube-ui-tweaks@main/src/assets/icon.svg" width="32" alt="YouTube UI Tweaks icon" align="texttop"></a> YouTube UI Tweaks</h1>

> A Tampermonkey userscript built with Svelte 5, giving fine-grained control over the YouTube UI — sidebar, header, video cards, chips, ads and more. Everything is set in an in-page panel and applies live, without reloading. Tweaks use scoped CSS (`.yt-tweaks-*`) and targeted DOM passes, so they coexist with other extensions.

<div align="center">

[![Version](https://img.shields.io/github/package-json/v/JanGaida/youtube-ui-tweaks?label=Version)](https://github.com/JanGaida/youtube-ui-tweaks/releases)
[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-blue.svg)](LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/JanGaida/youtube-ui-tweaks/ci.yml?label=CI&branch=main)](https://github.com/JanGaida/youtube-ui-tweaks/actions/workflows/ci.yml)
[![Unit Coverage](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fgithub.com%2FJanGaida%2Fyoutube-ui-tweaks%2Freleases%2Flatest%2Fdownload%2Fcoverage-summary.json&query=$.total.lines.pct&suffix=%25&label=Unit%20Coverage&color=blue)](https://github.com/JanGaida/youtube-ui-tweaks/releases)

</div>

## ✨ Features

<p align="center">
  <img src="assets/screenshots/settings-start.png" width="720" height="889" alt="Settings panel start page: ten area cards, each with a schematic preview of the YouTube region it tweaks.">
</p>

<table align="center">
  <thead>
    <tr>
      <th>Panel area</th>
      <th>What it covers</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><picture><source media="(prefers-color-scheme: dark)" srcset="assets/icons/dark/video-item.svg"><img src="assets/icons/light/video-item.svg" height="13" alt=""></picture> Video Card</td>
      <td>Title and metadata typography, views, dates, badges, watched state and hover preview</td>
    </tr>
    <tr>
      <td><picture><source media="(prefers-color-scheme: dark)" srcset="assets/icons/dark/menubar.svg"><img src="assets/icons/light/menubar.svg" height="13" alt=""></picture> Header</td>
      <td>Native controls, search width and up to 8 custom shortcuts</td>
    </tr>
    <tr>
      <td><picture><source media="(prefers-color-scheme: dark)" srcset="assets/icons/dark/guide-sidebar.svg"><img src="assets/icons/light/guide-sidebar.svg" height="13" alt=""></picture> Sidebar</td>
      <td>Native, collapsed or hidden; entries and groups in your order</td>
    </tr>
    <tr>
      <td><picture><source media="(prefers-color-scheme: dark)" srcset="assets/icons/dark/feed-chips.svg"><img src="assets/icons/light/feed-chips.svg" height="13" alt=""></picture> Filter Chips</td>
      <td>Colors, size, layout or hidden; per page or one shared style for all four chip bars</td>
    </tr>
    <tr>
      <td><picture><source media="(prefers-color-scheme: dark)" srcset="assets/icons/dark/startpage.svg"><img src="assets/icons/light/startpage.svg" height="13" alt=""></picture> Home</td>
      <td>Grid columns on Home, Subscriptions and Channel, fixed or width-aware</td>
    </tr>
    <tr>
      <td><picture><source media="(prefers-color-scheme: dark)" srcset="assets/icons/dark/history.svg"><img src="assets/icons/light/history.svg" height="13" alt=""></picture> Watch History</td>
      <td>Rows or card grid, headings, Shorts shelves and the right column</td>
    </tr>
    <tr>
      <td><picture><source media="(prefers-color-scheme: dark)" srcset="assets/icons/dark/watch-page.svg"><img src="assets/icons/light/watch-page.svg" height="13" alt=""></picture> Watch Page</td>
      <td>Action buttons, description and the related-video side column</td>
    </tr>
    <tr>
      <td><picture><source media="(prefers-color-scheme: dark)" srcset="assets/icons/dark/ads-promotions.svg"><img src="assets/icons/light/ads-promotions.svg" height="13" alt=""></picture> Ads &amp; Promotions</td>
      <td>Ads, promo shelves, surveys and membership items, all at once or item by item</td>
    </tr>
    <tr>
      <td><picture><source media="(prefers-color-scheme: dark)" srcset="assets/icons/dark/custom.svg"><img src="assets/icons/light/custom.svg" height="13" alt=""></picture> Custom Features</td>
      <td>Floating top and bottom jump chips: position, size, appearance and behavior</td>
    </tr>
    <tr>
      <td><picture><source media="(prefers-color-scheme: dark)" srcset="assets/icons/dark/system.svg"><img src="assets/icons/light/system.svg" height="13" alt=""></picture> System</td>
      <td>Master switch, anonymize blur, export/import, language and logging</td>
    </tr>
  </tbody>
</table>

## 📥 Installation

[![⚡ Quick Install via Tampermonkey](https://img.shields.io/badge/%E2%9A%A1_Quick_Install_via-Tampermonkey-00485B.svg?style=for-the-badge)](https://github.com/JanGaida/youtube-ui-tweaks/releases/latest/download/youtube-ui-tweaks.user.js)

First install [Tampermonkey](https://www.tampermonkey.net/), then use the button above. Open the panel from its menu (_Einstellungen_ / _Settings_); updates are automatic via `updateURL`. No telemetry, no network requests — everything runs locally.

## 🔨 Building from Source

Requires [Node.js](https://nodejs.org/) 20.19+ or 22.12+.

```bash
git clone https://github.com/JanGaida/youtube-ui-tweaks.git
cd youtube-ui-tweaks
npm install
npm run build
npm run install:prod
```

## 🏗️ Tech Stack

| Tool                                                                | Purpose                                                                                     | License    |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ---------- |
| [Svelte 5](https://svelte.dev/) (Runes)                             | Settings-panel UI — compiles to imperative DOM APIs, satisfying YouTube's Trusted Types CSP | MIT        |
| [TypeScript](https://www.typescriptlang.org/)                       | Type safety across the whole codebase                                                       | Apache-2.0 |
| [Vite](https://vitejs.dev/)                                         | Bundler & dev server                                                                        | MIT        |
| [vite-plugin-monkey](https://github.com/lisonge/vite-plugin-monkey) | Bundles everything into a single-file userscript incl. the Tampermonkey metadata header     | MIT        |
| [Vitest](https://vitest.dev/)                                       | Unit + fixture tests                                                                        | MIT        |
| [Playwright](https://playwright.dev/)                               | E2E tests (Firefox) against captured DOM fixtures                                           | Apache-2.0 |

## 🤝 Contributing

Development setup, tests, fixture capture, and conventions: [CONTEXT.md](CONTEXT.md) and [docs/architecture/](docs/architecture/INDEX.md). Release history: [CHANGELOG.md](CHANGELOG.md).

## ⚖️ License

[GPL-3.0](LICENSE) © 2026 Jan Gaida
