# Changelog

All notable changes to MU Weather. The app is keyless and offline-friendly by design - every release keeps that promise.

## [1.8.0] - 2026-12-04 (release candidate)

Native Android surfaces, and a usability pass driven by owner-reported overlap, misplaced icons and translation defects.

### Added
- **Configurable widgets** - all six home-screen widgets now offer city (where relevant), accent, transparency, shown metrics and forecast length. Labels are localised in all 16 catalogs; loading, offline and unavailable states replace the old generic prompt.
- **Quick Settings tile** - a plugin-generated `TileService` shows the cached temperature and condition and opens the app on tap. Data older than three hours shows "No recent data" rather than pretending to be current.
- **Optional weather notification** - a LOW-importance, in-place status notification with the current temperature and condition. No foreground service.
- **Per-app language** - all 16 locales are declared to Android, so MU Weather appears in the system app-language list.
- **Share card variants** - current, daily and metric layouts, light/dark/auto ink, and an optional city name that is off by default. Coordinates are never included.
- **Tablet, landscape and foldable layout** - a window-size hook caps the readable column and raises the grid to three or four columns; overlays respect the bottom inset.

### Fixed
- **Unreadable charts and icons on light weather cards.** `theme.isLight` described the sky, not the ink, so white curves, marker dots and icon tints rendered on light cards (~1.3:1). A new `theme.inkIsDark` now drives every ink-variant branch.
- **Sky text below 4.5:1.** Chapter titles, section labels, daily rows, the wear line, the footer credit and the hero detail lines now carry a shared contrast halo.
- **The diagnostics card above the fold.** Provider freshness moved to Settings → Data sources; the home feed no longer opens with internals.
- **Header crowding.** Four actions now use 38dp targets so the city name has room, and the sticky backdrop reaches 0.97 opacity within 48dp of scroll.
- **Settings back behaviour.** Hardware back now returns from a sub-view to the main list; the sheet resets to main on close.
- **Model comparison table** can be scrolled horizontally instead of clipping three models.
- **Compare screen** gained the back control it never had.
- **Translation defects.** 49 keys that were still English in 13 catalogs are translated, and 12 meaning errors were corrected (Turkish "last 3 hours", a one-second snooze, four wrong words for "umbrella", incomplete "feels like", Dutch "sunburn risk").
- **Rain-probability labels and nowcast bars** no longer collide or clip at larger font scales.
- **Notification channels** are separated into alerts (HIGH), daily forecast (DEFAULT) and weather status (LOW).
- **Compare metric units** no longer depend on a translated label; deleting a custom alert or a favourite asks first.

### Feedback pass (2026-12-06)
- **CI fixed without a shim.** `wmo.ts → theme/palettes.ts → theme/material3.ts → utils/materialYou.ts` pulled the guarded lazy `require` into the standalone NWS compile (TS2591). The Material 3 role vocabulary moved to a dependency-free `theme/material3Types.ts`, so the type graph no longer reaches Material You; the public import path is unchanged.
- **Speech never uses an unrelated voice.** The Android engine falls back to the device default when the requested language is not installed. Available voices are now queried once, the matching language is selected explicitly, and when none matches the hero speaker shows a localized "no voice installed" message instead of reading Russian text with, say, a Chinese voice.
- **Header and location flow.** A location now records whether it is an automatic device fix or a saved city; the header shows a locate icon vs a pin with a matching TalkBack label. The map moved from the crowded header into saved places, which also gained visible Add city / Use my location / Map actions. The header is a normal row above the feed.
- **Settings is a full-height route** with a visible Back control instead of a 72% sheet with a grabber; the scroll area fills the panel, and the dashboard editor has its own group.
- **Update flow split into Download then Install**, with Android's own confirmation; a cancelled install keeps the downloaded offer for a retry.
- **Widgets honour units and the clock setting.** Every widget previously showed raw Celsius because the headless task restored language but not units. It now restores temperature/wind/precip/pressure units, time format and AQI scale, and the builders format through the shared helpers.
- **Dashboard widget clock is two tap targets.** The weekday opens the system calendar, the hour opens the clock app, and the rest of the widget opens MU Weather; both fall back to the app when no handler exists. The weekday is localized and the clock honours 12/24-hour.
- **Lint is clean at the error level** (10 errors → 0); the `useDeviceLocation` callback was renamed because its `use` prefix made ESLint treat it as a hook.

### Sky and launch (2026-12-08)
- **The launch no longer flashes.** The native splash is held until the feed (or the empty state) is actually rendered, with a 2.5 s release timer, instead of auto-hiding on a blank view while the fonts load. The hero then fades in as the splash leaves.
- **The clouds move, continuously.** Two cloud sheets with different noise seeds scroll past each other at different speeds and heights, wrapping seamlessly so there is never a seam or a jump, and the deck never shows the same layout twice. A slow breathing between the two sheets makes the clouds gather and thin.
- **The sky follows the forecast.** Deck thickness comes from the current condition (overcast 0.52, rain 0.60, thunder 0.66, clear 0.12), damped on bright palettes so text contrast holds, and wind speed multiplies the drift up to about 2.5×. Rain and snow react to the same wind: streaks slant, flakes are pushed sideways, and density still follows precipitation and probability.
- **Calmer reveals.** Rise is 12 px instead of 30, reveal 380 ms instead of 560, wipe 520 ms instead of 900, and the per-card stagger is capped at 140 ms. The wipe used to scale each card from its left edge, which squashed the text inside it; it now slides instead.
- **The hero no longer counts up from zero.** The temperature animated 0 → its value over a second on every launch, re-rendering the hero ~60 times while the fonts and sky were still settling. It now shows the real value immediately and only animates when the value changes.
- **The cloud sheet no longer shows a seam.** The noise was baked periodic in x only, and Skia needs both tile sizes to make it periodic at all — so the second copy of the sheet began on a hard vertical edge, which is the straight line that appeared behind the header buttons. Both sheets are re-baked periodic on both axes; the jump between neighbouring columns across the join went from 114/765 to 7/765.
- **The pinned header no longer draws a box.** Its scroll backdrop was inset by the row's 16 dp padding and stopped below the status bar, so once it faded in it looked like a rectangle pinned around the bell, search and settings buttons. It now spans the full width, reaches the top edge and fades out at the bottom.
- **Icon identity fixed.** The Android adaptive icon was still the template art (a blue "A" over a light measurement grid) and the splash image was a measurement grid. Both are rebuilt from the app's own sun-and-cloud mark, the adaptive background is the tile navy `#1C385F`, and the favicon is redrawn from the same mark.

### Changed
- Orientation is now `user`; the app supports landscape, tablets and foldables.
- Predictive back remains **off**: React Native 0.86 does not deliver JS back events on API 33-35 with the flag enabled. Back is handled explicitly for every overlay.
- Dead duplicate implementations were removed (superseded city-config screen, unused best-window and model-accuracy wrappers, debug logging in the Material You resolver).

### Known limitations
- No device or emulator was available for this build; runtime behaviour, widget rendering, TalkBack and tablet layouts are unverified until the owner checklist is completed.
- Widget colours come from a cached wallpaper palette and update when the app is opened.
- Per-app language and the in-app language picker remain separate sources of truth.

## [1.7.0] - 2026-12-03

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
