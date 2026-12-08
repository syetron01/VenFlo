import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { CameraView, useCameraPermissions, type CameraType, type FlashMode } from 'expo-camera';
import * as FileSystem from 'expo-file-system/legacy';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { API_BASE } from '../../api/config';
import { getAuthToken } from '../../api/client';
import { blueprintApi, captureApi } from '../../api/endpoints';
import { lockLandscape } from '../../utils/orientation';
import { logDebug, logErrorAndShip, setDebugContext, shipDebugLogs } from '../../utils/debugLog';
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
import { createProject, fetchProject, fetchProjects, updateProject } from '../../store/projectSlice';
import { useTheme } from '../../theme/ThemeProvider';
import CaptureWizardModal from './CaptureWizardModal';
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

function buildDefaultVenueName(): string {
  const now = new Date();
  const label = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `New Venue · ${label}`;
}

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

  // New-project lazy creation state (starts fresh; created on first photo)
  const [draftProjectName, setDraftProjectName] = useState<string>(() => buildDefaultVenueName());
  const [renameInput, setRenameInput] = useState<string>('');
  const [savingName, setSavingName] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
  const createdProjectIdRef = useRef<number | null>(null);
  const creatingProjectRef = useRef<Promise<number> | null>(null);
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
  const [pictureSize, setPictureSize] = useState<string | undefined>(undefined);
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
  const [logShipStatus, setLogShipStatus] = useState<'idle' | 'sending' | 'sent' | 'err'>('idle');

  const gallerySupported = isGalleryAvailable();
  const isLandscapeLayout = width > height;
  const tilt = useTiltLevel(
    isFocused && Boolean(permission?.granted) && !mountError && reviewCorner == null && !completionOpen && !projectPickerOpen,
    isLandscapeLayout
  );

  const activeProject = useMemo(
    () => (selectedProjectId != null ? projects.find((p) => p.Proj_ID === selectedProjectId) ?? null : null),
    [projects, selectedProjectId]
  );
  const displayProjectName = activeProject?.Proj_Name ?? draftProjectName;

  useEffect(() => {
    if (projects.length === 0) {
      dispatch(fetchProjects({})).catch(() => {});
    }
  }, [dispatch, projects.length]);

  useEffect(() => {
    getAuthToken().then((t) => setAuthToken(t)).catch(() => {});
  }, []);

  useEffect(() => {
    setDebugContext({
      screen: 'CaptureScreen',
      projectId: selectedProjectId,
      projectName: displayProjectName,
      mode,
      activeWall,
      pictureSize: pictureSize ?? null,
    });
  }, [selectedProjectId, displayProjectName, mode, activeWall, pictureSize]);

  const handleManualSendLogs = useCallback(async () => {
    if (logShipStatus === 'sending') return;
    triggerSelectionHaptic();
    setLogShipStatus('sending');
    logDebug('info', 'capture.manualLogSend', 'User tapped Send Logs');
    const res = await shipDebugLogs('manual');
    setLogShipStatus(res.ok ? 'sent' : 'err');
    setTimeout(() => setLogShipStatus('idle'), 2400);
  }, [logShipStatus]);

  /**
   * Lazily creates the new project on the first photo snap/upload so opening
   * the camera and backing out never leaves empty projects behind.
   */
  const ensureProjectId = useCallback(async (): Promise<number> => {
    if (createdProjectIdRef.current != null) return createdProjectIdRef.current;
    if (selectedProjectId != null) {
      createdProjectIdRef.current = selectedProjectId;
      return selectedProjectId;
    }
    if (creatingProjectRef.current) return creatingProjectRef.current;

    const task = (async () => {
      const name = draftProjectName.trim() || buildDefaultVenueName();
      const created = await dispatch(
        createProject({ Proj_Name: name, CreationMode: 'capture' })
      ).unwrap();
      createdProjectIdRef.current = created.Proj_ID;
      setSelectedProjectId(created.Proj_ID);
      return created.Proj_ID;
    })();

    creatingProjectRef.current = task;
    try {
      return await task;
    } finally {
      creatingProjectRef.current = null;
    }
  }, [dispatch, draftProjectName, selectedProjectId]);

  const startFreshCapture = useCallback(() => {
    createdProjectIdRef.current = null;
    setSelectedProjectId(null);
    setSession(null);
    setLocalPreviews({});
    setBlueprintLocalUri(null);
    setFeedbackBanner(null);
    setCaptureError('');
    setActiveWall(CAPTURE_WALLS[0].key);
    setDraftProjectName(buildDefaultVenueName());
  }, []);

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
      lockLandscape();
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
      setUploadingCorner(corner);
      setCaptureError('');
      setFeedbackBanner(null);
      setLocalPreviews((prev) => ({ ...prev, [corner]: uri }));

      try {
        const projId = await ensureProjectId();
        if ((session?.input_kind || 'photos') !== 'photos') {
          const switched = await captureApi.chooseSource(projId, 'photos', true);
          setSession(switched);
        }
        const res = await captureApi.uploadPhoto(projId, corner, uri, {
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
    [ensureProjectId, session?.input_kind]
  );

  const uploadBlueprintPhoto = useCallback(
    async (uri: string, mimeType?: string | null) => {
      setBlueprintLocalUri(uri);
      setBlueprintBusy('Creating project & uploading blueprint…');
      setCaptureError('');
      setFeedbackBanner(null);
      try {
        const projId = await ensureProjectId();
        let currentSession = session;
        if ((currentSession?.input_kind || 'photos') !== 'blueprint') {
          currentSession = await captureApi.chooseSource(projId, 'blueprint', true);
          setSession(currentSession);
        }
        const rev = currentSession?.blueprint?.revision ?? 0;
        const uploaded = await blueprintApi.upload(projId, uri, rev, {
          sourceKind: 'auto',
          mimeType,
        });
        setSession((prev) => (prev ? { ...prev, input_kind: 'blueprint', blueprint: uploaded } : prev));
        setBlueprintBusy('Tracing walls, doors & rooms…');
        const generated = await blueprintApi.generate(projId, uploaded.revision);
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
    [ensureProjectId, session]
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

    setCapturing(true);
    setCaptureError('');
    triggerShutterHaptic();
    try {
      const photo = await cameraRef.current?.takePictureAsync({ quality: 0.72, skipProcessing: false });
      if (!photo?.uri) throw new Error('The camera did not return a photo.');
      logDebug('info', 'capture.snap', 'Photo captured', {
        mode,
        wall: activeWall,
        width: photo.width,
        height: photo.height,
        pictureSize: pictureSize ?? null,
      });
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
      logErrorAndShip('capture.snap', err, { mode, wall: activeWall });
      setCaptureError(err instanceof Error ? err.message : 'Could not capture photo. Please try again.');
    }
  };

  const handlePickFromGallery = async () => {
    if (capturing || uploadingCorner != null || Boolean(blueprintBusy)) return;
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
    if (target === mode) return;
    if (!activeProject) {
      triggerSelectionHaptic();
      setPendingModeSwitch(null);
      setCaptureError('');
      setFeedbackBanner(null);
      setMode(target);
      return;
    }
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

  const handleSaveProjectName = async () => {
    const trimmed = renameInput.trim();
    if (!trimmed) {
      setProjectPickerOpen(false);
      return;
    }
    setDraftProjectName(trimmed);
    if (activeProject) {
      setSavingName(true);
      try {
        await dispatch(
          updateProject({ projectId: activeProject.Proj_ID, updates: { Proj_Name: trimmed } })
        ).unwrap();
      } catch (err) {
        setCaptureError(err instanceof Error ? err.message : 'Could not rename project.');
      } finally {
        setSavingName(false);
      }
    }
    setProjectPickerOpen(false);
  };

  const handleAppliedProject = (projId: number) => {
    setCompletionOpen(false);
    dispatch(fetchProject(projId)).catch(() => {});
    startFreshCapture();
    navigation.navigate('ProjectsTab', {
      screen: 'FloorPlanViewer',
      params: { projectId: projId },
      initial: false,
    });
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
          pictureSize={pictureSize}
          onCameraReady={() => {
            setCameraReady(true);
            setMountError('');
            cameraRef.current
              ?.getAvailablePictureSizesAsync()
              .then((sizes) => {
                // Pick a ~1920px wide resolution so uploads stay fast over mobile data
                // instead of uploading 12MP–50MP multi-megabyte photos.
                const parsed = sizes
                  .map((raw) => {
                    const [w, h] = raw.split('x').map(Number);
                    return { raw, maxDim: Math.max(w || 0, h || 0) };
                  })
                  .filter((s) => s.maxDim >= 1280 && s.maxDim <= 2560)
                  .sort((a, b) => Math.abs(a.maxDim - 1920) - Math.abs(b.maxDim - 1920));
                if (parsed[0]) setPictureSize(parsed[0].raw);
              })
              .catch(() => {});
          }}
          onMountError={(event) => {
            setCameraReady(false);
            const msg = event.message || 'The camera could not be started.';
            logErrorAndShip('capture.mountError', msg);
            setMountError(msg);
          }}
        />
      ) : null}

      <View style={[styles.cameraShade, { flexDirection: 'row', paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left }]}>
        {/* ---- Left / Main Camera Column ---- */}
        <View style={{ flex: 1 }}>
          {/* ---- Top HUD: Close, Project selector, Mode switcher, Grid toggle ---- */}
          <View className="flex-row items-center justify-between gap-2 px-3 pt-2">
            <View className="flex-row items-center gap-2" style={{ flex: 1 }}>
              <Pressable
                onPress={() => navigation.navigate('HomeTab')}
                accessibilityRole="button"
                accessibilityLabel="Close capture"
                hitSlop={8}
                className="h-9 w-9 items-center justify-center rounded-full"
                style={{ backgroundColor: 'rgba(6, 10, 22, 0.56)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)' }}
              >
                <IconX size={17} color="#FFFFFF" />
              </Pressable>

              <Pressable
                onPress={() => {
                  triggerSelectionHaptic();
                  setRenameInput(displayProjectName);
                  setProjectPickerOpen(true);
                }}
                accessibilityRole="button"
                accessibilityLabel="Rename new venue project"
                className="max-w-[200px] flex-row items-center gap-1.5 rounded-full px-3 py-1.5"
                style={{ backgroundColor: 'rgba(6, 10, 22, 0.66)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' }}
              >
                <AppText variant="body-semibold" numberOfLines={1} className="text-[12px] text-white">
                  {displayProjectName}
                </AppText>
                <IconChevronDown size={11} color="rgba(255,255,255,0.75)" />
              </Pressable>
            </View>

            {/* ---- Mode switcher: 4 Walls vs Blueprint ---- */}
            <View
              className="flex-row rounded-full p-0.5"
              style={{ backgroundColor: 'rgba(6, 10, 22, 0.68)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' }}
            >
              {(
                [
                  { id: 'photos' as const, label: '4 Walls' },
                  { id: 'blueprint' as const, label: 'Blueprint' },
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
                    className="rounded-full px-3 py-1"
                    style={{ backgroundColor: selected ? '#FFFFFF' : 'transparent' }}
                  >
                    <AppText
                      variant="body-semibold"
                      className="text-[11.5px]"
                      style={{ color: selected ? palette.blue : 'rgba(255,255,255,0.78)' }}
                    >
                      {tab.label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>

            <View className="flex-row items-center gap-1.5">
              <Pressable
                onPress={handleManualSendLogs}
                disabled={logShipStatus === 'sending'}
                accessibilityRole="button"
                accessibilityLabel="Send diagnostic logs to laptop"
                className="h-9 flex-row items-center gap-1 rounded-full px-2.5"
                style={{
                  backgroundColor:
                    logShipStatus === 'sent'
                      ? 'rgba(22,163,74,0.34)'
                      : logShipStatus === 'err'
                        ? 'rgba(220,38,38,0.34)'
                        : 'rgba(6, 10, 22, 0.56)',
                  borderWidth: 1,
                  borderColor:
                    logShipStatus === 'sent'
                      ? 'rgba(74,222,128,0.65)'
                      : logShipStatus === 'err'
                        ? 'rgba(248,113,113,0.65)'
                        : 'rgba(255,255,255,0.16)',
                }}
              >
                <AppText variant="body-semibold" className="text-[10.5px] text-white">
                  {logShipStatus === 'sending'
                    ? 'Sending…'
                    : logShipStatus === 'sent'
                      ? 'Logs sent'
                      : logShipStatus === 'err'
                        ? 'Log failed'
                        : 'Send Logs'}
                </AppText>
              </Pressable>

              <Pressable
                onPress={() => {
                  triggerSelectionHaptic();
                  setShowGrid((g) => !g);
                }}
                accessibilityRole="button"
                accessibilityLabel={showGrid ? 'Hide framing grid' : 'Show framing grid'}
                hitSlop={8}
                className="h-9 w-9 items-center justify-center rounded-full"
                style={{
                  backgroundColor: showGrid ? 'rgba(96,165,250,0.28)' : 'rgba(6, 10, 22, 0.56)',
                  borderWidth: 1,
                  borderColor: showGrid ? 'rgba(147,197,253,0.6)' : 'rgba(255,255,255,0.16)',
                }}
              >
                <IconGridLines size={16} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>

          {/* ---- Mode switch confirmation banner ---- */}
          {pendingModeSwitch ? (
            <View
              className="mx-3 mt-1.5 flex-row items-center justify-between gap-2 rounded-xl px-3 py-2"
              style={{ backgroundColor: 'rgba(15, 23, 42, 0.94)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' }}
            >
              <AppText className="flex-1 text-[11.5px] leading-4 text-white">
                Switching to {pendingModeSwitch === 'blueprint' ? 'Blueprint' : '4 Walls'} will discard the current draft.
              </AppText>
              <Pressable
                onPress={() => handleModeSwitch(pendingModeSwitch, true)}
                className="rounded-lg bg-white px-3 py-1.5"
              >
                <AppText variant="body-semibold" className="text-[11px]" style={{ color: palette.blue }}>
                  Discard & switch
                </AppText>
              </Pressable>
              <Pressable
                onPress={() => setPendingModeSwitch(null)}
                className="rounded-lg px-3 py-1.5"
                style={{ backgroundColor: 'rgba(255,255,255,0.14)' }}
              >
                <AppText variant="body-semibold" className="text-[11px] text-white">
                  Cancel
                </AppText>
              </Pressable>
            </View>
          ) : null}

          {/* ---- Viewfinder frame ---- */}
          <View className="flex-1 px-3 py-1.5">
            <View
              className="flex-1 overflow-hidden rounded-[20px]"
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
                    <View style={{ position: 'absolute', top: 10, right: 10 }}>
                      <VenueMiniMap
                        active={activeWall}
                        captured={capturedCorners}
                        warned={warnedCorners}
                        size={58}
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

          {/* ---- Bottom Status & 4-Wall Strip ---- */}
          <View className="px-3 pb-1.5">
            {captureError ? (
              <View className="mb-1.5 flex-row items-center gap-2 rounded-xl px-3 py-1.5" style={{ backgroundColor: 'rgba(198,40,40,0.34)' }}>
                <IconAlertCircle size={14} color="#FCA5A5" />
                <AppText numberOfLines={2} className="flex-1 text-[11px] leading-4" style={{ color: '#FECACA' }}>
                  {captureError}
                </AppText>
              </View>
            ) : feedbackBanner ? (
              <Pressable
                onPress={() => feedbackBanner.corner && setReviewCorner(feedbackBanner.corner)}
                className="mb-1.5 flex-row items-center justify-between gap-2 rounded-xl px-3 py-1.5"
                style={{
                  backgroundColor:
                    feedbackBanner.tone === 'ok'
                      ? 'rgba(22, 163, 74, 0.28)'
                      : feedbackBanner.tone === 'warn'
                        ? 'rgba(217, 119, 6, 0.28)'
                        : 'rgba(220, 38, 38, 0.30)',
                }}
              >
                <View className="flex-1 flex-row items-center gap-2">
                  {feedbackBanner.tone === 'ok' ? (
                    <IconCheck size={13} color="#86EFAC" />
                  ) : (
                    <IconWarning size={13} color={feedbackBanner.tone === 'warn' ? '#FDE68A' : '#FCA5A5'} />
                  )}
                  <AppText
                    numberOfLines={1}
                    className="flex-1 text-[11px] leading-4"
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
              <AppText numberOfLines={1} className="mb-1.5 text-center text-[11px]" style={{ color: 'rgba(255,255,255,0.75)' }}>
                {loadingSession
                  ? 'Syncing project capture session…'
                  : mode === 'blueprint'
                    ? 'Center the entire floor plan or sketch inside the dashed frame.'
                    : allWallsCaptured
                      ? 'All 4 walls uploaded! Tap any thumbnail to inspect or Continue.'
                      : `Stand centered across from the ${activeWallSpec.label.toLowerCase()} with floor & ceiling visible.`}
              </AppText>
            )}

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
                        height: 44,
                        borderRadius: 10,
                        overflow: 'hidden',
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: saved ? 'rgba(34,197,94,0.16)' : 'rgba(6,10,22,0.72)',
                        borderWidth: isSelected ? 2 : 1,
                        borderColor: isSelected
                          ? '#60A5FA'
                          : tone === 'bad'
                            ? '#F87171'
                            : tone === 'warn'
                              ? '#FBBF24'
                              : saved
                                ? '#22C55E'
                                : 'rgba(255,255,255,0.22)',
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
                              className="absolute right-1 top-1 h-3.5 w-3.5 items-center justify-center rounded-full"
                              style={{
                                backgroundColor:
                                  tone === 'bad' ? '#DC2626' : tone === 'warn' ? '#D97706' : '#16A34A',
                              }}
                            >
                              {tone === 'bad' || tone === 'warn' ? (
                                <IconWarning size={8} color="#FFFFFF" />
                              ) : (
                                <IconCheck size={8} color="#FFFFFF" />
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
          </View>
        </View>

        {/* ---- Right Landscape Control Dock ---- */}
        <View
          style={{
            width: 112 + insets.right,
            paddingRight: Math.max(insets.right, 10),
            paddingLeft: 10,
            paddingVertical: 14,
            borderTopLeftRadius: 24,
            borderBottomLeftRadius: 24,
            backgroundColor: 'rgba(7, 13, 31, 0.94)',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          {/* Top: Flash */}
          <Pressable
            onPress={cycleFlash}
            accessibilityRole="button"
            accessibilityLabel={`Flash: ${flash}`}
            className="h-9 items-center justify-center rounded-full px-3"
            style={{
              backgroundColor: flash !== 'off' ? 'rgba(253,230,138,0.22)' : 'rgba(255,255,255,0.09)',
            }}
          >
            <View className="flex-row items-center gap-1">
              <IconThunder size={15} color={flash !== 'off' ? '#FDE68A' : '#FFFFFF'} />
              <AppText className="text-[10px] uppercase" style={{ color: flash !== 'off' ? '#FDE68A' : 'rgba(255,255,255,0.75)' }}>
                {flash}
              </AppText>
            </View>
          </Pressable>

          {/* Center: Shutter */}
          <Pressable
            onPress={handleSnap}
            disabled={isBusy || !isFocused || mountError !== ''}
            accessibilityRole="button"
            accessibilityLabel={mode === 'blueprint' ? 'Snap blueprint photo' : `Snap ${activeWallSpec.label}`}
            style={({ pressed }) => ({
              width: 70,
              height: 70,
              borderRadius: 35,
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 4,
              borderColor: 'rgba(255,255,255,0.92)',
              opacity: isBusy || mountError !== '' ? 0.45 : pressed ? 0.78 : 1,
              transform: pressed ? [{ scale: 0.95 }] : undefined,
            })}
          >
            <View
              style={{
                width: 54,
                height: 54,
                borderRadius: 27,
                backgroundColor: '#FFFFFF',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {capturing || uploadingCorner != null ? <ActivityIndicator color={palette.blue} /> : null}
            </View>
          </Pressable>

          {/* Bottom: Gallery, Flip, and Continue CTA */}
          <View className="items-center gap-2">
            <View className="flex-row items-center gap-2">
              {gallerySupported ? (
                <Pressable
                  onPress={handlePickFromGallery}
                  disabled={isBusy}
                  accessibilityRole="button"
                  accessibilityLabel="Choose photo from library"
                  className="h-10 w-10 items-center justify-center rounded-full"
                  style={{ backgroundColor: 'rgba(255,255,255,0.09)', opacity: isBusy ? 0.45 : 1 }}
                >
                  <IconUpload size={16} color="#FFFFFF" />
                </Pressable>
              ) : null}
              <Pressable
                onPress={switchCamera}
                accessibilityRole="button"
                accessibilityLabel="Flip camera"
                className="h-10 w-10 items-center justify-center rounded-full"
                style={{ backgroundColor: 'rgba(255,255,255,0.09)' }}
              >
                <IconRefresh size={17} color="#FFFFFF" />
              </Pressable>
            </View>

            {(mode === 'photos' && allWallsCaptured) || (mode === 'blueprint' && blueprintReady) ? (
              <Pressable
                onPress={() => {
                  triggerSuccessHaptic();
                  setCompletionOpen(true);
                }}
                accessibilityRole="button"
                className="flex-row items-center justify-center gap-1 rounded-xl bg-white px-2.5 py-2"
              >
                <IconSpark size={13} color={palette.blue} />
                <AppText variant="body-semibold" className="text-[11.5px]" style={{ color: palette.blue }}>
                  Continue
                </AppText>
              </Pressable>
            ) : null}
          </View>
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

            <View
              className={isLandscapeLayout ? 'flex-row gap-4' : ''}
              style={isLandscapeLayout ? { flex: 1, maxHeight: height * 0.68 } : undefined}
            >
              <View
                className="overflow-hidden rounded-2xl bg-black"
                style={isLandscapeLayout ? { flex: 1, height: '100%' } : { height: height * 0.46 }}
              >
                {reviewSource ? (
                  <Image source={reviewSource} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
                ) : null}
              </View>

              <View style={isLandscapeLayout ? { width: 250, justifyContent: 'space-between' } : undefined}>
                {/* Server quality checks */}
                {reviewSlot?.quality ? (
                  <ScrollView
                    className={isLandscapeLayout ? 'flex-1 rounded-xl p-3' : 'mt-3 max-h-28 rounded-xl p-3'}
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
                ) : <View />}

                <View className="mt-3 flex-row gap-2.5">
                  <Pressable
                    onPress={handleRetakeFromReview}
                    accessibilityRole="button"
                    className="h-11 flex-1 items-center justify-center rounded-[14px] bg-white"
                  >
                    <AppText variant="body-semibold" className="text-[14px]" style={{ color: palette.blue }}>
                      Retake
                    </AppText>
                  </Pressable>
                  {reviewCorner ? (
                    <Pressable
                      onPress={() => handleDeletePhoto(reviewCorner)}
                      disabled={deletingCorner != null}
                      accessibilityRole="button"
                      accessibilityLabel="Delete photo"
                      className="h-11 w-11 items-center justify-center rounded-[14px]"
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
                    className="h-11 flex-1 items-center justify-center rounded-[14px]"
                    style={{ backgroundColor: 'rgba(255,255,255,0.14)' }}
                  >
                    <AppText variant="body-semibold" className="text-[14px] text-white">
                      Keep
                    </AppText>
                  </Pressable>
                </View>
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* ---- New Venue Name / Rename Modal ---- */}
      <Modal
        visible={projectPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setProjectPickerOpen(false)}
      >
        <View style={styles.reviewBackdrop}>
          <View
            className="w-full max-w-[380px] rounded-3xl p-5"
            style={{ backgroundColor: '#0F172A', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)' }}
          >
            <View className="mb-3 flex-row items-center justify-between">
              <View>
                <AppText variant="display-semibold" className="text-[16px] text-white">
                  {activeProject ? 'Rename venue project' : 'Name your new venue'}
                </AppText>
                <AppText className="mt-0.5 text-[11px]" style={{ color: 'rgba(255,255,255,0.62)' }}>
                  {activeProject
                    ? 'Updates the new project created for this capture.'
                    : 'Created automatically when you snap your first photo.'}
                </AppText>
              </View>
              <Pressable
                onPress={() => setProjectPickerOpen(false)}
                className="h-9 w-9 items-center justify-center rounded-full"
                style={{ backgroundColor: 'rgba(255,255,255,0.12)' }}
              >
                <IconX size={16} color="#FFFFFF" />
              </Pressable>
            </View>

            <TextInput
              value={renameInput}
              onChangeText={setRenameInput}
              placeholder="e.g. Grand Ballroom Hall A"
              placeholderTextColor="rgba(255,255,255,0.4)"
              autoFocus
              returnKeyType="done"
              onSubmitEditing={handleSaveProjectName}
              style={{
                height: 44,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: 'rgba(255,255,255,0.2)',
                backgroundColor: 'rgba(255,255,255,0.08)',
                paddingHorizontal: 14,
                color: '#FFFFFF',
                fontSize: 14,
                fontWeight: '600',
              }}
            />

            <View className="mt-4 flex-row gap-2.5">
              <Pressable
                onPress={handleSaveProjectName}
                disabled={savingName}
                className="h-11 flex-1 items-center justify-center rounded-xl bg-white"
              >
                <AppText variant="body-semibold" className="text-[13.5px]" style={{ color: palette.blue }}>
                  {savingName ? 'Saving…' : 'Save name'}
                </AppText>
              </Pressable>
              {activeProject ? (
                <Pressable
                  onPress={() => {
                    triggerSelectionHaptic();
                    startFreshCapture();
                    setProjectPickerOpen(false);
                  }}
                  className="h-11 items-center justify-center rounded-xl px-4"
                  style={{ backgroundColor: 'rgba(255,255,255,0.12)' }}
                >
                  <AppText variant="body-semibold" className="text-[12.5px] text-white">
                    New capture
                  </AppText>
                </Pressable>
              ) : null}
            </View>

            {projects.length > 0 ? (
              <View className="mt-4 border-t border-white/10 pt-3">
                <AppText className="mb-2 text-[11px]" style={{ color: 'rgba(255,255,255,0.62)' }}>
                  Or attach to an existing project
                </AppText>
                <ScrollView style={{ maxHeight: 150 }} showsVerticalScrollIndicator={false}>
                  <View className="gap-1.5">
                    {projects.slice(0, 20).map((proj) => {
                      const isCurrent = proj.Proj_ID === selectedProjectId;
                      return (
                        <Pressable
                          key={proj.Proj_ID}
                          onPress={() => {
                            triggerSelectionHaptic();
                            createdProjectIdRef.current = proj.Proj_ID;
                            setSelectedProjectId(proj.Proj_ID);
                            setLocalPreviews({});
                            setBlueprintLocalUri(null);
                            setFeedbackBanner(null);
                            setProjectPickerOpen(false);
                            loadSession(proj.Proj_ID);
                          }}
                          className="flex-row items-center justify-between rounded-xl px-3 py-2"
                          style={{
                            backgroundColor: isCurrent
                              ? 'rgba(56,189,248,0.22)'
                              : 'rgba(255,255,255,0.06)',
                            borderWidth: 1,
                            borderColor: isCurrent ? '#38BDF8' : 'rgba(255,255,255,0.08)',
                          }}
                        >
                          <AppText
                            variant="body-semibold"
                            numberOfLines={1}
                            className="flex-1 text-[12.5px] text-white"
                          >
                            {proj.Proj_Name}
                          </AppText>
                          {isCurrent ? (
                            <IconCheck size={14} color="#38BDF8" />
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </View>
                </ScrollView>
              </View>
            ) : null}
          </View>
        </View>
      </Modal>

      {/* ---- Full Mobile Calibration, Generate & Apply Wizard ---- */}
      <CaptureWizardModal
        visible={completionOpen}
        projectId={activeProject?.Proj_ID ?? null}
        projectName={displayProjectName}
        mode={mode}
        session={session}
        imageSourceForCorner={imageSourceForCorner}
        onSessionUpdate={setSession}
        onApplied={handleAppliedProject}
        onRetakeWall={(corner) => {
          triggerSelectionHaptic();
          setCompletionOpen(false);
          setActiveWall(corner);
        }}
        onClose={() => setCompletionOpen(false)}
      />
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
    bottom: 42,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  zoomBar: {
    position: 'absolute',
    bottom: 8,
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
