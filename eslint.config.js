<<<<<<< Updated upstream
const { defineConfig } = require('eslint/config');
const expo_config = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expo_config,
  {
    ignores: ['dist/**', '.expo/**'],
=======
// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
>>>>>>> Stashed changes
  },
]);
