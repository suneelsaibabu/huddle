// The free Expo build machine stops Android builds that use too much memory. This keeps Gradle to 3 GB and 2 workers.
const { withGradleProperties } = require('expo/config-plugins');

const settings = {
  'org.gradle.jvmargs': '-Xmx3g -XX:MaxMetaspaceSize=768m -XX:+HeapDumpOnOutOfMemoryError -Dfile.encoding=UTF-8',
  'org.gradle.workers.max': '2',
  'org.gradle.parallel': 'false',
  'kotlin.daemon.jvmargs': '-Xmx1536m',
};

module.exports = (config) => withGradleProperties(config, (made) => {
  for (const [key, value] of Object.entries(settings)) {
    made.modResults = made.modResults.filter((item) => !(item.type === 'property' && item.key === key));
    made.modResults.push({ type: 'property', key, value });
  }
  return made;
});
