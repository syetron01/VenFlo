// Local development runs the app in Expo Go, which otherwise honors the EAS
// Update config and tries to download a remote bundle on startup. When
// EXPO_NO_OTA=1 (set only in the gitignored local .env), omit the update
// config so Expo Go always loads the Metro dev bundle. EAS builds and
// `eas update` do not set the flag and keep the full OTA configuration.
module.exports = ({ config }) => {
  if (process.env.EXPO_NO_OTA !== '1') return config;

  const { updates, runtimeVersion, ...expo } = config;
  return expo;
};
