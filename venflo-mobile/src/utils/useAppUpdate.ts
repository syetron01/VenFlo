import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Updates from 'expo-updates';

const isDevEnvironment = typeof __DEV__ !== 'undefined' && __DEV__;

/**
 * Reads the OTA update state and drives the check/download/reload cycle.
 *
 * Everything is guarded by `Updates.isEnabled`, which is false in Expo Go and
 * development builds — the SDK rejects every update call there, so the prompt
 * simply stays hidden instead of crashing the app.
 *
 * AppUpdateProvider owns checks after native startup and on foreground.
 * All consumers share its state and lock; there is no background polling.
 */
export interface AppUpdateState {
  /** False in Expo Go / dev builds, where the update APIs are unavailable. */
  enabled: boolean;
  isChecking: boolean;
  isDownloading: boolean;
  /** 0–1 while downloading, else undefined. */
  downloadProgress: number | undefined;
  isUpdateAvailable: boolean;
  isUpdatePending: boolean;
  /** True after a completed check that found nothing new. */
  isUpToDate: boolean;
  error: string | null;
  checkReason: string | null;
  /** Check the server, and silently download when something is waiting. */
  checkNow: () => Promise<void>;
  /** Reload into the downloaded update. False when the reload could not start. */
  restart: () => Promise<boolean>;
}

export const AppUpdateContext = createContext<AppUpdateState | null>(null);

export function useAppUpdateController(): AppUpdateState {
  const native = Updates.useUpdates();
  const {
    isChecking,
    isDownloading,
    downloadProgress,
    isUpdateAvailable,
    isUpdatePending,
    checkError,
    downloadError,
  } = native;

  const [isUpToDate, setIsUpToDate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkReason, setCheckReason] = useState<string | null>(null);
  const [isRequestRunning, setIsRequestRunning] = useState(false);
  // A check reached through mount + foreground + a manual tap must never
  // stack: the device pays for each round trip.
  const inFlight = useRef(false);
  const nativeRef = useRef(native);
  nativeRef.current = native;

  const checkNow = useCallback(async () => {
    const state = nativeRef.current;
    if (isDevEnvironment || !Updates.isEnabled || inFlight.current || state.isStartupProcedureRunning ||
        state.isChecking || state.isDownloading || state.isUpdatePending) return;
    inFlight.current = true;
    setIsRequestRunning(true);
    setIsUpToDate(false);
    setError(null);
    setCheckReason(null);
    try {
      const result = await Updates.checkForUpdateAsync();
      if (result.isAvailable || result.isRollBackToEmbedded) {
        const fetched = await Updates.fetchUpdateAsync();
        if (!fetched.isNew && !fetched.isRollBackToEmbedded) {
          setError('The update was not downloaded. Please retry.');
        }
      } else {
        setCheckReason(result.reason);
        if (result.reason === Updates.UpdateCheckResultNotAvailableReason.NO_UPDATE_AVAILABLE_ON_SERVER) {
          setIsUpToDate(true);
        } else if (result.reason === Updates.UpdateCheckResultNotAvailableReason.UPDATE_PREVIOUSLY_FAILED) {
          setError('The available update failed to start on this device. A newer update is needed.');
        } else if (result.reason === Updates.UpdateCheckResultNotAvailableReason.UPDATE_REJECTED_BY_SELECTION_POLICY) {
          // The server may offer an update older than the running bundle.
          setCheckReason('No newer compatible update is available for this installation.');
        } else {
          setError('The update could not be applied to this installation. Open update details.');
        }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      inFlight.current = false;
      setIsRequestRunning(false);
    }
  }, []);

  const restart = useCallback(async () => {
    if (!Updates.isEnabled || !nativeRef.current.isUpdatePending) return false;
    try {
      await Updates.reloadAsync();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      return false;
    }
  }, []);

  useEffect(() => {
    if (isDevEnvironment || !Updates.isEnabled || native.isStartupProcedureRunning) return undefined;
    // The native startup procedure must settle before calling the JS APIs.
    void checkNow();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void checkNow();
    });
    return () => subscription.remove();
  }, [checkNow, native.isStartupProcedureRunning]);

  return {
    enabled: Updates.isEnabled,
    isChecking: isChecking || native.isStartupProcedureRunning || isRequestRunning,
    isDownloading,
    downloadProgress,
    isUpdateAvailable,
    isUpdatePending,
    isUpToDate,
    error: error ?? checkError?.message ?? downloadError?.message ?? null,
    checkReason,
    checkNow,
    restart,
  };
}

export function useAppUpdate(): AppUpdateState {
  const state = useContext(AppUpdateContext);
  if (!state) throw new Error('useAppUpdate must be used inside AppUpdateProvider');
  return state;
}
