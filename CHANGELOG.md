# Changelog

All notable changes to MU Weather. The app is keyless and offline-friendly by design - every release keeps that promise.

## [1.7.0] - 2026-12-03 (release candidate)

Performance, reliability and efficiency. No feature removed, no forecast accuracy traded away.

### Added
- **Measured baseline** - release-size history, APK composition by architecture, on-device cold start/memory where measurable, and a static request/cache profile. See `PERFORMANCE.md`.
- **Low-data mode** - skips radar basemap tiles and stops open-app refreshes while the app is in the background.
- **User-controlled refresh cadence** - forecast refresh while open (15/30/60/120 min) and background refresh (30/60/120/360 min). Obsolete in-flight weather requests are now aborted instead of merely ignored.
- **Battery saver** - stops the animated sky clock and its 1.5-second Skia snapshot loop; leaves all weather data and warnings intact.
- **Storage & cache screen** - reports the app's own AsyncStorage footprint and clears only an explicit allowlist of pure weather caches. Settings, journal, favourites, alerts and logs are never touched.
- **Privacy-safe diagnostics** - the exported report omits city, coordinates and widget city names by default. An explicit Settings switch opts in. The report now lists each provider's last recorded successful update.
- **Provider credits** - Open-Meteo, CAMS ENSEMBLE, CMIP6, marine model providers, RainViewer, MeteoAlarm/EUMETNET, MET Norway, NWS, ECCC and NOAA SWPC are credited in the app and in the documentation.
- **R8 + resource shrinking for release builds** - a config plugin enables minification only for `release`, with keep rules grounded in the native libraries actually shipped. Measured on the RC: arm64 52.1 → 44.7 MB, v7a 42.7 → 35.3 MB, x86_64 53.1 → 45.7 MB, universal 132.9 → 125.5 MB; dex 11.80 → 4.83 MB. A device smoke test is still required before this can ship.

### Changed
- Repeated GET requests are deduplicated in flight and retried with exponential backoff on network failures, HTTP 429 and 5xx, honouring `Retry-After`. Other 4xx responses are never retried, and aborts stop immediately.
- MET Norway and NWS requests now identify the app with a real User-Agent; MET Norway coordinates are truncated to four decimals.
- GitHub Releases checks identify the app and handle rate limiting without retry storms.
- The keyless CARTO basemap URL was removed: CARTO's 2026 terms require an owner-issued API key on every tile. The radar keeps working over its own dark grid; see `docs/v1.7.0/size.md` for the free-key path.

## [1.6.0] - 2026-12-03

Personalization and localization. This release is a direct answer to issue #8: a complete Russian catalog, a real first-launch setup, and a dashboard you can arrange yourself.

### Added
- **Customizable dashboard** - show, hide and reorder every home-screen card. Sections move freely across the whole screen; the Details grid is reorderable within itself. Drag the grip, or use the move-up/move-down buttons, which carry real accessibility labels and also work as screen-reader adjustable actions.
- **Dashboard presets** - Minimal, Balanced and Everything starting points. The preset chip follows your layout, and any manual edit reports as Custom. Reset restores every card and the original order.
- **Editing shortcut** - an "Edit dashboard" chip on the home screen and a Settings row, so personalization does not require hunting.
- **First-launch setup, rebuilt** - seven steps: language (applied immediately), welcome, location, interests, dashboard preset, units and notifications, then a preview of the result. Skippable at any point, resumable later from Settings, and every choice is written as you make it.
- **Searchable settings** - a search box over the whole settings tree, matching translated labels plus English aliases.
- **Translation feedback** - a Settings row that opens a GitHub issue with your language and app version prefilled, so a native speaker can report a bad string without leaving the app.
- **Follow system language** - optional; the device locale is read through `Intl`, so no extra native dependency or permission. The setup flow also preselects it on a fresh install.
- **Localized home-screen widgets** - widgets now restore the app language in their own JS task before drawing, so the radar, sun, large, dashboard and multi-city tiles speak the same language as the app.
- **`npm run audit:hardcoded`** - a new CI gate that fails when an English string escapes the catalogs.
- **Community & support** - a new settings screen with the Telegram group, bug and feature links to GitHub, translation feedback, star/source/more-projects rows and a native share, so there is finally a way to reach the developer from inside the app.
- **In-app updates** - the app asks GitHub Releases whether a newer version exists, then downloads the matching APK and hands it to the Android installer. Off by default; when enabled the check runs at most once every six hours, and installing always needs a tap.

### Changed
- **Location permission is no longer requested on launch.** It is asked only from an explicit "use my location" button, in setup or on the empty home screen. Manual city search is always available.
- **Severe-weather warnings can no longer be hidden.** They stay visible regardless of card visibility, and the editor marks them "Always on".
- The old "Adjust tiles" list is replaced by the full-screen dashboard editor.
- Every remaining hardcoded English string in components, screens, hooks and widgets now goes through the catalog.
- The catalogs grew from 963 to 1080 keys each, in all 16 languages.

