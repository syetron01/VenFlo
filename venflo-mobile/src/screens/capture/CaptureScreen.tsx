import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { CameraView, useCameraPermissions, type CameraType, type FlashMode } from 'expo-camera';
import * as FileSystem from 'expo-file-system/legacy';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppText from '../../components/AppText';
import {
  IconAlertCircle,
  IconCamera,
  IconCheck,
  IconRefresh,
  IconThunder,
  IconX,
} from '../../components/icons/Icons';
import type { AppTabParamList } from '../../navigation/types';
import { useAppSelector } from '../../store/hooks';
import { useTheme } from '../../theme/ThemeProvider';

type Props = BottomTabScreenProps<AppTabParamList, 'CaptureTab'>;

const WALLS = ['Front wall', 'Right wall', 'Back wall', 'Left wall'];
const CAPTURE_COUNT = 4;
const EMPTY_CAPTURES = (): Array<string | null> => Array.from({ length: CAPTURE_COUNT }, () => null);

async function persistCapture(uri: string, index: number): Promise<string> {
  if (!FileSystem.documentDirectory) return uri;
  const directory = `${FileSystem.documentDirectory}venue-captures/`;
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true }).catch(() => {});
  const destination = `${directory}wall-${index + 1}-${Date.now()}.jpg`;
  await FileSystem.copyAsync({ from: uri, to: destination });
  return destination;
}

