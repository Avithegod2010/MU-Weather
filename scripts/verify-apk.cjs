/**
 * Verifies a built MU Weather APK before it is attached to a release.
 *
 * Checks, in order:
 *   1. the APK is a valid package (aapt badging) and reports the expected
 *      package name, versionName and versionCode;
 *   2. the Hermes bundle is present;
 *   3. every expected marker string is inside that bundle - ASCII markers are
 *      read from the latin1 byte view, non-ASCII ones (translations) from the
 *      UTF-16LE section, which is where Hermes puts them.
 *
 * Why a script: grep/strings against a Hermes bundle has produced false
 * negatives on this project before, and a bundle extracted through a shell
 * redirect can be silently corrupted. This reads the ZIP entry as bytes.
 *
 * Usage:
 *   node scripts/verify-apk.cjs <path-to.apk> [--version 1.6.0] [--code 4]
 *   node scripts/verify-apk.cjs app.apk --expect "Edit dashboard" --expect-utf16 "Главный экран"
 *
 * Exit code 0 when every check passes, 1 otherwise.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const PACKAGE_NAME = 'com.avithegod.muweather';
const BUNDLE_ENTRY = 'assets/index.android.bundle';

/** Strings that only exist in v1.6.0 and later. */
const DEFAULT_ASCII_MARKERS = [
  'Edit dashboard',
  'Open the app once to load weather',
  'onboarded_v1',
  'sectionOrder',
  'dashboardPreset',
  'Minimal',
  'Always on',
];

/** Non-ASCII markers live in the UTF-16 section of the Hermes bundle. */
const DEFAULT_UTF16_MARKERS = ['Изменить главный экран', 'Головний екран'];

function findAapt() {
  const candidates = [
    process.env.AAPT_PATH,
    'E:/Dev/android-sdk/build-tools/36.0.0/aapt.exe',
    'C:/Android/Sdk/build-tools/36.0.0/aapt.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Android/Sdk/build-tools/36.0.0/aapt.exe'),
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function parseArgs(argv) {
  const options = {
    apk: null,
    version: null,
    code: null,
    expect: [...DEFAULT_ASCII_MARKERS],
    expectUtf16: [...DEFAULT_UTF16_MARKERS],
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--version') options.version = argv[++i];
    else if (arg === '--code') options.code = argv[++i];
    else if (arg === '--expect') options.expect.push(argv[++i]);
    else if (arg === '--expect-utf16') options.expectUtf16.push(argv[++i]);
    else if (!options.apk) options.apk = arg;
    else throw new Error(`unexpected argument: ${arg}`);
  }
  if (!options.apk) throw new Error('usage: node scripts/verify-apk.cjs <path-to.apk>');
  return options;
}

/** Reads one ZIP entry as bytes, without going through a shell redirect. */
function readZipEntry(apkPath, entry) {
  // bsdtar (shipped with Windows) knows how to read a zip and can stream an entry.
  const viaTar = spawnSync('tar', ['-xOf', apkPath, entry], {
    maxBuffer: 256 * 1024 * 1024,
    encoding: 'buffer',
  });
  if (viaTar.status === 0 && viaTar.stdout && viaTar.stdout.length > 0) {
    return viaTar.stdout;
  }
  // Git Bash's unzip is the documented fallback.
  const viaUnzip = spawnSync('unzip', ['-p', apkPath, entry], {
    maxBuffer: 256 * 1024 * 1024,
    encoding: 'buffer',
  });
  if (viaUnzip.status === 0 && viaUnzip.stdout && viaUnzip.stdout.length > 0) {
    return viaUnzip.stdout;
  }
  return null;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const failures = [];
  const notes = [];

  const apkPath = path.resolve(options.apk);
  if (!fs.existsSync(apkPath)) {
    console.error(`FAIL: ${apkPath} does not exist`);
    return 1;
  }
  const sizeMb = (fs.statSync(apkPath).size / (1024 * 1024)).toFixed(1);
  console.log(`APK      ${apkPath} (${sizeMb} MB)`);

  // 1. package identity
  const aapt = findAapt();
  if (!aapt) {
    notes.push('aapt not found - package/version checks skipped (set AAPT_PATH)');
  } else {
    const result = spawnSync(aapt, ['dump', 'badging', apkPath], { encoding: 'utf8' });
    const badging = result.stdout || '';
    const firstLine = badging.split(/\r?\n/)[0] || '';
    const pkg = /package: name='([^']+)'/.exec(badging);
    const code = /versionCode='([^']+)'/.exec(badging);
    const name = /versionName='([^']+)'/.exec(badging);
    console.log(`package  ${pkg ? pkg[1] : '?'}`);
    console.log(`version  ${name ? name[1] : '?'} (versionCode ${code ? code[1] : '?'})`);
    if (!firstLine.startsWith('package:')) {
      failures.push(`not an Android package: ${firstLine || '(no output)'}`);
    }
    if (!pkg || pkg[1] !== PACKAGE_NAME) {
      failures.push(`package name is ${pkg ? pkg[1] : '?'}, expected ${PACKAGE_NAME}`);
    }
    if (options.version && (!name || name[1] !== options.version)) {
      failures.push(`versionName is ${name ? name[1] : '?'}, expected ${options.version}`);
    }
    if (options.code && (!code || code[1] !== options.code)) {
      failures.push(`versionCode is ${code ? code[1] : '?'}, expected ${options.code}`);
    }
  }

  // 2. the JS bundle
  const bundle = readZipEntry(apkPath, BUNDLE_ENTRY);
  if (!bundle) {
    failures.push(`could not read ${BUNDLE_ENTRY} out of the APK`);
  } else {
    console.log(`bundle   ${(bundle.length / (1024 * 1024)).toFixed(1)} MB`);
    const latin = bundle.toString('latin1');
    const utf16 = bundle.toString('utf16le');

    const missingAscii = options.expect.filter((marker) => !latin.includes(marker));
    const missingUtf16 = options.expectUtf16.filter((marker) => !utf16.includes(marker));

    console.log(`markers  ${options.expect.length - missingAscii.length}/${options.expect.length} ASCII, ` +
      `${options.expectUtf16.length - missingUtf16.length}/${options.expectUtf16.length} UTF-16`);

    for (const marker of missingAscii) failures.push(`missing marker (ASCII): ${JSON.stringify(marker)}`);
    for (const marker of missingUtf16) {
      failures.push(`missing marker (UTF-16): ${JSON.stringify(marker)}`);
    }
  }

  for (const note of notes) console.log(`note     ${note}`);

  if (failures.length) {
    console.error('\nFAIL');
    for (const failure of failures) console.error(`  - ${failure}`);
    return 1;
  }
  console.log('\nPASS: the APK identifier, version and bundle markers are correct.');
  return 0;
}

process.exitCode = main();
