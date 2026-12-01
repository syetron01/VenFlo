import { useEffect, useState } from 'react';
import { requireOptionalNativeModule } from 'expo-modules-core';

// Guard optional native modules so older preview APKs receiving OTA updates
// degrade gracefully instead of crashing when a native binary isn't present.
const hasHaptics = Boolean(requireOptionalNativeModule('ExpoHaptics'));
const hasImagePicker = Boolean(requireOptionalNativeModule('ExponentImagePicker'));
const hasSensors = Boolean(requireOptionalNativeModule('ExponentAccelerometer'));

export function isGalleryAvailable(): boolean {
  return hasImagePicker;
}

export function isTiltSensorAvailable(): boolean {
  return hasSensors;
}

export async function triggerShutterHaptic(): Promise<void> {
  if (!hasHaptics) return;
  try {
    const Haptics = require('expo-haptics') as typeof import('expo-haptics');
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  } catch {
    /* noop */
  }
}

export async function triggerSelectionHaptic(): Promise<void> {
  if (!hasHaptics) return;
  try {
    const Haptics = require('expo-haptics') as typeof import('expo-haptics');
    await Haptics.selectionAsync();
  } catch {
    /* noop */
  }
}

export async function triggerSuccessHaptic(): Promise<void> {
  if (!hasHaptics) return;
  try {
    const Haptics = require('expo-haptics') as typeof import('expo-haptics');
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  } catch {
    /* noop */
  }
}

export async function triggerWarningHaptic(): Promise<void> {
  if (!hasHaptics) return;
  try {
    const Haptics = require('expo-haptics') as typeof import('expo-haptics');
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
  } catch {
    /* noop */
  }
}

export interface PickedImageResult {
  uri: string;
  mimeType?: string | null;
}

export async function pickGalleryPhoto(): Promise<PickedImageResult | null> {
  if (!hasImagePicker) return null;
  const ImagePicker = require('expo-image-picker') as typeof import('expo-image-picker');
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new Error('Photo library permission is required to choose an existing photo.');
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.88,
    allowsMultipleSelection: false,
  });
  if (result.canceled || !result.assets?.[0]?.uri) return null;
  const asset = result.assets[0];
  return { uri: asset.uri, mimeType: asset.mimeType ?? null };
}

export interface TiltLevelState {
  available: boolean;
  /** Roll tilt in degrees (-45..45) when holding phone upright for wall shots. */
  rollDeg: number;
  /** True when held within ±4° horizontally level (wall shots). */
  isLevel: boolean;
  /** Tilt offset from flat horizontal (0..90 deg) for top-down blueprint shots. */
  flatOffsetDeg: number;
  /** True when phone is held nearly flat/parallel to the floor/table (<= 8°). */
  isFlat: boolean;
}

const DEFAULT_TILT: TiltLevelState = {
  available: false,
  rollDeg: 0,
  isLevel: true,
  flatOffsetDeg: 0,
  isFlat: true,
};

export function useTiltLevel(enabled: boolean, landscape = true): TiltLevelState {
  const [state, setState] = useState<TiltLevelState>(DEFAULT_TILT);

  useEffect(() => {
    if (!enabled || !hasSensors) {
      setState((prev) => (prev.available ? DEFAULT_TILT : prev));
      return undefined;
    }

    let sub: { remove: () => void } | null = null;
    try {
      const { Accelerometer } = require('expo-sensors') as typeof import('expo-sensors');
      Accelerometer.setUpdateInterval(120);
      sub = Accelerometer.addListener(({ x, y, z }) => {
        const mag = Math.sqrt(x * x + y * y + z * z) || 1;
        const nx = x / mag;
        const ny = y / mag;
        const nz = z / mag;

        // Roll when holding phone in landscape (gravity along ±x) or portrait (gravity along -y)
        const rawRoll = landscape
          ? Math.atan2(ny, Math.abs(nx) > 0.15 ? Math.abs(nx) : 1) * (180 / Math.PI)
          : Math.atan2(nx, Math.abs(ny) > 0.15 ? -ny : 1) * (180 / Math.PI);
        const rollDeg = Math.max(-45, Math.min(45, Math.round(rawRoll)));
        const isLevel = Math.abs(rollDeg) <= 4;

        // Angle away from flat (gravity along ±z) for top-down blueprint capture
        const flatRad = Math.acos(Math.min(1, Math.abs(nz)));
        const flatOffsetDeg = Math.round(flatRad * (180 / Math.PI));
        const isFlat = flatOffsetDeg <= 8;

        setState({
          available: true,
          rollDeg,
          isLevel,
          flatOffsetDeg,
          isFlat,
        });
      });
    } catch {
      setState(DEFAULT_TILT);
    }

    return () => {
      try {
        sub?.remove();
      } catch {
        /* noop */
      }
    };
  }, [enabled, landscape]);

  return state;
}
