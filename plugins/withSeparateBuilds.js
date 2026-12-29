const { withAppBuildGradle } = require('expo/config-plugins');

const withSeparateBuilds = (config) => {
  return withAppBuildGradle(config, (modConfig) => {
    if (modConfig.modResults.language === 'groovy') {
      modConfig.modResults.contents = addSeparateBuilds(
        modConfig.modResults.contents,
      );
    }
    return modConfig;
  });
};

function addSeparateBuilds(buildGradle) {
  if (buildGradle.includes('splits {')) return buildGradle;

  const splitsBlock = `
    splits {
        abi {
            reset()
            enable !gradle.startParameter.taskNames.any { it.toLowerCase().contains("bundle") }
            universalApk true
            include "armeabi-v7a", "arm64-v8a", "x86_64"
        }
    }\n`;

  return buildGradle.replace(/android\s*\{/, `android {\n${splitsBlock}`);
}

module.exports = withSeparateBuilds;
