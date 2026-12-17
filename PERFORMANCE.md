# Performance & reliability notes (v1.7.0 RC)

This file is tracked; the fuller measurement log and provider quotes live in the
local (gitignored) `docs/v1.7.0/` folder on the maintainer's machine.

## Measured baseline (before v1.7.0)

Source commit `5151500`, v1.6.0, arm64 split from the published GitHub release.
Reproduce with `node scripts/measure/apk-breakdown.cjs <apk>` and
`powershell -File scripts/measure/device-baseline.ps1 <label>`.

### APK size history

| Release | arm64 APK |
|---|---:|
| v1.0 | 33.9 MB |
| v1.1 | 34.2 MB |
| v1.2 | 34.4 MB |
| v1.3 | 46.1 MB |
| v1.4 | 46.2 MB |
| v1.5 | 53.2 MB |
| v1.6 | 52.1 MB |

The +11.7 MB jump at v1.3 is `librnskia.so` (10.78 MB compressed), introduced
with `@shopify/react-native-skia` and used by 14 visual components. The +7 MB
jump at v1.5 is mostly a larger Hermes bundle (4.35 → 5.80 MB).

v1.6 arm64 composition: dex 11.80 MB, Skia .so 10.78 MB, ReactNative .so 6.66 MB,
Hermes bundle 4.85 MB, resources 3.43 MB, Hermes VM 2.36 MB, other native
libraries ≈4.1 MB. Native libraries alone make a sub-30 MB arm64 APK impossible
without removing native features, so that target stays a goal, not a promise.

R8 and resource shrinking were off. v1.7.0 adds an opt-in config plugin for
release builds only, with keep rules based on the native libraries actually
shipped.

**First RC build (`feb2be80…`, commit `a1c68cc`): optimization did not run.**
arm64 was 52.2 MB with dex still 11.80 MB and resources 3.43 MB, byte-for-byte
the v1.6 values; Gradle logs contained no `:app:minifyReleaseWithR8` task. Root
cause: the RN 0.86 template assigns `minifyEnabled enableMinifyInReleaseBuilds`
and `shrinkResources …` *later* in the same `release {}` block, overriding the
plugin's earlier lines. Fixed (`288ac68`) by injecting at the end of the block
and setting the two properties in `android/gradle.properties`.

**Second RC build (`06b1d443…`, commit `80f601d`): measured result.** Gradle
logs now include `:app:minifyReleaseWithR8`.

| APK | v1.6.0 | v1.7.0 RC2 | Change |
|---|---:|---:|---:|
| arm64 | 52.1 MB | **44.7 MB** | −7.4 MB (−14.2%) |
| armeabi-v7a | 42.7 MB | 35.3 MB | −7.4 MB (−17.3%) |
| x86_64 | 53.1 MB | 45.7 MB | −7.4 MB (−13.9%) |
| universal | 132.9 MB | 125.5 MB | −7.4 MB (−5.6%) |

arm64 dex: 11.80 → 4.83 MB (−59%); resources 3.43 → 3.34 MB; zip entries
1557 → 1253. Native libraries (≈29.7 MB) plus the 4.91 MB Hermes bundle put a
hard floor around 34.6 MB, so **sub-30 MB remains impossible without removing
native features**. The APK still verifies: package/version/versionCode,
signature (certificate `2c47a4a0…de30f`), 11/11 ASCII and 4/4 UTF-16 bundle
markers, and all four ABI splits.

**Important:** R8 shrinks bytecode; it does **not** prove runtime correctness.
Skia charts, widgets, deep links and alarm sounds still need an on-device smoke
test before this can ship.

### v1.8.0 RC (`55d1ddde…`, commit `0a4c3db`)

Same R8 configuration, more code. `:app:minifyReleaseWithR8` ran; no Gradle
failures. Resource shrinking is still configured but produced no measurable
change (resources stayed at 3.34 MB), so this release claims R8 minification
only, not resource shrinking.

