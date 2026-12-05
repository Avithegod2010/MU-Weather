#!/usr/bin/env node
/**
 * Collects Android diagnostics for MU Weather and redacts location-like data.
 *
 * Why this exists: "the app exits to the home screen" has two very different
 * causes - a process crash and an intentional navigation/back exit. Android's
 * exit-info record names the reason, so the report can separate them instead of
 * guessing.
 *
 * Usage:
 *   node scripts/diagnostics/collect-logcat.cjs
 *   node scripts/diagnostics/collect-logcat.cjs --serial <adb-serial> --out report.txt
 *
 * Requires adb on PATH or ANDROID_HOME/platform-tools. Never prints secrets.
 */
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const PACKAGE = 'com.avithegod.muweather';

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

function adbPath() {
  if (process.env.ADB) return process.env.ADB;
  const home = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (home) return path.join(home, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
  return 'adb';
}

function adb(args, serial) {
  const result = spawnSync(adbPath(), serial ? ['-s', serial, ...args] : args, {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  return (result.stdout || '') + (result.stderr || '');
}

/** Redact coordinate pairs and labelled latitude/longitude values. */
function redact(text) {
  return text
    .replace(/(-?\d{1,3}\.\d{4,})\s*[, ]\s*(-?\d{1,3}\.\d{4,})/g, '<coords>')
    .replace(/\b(lat|latitude|lon|lng|longitude)\b\s*[:=]\s*-?\d+(\.\d+)?/gi, '$1=<redacted>')
    .replace(/"(lat|latitude|lon|lng|longitude)"\s*:\s*-?\d+(\.\d+)?/gi, '"$1":<redacted>');
}

const serial = arg('serial', '');
const out = arg('out', `mu-weather-diagnostics-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`);

const sections = [];
sections.push('MU Weather Android diagnostics');
sections.push(`collected: ${new Date().toISOString()}`);
sections.push(`package: ${PACKAGE}`);

const devices = adb(['devices', '-l']);
sections.push('\n## devices\n' + devices.trim());
if (!/device\b/.test(devices)) {
  sections.push('\nNo adb device is connected. Enable Wireless debugging and pair, then re-run.');
} else {
  sections.push('\n## build\n' + adb(['shell', 'getprop', 'ro.build.version.release'], serial).trim());
  sections.push('platform: ' + adb(['shell', 'getprop', 'ro.build.version.sdk'], serial).trim());
  sections.push('abi: ' + adb(['shell', 'getprop', 'ro.product.cpu.abi'], serial).trim());

  const pkg = adb(['shell', 'dumpsys', 'package', PACKAGE], serial);
  sections.push(
    '\n## installed version\n' +
      pkg
        .split(/\r?\n/)
        .filter((line) => /versionName|versionCode|firstInstallTime|lastUpdateTime/.test(line))
        .slice(0, 8)
        .join('\n'),
  );

  // The decisive record: ~REASON_CRASH vs ~REASON_USER_REQUESTED (back/nav).
  sections.push('\n## exit-info (crash vs navigation)\n' + adb(['shell', 'dumpsys', 'activity', 'exit-info', PACKAGE], serial).trim());
  sections.push('\n## crash buffer\n' + adb(['logcat', '-d', '-b', 'crash'], serial).trim());

  const log = adb(['logcat', '-d', '-t', '800'], serial);
  const relevant = log
    .split(/\r?\n/)
    .filter((line) => /muweather|ReactNativeJS|AndroidRuntime|FATAL EXCEPTION|back/i.test(line))
    .slice(-400)
    .join('\n');
  sections.push('\n## logcat (filtered, redacted)\n' + relevant);
}

const report = redact(sections.join('\n'));
fs.writeFileSync(out, report, 'utf8');
console.log(`wrote ${out} (${report.length} chars, coordinates redacted)`);
console.log('Review before sharing: city names may still appear in log messages.');