export default function CaptureScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const { width, height } = useWindowDimensions();
  const { palette } = useTheme();
  const projects = useAppSelector((state) => state.projects.projects);
  const [permission, requestPermission, getPermission] = useCameraPermissions();

  const cameraRef = useRef<CameraView | null>(null);
  const permissionRequested = useRef(false);
  const captureReadyAt = useRef(0);

  const [facing, setFacing] = useState<CameraType>('back');
  const [flash, setFlash] = useState<FlashMode>('off');
  const [cameraReady, setCameraReady] = useState(false);
  const [captures, setCaptures] = useState<Array<string | null>>(EMPTY_CAPTURES);
  const [capturing, setCapturing] = useState(false);
  const [flashOverlay, setFlashOverlay] = useState(false);
  const [mountError, setMountError] = useState('');
  const [captureError, setCaptureError] = useState('');
  const [reviewIndex, setReviewIndex] = useState<number | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [continuePressed, setContinuePressed] = useState(false);

  const project = useMemo(
    () => projects.find((item) => item.Proj_Status === 'active') ?? projects[0] ?? null,
    [projects]
  );

  const capturedCount = captures.filter(Boolean).length;
  const currentIndex = captures.findIndex((uri) => !uri);
  const allCaptured = currentIndex === -1;
  const currentWall = WALLS[Math.max(0, currentIndex)] ?? WALLS[WALLS.length - 1];
  const reviewUri = reviewIndex != null ? captures[reviewIndex] : null;

  useEffect(() => {
    if (!permission || permission.granted || permissionRequested.current) return;
    permissionRequested.current = true;
    requestPermission().catch(() => {});
  }, [permission, requestPermission]);

  useFocusEffect(
    useCallback(() => {
      setCaptures(EMPTY_CAPTURES());
      setReviewIndex(null);
      setCaptureError('');
      setMountError('');
      setFlashOverlay(false);
      setCameraReady(false);
      captureReadyAt.current = Date.now() + 450;
    }, [])
  );

  useEffect(() => {
    if (!isFocused) setCameraReady(false);
  }, [isFocused]);

  useEffect(() => {
    if (!flashOverlay) return undefined;
    const timer = setTimeout(() => setFlashOverlay(false), 130);
    return () => clearTimeout(timer);
  }, [flashOverlay]);

  const capture = async () => {
    if (
      !permission?.granted ||
      mountError !== '' ||
      capturing ||
      allCaptured ||
      reviewIndex != null ||
      Date.now() < captureReadyAt.current
    ) {
      return;
    }

    setCapturing(true);
    setCaptureError('');
    try {
      const photo = await cameraRef.current?.takePictureAsync({ quality: 0.86, skipProcessing: false });
      if (!photo?.uri) throw new Error('The camera did not return a photo.');
      const storedUri = await persistCapture(photo.uri, currentIndex);
      setFlashOverlay(true);
      setCaptures((current) => {
        const next = [...current];
        next[currentIndex] = storedUri;
        return next;
      });
    } catch (err) {
      setCaptureError(err instanceof Error ? err.message : 'Could not capture the photo. Please try again.');
    } finally {
      setCapturing(false);
    }
  };

  const switchCamera = () => {
    setCameraReady(false);
    setMountError('');
    setFacing((current) => (current === 'back' ? 'front' : 'back'));
  };

  const retryCamera = () => {
    setMountError('');
    setCameraReady(false);
    setRetryKey((value) => value + 1);
  };

  const retake = () => {
    if (reviewIndex == null) return;
    setCaptures((current) => {
      const next = [...current];
      next[reviewIndex] = null;
      return next;
    });
    setReviewIndex(null);
  };

  const continueToLayout = () => {
    if (!allCaptured) return;
    const photos = captures.filter((uri): uri is string => Boolean(uri));
    setCaptures(EMPTY_CAPTURES());
    if (project) {
      navigation.navigate('ProjectsTab', {
        screen: 'FloorPlanViewer',
        params: { projectId: project.Proj_ID, captures: photos },
        initial: false,
      });
    } else {
      navigation.navigate('ProjectsTab', { screen: 'ProjectList' });
    }
  };

  if (!permission) {
    return (
      <View style={styles.permissionPage}>
        <ActivityIndicator size="large" color="#FFFFFF" />
        <AppText className="mt-4 text-[13px]" style={{ color: 'rgba(255,255,255,0.76)' }}>
          Preparing camera…
        </AppText>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={[styles.permissionPage, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 20 }]}>
        <View className="w-full flex-row">
          <Pressable
            onPress={() => navigation.navigate('HomeTab')}
            accessibilityRole="button"
            accessibilityLabel="Close capture"
            hitSlop={8}
            className="h-11 w-11 items-center justify-center rounded-full"
            style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}
          >
            <IconX size={20} color="#FFFFFF" />
          </Pressable>
        </View>

        <View className="flex-1 items-center justify-center px-8">
          <View className="h-16 w-16 items-center justify-center rounded-full" style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}>
            <IconCamera size={30} color="#FFFFFF" />
          </View>
          <AppText variant="display-semibold" className="mt-5 text-center text-[20px] text-white">
            Camera access needed
          </AppText>
          <AppText className="mt-2 text-center text-[13px] leading-5" style={{ color: 'rgba(255,255,255,0.72)' }}>
            VenFlo uses your camera to photograph the four walls of the venue. Photos stay on this device until you continue to the layout.
          </AppText>

          <Pressable
            onPress={() => (permission.canAskAgain ? requestPermission() : Linking.openSettings())}
            accessibilityRole="button"
            className="mt-6 h-12 w-full max-w-[320px] items-center justify-center rounded-[14px] bg-white"
          >
            <AppText variant="body-semibold" className="text-[15px]" style={{ color: palette.blue }}>
              {permission.canAskAgain ? 'Allow camera access' : 'Open settings'}
            </AppText>
          </Pressable>

          {!permission.canAskAgain ? (
            <Pressable
              onPress={() => getPermission()}
              accessibilityRole="button"
              className="mt-3 py-2"
            >
              <AppText variant="body-semibold" className="text-[12px] text-white/80">
                Check again
              </AppText>
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.page}>
      {isFocused && !mountError ? (
        <CameraView
          key={`${facing}-${retryKey}`}
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          facing={facing}
          flash={flash}
          onCameraReady={() => {
            setCameraReady(true);
            setMountError('');
          }}
          onMountError={(event) => {
            setCameraReady(false);
            setMountError(event.message || 'The camera could not be started.');
          }}
        />
      ) : null}

      <View style={styles.cameraShade}>
        <View style={{ flex: 1, paddingTop: insets.top }}>
          <View className="flex-row items-center justify-between px-5 pt-3">
            <Pressable
              onPress={() => navigation.navigate('HomeTab')}
              accessibilityRole="button"
              accessibilityLabel="Close capture"
              hitSlop={8}
              className="h-11 w-11 items-center justify-center rounded-full"
              style={{ backgroundColor: 'rgba(255,255,255,0.16)' }}
            >
              <IconX size={20} color="#FFFFFF" />
            </Pressable>

            <View className="items-center">
              <AppText variant="body-semibold" className="text-[15px] text-white">
                Venue capture
              </AppText>
              <AppText className="mt-0.5 text-[11px]" style={{ color: 'rgba(255,255,255,0.72)' }}>
                {capturedCount} of {CAPTURE_COUNT} walls captured
              </AppText>
            </View>

            <View className="h-11 w-11 items-center justify-center rounded-full" style={{ backgroundColor: 'rgba(255,255,255,0.12)' }}>
              <IconCamera size={20} color="#FFFFFF" />
            </View>
          </View>

          <View className="flex-1 px-5 py-4">
            <View className="flex-1 overflow-hidden rounded-[24px]" style={{ borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)' }}>
              {mountError ? (
                <View className="flex-1 items-center justify-center px-8" style={{ backgroundColor: 'rgba(4,9,24,0.82)' }}>
                  <IconAlertCircle size={30} color="#FCA5A5" />
                  <AppText variant="body-semibold" className="mt-3 text-center text-[15px] text-white">
                    No camera detected
                  </AppText>
                  <AppText className="mt-1 text-center text-[12px] leading-5" style={{ color: 'rgba(255,255,255,0.7)' }}>
                    {mountError}
                  </AppText>
                  <View className="mt-4 flex-row gap-3">
                    <Pressable
                      onPress={retryCamera}
                      accessibilityRole="button"
                      className="rounded-full px-4 py-2.5"
                      style={{ backgroundColor: 'rgba(255,255,255,0.16)' }}
                    >
                      <AppText variant="body-semibold" className="text-[12px] text-white">Try again</AppText>
                    </Pressable>
                    <Pressable
                      onPress={switchCamera}
                      accessibilityRole="button"
                      className="rounded-full px-4 py-2.5"
                      style={{ backgroundColor: 'rgba(255,255,255,0.16)' }}
                    >
                      <AppText variant="body-semibold" className="text-[12px] text-white">Switch camera</AppText>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <View style={{ flex: 1 }}>
                  <View style={[styles.gridLine, styles.gridLineVertical, { left: '33.33%' }]} />
                  <View style={[styles.gridLine, styles.gridLineVertical, { left: '66.66%' }]} />
                  <View style={[styles.gridLine, styles.gridLineHorizontal, { top: '33.33%' }]} />
                  <View style={[styles.gridLine, styles.gridLineHorizontal, { top: '66.66%' }]} />

                  <View style={[styles.corner, styles.cornerTopLeft]} />
                  <View style={[styles.corner, styles.cornerTopRight]} />
                  <View style={[styles.corner, styles.cornerBottomLeft]} />
                  <View style={[styles.corner, styles.cornerBottomRight]} />

                  <View style={styles.focusRing} />
                </View>
              )}
            </View>

            <View className="mt-4 items-center">
              <AppText variant="body-semibold" className="text-[13px] text-white">
                {allCaptured ? 'All 4 venue walls captured!' : `Capture ${currentWall.toLowerCase()}`}
              </AppText>
              <AppText className="mt-1 text-center text-[11.5px] leading-4" style={{ color: 'rgba(255,255,255,0.72)' }}>
                {allCaptured
                  ? 'Review a wall below, or continue to your layout.'
                  : 'Keep the floor and ceiling line visible in each wall shot.'}
              </AppText>
            </View>
          </View>
        </View>

        <View
          className="rounded-t-[28px] px-5 pt-4"
          style={{
            backgroundColor: 'rgba(7, 13, 31, 0.92)',
            paddingBottom: Math.max(insets.bottom, 12) + 10,
          }}
        >
          {captureError ? (
            <View className="mb-3 rounded-xl px-3 py-2" style={{ backgroundColor: 'rgba(198,40,40,0.24)' }}>
              <AppText className="text-center text-[11.5px] leading-4" style={{ color: '#FECACA' }}>
                {captureError}
              </AppText>
            </View>
          ) : null}

          <View className="flex-row items-center justify-center gap-2.5">
            {captures.map((uri, index) => {
              const captured = Boolean(uri);
              const current = index === currentIndex;
              return (
                <Pressable
                  key={WALLS[index]}
                  disabled={!captured}
                  onPress={() => setReviewIndex(index)}
                  accessibilityRole={captured ? 'button' : undefined}
                  accessibilityLabel={captured ? `${WALLS[index]} captured. Tap to review.` : `${WALLS[index]} pending`}
                  style={{
                    width: 56,
                    height: 44,
                    borderRadius: 10,
                    overflow: 'hidden',
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: captured ? 'rgba(34,197,94,0.18)' : 'rgba(255,255,255,0.08)',
                    borderWidth: current ? 2 : 1,
                    borderColor: captured ? '#22C55E' : current ? '#FFFFFF' : 'rgba(255,255,255,0.24)',
                  }}
                >
                  {uri ? (
                    <>
                      <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                      <View
                        className="absolute bottom-1 right-1 h-5 w-5 items-center justify-center rounded-full"
                        style={{ backgroundColor: '#16A34A' }}
                      >
                        <IconCheck size={12} color="#FFFFFF" />
                      </View>
                    </>
                  ) : (
                    <AppText
                      variant="body-semibold"
                      className="text-[11px]"
                      style={{ color: current ? '#FFFFFF' : 'rgba(255,255,255,0.62)' }}
                    >
                      {index + 1}
                    </AppText>
                  )}
                </Pressable>
              );
            })}
          </View>

          <View className="mt-4 flex-row items-center justify-between px-2">
            <Pressable
              onPress={() => setFlash((current) => (current === 'off' ? 'on' : 'off'))}
              accessibilityRole="button"
              accessibilityLabel={flash === 'off' ? 'Turn flash on' : 'Turn flash off'}
              accessibilityState={{ selected: flash === 'on' }}
              className="h-11 w-11 items-center justify-center rounded-full"
              style={{ backgroundColor: flash === 'on' ? 'rgba(255,255,255,0.24)' : 'rgba(255,255,255,0.08)' }}
            >
              <IconThunder size={20} color={flash === 'on' ? '#FDE68A' : '#FFFFFF'} />
            </Pressable>

            <Pressable
              onPress={capture}
              disabled={capturing || allCaptured || !isFocused || mountError !== ''}
              accessibilityRole="button"
              accessibilityLabel={allCaptured ? 'All walls captured' : `Capture ${currentWall}`}
              accessibilityState={{ disabled: capturing || allCaptured || mountError !== '' }}
              style={({ pressed }) => ({
                width: 78,
                height: 78,
                borderRadius: 39,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 4,
                borderColor: 'rgba(255,255,255,0.92)',
                opacity: allCaptured || mountError !== '' ? 0.45 : pressed ? 0.78 : 1,
              })}
            >
              <View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
                {capturing ? <ActivityIndicator color={palette.blue} /> : null}
              </View>
            </Pressable>

            <Pressable
              onPress={switchCamera}
              accessibilityRole="button"
              accessibilityLabel="Switch camera"
              className="h-11 w-11 items-center justify-center rounded-full"
              style={{ backgroundColor: 'rgba(255,255,255,0.08)' }}
            >
              <IconRefresh size={20} color="#FFFFFF" />
            </Pressable>
          </View>

          <Pressable
            onPress={continueToLayout}
            onPressIn={() => setContinuePressed(true)}
            onPressOut={() => setContinuePressed(false)}
            disabled={!allCaptured}
            accessibilityRole="button"
            accessibilityLabel="Continue to layout"
            accessibilityState={{ disabled: !allCaptured }}
            style={{
              marginTop: 16,
              height: 48,
              width: '100%',
              borderRadius: 14,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: allCaptured ? '#FFFFFF' : 'rgba(255,255,255,0.12)',
              opacity: continuePressed && allCaptured ? 0.82 : 1,
              transform: continuePressed && allCaptured ? [{ scale: 0.98 }] : undefined,
            }}
          >
            <AppText
              variant="body-semibold"
              className="text-[15px]"
              style={{ color: allCaptured ? palette.blue : 'rgba(255,255,255,0.42)' }}
            >
              Continue
            </AppText>
          </Pressable>
        </View>
      </View>

      {flashOverlay ? <View pointerEvents="none" style={[styles.flash, { backgroundColor: 'rgba(255,255,255,0.86)' }]} /> : null}

      <Modal
        visible={reviewIndex != null}
        transparent
        animationType="fade"
        onRequestClose={() => setReviewIndex(null)}
      >
        <View style={styles.reviewBackdrop}>
          <View style={{ width: width - 40, maxHeight: height * 0.78 }}>
            <View className="mb-3 flex-row items-center justify-between">
              <View>
                <AppText variant="display-semibold" className="text-[17px] text-white">
                  {reviewIndex != null ? WALLS[reviewIndex] : ''}
                </AppText>
                <AppText className="mt-0.5 text-[11px]" style={{ color: 'rgba(255,255,255,0.65)' }}>
                  Captured photo
                </AppText>
              </View>
              <Pressable
                onPress={() => setReviewIndex(null)}
                accessibilityRole="button"
                accessibilityLabel="Close photo review"
                hitSlop={8}
                className="h-10 w-10 items-center justify-center rounded-full"
                style={{ backgroundColor: 'rgba(255,255,255,0.14)' }}
              >
                <IconX size={18} color="#FFFFFF" />
              </Pressable>
            </View>

            <View className="overflow-hidden rounded-2xl bg-black" style={{ height: height * 0.52 }}>
              {reviewUri ? (
                <Image source={{ uri: reviewUri }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
              ) : null}
            </View>

            <View className="mt-4 flex-row gap-3">
              <Pressable
                onPress={retake}
                accessibilityRole="button"
                className="h-12 flex-1 items-center justify-center rounded-[14px] bg-white"
              >
                <AppText variant="body-semibold" className="text-[15px]" style={{ color: palette.blue }}>
                  Retake
                </AppText>
              </Pressable>
              <Pressable
                onPress={() => setReviewIndex(null)}
                accessibilityRole="button"
                className="h-12 flex-1 items-center justify-center rounded-[14px]"
                style={{ backgroundColor: 'rgba(255,255,255,0.14)' }}
              >
                <AppText variant="body-semibold" className="text-[15px] text-white">
                  Close
                </AppText>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: '#060A16',
  },
  permissionPage: {
    flex: 1,
    backgroundColor: '#060A16',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  cameraShade: {
    flex: 1,
    backgroundColor: 'rgba(4, 9, 24, 0.42)',
  },
  gridLine: {
    position: 'absolute',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  gridLineVertical: {
    top: 0,
    bottom: 0,
    width: 1,
  },
  gridLineHorizontal: {
    left: 0,
    right: 0,
    height: 1,
  },
  corner: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderColor: 'rgba(255,255,255,0.92)',
  },
  cornerTopLeft: {
    top: 16,
    left: 16,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderTopLeftRadius: 6,
  },
  cornerTopRight: {
    top: 16,
    right: 16,
    borderTopWidth: 2,
    borderRightWidth: 2,
    borderTopRightRadius: 6,
  },
  cornerBottomLeft: {
    bottom: 16,
    left: 16,
    borderBottomWidth: 2,
    borderLeftWidth: 2,
    borderBottomLeftRadius: 6,
  },
  cornerBottomRight: {
    bottom: 16,
    right: 16,
    borderBottomWidth: 2,
    borderRightWidth: 2,
    borderBottomRightRadius: 6,
  },
  focusRing: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: 70,
    height: 70,
    marginLeft: -35,
    marginTop: -35,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.72)',
  },
  flash: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  reviewBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 18, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
});
