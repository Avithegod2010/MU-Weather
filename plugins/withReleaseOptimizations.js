/**
 * withReleaseOptimizations - opt-in R8 minification and resource shrinking for
 * EAS `preview` builds (buildType: apk).
 *
 * Why a config plugin: android/ is gitignored and regenerated on every prebuild,
 * so the Gradle flags and the generated keep files must be injected at prebuild.
 * Style follows plugins/withAbiSplits.js (withAppBuildGradle) and
 * plugins/withAlarmSounds.js (withDangerousMod).
 *
 * Keep rules are based on the consumer rules actually shipped in node_modules:
 *   react-native/ReactAndroid/proguard-rules.pro  (RN 0.86)
 *   expo/android/proguard-rules.pro
 *   expo-modules-core/android/proguard-rules.pro
 *   react-native-reanimated/android/proguard-rules.pro
 *   react-native-worklets/android/proguard-rules.pro
 * plus app-level keeps for Skia (JNI names) and react-native-android-widget
 * (manifest / WorkManager instantiation), found by reading their Android sources.
 *
 * Idempotent: a marker comment prevents duplicate Gradle injection, and the two
 * generated files are rewritten deterministically on every prebuild.
 */
const { withAppBuildGradle, withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const MARKER = 'withReleaseOptimizations:release';
const PROPS_MARKER = 'withReleaseOptimizations:properties';

const RELEASE_LINES = [
  `// ${MARKER} (managed by plugins/withReleaseOptimizations.js)`,
  'minifyEnabled true',
  'shrinkResources true',
  "proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'",
];

function indentedLines(spaces) {
  return RELEASE_LINES.map((line) => ' '.repeat(spaces) + line).join('\n');
}

// Index of the '}' matching the '{' at openIndex, ignoring quoted strings and
// // comments. Gradle blocks are simple but this keeps the splice robust.
function matchingBrace(src, openIndex) {
  let depth = 0;
  let quote = null;
  let comment = false;
  for (let i = openIndex; i < src.length; i += 1) {
    const c = src[i];
    if (comment) {
      if (c === '\n') comment = false;
      continue;
    }
    if (quote) {
      if (c === '\\') { i += 1; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === '/' && src[i + 1] === '/') { comment = true; i += 1; continue; }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === '{') depth += 1;
    if (c === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function releaseBlock(indent) {
  const pad = ' '.repeat(indent);
  return `${pad}release {\n${indentedLines(indent + 4)}\n${pad}}\n`;
}

function injectReleaseGradle(contents) {
  if (contents.includes(MARKER)) return contents;

  const buildTypes = /\bbuildTypes\s*\{/.exec(contents);
  if (buildTypes) {
    const open = contents.indexOf('{', buildTypes.index);
    const close = matchingBrace(contents, open);
    if (close < 0) throw new Error('withReleaseOptimizations: unbalanced buildTypes block');
    const body = contents.slice(open + 1, close);
    const release = /\brelease\s*\{/.exec(body);
    if (release) {
      // Extend the existing release {} at its END. The RN 0.86 template assigns
      // `minifyEnabled enableMinifyInReleaseBuilds` and
      // `shrinkResources enableShrinkResources...` later in that same block;
      // injecting at the start would be silently overwritten by those lines
      // (this actually shipped in the first RC and left R8 off).
      const releaseOpen = open + 1 + body.indexOf('{', release.index);
      const releaseClose = matchingBrace(contents, releaseOpen);
      if (releaseClose < 0) throw new Error('withReleaseOptimizations: unbalanced release block');
      return (
        contents.slice(0, releaseClose) + '\n' + indentedLines(12) + '\n' + contents.slice(releaseClose)
      );
    }
    return contents.slice(0, close) + '\n' + releaseBlock(4) + contents.slice(close);
  }

  // Defensive fallback: some prebuild templates omit buildTypes entirely.
  const android = /\bandroid\s*\{/.exec(contents);
  if (!android) throw new Error('withReleaseOptimizations: no android { } block in app/build.gradle');
  const open = contents.indexOf('{', android.index);
  const close = matchingBrace(contents, open);
  if (close < 0) throw new Error('withReleaseOptimizations: unbalanced android block');
  const block = '    buildTypes {\n' + releaseBlock(8) + '    }\n';
  return contents.slice(0, close) + '\n' + block + contents.slice(close);
}

const PROGUARD_RULES = `# Managed by plugins/withReleaseOptimizations.js - regenerated on every prebuild.
# Sources: RN 0.86 ReactAndroid/proguard-rules.pro, expo/android/proguard-rules.pro,
# expo-modules-core/android/proguard-rules.pro, reanimated + worklets proguard-rules.pro.
# Library consumer rules are applied automatically by R8; they are repeated here so
# the app stays correct even if a library stops shipping them.

# --- React Native: JSI, native modules, annotations ---
-keep,allowobfuscation @interface com.facebook.proguard.annotations.DoNotStrip
-keep @com.facebook.proguard.annotations.DoNotStrip class *
-keepclassmembers class * {
  @com.facebook.proguard.annotations.DoNotStrip *;
}
-keep @com.facebook.proguard.annotations.DoNotStripAny class * { *; }
-keep,allowobfuscation @interface com.facebook.jni.annotations.DoNotStrip
-keep @com.facebook.jni.annotations.DoNotStrip class *
-keepclassmembers class * {
  @com.facebook.jni.annotations.DoNotStrip *;
}
-keep @com.facebook.jni.annotations.DoNotStripAny class * { *; }
-keep class * implements com.facebook.react.bridge.JavaScriptModule { *; }
-keep class * implements com.facebook.react.bridge.NativeModule { *; }
-keepclassmembers,includedescriptorclasses class * { native <methods>; }
-keepclassmembers class * { @com.facebook.react.uimanager.annotations.ReactProp <methods>; }
-keepclassmembers class * { @com.facebook.react.uimanager.annotations.ReactPropGroup <methods>; }
-dontwarn com.facebook.react.**
-keep,includedescriptorclasses class com.facebook.react.bridge.** { *; }
-keep,includedescriptorclasses class com.facebook.react.turbomodule.core.** { *; }
-keep,includedescriptorclasses class com.facebook.react.internal.turbomodule.core.** { *; }
-keep class com.facebook.jni.** { *; }
-keep class sun.misc.Unsafe { *; }
-dontwarn java.nio.file.*
-dontwarn okio.**
-keep public class com.facebook.imageutils.** { public *; }

# --- Expo modules (expo + expo-modules-core consumer rules) ---
-keepclassmembers public class com.facebook.react.ReactActivityDelegate {
  public *;
  protected *;
  private ReactDelegate mReactDelegate;
}
-keepclassmembers public class expo.modules.ReactActivityDelegateWrapper {
  protected ReactDelegate getReactDelegate();
}
-keepclassmembers public class com.facebook.react.ReactActivity {
  private final ReactActivityDelegate mDelegate;
}
-keepclassmembers public class com.facebook.react.ReactNativeHost {
  protected *;
}
-keepclassmembers public class expo.modules.ExpoModulesPackageList {
  public *;
}
-keepnames class * extends expo.modules.core.BasePackage
-keepnames class * implements expo.modules.core.interfaces.Package
-keep class com.facebook.react.views.view.WindowUtilKt { *; }
-keep class com.squareup.zstd.** { *; }
-keep @expo.modules.core.interfaces.DoNotStrip class *
-keepclassmembers class * { @expo.modules.core.interfaces.DoNotStrip *; }
-keep class * implements expo.modules.kotlin.records.Record { *; }
-keep class * extends expo.modules.kotlin.sharedobjects.SharedObject
-keep enum * implements expo.modules.kotlin.types.Enumerable { *; }
-keepnames class kotlin.Pair
-keep,allowoptimization,allowobfuscation class * extends expo.modules.kotlin.modules.Module {
  public <init>();
  public expo.modules.kotlin.modules.ModuleDefinitionData definition();
}
-keepclassmembers class * implements expo.modules.kotlin.views.ExpoView {
  public <init>(android.content.Context);
  public <init>(android.content.Context, expo.modules.kotlin.AppContext);
}
-keepclassmembers class * { expo.modules.kotlin.viewevent.ViewEventCallback *; }
-keepclassmembers class * { expo.modules.kotlin.viewevent.ViewEventDelegate *; }
-keep class * implements expo.modules.kotlin.views.ComposeProps { *; }
-keepnames class * implements expo.modules.kotlin.views.ExpoView { *; }
-keep interface expo.modules.kotlin.services.Service
-keep class * implements expo.modules.kotlin.services.Service { <init>(...); }

# --- Reanimated / Worklets ---
-keep class com.swmansion.reanimated.** { *; }
-keep class com.swmansion.worklets.** { *; }
-keep class com.facebook.react.turbomodule.** { *; }
-keep class com.facebook.react.fabric.** { *; }

# --- Skia: JNI native method names are derived from Java class names ---
-keep class com.shopify.reactnative.skia.** { *; }

# --- Quick Settings tile: instantiated by the system from the manifest ---
-keep class com.avithegod.muweather.QuickSettingsTileService { *; }

# --- react-native-android-widget: manifest / WorkManager instantiated classes ---
-keep class com.reactnativeandroidwidget.** { *; }
-keep class * extends com.reactnativeandroidwidget.RNWidgetProvider { *; }
-keep class * extends com.reactnativeandroidwidget.RNWidgetConfigurationActivity { *; }

# --- Attributes, enums, serialization used by RN / Expo / Kotlin reflection ---
-keepattributes *Annotation*, Signature, InnerClasses, EnclosingMethod, SourceFile, LineNumberTable
-keepclassmembers,allowoptimization enum * {
  public static <fields>;
  public static <methods>;
}
-keepclassmembers class * implements java.io.Serializable {
  static final long serialVersionUID;
  private static final java.io.ObjectStreamField[] serialPersistentFields;
  !static !transient <fields>;
  private void writeObject(java.io.ObjectOutputStream);
  private void readObject(java.io.ObjectInputStream);
  java.lang.Object writeReplace();
  java.lang.Object readResolve();
}
-keepclassmembers class * implements android.os.Parcelable {
  public static final android.os.Parcelable$Creator *;
}
`;

// expo-notifications' SoundResolver and the widget's ResourceUtils resolve
// resource names at runtime with Resources.getIdentifier(), which R8's resource
// shrinker cannot see. Keep all raw resources (the 4 alarm tones, ~1.2 MB).
/**
 * The RN 0.86 app/build.gradle reads these two properties when deciding what
 * value to assign in the release block. Setting both is belt-and-braces: even
 * if a future template stops using our injected lines, R8 stays enabled.
 */
function injectGradleProperties(contents) {
  if (contents.includes(PROPS_MARKER)) return contents;
  const lines = [
    `# ${PROPS_MARKER} (managed by plugins/withReleaseOptimizations.js)`,
    'android.enableMinifyInReleaseBuilds=true',
    'android.enableShrinkResourcesInReleaseBuilds=true',
  ];
  return `${contents.replace(/\s*$/, '')}\n${lines.join('\n')}\n`;
}

const KEEP_XML = `<?xml version="1.0" encoding="utf-8"?>
<!-- Managed by plugins/withReleaseOptimizations.js - regenerated on every prebuild. -->
<resources xmlns:tools="http://schemas.android.com/tools"
    tools:shrinkMode="safe"
    tools:keep="@raw/*" />
`;

module.exports = function withReleaseOptimizations(config) {
  const withGradle = withAppBuildGradle(config, (mod) => {
    mod.modResults.contents = injectReleaseGradle(mod.modResults.contents);
    return mod;
  });

  return withDangerousMod(withGradle, [
    'android',
    async (mod) => {
      const androidDir = path.join(mod.modRequest.projectRoot, 'android');
      const appDir = path.join(androidDir, 'app');
      const rawDir = path.join(appDir, 'src', 'main', 'res', 'raw');
      fs.mkdirSync(rawDir, { recursive: true });
      fs.writeFileSync(path.join(appDir, 'proguard-rules.pro'), PROGUARD_RULES, 'utf8');
      fs.writeFileSync(path.join(rawDir, 'keep.xml'), KEEP_XML, 'utf8');
      const propsFile = path.join(androidDir, 'gradle.properties');
      if (fs.existsSync(propsFile)) {
        fs.writeFileSync(
          propsFile,
          injectGradleProperties(fs.readFileSync(propsFile, 'utf8')),
          'utf8',
        );
      }
      return mod;
    },
  ]);
};
