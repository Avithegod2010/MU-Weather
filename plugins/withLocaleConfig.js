/**
 * Local config plugin: declare the app's 17 in-app languages to Android so the
 * system can pick the right resources (and offer per-app locale selection on
 * Android 13+) without adding the expo-localization config plugin/dependency.
 *
 * Emits:
 *   - app/src/main/res/xml/locale_config.xml  (BCP-47 tags)
 *   - android:localeConfig="@xml/locale_config" on <application>
 *
 * The JS catalog in utils/i18n.ts stays authoritative for the strings
 * themselves; this list must be kept in sync with LanguageKey there.
 * Indonesian is `id` in BCP-47 (the Android resource qualifier is `in`).
 *
 * Idempotent: the generated XML is rewritten only when it changes, no other
 * resource or strings.xml entry is touched, and CRLF/LF style is preserved.
 */
const {
  withAndroidManifest,
  withDangerousMod,
} = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

/** Exact LanguageKey union in utils/i18n.ts (17 languages). */
const LOCALES = [
  'en', 'zh-Hans', 'hi', 'bn', 'nl', 'fr', 'de', 'el', 'hu',
  'id', 'it', 'es', 'pt', 'pl', 'tr', 'uk', 'ru',
];

const CONFIG_FILE = 'locale_config.xml';

function localeConfigXml(existing) {
  const eol = existing.includes('\r\n') ? '\r\n' : '\n';
  const lines = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<!-- Managed by plugins/withLocaleConfig.js - regenerated on every prebuild. -->',
    '<locale-config xmlns:android="http://schemas.android.com/apk/res/android">',
    ...LOCALES.map((tag) => `    <locale android:name="${tag}" />`),
    '</locale-config>',
    '',
  ];
  return lines.join(eol);
}

function writeLocaleConfig(projectRoot) {
  const xmlDir = path.join(projectRoot, 'android', 'app', 'src', 'main', 'res', 'xml');
  fs.mkdirSync(xmlDir, { recursive: true });
  const target = path.join(xmlDir, CONFIG_FILE);
  const previous = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
  const next = localeConfigXml(previous);
  if (previous !== next) fs.writeFileSync(target, next, 'utf8');
}

const withFiles = (config) => withDangerousMod(config, [
  'android',
  async (mod) => {
    writeLocaleConfig(mod.modRequest.projectRoot);
    return mod;
  },
]);

const withApplicationAttribute = (config) => withAndroidManifest(config, (mod) => {
  const application = mod.modResults.manifest.application?.[0];
  if (!application) {
    if (typeof console !== 'undefined') {
      console.warn('withLocaleConfig: no <application> in manifest - locale config not wired.');
    }
    return mod;
  }
  if (!application.$) application.$ = {};
  application.$['android:localeConfig'] = '@xml/locale_config';
  return mod;
});

const withLocaleConfig = (config) => withApplicationAttribute(withFiles(config));

module.exports = withLocaleConfig;
