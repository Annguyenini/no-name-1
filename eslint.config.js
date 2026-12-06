const { defineConfig } = require('eslint/config');
const expo_config = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expo_config,
  {
    ignores: ['dist/**', '.expo/**'],
  },
]);
