/**
 * Local config plugin: Android Quick Settings tile for MU Weather.
 *
 * A TileService must be Java, so this plugin emits exactly three files into
 * the prebuilt android/ project on every prebuild:
 *   - app/src/main/java/<package>/QuickSettingsTileService.java
 *   - app/src/main/res/drawable/qs_tile_icon.xml        (solid white, 24x24dp)
 *   - managed entries in app/src/main/res/values/strings.xml
 * plus a <service> in the merged AndroidManifest.xml.
 *
 * The service reads a tiny JSON cache written by JS at
 * <filesDir>/mu-weather/qs-tile.json. No ReactPackage / native bridge is
 * needed: the tile refreshes whenever Android opens its listening window.
 *
 * Idempotent: files are only rewritten when their content actually changes,
 * and the strings.xml merge touches ONLY the resources owned here.
 */
const {
  withAndroidManifest,
  withDangerousMod,
} = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const DEFAULT_PACKAGE = 'com.avithegod.muweather';
const CLASS_NAME = 'QuickSettingsTileService';
const SERVICE_NAME = `.${CLASS_NAME}`;
const SERVICE_PERMISSION = 'android.permission.BIND_QUICK_SETTINGS_TILE';
const QS_ACTION = 'android.service.quicksettings.action.QS_TILE';
const DRAWABLE_NAME = 'qs_tile_icon';

/** Widget/tile chrome is English by precedent (see widget components). */
const MANAGED_STRINGS = {
  qs_tile_label: 'MU Weather',
  qs_tile_no_data: 'No recent data',
  qs_tile_unavailable: '--',
};

const VALID_PACKAGE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;

function resolvePackage(config) {
  const candidate = config && config.android && config.android.package
    ? config.android.package
    : DEFAULT_PACKAGE;
  if (typeof candidate !== 'string' || !VALID_PACKAGE.test(candidate)) {
    throw new Error(`withQuickSettingsTile: invalid Android package '${candidate}'`);
  }
  return candidate;
}

function readText(file) {
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
}

function writeIfChanged(file, contents) {
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === contents) return;
  fs.writeFileSync(file, contents, 'utf8');
}

