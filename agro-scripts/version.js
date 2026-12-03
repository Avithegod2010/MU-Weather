// Versioning helpers for MU Weather release tooling.
//
// The app version lives in app.json. This module reads it rather than repeating
// the string, so it cannot drift: it was still saying 1.5.0 while the app was
// at 1.6.0, which is exactly the failure a "single source of truth" comment is
// supposed to prevent.
const appJson = require('../app.json');

module.exports = {
  version: appJson.expo.version,
  versionCode: appJson.expo.android.versionCode,
  packageName: appJson.expo.android.package,
};
