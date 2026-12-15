<div align="center">

<h1>MU Weather</h1>

<p><strong>See the weather now and when it’s likely to change.</strong></p>

<p><strong><a href="https://github.com/Avithegod2010/MU-Weather/releases/download/v1.7.0/app-universal-release.apk">⬇️ Download APK v1.7.0</a></strong> · <a href="#screenshots">🌤️ See the forecasts</a> · <a href="https://avithegod2010.github.io/MU-Weather/">🌐 Project website ↗</a></p>

<p><sub>Material You weather for Android · No account, ads, tracking or API key</sub></p>

</div>

<a name="-screenshots"></a>

<a name="screenshots"></a>

## 🌤️ Screenshots

<p align="center">
  <a href="scripts/visual/results/halo-shots/clear-day-ocean-A.png"><img src="scripts/visual/results/halo-shots/clear-day-ocean-A.png" width="42%" alt="Today’s weather in London with current conditions and rain outlook" /></a>
  <a href="scripts/visual/results/detail/home-hourly-forecast.png"><img src="scripts/visual/results/detail/home-hourly-forecast.png" width="24%" alt="Hourly forecast with rain probability, temperatures and trend charts" /></a>
  <a href="scripts/visual/results/detail/day-detail-top.png"><img src="scripts/visual/results/detail/day-detail-top.png" width="24%" alt="Tomorrow’s detailed forecast with temperature and rain probability charts" /></a>
</p>

<details>
<summary>Project illustration</summary>

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="readme-hero.png" />
  <img src="readme-hero.gif" width="820" alt="A sunrise illustration with a gold sun emerging from blue clouds" />
</picture>

</details>

<p align="center"><sub>Today’s weather · Hourly forecast · Day detail</sub></p>

<p align="center">
  <a href="scripts/visual/results/v1.6.0/setup-language.png"><img src="scripts/visual/results/v1.6.0/setup-language.png" width="24%" alt="First-launch setup asking for the app language" /></a>
  <a href="scripts/visual/results/v1.6.0/dashboard-editor.png"><img src="scripts/visual/results/v1.6.0/dashboard-editor.png" width="24%" alt="Dashboard editor with card visibility switches and move controls" /></a>
  <a href="scripts/visual/results/v1.6.0/home-rearranged.png"><img src="scripts/visual/results/v1.6.0/home-rearranged.png" width="24%" alt="Home screen with a custom card order and the edit dashboard shortcut" /></a>
  <a href="scripts/visual/results/v1.6.0/settings-search.png"><img src="scripts/visual/results/v1.6.0/settings-search.png" width="24%" alt="Searching the settings screen" /></a>
</p>

<p align="center"><sub>Setup · Dashboard editor · Your own order · Searchable settings</sub></p>

<a name="-features"></a>

<a name="what-you-can-do"></a>

## 📅 What you can do

| ☀️ See what’s ahead | 🌧️ Track rain | 🎨 Make it yours |
| --- | --- | --- |
| Check the 16-day forecast, hourly conditions and the next chance of rain. | Play or scrub the radar timeline. See official warnings in supported regions. | Choose your own cards and order, pick Material You colours on Android 12 or newer, and use any of 16 languages. |

### 📱 Native Android

- **Six configurable widgets** — choose the city, accent colour, transparency, shown details and forecast length per widget. Widgets follow dark mode and use wallpaper-derived tones where available.
- **Quick Settings tile** — today's temperature and condition in the notification shade, with a tap to open the app.
- **Optional weather notification** — an in-place current-conditions line you can switch on in Settings.
- **Per-app language** — MU Weather appears in Android's own app-language list for all 16 languages.
- **Tablets, foldables and landscape** — the layout uses the window instead of stretching a phone column.
- **Share cards** — current, daily or metric layouts in light or dark, with the city name optional and off by default.
- **Predictive back** — back dismisses the topmost sheet or screen on every supported Android version.

### ⚡ Performance and data

Settings → **Performance & data** has a low-data mode, user-controlled foreground and background refresh intervals, a battery saver, and a cache manager that clears only weather caches — never your settings, journal, favourites or alerts. Diagnostics exports are privacy-safe by default: no city or coordinates leave the device unless you switch that on explicitly.

The radar no longer loads a third-party basemap without an API key: it draws RainViewer frames over MU Weather's own dark grid. The measured baseline and the provider-compliance summary live in [PERFORMANCE.md](PERFORMANCE.md).

<a name="install"></a>

## ⬇️ Install

Download the [universal APK](https://github.com/Avithegod2010/MU-Weather/releases/download/v1.7.0/app-universal-release.apk) to your Android phone and open it to install. If you know your phone’s architecture, choose a smaller APK from the [release page](https://github.com/Avithegod2010/MU-Weather/releases/tag/v1.7.0).

| APK | For | Size (v1.7.0) |
| --- | --- | ---: |
| [arm64-v8a](https://github.com/Avithegod2010/MU-Weather/releases/download/v1.7.0/app-arm64-v8a-release.apk) | almost every phone made since ~2017 — the recommended download | 44.7 MB |
| [armeabi-v7a](https://github.com/Avithegod2010/MU-Weather/releases/download/v1.7.0/app-armeabi-v7a-release.apk) | older 32-bit devices | 35.3 MB |
| [x86_64](https://github.com/Avithegod2010/MU-Weather/releases/download/v1.7.0/app-x86_64-release.apk) | emulators and Intel tablets | 45.7 MB |
| [universal](https://github.com/Avithegod2010/MU-Weather/releases/download/v1.7.0/app-universal-release.apk) | when you are unsure | 125.5 MB |

<a name="-privacy--permissions"></a>

<a name="privacy-and-offline-use"></a>

## 🔒 Privacy and offline use

MU Weather fetches weather directly from public providers and sends them the coordinates you’re viewing. Settings, saved cities and cached forecasts stay on your device.

- **Location is optional.** Look up and save a city to check its weather without location permission.
- **Cached weather works offline.** A stale label tells you when the last saved forecast is out of date.
- **Alerts are opt-in.** Check **Settings → Alerts → History** to see what happened when you expected a notification.

> [!IMPORTANT]
> Use your local weather authority for safety-critical decisions. Forecast data can be delayed or inaccurate.

<a name="-getting-started"></a>
<a name="-building-an-apk"></a>

<a name="run-from-source"></a>

## 🛠️ Run from source

<details>
<summary>Local development and tests</summary>

Install Node 20 or newer and Expo Go on your Android device. From the repository root, run:

```bash
npm ci
npx expo start
```

Scan the QR code in Expo Go. Use `npx tsc --noEmit` for type checks and `npm test -- --ci` for unit tests. [APK build instructions](REFERENCE.md#building-an-apk)

</details>

<a name="-data-sources--attribution"></a>
<a name="-languages"></a>
<a name="-roadmap"></a>
<a name="-contributing"></a>
<a name="-license"></a>

## Beta channel

Contributors and testers use the [`beta` branch](https://github.com/Avithegod2010/MU-Weather/tree/beta) and pre-release builds tagged `v*-beta.*` on the [releases page](https://github.com/Avithegod2010/MU-Weather/releases). Stable installs keep following stable releases only. Target `beta` with new work before it is promoted to `master`.

## Project links

[All features](REFERENCE.md#features) · [Data sources and permissions](REFERENCE.md#data-sources--attribution) · [Languages](REFERENCE.md#languages) · [FAQ](REFERENCE.md#faq) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)