function detectEol(contents) {
  return contents.includes('\r\n') ? '\r\n' : '\n';
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Upserts only our own <string> resources. Unrelated resources, comments,
 * formatting and the file's existing CRLF/LF style are preserved.
 */
function mergeStringsXml(existing, entries) {
  const eol = detectEol(existing);
  let contents = existing;
  if (!/\<resources\b/.test(contents)) {
    contents = `<?xml version="1.0" encoding="utf-8"?>${eol}<resources>${eol}</resources>${eol}`;
  }
  for (const [name, value] of Object.entries(entries)) {
    // No leading indentation: an existing entry keeps its own indentation,
    // and new entries get an explicit two spaces at insertion time.
    const replacement = `<string name="${name}">${escapeXml(value)}</string>`;
    const pattern = new RegExp(
      `<string\\b[^>]*\\bname="${name}"[^>]*(?:/>|>[\\s\\S]*?<\\/string>)`,
      'g',
    );
    let seen = false;
    contents = contents.replace(pattern, (match) => {
      if (seen) return ''; // drop any duplicate of our own resource
      seen = true;
      return replacement;
    });
    if (!seen) {
      const close = contents.lastIndexOf('</resources>');
      const indented = `  ${replacement}`;
      if (close >= 0) {
        contents = `${contents.slice(0, close)}${indented}${eol}${contents.slice(close)}`;
      } else {
        // Malformed file: do not destroy what is there; append a well-formed tail.
        contents = `${contents.trimEnd()}${eol}<resources>${eol}${indented}${eol}</resources>${eol}`;
      }
    }
  }
  return contents.endsWith(eol) ? contents : `${contents}${eol}`;
}

function javaSource(packageName) {
  return `package ${packageName};

import android.content.Intent;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

/** Managed by plugins/withQuickSettingsTile.js - regenerated on every prebuild. */
public class ${CLASS_NAME} extends TileService {
    private static final String CACHE_PATH = "mu-weather/qs-tile.json";
    private static final long MAX_AGE_MS = 3L * 60 * 60 * 1000;
    private static final int MAX_LABEL_LENGTH = 18;
    private static final int MAX_SUBTITLE_LENGTH = 40;

    @Override
    public void onTileAdded() {
        super.onTileAdded();
        refreshTile();
    }

    @Override
    public void onStartListening() {
        super.onStartListening();
        refreshTile();
    }

    @Override
    public void onClick() {
        super.onClick();
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse("muweather://"));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivityAndCollapse(intent);
        } catch (Exception ignored) {
            // The tile must never crash the SystemUI process.
        }
    }

    private void refreshTile() {
        Tile tile = getQsTile();
        if (tile == null) return;

        String label = getString(R.string.qs_tile_unavailable);
        String subtitle = getString(R.string.qs_tile_no_data);
        int state = Tile.STATE_UNAVAILABLE;

        try {
            File cache = new File(getFilesDir(), CACHE_PATH);
            if (cache.exists()) {
                JSONObject json = new JSONObject(readUtf8(cache));
                long epochMs = json.optLong("epochMs", -1L);
                long ageMs = System.currentTimeMillis() - epochMs;
                if (epochMs > 0L && ageMs >= 0L && ageMs <= MAX_AGE_MS) {
                    String storedLabel = json.optString("label", "");
                    String storedSubtitle = json.optString("subtitle", "");
                    if (!storedLabel.isEmpty()) label = clip(storedLabel, MAX_LABEL_LENGTH);
                    if (!storedSubtitle.isEmpty()) subtitle = clip(storedSubtitle, MAX_SUBTITLE_LENGTH);
                    String storedState = json.optString("state", "inactive");
                    if ("active".equals(storedState)) {
                        state = Tile.STATE_ACTIVE;
                    } else if ("inactive".equals(storedState)) {
                        state = Tile.STATE_INACTIVE;
                    }
                }
            }
        } catch (Exception ignored) {
            // Missing, partial or corrupt cache -> keep the unavailable values.
        }

        tile.setLabel(label);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            tile.setSubtitle(subtitle);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N_MR1) {
            tile.setIcon(Icon.createWithResource(this, R.drawable.${DRAWABLE_NAME}));
        }
        tile.setState(state);
        tile.updateTile();
    }

    private static String readUtf8(File file) throws Exception {
        StringBuilder builder = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(new FileInputStream(file), StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) builder.append(line);
        }
        return builder.toString();
    }

    private static String clip(String value, int maxLength) {
        String trimmed = value.trim();
        return trimmed.length() <= maxLength ? trimmed : trimmed.substring(0, maxLength);
    }
}
`;
}

function drawableSource() {
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- Managed by plugins/withQuickSettingsTile.js - regenerated on every prebuild. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#FFFFFF"
        android:pathData="M0,0h24v24h-24z" />
</vector>
`;
}

function writeResources(projectRoot, packageName) {
  const appDir = path.join(projectRoot, 'android', 'app', 'src', 'main');
  // basename() + validation confine every component to one path segment.
  const segments = packageName.split('.');
  if (segments.some((part) => path.basename(part) !== part || !/^[a-z][a-z0-9_]*$/.test(part))) {
    throw new Error(`withQuickSettingsTile: unsafe package name '${packageName}'`);
  }
  const javaDir = path.join(appDir, 'java', ...segments);
  fs.mkdirSync(javaDir, { recursive: true });
  writeIfChanged(path.join(javaDir, `${CLASS_NAME}.java`), javaSource(packageName));

  const drawableDir = path.join(appDir, 'res', 'drawable');
  fs.mkdirSync(drawableDir, { recursive: true });
  writeIfChanged(path.join(drawableDir, `${DRAWABLE_NAME}.xml`), drawableSource());

  const valuesDir = path.join(appDir, 'res', 'values');
  fs.mkdirSync(valuesDir, { recursive: true });
  const stringsFile = path.join(valuesDir, 'strings.xml');
  const merged = mergeStringsXml(readText(stringsFile), MANAGED_STRINGS);
  writeIfChanged(stringsFile, merged);
}

function manifestService() {
  return {
    $: {
      'android:name': SERVICE_NAME,
      'android:permission': SERVICE_PERMISSION,
      'android:exported': 'true',
      'android:icon': `@drawable/${DRAWABLE_NAME}`,
      'android:label': '@string/qs_tile_label',
    },
    'intent-filter': [
      {
        action: [{ $: { 'android:name': QS_ACTION } }],
      },
    ],
  };
}

const withFiles = (config) => withDangerousMod(config, [
  'android',
  async (mod) => {
    writeResources(mod.modRequest.projectRoot, resolvePackage(config));
    return mod;
  },
]);

const withQuickSettingsTile = (config) => {
  const packageName = resolvePackage(config);
  // Resolve once: other plugins must not be able to change the Java package
  // between the resource and manifest mods.
  const withPinnedManifest = (cfg) => withAndroidManifest(cfg, (mod) => {
    const application = mod.modResults.manifest.application?.[0];
    if (!application) {
      if (typeof console !== 'undefined') {
        console.warn('withQuickSettingsTile: no <application> in manifest - tile not wired.');
      }
      return mod;
    }
    if (!Array.isArray(application.service)) application.service = [];
    const expected = manifestService();
    const fullName = `${packageName}.${CLASS_NAME}`;
    const existing = application.service.find(
      (service) => service?.$?.['android:name'] === SERVICE_NAME
        || service?.$?.['android:name'] === fullName,
    );
    if (!existing) {
      application.service.push(expected);
      return mod;
    }
    if (!existing.$) existing.$ = {};
    for (const [key, value] of Object.entries(expected.$)) {
      existing.$[key] = value;
    }
    if (!Array.isArray(existing['intent-filter'])) existing['intent-filter'] = [];
    const hasAction = existing['intent-filter'].some((filter) =>
      Array.isArray(filter?.action)
        && filter.action.some((action) => action?.$?.['android:name'] === QS_ACTION));
    if (!hasAction) existing['intent-filter'].push(expected['intent-filter'][0]);
    return mod;
  });

  return withPinnedManifest(withFiles(config));
};

module.exports = withQuickSettingsTile;
