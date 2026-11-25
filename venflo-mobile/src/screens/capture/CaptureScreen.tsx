import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { CameraView, useCameraPermissions, type CameraType, type FlashMode } from 'expo-camera';
import * as FileSystem from 'expo-file-system/legacy';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { API_BASE } from '../../api/config';
import { getAuthToken } from '../../api/client';
import { blueprintApi, captureApi } from '../../api/endpoints';
import type {
  CaptureCornerKey,
  CaptureInputKind,
  CapturePhotoSlot,
  CaptureQuality,
  CaptureSessionOut,
} from '../../api/types';
import AppText from '../../components/AppText';
import {
  IconAlertCircle,
  IconCamera,
  IconCheck,
  IconChevronDown,
  IconDocument,
  IconGridLines,
  IconLock,
  IconMonitor,
  IconRefresh,
  IconSpark,
  IconThunder,
  IconTrash,
  IconUpload,
  IconWarning,
  IconX,
} from '../../components/icons/Icons';
import type { AppTabParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchProjects } from '../../store/projectSlice';
import { useTheme } from '../../theme/ThemeProvider';
import VenueMiniMap, { CAPTURE_WALLS } from './VenueMiniMap';
import {
  isGalleryAvailable,
  pickGalleryPhoto,
  triggerSelectionHaptic,
  triggerShutterHaptic,
  triggerSuccessHaptic,
  triggerWarningHaptic,
  useTiltLevel,
} from './captureNative';

type Props = BottomTabScreenProps<AppTabParamList, 'CaptureTab'>;

const ZOOM_PRESETS: Array<{ label: string; value: number }> = [
  { label: '1×', value: 0 },
  { label: '1.5×', value: 0.2 },
  { label: '2×', value: 0.42 },
];

const FLASH_CYCLE: FlashMode[] = ['off', 'auto', 'on'];

async function persistLocalPhoto(uri: string, tag: string): Promise<string> {
  if (!FileSystem.documentDirectory) return uri;
  const directory = `${FileSystem.documentDirectory}venue-captures/`;
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true }).catch(() => {});
  const destination = `${directory}${tag}-${Date.now()}.jpg`;
  await FileSystem.copyAsync({ from: uri, to: destination });
  return destination;
}

function nextMissingCorner(captured: CaptureCornerKey[]): CaptureCornerKey | null {
  return CAPTURE_WALLS.find((w) => !captured.includes(w.key))?.key ?? null;
}

function remotePhotoUri(url?: string | null, uploadedAt?: string | null): string | null {
  if (!url) return null;
  const base = url.startsWith('http') ? url : `${API_BASE}${url}`;
  return uploadedAt ? `${base}?v=${encodeURIComponent(uploadedAt)}` : base;
}

function qualityTone(quality?: CaptureQuality | null): 'ok' | 'warn' | 'bad' | 'none' {
  if (!quality) return 'none';
  if (quality.usable === false || (quality.warnings && quality.warnings.length > 0)) return 'bad';
  if (quality.advisories && quality.advisories.length > 0) return 'warn';
  return 'ok';
}