| APK | v1.7.0 | v1.8.0 RC | Change |
|---|---:|---:|---:|
| arm64 | 44.7 MB | **44.9 MB** | +0.2 MB |
| armeabi-v7a | 35.3 MB | 35.5 MB | +0.2 MB |
| x86_64 | 45.7 MB | 45.8 MB | +0.1 MB |
| universal | 125.5 MB | 125.6 MB | +0.1 MB |

arm64: dex 4.83 MB (unchanged), Hermes bundle 4.91 → 5.07 MB (new native
surfaces), resources 3.34 MB (unchanged), 1253 → 1255 zip entries. The gain is
0.2 MB of new features, not a regression in the optimizer. The floor is
unchanged: ≈29.7 MB of native libraries plus the bundle.

Verified on the RC: package `com.avithegod.muweather`, version 1.8.0 /
versionCode 6, signature `2c47a4a0…de30f` (upgrades from v1.7.0 in place),
`android:localeConfig` present, the `QuickSettingsTileService` service with
`BIND_QUICK_SETTINGS_TILE` and the `QS_TILE` filter, all six widget receivers,
13/13 ASCII + 2/2 UTF-16 bundle markers, 20/20 arm64 libraries at 16 KB
alignment, and `zipalign -c -P 16` passes.

### Device (proxy)

The test phone has v1.5.0 installed with a different signing key, so v1.6.0
could not be installed over it without deleting the owner's data. Figures are
from the closest runnable build, labelled a proxy:

- Cold start (`am start -S -W`, 5 runs): 483 / 293 / 269 / 287 / 254 ms,
  median **287 ms**. Plain `-W` reports 0 because it resumes an existing task.
- Memory after foregrounding: PSS 509 MB, RSS 640 MB, Java heap 26.9 MB.
- `gfxinfo`: 131 frames rendered in the measurement window.

Not measurable on this setup: AsyncStorage on-disk size (no root/`run-as` on a
release build), per-session network bytes, frame-time distribution, battery
drain, and v1.6.0 cold start (signature mismatch). These remain gaps, not
claimed improvements.

## Reliability changes

- One GET/JSON policy (`utils/requestCoordinator.ts`): concurrent identical
  requests share one network call; 429/5xx/network failures retry at most twice
  with exponential backoff and `Retry-After`; other 4xx never retry; aborts stop
  immediately and clear all timers.
- Weather fetches accept an `AbortSignal`; a city change, refresh or unmount
  aborts the obsolete request. Open-app refresh interval is user-controlled.
- Background task registration takes the user's background interval; low-data
  mode suppresses open-app refreshes while the app is backgrounded.
- Battery saver stops the animated sky clock and its 1.5-second Skia snapshot
  loop; forecast data and warnings are unaffected.
- Diagnostics export omits city, coordinates and widget city names unless the
  explicit "Include location in diagnostics" switch is on. It reports each
  provider's last recorded successful update, and invents no status where none
  was persisted.

## Provider compliance summary

Official sources and exact requirements are recorded in `docs/v1.7.0/provider-compliance.md`.
Highlights:

- Identifying User-Agent added for MET Norway and NWS; MET Norway coordinates
  truncated to four decimals.
- GitHub Releases checks identify the app and back off on 403/429; no token is
  embedded.
- Visible RainViewer attribution added to the radar screen; Open-Meteo, CAMS
  ENSEMBLE, CMIP6, marine model providers, MeteoAlarm/EUMETNET, MET Norway,
  NWS, ECCC and NOAA SWPC credited in-app.
- CARTO changed its basemap terms in September 2026: every tile request needs an
  owner-issued API key. The keyless URL was removed; radar frames now render
  over MU Weather's own dark grid. Restoring the basemap with a free key is an
  owner action (see the compliance doc), not something done here.
- Environment Canada's WeatherCAN app API is live but undocumented: compliance
  cannot be confirmed and remains an owner research item.

## Verification performed for the RC

`tsc` 0 · Jest 16 suites / 122 tests · locale, hardcoded-string and
accessibility audits PASS · provider-failure script PASS. An EAS RC build and
device smoke test are still required before any of the build-size claims can be
reported as measured.
