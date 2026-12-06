const { withAppBuildGradle } = require('expo/config-plugins');

// Windows' older Ninja fails on React Native's generated paths over 260 characters.
// Use the installed newer toolchain and let CMake hash long object paths.
module.exports = function withWindowsCmake(config) {
  if (process.platform !== 'win32') return config;
  return withAppBuildGradle(config, current => {
    const marker = '// no-name Windows CMake';
    if (!current.modResults.contents.includes(marker)) {
      current.modResults.contents = current.modResults.contents.replace(/android\s*\{/, `android {
    ${marker}
    externalNativeBuild { cmake { version "3.31.6" } }
    defaultConfig { externalNativeBuild { cmake { arguments "-DCMAKE_OBJECT_PATH_MAX=180" } } }
`);
    }
    return current;
  });
};