export default function CaptureScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const { width, height } = useWindowDimensions();
  const { palette } = useTheme();
  const dispatch = useAppDispatch();

  const projects = useAppSelector((state) => state.projects.projects);
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const isFree = currentUser?.User_Tier === 'free';

  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView | null>(null);
  const permissionRequested = useRef(false);
  const captureReadyAt = useRef(0);

  // Project & backend session state
  const defaultProject = useMemo(
    () => projects.find((item) => item.Proj_Status === 'active') ?? projects[0] ?? null,
    [projects]
  );
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(
    defaultProject?.Proj_ID ?? null
  );
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);
  const [session, setSession] = useState<CaptureSessionOut | null>(null);
  const [loadingSession, setLoadingSession] = useState(false);
  const [authToken, setAuthToken] = useState<string | null>(null);

  // Camera & capture state
  const [mode, setMode] = useState<CaptureInputKind>('photos');
  const [activeWall, setActiveWall] = useState<CaptureCornerKey>(CAPTURE_WALLS[0].key);
  const [localPreviews, setLocalPreviews] = useState<Partial<Record<CaptureCornerKey, string>>>({});
  const [blueprintLocalUri, setBlueprintLocalUri] = useState<string | null>(null);
  const [blueprintBusy, setBlueprintBusy] = useState('');
  const [blueprintElapsed, setBlueprintElapsed] = useState(0);

  const [facing, setFacing] = useState<CameraType>('back');
  const [flash, setFlash] = useState<FlashMode>('off');
  const [zoom, setZoom] = useState(0);
  const [showGrid, setShowGrid] = useState(true);
  const [cameraReady, setCameraReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [uploadingCorner, setUploadingCorner] = useState<CaptureCornerKey | null>(null);
  const [deletingCorner, setDeletingCorner] = useState<CaptureCornerKey | null>(null);
  const [flashOverlay, setFlashOverlay] = useState(false);
  const [mountError, setMountError] = useState('');
  const [captureError, setCaptureError] = useState('');
  const [feedbackBanner, setFeedbackBanner] = useState<{
    tone: 'ok' | 'warn' | 'bad';
    text: string;
    corner?: CaptureCornerKey;
  } | null>(null);
  const [reviewCorner, setReviewCorner] = useState<CaptureCornerKey | null>(null);
  const [completionOpen, setCompletionOpen] = useState(false);
  const [pendingModeSwitch, setPendingModeSwitch] = useState<CaptureInputKind | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  const gallerySupported = isGalleryAvailable();
  const tilt = useTiltLevel(
    isFocused && Boolean(permission?.granted) && !mountError && reviewCorner == null && !completionOpen && !projectPickerOpen
  );

  const activeProject = useMemo(
    () => projects.find((p) => p.Proj_ID === selectedProjectId) ?? defaultProject,
    [projects, selectedProjectId, defaultProject]
  );

  useEffect(() => {
    if (!selectedProjectId && defaultProject) {
      setSelectedProjectId(defaultProject.Proj_ID);
    }
  }, [defaultProject, selectedProjectId]);

  useEffect(() => {
    if (projects.length === 0) {
      dispatch(fetchProjects({})).catch(() => {});
    }
  }, [dispatch, projects.length]);

  useEffect(() => {
    if (!permission || permission.granted || permissionRequested.current || isFree) return;
    permissionRequested.current = true;
    requestPermission().catch(() => {});
  }, [permission, requestPermission, isFree]);

  const loadSession = useCallback(async (projId: number) => {
    setLoadingSession(true);
    setCaptureError('');
    try {
      const [token, data] = await Promise.all([getAuthToken(), captureApi.get(projId)]);
      setAuthToken(token);
      setSession(data);
      const serverKind = data.input_kind || 'photos';
      setMode(serverKind);
      const next = nextMissingCorner(data.captured_corners || []);
      if (next) setActiveWall(next);
    } catch (err) {
      setCaptureError(err instanceof Error ? err.message : 'Could not load capture session.');
    } finally {
      setLoadingSession(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      setCaptureError('');
      setMountError('');
      setFlashOverlay(false);
      setCameraReady(false);
      captureReadyAt.current = Date.now() + 350;
      if (!isFree && activeProject?.Proj_ID) {
        loadSession(activeProject.Proj_ID);
      }
    }, [activeProject?.Proj_ID, isFree, loadSession])
  );

  useEffect(() => {
    if (!isFocused) setCameraReady(false);
  }, [isFocused]);

  useEffect(() => {
    if (!flashOverlay) return undefined;
    const timer = setTimeout(() => setFlashOverlay(false), 120);
    return () => clearTimeout(timer);
  }, [flashOverlay]);

  useEffect(() => {
    if (!blueprintBusy) return undefined;
    const started = Date.now();
    setBlueprintElapsed(0);
    const timer = setInterval(() => setBlueprintElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [blueprintBusy]);

  const capturedCorners = session?.captured_corners ?? [];
  const photosMap = session?.photos ?? {};
  const warnedCorners = useMemo(
    () =>
      CAPTURE_WALLS.filter((w) => {
        const tone = qualityTone(photosMap[w.key]?.quality);
        return tone === 'bad' || tone === 'warn';
      }).map((w) => w.key),
    [photosMap]
  );
  const capturedCount = capturedCorners.length;
  const allWallsCaptured = capturedCount === CAPTURE_WALLS.length;
  const activeWallSpec = CAPTURE_WALLS.find((w) => w.key === activeWall) ?? CAPTURE_WALLS[0];
  const blueprintReady = Boolean(session?.blueprint?.geometry);

  const authHeaders = useMemo(
    () => (authToken ? { Authorization: `Bearer ${authToken}` } : undefined),
    [authToken]
  );

  const imageSourceForCorner = useCallback(
    (corner: CaptureCornerKey) => {
      if (localPreviews[corner]) return { uri: localPreviews[corner]! };
      const slot: CapturePhotoSlot | undefined = photosMap[corner];
      const remote = remotePhotoUri(slot?.url, slot?.uploaded_at);
      if (!remote) return null;
      return authHeaders ? { uri: remote, headers: authHeaders } : { uri: remote };
    },
    [authHeaders, localPreviews, photosMap]
  );

  const uploadWallPhoto = useCallback(
    async (
      corner: CaptureCornerKey,
      uri: string,
      method: 'Snap' | 'Upload',
      mimeType?: string | null
    ) => {
      if (!activeProject) {
        setCaptureError('Select or create a project first.');
        return;
      }
      setUploadingCorner(corner);
      setCaptureError('');
      setFeedbackBanner(null);
      setLocalPreviews((prev) => ({ ...prev, [corner]: uri }));

      try {
        if ((session?.input_kind || 'photos') !== 'photos') {
          const switched = await captureApi.chooseSource(activeProject.Proj_ID, 'photos', true);
          setSession(switched);
        }
        const res = await captureApi.uploadPhoto(activeProject.Proj_ID, corner, uri, {
          method,
          mimeType,
        });
        setSession(res.capture);
        const tone = qualityTone(res.quality);
        const wallName = CAPTURE_WALLS.find((w) => w.key === corner)?.label ?? 'Wall';
        if (tone === 'bad') {
          triggerWarningHaptic();
          setFeedbackBanner({
            tone: 'bad',
            text: res.quality?.warnings?.[0] || `${wallName} may need a retake.`,
            corner,
          });
        } else if (tone === 'warn') {
          triggerSelectionHaptic();
          setFeedbackBanner({
            tone: 'warn',
            text: res.quality?.advisories?.[0] || `${wallName} saved with an advisory.`,
            corner,
          });
        } else {
          triggerSuccessHaptic();
          setFeedbackBanner({ tone: 'ok', text: `${wallName} saved — quality looks good.`, corner });
        }

        const next = nextMissingCorner(res.capture.captured_corners || []);
        if (next) setActiveWall(next);
      } catch (err) {
        triggerWarningHaptic();
        setLocalPreviews((prev) => {
          const copy = { ...prev };
          delete copy[corner];
          return copy;
        });
        setCaptureError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
      } finally {
        setUploadingCorner(null);
      }
    },
    [activeProject, session?.input_kind]
  );

  const uploadBlueprintPhoto = useCallback(
    async (uri: string, mimeType?: string | null) => {
      if (!activeProject) {
        setCaptureError('Select or create a project first.');
        return;
      }
      setBlueprintLocalUri(uri);
      setBlueprintBusy('Uploading blueprint…');
      setCaptureError('');
      setFeedbackBanner(null);
      try {
        let currentSession = session;
        if ((currentSession?.input_kind || 'photos') !== 'blueprint') {
          currentSession = await captureApi.chooseSource(activeProject.Proj_ID, 'blueprint', true);
          setSession(currentSession);
        }
        const rev = currentSession?.blueprint?.revision ?? 0;
        const uploaded = await blueprintApi.upload(activeProject.Proj_ID, uri, rev, {
          sourceKind: 'auto',
          mimeType,
        });
        setSession((prev) => (prev ? { ...prev, input_kind: 'blueprint', blueprint: uploaded } : prev));
        setBlueprintBusy('Tracing walls, doors & rooms…');
        const generated = await blueprintApi.generate(activeProject.Proj_ID, uploaded.revision);
        setSession((prev) => (prev ? { ...prev, input_kind: 'blueprint', blueprint: generated } : prev));
        triggerSuccessHaptic();
        setCompletionOpen(true);
      } catch (err) {
        triggerWarningHaptic();
        setCaptureError(err instanceof Error ? err.message : 'Could not analyze blueprint. Please try again.');
      } finally {
        setBlueprintBusy('');
      }
    },
    [activeProject, session]
  );

  const handleSnap = async () => {
    if (
      !permission?.granted ||
      mountError !== '' ||
      capturing ||
      uploadingCorner != null ||
      Boolean(blueprintBusy) ||
      reviewCorner != null ||
      Date.now() < captureReadyAt.current
    ) {
      return;
    }
    if (!activeProject) {
      setCaptureError('No project selected. Create a project first.');
      return;
    }

    setCapturing(true);
    setCaptureError('');
    triggerShutterHaptic();
    try {
      const photo = await cameraRef.current?.takePictureAsync({ quality: 0.88, skipProcessing: false });
      if (!photo?.uri) throw new Error('The camera did not return a photo.');
      setFlashOverlay(true);
      const tag = mode === 'blueprint' ? 'blueprint' : activeWall.toLowerCase();
      const storedUri = await persistLocalPhoto(photo.uri, tag);
      setCapturing(false);

      if (mode === 'blueprint') {
        await uploadBlueprintPhoto(storedUri, 'image/jpeg');
      } else {
        await uploadWallPhoto(activeWall, storedUri, 'Snap', 'image/jpeg');
      }
    } catch (err) {
      setCapturing(false);
      setCaptureError(err instanceof Error ? err.message : 'Could not capture photo. Please try again.');
    }
  };

  const handlePickFromGallery = async () => {
    if (capturing || uploadingCorner != null || Boolean(blueprintBusy) || !activeProject) return;
    setCaptureError('');
    try {
      const picked = await pickGalleryPhoto();
      if (!picked) return;
      triggerSelectionHaptic();
      if (mode === 'blueprint') {
        await uploadBlueprintPhoto(picked.uri, picked.mimeType);
      } else {
        await uploadWallPhoto(activeWall, picked.uri, 'Upload', picked.mimeType);
      }
    } catch (err) {
      setCaptureError(err instanceof Error ? err.message : 'Could not open photo library.');
    }
  };

  const handleModeSwitch = async (target: CaptureInputKind, confirmed = false) => {
    if (target === mode || !activeProject) return;
    const hasExisting =
      target === 'blueprint'
        ? capturedCount > 0
        : Boolean(session?.blueprint?.image_url);
    if (hasExisting && !confirmed) {
      setPendingModeSwitch(target);
      return;
    }
    triggerSelectionHaptic();
    setPendingModeSwitch(null);
    setCaptureError('');
    setFeedbackBanner(null);
    try {
      const updated = await captureApi.chooseSource(activeProject.Proj_ID, target, true);
      setSession(updated);
      setLocalPreviews({});
      setBlueprintLocalUri(null);
      setMode(target);
    } catch (err) {
      setCaptureError(err instanceof Error ? err.message : 'Could not switch capture mode.');
    }
  };

  const handleDeletePhoto = async (corner: CaptureCornerKey) => {
    if (!activeProject || deletingCorner) return;
    setDeletingCorner(corner);
    setCaptureError('');
    try {
      const res = await captureApi.deletePhoto(activeProject.Proj_ID, corner);
      setSession(res.capture);
      setLocalPreviews((prev) => {
        const next = { ...prev };
        delete next[corner];
        return next;
      });
      setActiveWall(corner);
      setReviewCorner(null);
      triggerSelectionHaptic();
    } catch (err) {
      setCaptureError(err instanceof Error ? err.message : 'Could not delete photo.');
    } finally {
      setDeletingCorner(null);
    }
  };

  const handleRetakeFromReview = () => {
    if (!reviewCorner) return;
    setActiveWall(reviewCorner);
    setReviewCorner(null);
    triggerSelectionHaptic();
  };

  const cycleFlash = () => {
    triggerSelectionHaptic();
    setFlash((prev) => FLASH_CYCLE[(FLASH_CYCLE.indexOf(prev) + 1) % FLASH_CYCLE.length]);
  };

  const switchCamera = () => {
    triggerSelectionHaptic();
    setCameraReady(false);
    setMountError('');
    setFacing((current) => (current === 'back' ? 'front' : 'back'));
  };

  const retryCamera = () => {
    setMountError('');
    setCameraReady(false);
    setRetryKey((value) => value + 1);
  };

  const openFloorPlan = () => {
    setCompletionOpen(false);
    if (activeProject) {
      navigation.navigate('ProjectsTab', {
        screen: 'FloorPlanViewer',
        params: { projectId: activeProject.Proj_ID },
        initial: false,
      });
    } else {
      navigation.navigate('ProjectsTab', { screen: 'ProjectList' });
    }
  };

  // --- Premium gate --------------------------------------------------------
  if (isFree) {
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
            <IconLock size={28} color="#FDE68A" />
          </View>
          <AppText variant="display-semibold" className="mt-5 text-center text-[20px] text-white">
            AI Venue Capture is Premium
          </AppText>
          <AppText className="mt-2 text-center text-[13px] leading-5" style={{ color: 'rgba(255,255,255,0.72)' }}>
            Snap 4 venue walls or a printed blueprint to generate a scaled 2D floor plan synced straight to your VenFlo account.
          </AppText>
          <Pressable
            onPress={() => navigation.navigate('HomeTab')}
            accessibilityRole="button"
            className="mt-6 h-12 w-full max-w-[320px] items-center justify-center rounded-[14px] bg-white"
          >
            <AppText variant="body-semibold" className="text-[15px]" style={{ color: palette.blue }}>
              Back to home
            </AppText>
          </Pressable>
        </View>
      </View>
    );
  }

  // --- Camera permission states --------------------------------------------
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
            VenFlo uses your camera to snap venue walls or blueprint sketches and sync them to your project for floor plan generation.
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
            <Pressable onPress={() => getPermission()} accessibilityRole="button" className="mt-3 py-2">
              <AppText variant="body-semibold" className="text-[12px] text-white/80">
                Check again
              </AppText>
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  }

  const reviewSlot = reviewCorner ? photosMap[reviewCorner] : null;
  const reviewWallSpec = reviewCorner ? CAPTURE_WALLS.find((w) => w.key === reviewCorner) : null;
  const reviewSource = reviewCorner ? imageSourceForCorner(reviewCorner) : null;
  const isBusy = capturing || uploadingCorner != null || Boolean(blueprintBusy);

  return (
    <View style={styles.page}>
      {isFocused && !mountError ? (
        <CameraView
          key={`${facing}-${retryKey}`}
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          facing={facing}
          flash={flash}
          zoom={zoom}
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
          {/* ---- Top HUD: Close, Project selector, Grid toggle ---- */}
          <View className="flex-row items-center justify-between px-4 pt-2.5">
            <Pressable
              onPress={() => navigation.navigate('HomeTab')}
              accessibilityRole="button"
              accessibilityLabel="Close capture"
              hitSlop={8}
              className="h-10 w-10 items-center justify-center rounded-full"
              style={{ backgroundColor: 'rgba(6, 10, 22, 0.56)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)' }}
            >
              <IconX size={18} color="#FFFFFF" />
            </Pressable>

            <Pressable
              onPress={() => {
                triggerSelectionHaptic();
                setProjectPickerOpen(true);
              }}
              accessibilityRole="button"
              accessibilityLabel="Select project"
              className="mx-2 max-w-[64%] flex-row items-center gap-1.5 rounded-full px-3.5 py-2"
              style={{ backgroundColor: 'rgba(6, 10, 22, 0.66)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' }}
            >
              <AppText variant="body-semibold" numberOfLines={1} className="text-[12.5px] text-white">
                {activeProject ? activeProject.Proj_Name : 'No project'}
              </AppText>
              <IconChevronDown size={11} color="rgba(255,255,255,0.75)" />
            </Pressable>

            <Pressable
              onPress={() => {
                triggerSelectionHaptic();
                setShowGrid((g) => !g);
              }}
              accessibilityRole="button"
              accessibilityLabel={showGrid ? 'Hide framing grid' : 'Show framing grid'}
              hitSlop={8}
              className="h-10 w-10 items-center justify-center rounded-full"
              style={{
                backgroundColor: showGrid ? 'rgba(96,165,250,0.28)' : 'rgba(6, 10, 22, 0.56)',
                borderWidth: 1,
                borderColor: showGrid ? 'rgba(147,197,253,0.6)' : 'rgba(255,255,255,0.16)',
              }}
            >
              <IconGridLines size={17} color="#FFFFFF" />
            </Pressable>
          </View>

          {/* ---- Mode switcher: 4 Walls vs Blueprint ---- */}
          <View className="mt-2.5 items-center px-4">
            <View
              className="flex-row rounded-full p-1"
              style={{ backgroundColor: 'rgba(6, 10, 22, 0.68)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' }}
            >
              {(
                [
                  { id: 'photos' as const, label: '4 Walls' },
                  { id: 'blueprint' as const, label: 'Blueprint / Sketch' },
                ] as const
              ).map((tab) => {
                const selected = mode === tab.id;
                return (
                  <Pressable
                    key={tab.id}
                    disabled={isBusy}
                    onPress={() => handleModeSwitch(tab.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    className="rounded-full px-4 py-1.5"
                    style={{ backgroundColor: selected ? '#FFFFFF' : 'transparent' }}
                  >
                    <AppText
                      variant="body-semibold"
                      className="text-[12px]"
                      style={{ color: selected ? palette.blue : 'rgba(255,255,255,0.78)' }}
                    >
                      {tab.label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* ---- Mode switch confirmation banner ---- */}
          {pendingModeSwitch ? (
            <View
              className="mx-4 mt-2.5 rounded-2xl p-3"
              style={{ backgroundColor: 'rgba(15, 23, 42, 0.94)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' }}
            >
              <AppText className="text-[12px] leading-4 text-white">
                Switching to {pendingModeSwitch === 'blueprint' ? 'Blueprint' : '4 Walls'} will discard the current draft on this project.
              </AppText>
              <View className="mt-2.5 flex-row gap-2">
                <Pressable
                  onPress={() => handleModeSwitch(pendingModeSwitch, true)}
                  className="flex-1 items-center rounded-xl bg-white py-2"
                >
                  <AppText variant="body-semibold" className="text-[12px]" style={{ color: palette.blue }}>
                    Discard & switch
                  </AppText>
                </Pressable>
                <Pressable
                  onPress={() => setPendingModeSwitch(null)}
                  className="flex-1 items-center rounded-xl py-2"
                  style={{ backgroundColor: 'rgba(255,255,255,0.14)' }}
                >
                  <AppText variant="body-semibold" className="text-[12px] text-white">
                    Cancel
                  </AppText>
                </Pressable>
              </View>
            </View>
          ) : null}

          {/* ---- Viewfinder frame ---- */}
          <View className="flex-1 px-4 py-3">
            <View
              className="flex-1 overflow-hidden rounded-[24px]"
              style={{ borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)' }}
            >
              {mountError ? (
                <View className="flex-1 items-center justify-center px-8" style={{ backgroundColor: 'rgba(4,9,24,0.86)' }}>
                  <IconAlertCircle size={30} color="#FCA5A5" />
                  <AppText variant="body-semibold" className="mt-3 text-center text-[15px] text-white">
                    Camera unavailable
                  </AppText>
                  <AppText className="mt-1 text-center text-[12px] leading-5" style={{ color: 'rgba(255,255,255,0.7)' }}>
                    {mountError}
                  </AppText>
                  <View className="mt-4 flex-row gap-3">
                    <Pressable
                      onPress={retryCamera}
                      className="rounded-full px-4 py-2.5"
                      style={{ backgroundColor: 'rgba(255,255,255,0.16)' }}
                    >
                      <AppText variant="body-semibold" className="text-[12px] text-white">Try again</AppText>
                    </Pressable>
                    <Pressable
                      onPress={switchCamera}
                      className="rounded-full px-4 py-2.5"
                      style={{ backgroundColor: 'rgba(255,255,255,0.16)' }}
                    >
                      <AppText variant="body-semibold" className="text-[12px] text-white">Switch camera</AppText>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <View style={{ flex: 1 }}>
                  {/* Framing guides */}
                  {showGrid ? (
                    <>
                      <View style={[styles.gridLine, styles.gridLineVertical, { left: '33.33%' }]} />
                      <View style={[styles.gridLine, styles.gridLineVertical, { left: '66.66%' }]} />
                      <View style={[styles.gridLine, styles.gridLineHorizontal, { top: '33.33%' }]} />
                      <View style={[styles.gridLine, styles.gridLineHorizontal, { top: '66.66%' }]} />
                    </>
                  ) : null}

                  {mode === 'photos' ? (
                    <>
                      {/* Ceiling & floor target lines */}
                      <View style={[styles.guideBand, { top: '14%' }]}>
                        <AppText className="text-[9.5px] uppercase tracking-wider" style={{ color: 'rgba(255,255,255,0.62)' }}>
                          Ceiling line
                        </AppText>
                      </View>
                      <View style={[styles.guideBand, { bottom: '14%' }]}>
                        <AppText className="text-[9.5px] uppercase tracking-wider" style={{ color: 'rgba(255,255,255,0.62)' }}>
                          Floor line
                        </AppText>
                      </View>
                    </>
                  ) : (
                    /* Top-down blueprint document frame */
                    <View
                      pointerEvents="none"
                      style={{
                        position: 'absolute',
                        top: '10%',
                        bottom: '12%',
                        left: '8%',
                        right: '8%',
                        borderWidth: 1.5,
                        borderStyle: 'dashed',
                        borderColor: tilt.available && tilt.isFlat ? '#4ADE80' : 'rgba(255,255,255,0.68)',
                        borderRadius: 14,
                      }}
                    />
                  )}

                  {/* Corner brackets */}
                  <View style={[styles.corner, styles.cornerTopLeft]} />
                  <View style={[styles.corner, styles.cornerTopRight]} />
                  <View style={[styles.corner, styles.cornerBottomLeft]} />
                  <View style={[styles.corner, styles.cornerBottomRight]} />

                  {/* Room orientation mini-map (4 Walls mode) */}
                  {mode === 'photos' ? (
                    <View style={{ position: 'absolute', top: 12, right: 12 }}>
                      <VenueMiniMap
                        active={activeWall}
                        captured={capturedCorners}
                        warned={warnedCorners}
                        size={74}
                      />
                    </View>
                  ) : null}

                  {/* Active wall / mode pill in top-left */}
                  <View
                    style={{
                      position: 'absolute',
                      top: 12,
                      left: 12,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: 999,
                      backgroundColor: 'rgba(6, 10, 22, 0.72)',
                      borderWidth: 1,
                      borderColor: 'rgba(255,255,255,0.16)',
                    }}
                  >
                    <View
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 4,
                        backgroundColor: mode === 'blueprint' ? '#60A5FA' : '#4ADE80',
                      }}
                    />
                    <AppText variant="body-semibold" className="text-[11px] text-white">
                      {mode === 'blueprint'
                        ? 'Blueprint / Sketch'
                        : `${activeWallSpec.label} · ${capturedCount}/4`}
                    </AppText>
                  </View>

                  {/* Live tilt / level indicator */}
                  {tilt.available ? (
                    <View style={styles.levelContainer} pointerEvents="none">
                      {mode === 'photos' ? (
                        <View className="flex-row items-center gap-2 rounded-full px-3 py-1" style={{ backgroundColor: 'rgba(6,10,22,0.68)' }}>
                          <View
                            style={{
                              width: 34,
                              height: 2,
                              borderRadius: 2,
                              backgroundColor: tilt.isLevel ? '#4ADE80' : '#FBBF24',
                              transform: [{ rotate: `${-tilt.rollDeg}deg` }],
                            }}
                          />
                          <AppText
                            className="text-[10.5px]"
                            style={{ color: tilt.isLevel ? '#86EFAC' : '#FDE68A' }}
                          >
                            {tilt.isLevel ? 'Level' : `${Math.abs(tilt.rollDeg)}°`}
                          </AppText>
                        </View>
                      ) : (
                        <View className="flex-row items-center gap-1.5 rounded-full px-3 py-1" style={{ backgroundColor: 'rgba(6,10,22,0.72)' }}>
                          <View
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: 4,
                              backgroundColor: tilt.isFlat ? '#4ADE80' : '#FBBF24',
                            }}
                          />
                          <AppText
                            className="text-[10.5px]"
                            style={{ color: tilt.isFlat ? '#86EFAC' : '#FDE68A' }}
                          >
                            {tilt.isFlat ? 'Flat & parallel' : `Tilt ${tilt.flatOffsetDeg}° — hold flat`}
                          </AppText>
                        </View>
                      )}
                    </View>
                  ) : null}

                  {/* Zoom selector pills */}
                  <View style={styles.zoomBar}>
                    {ZOOM_PRESETS.map((preset) => {
                      const activeZoom = Math.abs(zoom - preset.value) < 0.03;
                      return (
                        <Pressable
                          key={preset.label}
                          onPress={() => {
                            triggerSelectionHaptic();
                            setZoom(preset.value);
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={`Zoom ${preset.label}`}
                          className="h-7 min-w-[34px] items-center justify-center rounded-full px-2"
                          style={{
                            backgroundColor: activeZoom ? '#FFFFFF' : 'rgba(6, 10, 22, 0.62)',
                          }}
                        >
                          <AppText
                            variant="body-semibold"
                            className="text-[11px]"
                            style={{ color: activeZoom ? palette.blue : '#FFFFFF' }}
                          >
                            {preset.label}
                          </AppText>
                        </Pressable>
                      );
                    })}
                  </View>

                  {/* Blueprint analysis frosted overlay */}
                  {blueprintBusy ? (
                    <View style={styles.blueprintOverlay}>
                      {blueprintLocalUri ? (
                        <Image
                          source={{ uri: blueprintLocalUri }}
                          style={[StyleSheet.absoluteFill, { opacity: 0.28 }]}
                          resizeMode="contain"
                        />
                      ) : null}
                      <ActivityIndicator size="large" color="#FFFFFF" />
                      <AppText variant="display-semibold" className="mt-4 text-center text-[16px] text-white">
                        {blueprintBusy}
                      </AppText>
                      <AppText className="mt-1.5 text-center text-[12px]" style={{ color: 'rgba(255,255,255,0.74)' }}>
                        {blueprintElapsed}s elapsed · Syncing directly to your project
                      </AppText>
                    </View>
                  ) : null}
                </View>
              )}
            </View>
          </View>
        </View>

        {/* ---- Bottom Control Dock ---- */}
        <View
          className="rounded-t-[28px] px-5 pt-3.5"
          style={{
            backgroundColor: 'rgba(7, 13, 31, 0.94)',
            paddingBottom: Math.max(insets.bottom, 12) + 8,
          }}
        >
          {/* Status / Error / Quality feedback banner */}
          {captureError ? (
            <View className="mb-2.5 flex-row items-center gap-2 rounded-xl px-3 py-2" style={{ backgroundColor: 'rgba(198,40,40,0.28)' }}>
              <IconAlertCircle size={15} color="#FCA5A5" />
              <AppText className="flex-1 text-[11.5px] leading-4" style={{ color: '#FECACA' }}>
                {captureError}
              </AppText>
            </View>
          ) : feedbackBanner ? (
            <Pressable
              onPress={() => feedbackBanner.corner && setReviewCorner(feedbackBanner.corner)}
              className="mb-2.5 flex-row items-center justify-between gap-2 rounded-xl px-3 py-2"
              style={{
                backgroundColor:
                  feedbackBanner.tone === 'ok'
                    ? 'rgba(22, 163, 74, 0.22)'
                    : feedbackBanner.tone === 'warn'
                      ? 'rgba(217, 119, 6, 0.24)'
                      : 'rgba(220, 38, 38, 0.26)',
              }}
            >
              <View className="flex-1 flex-row items-center gap-2">
                {feedbackBanner.tone === 'ok' ? (
                  <IconCheck size={14} color="#86EFAC" />
                ) : (
                  <IconWarning size={14} color={feedbackBanner.tone === 'warn' ? '#FDE68A' : '#FCA5A5'} />
                )}
                <AppText
                  className="flex-1 text-[11.5px] leading-4"
                  style={{
                    color:
                      feedbackBanner.tone === 'ok'
                        ? '#DCFCE7'
                        : feedbackBanner.tone === 'warn'
                          ? '#FEF3C7'
                          : '#FECACA',
                  }}
                >
                  {feedbackBanner.text}
                </AppText>
              </View>
              {feedbackBanner.corner ? (
                <AppText variant="body-semibold" className="text-[11px] text-white">
                  Inspect
                </AppText>
              ) : null}
            </Pressable>
          ) : (
            <AppText className="mb-2.5 text-center text-[11.5px]" style={{ color: 'rgba(255,255,255,0.72)' }}>
              {loadingSession
                ? 'Syncing project capture session…'
                : mode === 'blueprint'
                  ? 'Center the entire floor plan or sketch inside the dashed frame.'
                  : allWallsCaptured
                    ? 'All 4 walls uploaded! Tap any thumbnail to inspect or continue below.'
                    : `Stand centered across from the ${activeWallSpec.label.toLowerCase()} with floor & ceiling visible.`}
            </AppText>
          )}

          {/* 4-Wall interactive thumbnail strip */}
          {mode === 'photos' ? (
            <View className="flex-row items-center justify-between gap-2">
              {CAPTURE_WALLS.map((w) => {
                const isSelected = activeWall === w.key;
                const isUploading = uploadingCorner === w.key;
                const src = imageSourceForCorner(w.key);
                const saved = Boolean(photosMap[w.key]);
                const tone = qualityTone(photosMap[w.key]?.quality);
                return (
                  <Pressable
                    key={w.key}
                    disabled={isBusy}
                    onPress={() => {
                      triggerSelectionHaptic();
                      if (saved || src) {
                        setReviewCorner(w.key);
                      } else {
                        setActiveWall(w.key);
                      }
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`${w.label}${saved ? ', captured. Tap to review.' : ', pending. Tap to select.'}`}
                    style={{
                      flex: 1,
                      height: 54,
                      borderRadius: 12,
                      overflow: 'hidden',
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: saved ? 'rgba(34,197,94,0.14)' : 'rgba(255,255,255,0.08)',
                      borderWidth: isSelected ? 2 : 1,
                      borderColor: isSelected
                        ? '#60A5FA'
                        : tone === 'bad'
                          ? '#F87171'
                          : tone === 'warn'
                            ? '#FBBF24'
                            : saved
                              ? '#22C55E'
                              : 'rgba(255,255,255,0.2)',
                    }}
                  >
                    {src ? (
                      <Image source={src} style={StyleSheet.absoluteFill} resizeMode="cover" />
                    ) : null}
                    <View
                      style={[
                        StyleSheet.absoluteFill,
                        { backgroundColor: src ? 'rgba(4,9,24,0.34)' : 'transparent' },
                      ]}
                    />
                    {isUploading ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <>
                        <AppText
                          variant="body-semibold"
                          className="text-[11px]"
                          style={{ color: '#FFFFFF' }}
                        >
                          {w.shortLabel}
                        </AppText>
                        {saved ? (
                          <View
                            className="absolute right-1 top-1 h-4 w-4 items-center justify-center rounded-full"
                            style={{
                              backgroundColor:
                                tone === 'bad' ? '#DC2626' : tone === 'warn' ? '#D97706' : '#16A34A',
                            }}
                          >
                            {tone === 'bad' || tone === 'warn' ? (
                              <IconWarning size={9} color="#FFFFFF" />
                            ) : (
                              <IconCheck size={9} color="#FFFFFF" />
                            )}
                          </View>
                        ) : null}
                      </>
                    )}
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {/* Camera controls row */}
          <View className="mt-3.5 flex-row items-center justify-between px-1">
            <View className="flex-row items-center gap-2.5">
              <Pressable
                onPress={cycleFlash}
                accessibilityRole="button"
                accessibilityLabel={`Flash: ${flash}`}
                className="h-11 items-center justify-center rounded-full px-3"
                style={{
                  backgroundColor: flash !== 'off' ? 'rgba(253,230,138,0.22)' : 'rgba(255,255,255,0.09)',
                }}
              >
                <View className="flex-row items-center gap-1">
                  <IconThunder size={17} color={flash !== 'off' ? '#FDE68A' : '#FFFFFF'} />
                  <AppText className="text-[10px] uppercase" style={{ color: flash !== 'off' ? '#FDE68A' : 'rgba(255,255,255,0.75)' }}>
                    {flash}
                  </AppText>
                </View>
              </Pressable>

              {gallerySupported ? (
                <Pressable
                  onPress={handlePickFromGallery}
                  disabled={isBusy || !activeProject}
                  accessibilityRole="button"
                  accessibilityLabel="Choose photo from library"
                  className="h-11 w-11 items-center justify-center rounded-full"
                  style={{ backgroundColor: 'rgba(255,255,255,0.09)', opacity: isBusy ? 0.45 : 1 }}
                >
                  <IconUpload size={17} color="#FFFFFF" />
                </Pressable>
              ) : null}
            </View>

            <Pressable
              onPress={handleSnap}
              disabled={isBusy || !isFocused || mountError !== '' || !activeProject}
              accessibilityRole="button"
              accessibilityLabel={mode === 'blueprint' ? 'Snap blueprint photo' : `Snap ${activeWallSpec.label}`}
              style={({ pressed }) => ({
                width: 74,
                height: 74,
                borderRadius: 37,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 4,
                borderColor: 'rgba(255,255,255,0.92)',
                opacity: isBusy || mountError !== '' || !activeProject ? 0.45 : pressed ? 0.78 : 1,
                transform: pressed ? [{ scale: 0.95 }] : undefined,
              })}
            >
              <View
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 28,
                  backgroundColor: '#FFFFFF',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {capturing || uploadingCorner != null ? <ActivityIndicator color={palette.blue} /> : null}
              </View>
            </Pressable>

            <View className="flex-row items-center gap-2.5">
              {gallerySupported ? <View className="w-11" /> : null}
              <Pressable
                onPress={switchCamera}
                accessibilityRole="button"
                accessibilityLabel="Flip camera"
                className="h-11 w-11 items-center justify-center rounded-full"
                style={{ backgroundColor: 'rgba(255,255,255,0.09)' }}
              >
                <IconRefresh size={19} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>

          {/* Primary continue CTA */}
          {(mode === 'photos' && allWallsCaptured) || (mode === 'blueprint' && blueprintReady) ? (
            <Pressable
              onPress={() => {
                triggerSuccessHaptic();
                setCompletionOpen(true);
              }}
              accessibilityRole="button"
              className="mt-3.5 h-12 w-full flex-row items-center justify-center gap-2 rounded-[14px] bg-white"
            >
              <IconSpark size={16} color={palette.blue} />
              <AppText variant="body-semibold" className="text-[14.5px]" style={{ color: palette.blue }}>
                {mode === 'blueprint' ? 'Blueprint traced — Next steps' : 'All 4 walls synced — Continue'}
              </AppText>
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Shutter flash */}
      {flashOverlay ? (
        <View pointerEvents="none" style={[styles.flash, { backgroundColor: 'rgba(255,255,255,0.82)' }]} />
      ) : null}

      {/* ---- Full-screen Wall Photo Review Modal ---- */}
      <Modal
        visible={reviewCorner != null}
        transparent
        animationType="fade"
        onRequestClose={() => setReviewCorner(null)}
      >
        <View style={styles.reviewBackdrop}>
          <View style={{ width: width - 32, maxHeight: height * 0.86 }}>
            <View className="mb-3 flex-row items-center justify-between">
              <View>
                <AppText variant="display-semibold" className="text-[17px] text-white">
                  {reviewWallSpec?.label ?? 'Wall photo'}
                </AppText>
                <AppText className="mt-0.5 text-[11.5px]" style={{ color: 'rgba(255,255,255,0.68)' }}>
                  Synced to {activeProject?.Proj_Name ?? 'project'}
                </AppText>
              </View>
              <Pressable
                onPress={() => setReviewCorner(null)}
                accessibilityRole="button"
                accessibilityLabel="Close photo review"
                hitSlop={8}
                className="h-10 w-10 items-center justify-center rounded-full"
                style={{ backgroundColor: 'rgba(255,255,255,0.14)' }}
              >
                <IconX size={18} color="#FFFFFF" />
              </Pressable>
            </View>

            <View className="overflow-hidden rounded-2xl bg-black" style={{ height: height * 0.46 }}>
              {reviewSource ? (
                <Image source={reviewSource} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
              ) : null}
            </View>

            {/* Server quality checks */}
            {reviewSlot?.quality ? (
              <ScrollView
                className="mt-3 max-h-28 rounded-xl p-3"
                style={{ backgroundColor: 'rgba(255,255,255,0.08)' }}
              >
                {reviewSlot.quality.warnings?.map((w, i) => (
                  <View key={`w-${i}`} className="mb-1 flex-row items-start gap-2">
                    <IconWarning size={14} color="#FCA5A5" />
                    <AppText className="flex-1 text-[12px] leading-4" style={{ color: '#FECACA' }}>
                      {w}
                    </AppText>
                  </View>
                ))}
                {reviewSlot.quality.advisories?.map((a, i) => (
                  <View key={`a-${i}`} className="mb-1 flex-row items-start gap-2">
                    <IconAlertCircle size={14} color="#FDE68A" />
                    <AppText className="flex-1 text-[12px] leading-4" style={{ color: '#FEF3C7' }}>
                      {a}
                    </AppText>
                  </View>
                ))}
                {!reviewSlot.quality.warnings?.length && !reviewSlot.quality.advisories?.length ? (
                  <View className="flex-row items-center gap-2">
                    <IconCheck size={14} color="#4ADE80" />
                    <AppText className="text-[12px]" style={{ color: '#DCFCE7' }}>
                      Sharpness & lighting passed quality checks.
                    </AppText>
                  </View>
                ) : null}
              </ScrollView>
            ) : null}

            <View className="mt-4 flex-row gap-2.5">
              <Pressable
                onPress={handleRetakeFromReview}
                accessibilityRole="button"
                className="h-12 flex-1 items-center justify-center rounded-[14px] bg-white"
              >
                <AppText variant="body-semibold" className="text-[14.5px]" style={{ color: palette.blue }}>
                  Retake
                </AppText>
              </Pressable>
              {reviewCorner ? (
                <Pressable
                  onPress={() => handleDeletePhoto(reviewCorner)}
                  disabled={deletingCorner != null}
                  accessibilityRole="button"
                  accessibilityLabel="Delete photo"
                  className="h-12 w-12 items-center justify-center rounded-[14px]"
                  style={{ backgroundColor: 'rgba(220,38,38,0.28)' }}
                >
                  {deletingCorner ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <IconTrash size={17} color="#FCA5A5" />
                  )}
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => setReviewCorner(null)}
                accessibilityRole="button"
                className="h-12 flex-1 items-center justify-center rounded-[14px]"
                style={{ backgroundColor: 'rgba(255,255,255,0.14)' }}
              >
                <AppText variant="body-semibold" className="text-[14.5px] text-white">
                  Keep
                </AppText>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* ---- Project Picker Modal ---- */}
      <Modal
        visible={projectPickerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setProjectPickerOpen(false)}
      >
        <View style={styles.sheetBackdrop}>
          <View
            className="w-full rounded-t-[24px] px-5 pt-4"
            style={{
              backgroundColor: '#0F172A',
              maxHeight: height * 0.65,
              paddingBottom: Math.max(insets.bottom, 16) + 8,
            }}
          >
            <View className="mb-3 flex-row items-center justify-between">
              <AppText variant="display-semibold" className="text-[16px] text-white">
                Capture for project
              </AppText>
              <Pressable
                onPress={() => setProjectPickerOpen(false)}
                className="h-9 w-9 items-center justify-center rounded-full"
                style={{ backgroundColor: 'rgba(255,255,255,0.12)' }}
              >
                <IconX size={16} color="#FFFFFF" />
              </Pressable>
            </View>
            <FlatList
              data={projects}
              keyExtractor={(item) => String(item.Proj_ID)}
              ListEmptyComponent={
                <AppText className="py-6 text-center text-[13px]" style={{ color: 'rgba(255,255,255,0.65)' }}>
                  No projects found. Create a project first.
                </AppText>
              }
              renderItem={({ item }) => {
                const selected = item.Proj_ID === activeProject?.Proj_ID;
                return (
                  <Pressable
                    onPress={() => {
                      triggerSelectionHaptic();
                      setSelectedProjectId(item.Proj_ID);
                      setLocalPreviews({});
                      setBlueprintLocalUri(null);
                      setFeedbackBanner(null);
                      setProjectPickerOpen(false);
                      loadSession(item.Proj_ID);
                    }}
                    className="mb-2 flex-row items-center justify-between rounded-2xl px-4 py-3"
                    style={{
                      backgroundColor: selected ? 'rgba(96,165,250,0.22)' : 'rgba(255,255,255,0.06)',
                      borderWidth: 1,
                      borderColor: selected ? '#60A5FA' : 'rgba(255,255,255,0.1)',
                    }}
                  >
                    <View className="flex-1 pr-3">
                      <AppText variant="body-semibold" numberOfLines={1} className="text-[14px] text-white">
                        {item.Proj_Name}
                      </AppText>
                      <AppText className="mt-0.5 text-[11px] capitalize" style={{ color: 'rgba(255,255,255,0.64)' }}>
                        {item.Proj_Status || 'active'}
                      </AppText>
                    </View>
                    {selected ? <IconCheck size={16} color="#60A5FA" /> : null}
                  </Pressable>
                );
              }}
            />
          </View>
        </View>
      </Modal>

      {/* ---- Synced / Completion Summary Modal ---- */}
      <Modal
        visible={completionOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCompletionOpen(false)}
      >
        <View style={styles.reviewBackdrop}>
          <View
            className="w-full max-w-[360px] rounded-3xl p-6"
            style={{ backgroundColor: '#0F172A', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)' }}
          >
            <View className="h-12 w-12 items-center justify-center rounded-2xl" style={{ backgroundColor: 'rgba(34,197,94,0.2)' }}>
              {mode === 'blueprint' ? (
                <IconDocument size={24} color="#4ADE80" />
              ) : (
                <IconCheck size={24} color="#4ADE80" />
              )}
            </View>
            <AppText variant="display-semibold" className="mt-4 text-[18px] text-white">
              {mode === 'blueprint' ? 'Blueprint traced & synced' : 'All 4 walls uploaded'}
            </AppText>
            <AppText className="mt-2 text-[13px] leading-5" style={{ color: 'rgba(255,255,255,0.74)' }}>
              {mode === 'blueprint'
                ? `Your blueprint draft for "${activeProject?.Proj_Name}" is ready. Open VenFlo Web to review traced walls and apply it to the Layout Editor.`
                : `All 4 wall photos for "${activeProject?.Proj_Name}" are saved to your account. Open VenFlo Web to confirm one scale measurement and generate the 2D floor plan.`}
            </AppText>

            <View className="mt-4 flex-row items-center gap-2 rounded-xl px-3 py-2.5" style={{ backgroundColor: 'rgba(96,165,250,0.14)' }}>
              <IconMonitor size={16} color="#93C5FD" />
              <AppText className="flex-1 text-[11.5px] leading-4" style={{ color: '#DBEAFE' }}>
                Synced automatically — refresh AI Venue Capture on desktop web to continue.
              </AppText>
            </View>

            <Pressable
              onPress={openFloorPlan}
              className="mt-5 h-12 items-center justify-center rounded-[14px] bg-white"
            >
              <AppText variant="body-semibold" className="text-[14.5px]" style={{ color: palette.blue }}>
                Open Floor Plan Viewer
              </AppText>
            </Pressable>
            <Pressable
              onPress={() => setCompletionOpen(false)}
              className="mt-2.5 h-11 items-center justify-center rounded-[14px]"
              style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}
            >
              <AppText variant="body-semibold" className="text-[13.5px] text-white">
                Stay in camera
              </AppText>
            </Pressable>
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
    backgroundColor: 'rgba(4, 9, 24, 0.28)',
  },
  gridLine: {
    position: 'absolute',
    backgroundColor: 'rgba(255,255,255,0.15)',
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
  guideBand: {
    position: 'absolute',
    left: 24,
    right: 24,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,255,255,0.28)',
    alignItems: 'center',
    paddingTop: 2,
  },
  corner: {
    position: 'absolute',
    width: 26,
    height: 26,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  cornerTopLeft: {
    top: 14,
    left: 14,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderTopLeftRadius: 6,
  },
  cornerTopRight: {
    top: 14,
    right: 14,
    borderTopWidth: 2,
    borderRightWidth: 2,
    borderTopRightRadius: 6,
  },
  cornerBottomLeft: {
    bottom: 14,
    left: 14,
    borderBottomWidth: 2,
    borderLeftWidth: 2,
    borderBottomLeftRadius: 6,
  },
  cornerBottomRight: {
    bottom: 14,
    right: 14,
    borderBottomWidth: 2,
    borderRightWidth: 2,
    borderBottomRightRadius: 6,
  },
  levelContainer: {
    position: 'absolute',
    bottom: 52,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  zoomBar: {
    position: 'absolute',
    bottom: 12,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  blueprintOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(6, 10, 22, 0.84)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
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
    paddingHorizontal: 16,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 18, 0.7)',
    justifyContent: 'flex-end',
  },
});
