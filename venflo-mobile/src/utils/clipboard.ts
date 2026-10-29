import { requireOptionalNativeModule } from 'expo-modules-core';

// Older preview APKs do not contain ExpoClipboard. A top-level import of
// expo-clipboard would throw before the OTA's first screen can render.
const clipboard = requireOptionalNativeModule<{
  setStringAsync: (text: string, options: object) => Promise<boolean>;
}>('ExpoClipboard');

export const canCopyText = clipboard !== null;

export async function copyText(text: string): Promise<boolean> {
  return clipboard ? clipboard.setStringAsync(text, {}) : false;
}
