const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);
// The shared Fire Code assistant artwork lives in the web app's assets.
config.watchFolders = [...(config.watchFolders ?? []), path.resolve(__dirname, '../venflo-web/src/assets')];

module.exports = withNativeWind(config, { input: './global.css' });
