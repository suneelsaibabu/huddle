// The free Expo build machine stops Android builds that use too much memory. Gradle gets 2 GB of Metaspace (it ran out at
// Expo's default of 1 GB; the same is set in eas.json, as the build machine's own settings come first), builds only for
// the two ARM chip types real phones use (no emulator x86 builds), and runs Kotlin inside Gradle instead of beside it.
const { withGradleProperties } = require('expo/config-plugins');

const settings = {
  'org.gradle.jvmargs': '-Xmx4g -XX:MaxMetaspaceSize=2g -Dfile.encoding=UTF-8',
  'org.gradle.workers.max': '2',
  'org.gradle.parallel': 'false',
  'kotlin.compiler.execution.strategy': 'in-process',
  reactNativeArchitectures: 'armeabi-v7a,arm64-v8a',
};

module.exports = (config) => withGradleProperties(config, (made) => {
  for (const [key, value] of Object.entries(settings)) {
    made.modResults = made.modResults.filter((item) => !(item.type === 'property' && item.key === key));
    made.modResults.push({ type: 'property', key, value });
  }
  return made;
});