### Fixed
- The Details grid had two cards (Sun, Year-ago) with no toggle at all; they are now ordinary, hideable cards.
- The moon illumination line, the year-ago low line and the daylight-delta caption were assembled in JSX, leaving fragments untranslated; they are now single catalog entries.
- The "updated at" footer used the device locale and ignored the 12/24-hour setting.

## [1.5.0] - 2026-11-14

### Added
- **Canadian official warnings** — Environment Canada alert cards for Canadian locations via the keyless WeatherCAN API, completing the warnings trio (MeteoAlarm for Europe, NWS for the US, ECCC for Canada), bilingual (English/French) with the app language.
- **Warning outlines on the radar** — active NWS warnings draw their polygons over the animated radar map, colour-coded by severity and tracking every pan and zoom.
- **Year heatmap** — a GitHub-style grid of the past 365 days of daily highs in the graphs deep-dive, built from one archive call and cached on-device, with hottest/coldest/wettest captions.
- **Journal insights** — the weather journal now shows your rating streak and your personal cold/hot boundaries: the temperatures where you actually felt cold or hot.
- **Sunrise-alarm sounds** — four bundled wake tones (Dawn, Pulse, Bloom, Beacon) with an in-app preview, delivered through per-sound Android notification channels so the alarm rings with the app closed.
- **First-launch onboarding** — a three-slide intro (welcome, privacy, where things live), shown once.

### Changed
- The i18n catalogs grew from 935 to 963 keys each; every new feature is fully translated in all 16 languages.

## [1.4.0] — 2026-10-24

### Added
- **US severe-weather warnings** — official NWS alert cards for US locations with a coverage gate (MeteoAlarm continues to serve Europe), plus an opt-in NWS alert rule and polygon/filter tests.
- **Ukrainian and Russian** — the catalog grows to 16 languages (931 keys each: full translation pass, speech voices, and launcher shortcut labels included).
- **Optional AI digest summaries** — set `EXPO_PUBLIC_AI_API_KEY` (Anthropic or OpenAI) to upgrade the daily spoken digest to a natural-language summary; without a key the built-in template digest is unchanged.
- **Health disclaimer** on the health card ("heuristic estimates only — not medical advice").
- README FAQ section.

### Fixed
- Release tooling: `appVersionSource: local` so the APK reports the real `versionName`/`versionCode` from `app.json` (the previous build silently shipped as 1.3.0/versionCode 1); path sanitization hardening in the shortcuts config plugin; `zod` override to clear the high Dependabot alert.

## [1.3.0] — 2026-10-14

### Added
- **All-GPU rendering** — every chart converted from SVG to Skia; liquid-glass sliders, switches and cards; a condition-driven animated sky behind the hero; sticky section headers.
- **Sky-driven widgets** — all 5 widgets restyled with a shared palette helper and colours that follow the current sky.
- **Rain calibration** — local hourly calibration from your own observations, sample-gated ensemble + feedback calibration, ICON-EPS rain probability overlay, per-model quality controls.
- **Trustworthy alerts** — standalone weather policy engines, alert outcomes recorded with provenance, reliable saved-city cadence, screen-reader improvements.

## [1.2.0] — 2026-10-11

### Added
- **Weekend verdict** — Saturday vs Sunday crowned for outdoor plans (reads the full 16-day forecast, not just the next 24 h).
- **Calendar rain risk** — the next 7 days of calendar events carry their rain chance, timezone-correct for saved cities.
- **Streaks** — dry/wet runs in the past-days view with a same-kind record line.
- **Feels-like cause** — "feels 4° colder than it is — the wind's doing" under the hero.
- **Moon lore** — a folklore line in the moon deep-dive per phase, plus a frost-scrape reminder line.
- **Polish and Turkish** — 14 languages total, launcher shortcut labels localized for all.

### Security
- Exact-origin WebView guard on the radar map.

## [1.1.0] — 2026-10-04

### Added
- **Widgets 4/5** — 4×3 dashboard, multi-city widget with an in-app configuration screen, sun-countdown widget, widget staleness indicator.
- **Notification upgrades** — quiet hours, snooze/dismiss action buttons, per-city cooldown, custom alert builder with notes.
- **Two-city comparison** — per-metric "better" verdicts and a week verdict, plus a metrics tab.
- **Weather journal and comfort model** — rate days, get a tuned "what to wear" line.
- Share card refactor, backup/restore v2 (settings + journal + custom alerts), wind rose.

## [1.0.0] — 2026-09-22

First stable public release.

### Added
- 16-day Open-Meteo forecast with hourly scroller, trend chart with an ensemble P10–P90 band, and day detail.
- Animated RainViewer radar with a pure-JS tile renderer (no Google Maps, no API key).
- Home-screen widgets (2×2, 4×2), Material You dynamic color, spoken forecast, data export (CSV/JSON).
- Alerts: heat/frost/rain/thunder/CAPE + 7 opt-in rules, quiet-aware delivery, alert history, saved-city alerts.
- Insights: accuracy dashboard with per-model leaderboard, best-window, weather-on-this-day, record breakers, year in review.
- 11 languages at launch; backup/restore; sunrise alarm; air-quality, pollen, UV, marine, aurora, climate normals and more.
