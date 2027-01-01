// Android's code shrinker (R8) removed the database class Google's background tasks (WorkManager, used by notifications)
// build at run time, so Huddle closed as soon as it opened. These rules keep those classes. Minifying is also turned off
// for release builds, the Expo default, so nothing else loaded by name goes missing.
const fs = require('fs');
const path = require('path');
const { withDangerousMod, withGradleProperties } = require('expo/config-plugins');

const rules = `
# Huddle: keep Room databases (WorkManager's WorkDatabase_Impl is made by name at start).
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep class androidx.work.impl.** { *; }
-keep class androidx.startup.** { *; }
`;

module.exports = (config) => {
  config = withGradleProperties(config, (made) => {
    made.modResults = made.modResults.filter((item) => !(item.type === 'property' && item.key === 'android.enableMinifyInReleaseBuilds'));
    made.modResults.push({ type: 'property', key: 'android.enableMinifyInReleaseBuilds', value: 'false' });
    return made;
  });
  return withDangerousMod(config, ['android', async (made) => {
    const file = path.join(made.modRequest.platformProjectRoot, 'app', 'proguard-rules.pro');
    const now = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    if (!now.includes('Huddle: keep Room')) fs.writeFileSync(file, now + rules);
    return made;
  }]);
};
