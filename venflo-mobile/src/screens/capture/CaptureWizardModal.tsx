import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type ImageSourcePropType,
} from 'react-native';
import Svg, { Circle, Line, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import { blueprintApi, captureApi } from '../../api/endpoints';
import type { CaptureProgressEvent } from '../../api/client';
import type {
  ApiError,
  CaptureCalibrationCandidate,
  CaptureCornerKey,
  CaptureGenerateErrorDetail,
  CaptureGenerateResponse,
  CaptureInputKind,
  CaptureSessionOut,
  CaptureWallOverlay,
} from '../../api/types';
import AppText from '../../components/AppText';
import {
  IconAlertCircle,
  IconCheck,
  IconDocument,
  IconRefresh,
  IconSpark,
  IconWarning,
  IconX,
} from '../../components/icons/Icons';
import { useTheme } from '../../theme/ThemeProvider';
import { logDebug, shipDebugLogs } from '../../utils/debugLog';
import { triggerSelectionHaptic, triggerSuccessHaptic, triggerWarningHaptic } from './captureNative';
import { CAPTURE_WALLS } from './VenueMiniMap';

function wallShortLabel(corner: CaptureCornerKey): string {
  return CAPTURE_WALLS.find((w) => w.key === corner)?.shortLabel ?? corner;
}

const LENGTH_PRESETS = [
  { label: 'Door', value: '2.03' },
  { label: 'Frame', value: '2.10' },
  { label: 'Ceiling', value: '3.00' },
  { label: 'Table', value: '1.50' },
];

type WizardStep = 'calibrate' | 'walls' | 'recover' | 'preview';
type CalibrateMode = 'ai' | 'manual';
type PreviewTab = 'plan' | 'overlays';

function candidateToLinePoints(candidate?: CaptureCalibrationCandidate | null): PointNorm[] {
  const poly = candidate?.polygon;
  const w = candidate?.image_width || 0;
  const h = candidate?.image_height || 0;
  if (!poly?.length || !w || !h) return [];
  if (poly.length === 2) {
    return poly.map(([px, py]) => ({
      x: Math.max(0, Math.min(1, px / w)),
      y: Math.max(0, Math.min(1, py / h)),
    }));
  }
  const xs = poly.map(([px]) => px);
  const ys = poly.map(([, py]) => py);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  if (candidate?.axis === 'horizontal') {
    const midY = (minY + maxY) / 2;
    return [
      { x: Math.max(0, Math.min(1, minX / w)), y: Math.max(0, Math.min(1, midY / h)) },
      { x: Math.max(0, Math.min(1, maxX / w)), y: Math.max(0, Math.min(1, midY / h)) },
    ];
  }
  const midX = (minX + maxX) / 2;
  return [
    { x: Math.max(0, Math.min(1, midX / w)), y: Math.max(0, Math.min(1, minY / h)) },
    { x: Math.max(0, Math.min(1, midX / w)), y: Math.max(0, Math.min(1, maxY / h)) },
  ];
}

interface ParsedGenerateError {
  message: string;
  missingDimensions: Array<'width' | 'depth'>;
  lowerBoundsByDim: Partial<Record<'width' | 'depth', number>>;
  traceRequired: CaptureCornerKey[];
  unusable: CaptureCornerKey[];
  wallOverlays: Record<string, CaptureWallOverlay[]> | null;
}

function parseGenerateError(err: unknown): ParsedGenerateError {
  const apiErr = err as ApiError | undefined;
  const rawDetail = (apiErr?.data as { detail?: unknown } | undefined)?.detail;
  const detail =
    rawDetail && typeof rawDetail === 'object' && !Array.isArray(rawDetail)
      ? (rawDetail as CaptureGenerateErrorDetail)
      : null;
  const perCorner = detail?.analysis?.per_corner || {};
  const unusable = Object.entries(perCorner)
    .filter(([, v]) => v?.quality?.usable === false)
    .map(([k]) => k as CaptureCornerKey);
  const lowerBoundsByDim: Partial<Record<'width' | 'depth', number>> = {};
  for (const item of detail?.estimate?.lower_bounds || []) {
    if ((item?.dimension === 'width' || item?.dimension === 'depth') && typeof item.metres === 'number') {
      lowerBoundsByDim[item.dimension] = Math.max(lowerBoundsByDim[item.dimension] || 0, item.metres);
    }
  }
  return {
    message:
      detail?.message ||
      (err instanceof Error ? err.message : 'Could not generate the floor plan. Try adjusting the scale.'),
    missingDimensions: detail?.estimate?.missing || [],
    lowerBoundsByDim,
    traceRequired: detail?.trace_required || [],
    unusable,
    wallOverlays: detail?.wall_overlays || null,
  };
}

interface PointNorm {
  x: number; // 0..1 relative to rendered image
  y: number; // 0..1 relative to rendered image
}

interface CaptureWizardModalProps {
  visible: boolean;
  projectId: number | null;
  projectName: string;
  mode: CaptureInputKind;
  session: CaptureSessionOut | null;
  imageSourceForCorner: (corner: CaptureCornerKey) => ImageSourcePropType | null;
  onSessionUpdate: (next: CaptureSessionOut) => void;
  onApplied: (projectId: number) => void;
  onRetakeWall?: (corner: CaptureCornerKey) => void;
  onClose: () => void;
}

function fitRect(containerW: number, containerH: number, imgW: number, imgH: number) {
  if (containerW <= 0 || containerH <= 0) return { x: 0, y: 0, w: 0, h: 0 };
  const aspect = imgW > 0 && imgH > 0 ? imgW / imgH : 4 / 3;
  const containerAspect = containerW / containerH;
  if (containerAspect > aspect) {
    const h = containerH;
    const w = h * aspect;
    return { x: (containerW - w) / 2, y: 0, w, h };
  }
  const w = containerW;
  const h = w / aspect;
  return { x: 0, y: (containerH - h) / 2, w, h };
}

export default function CaptureWizardModal({
  visible,
  projectId,
  projectName,
  mode,
  session,
  imageSourceForCorner,
  onSessionUpdate,
  onApplied,
  onRetakeWall,
  onClose,
}: CaptureWizardModalProps) {
  const { width, height } = useWindowDimensions();
  const { palette } = useTheme();
  const isLandscape = width > height;

  const [step, setStep] = useState<WizardStep>('calibrate');
  const [calibrateMode, setCalibrateMode] = useState<CalibrateMode>('ai');
  const [detecting, setDetecting] = useState(false);
  const [estimating, setEstimating] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [applying, setApplying] = useState(false);
  const [progress, setProgress] = useState<CaptureProgressEvent | null>(null);
  const [error, setError] = useState('');

  const [candidates, setCandidates] = useState<CaptureCalibrationCandidate[]>([]);
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [detectWarnings, setDetectWarnings] = useState<string[]>([]);
  const [lengthInput, setLengthInput] = useState('2.03');
  const [lockDetectedSize, setLockDetectedSize] = useState(true);

  // Editable 2-point scale trace state
  const [manualCorner, setManualCorner] = useState<CaptureCornerKey>('Back-Right');
  const [manualPoints, setManualPoints] = useState<PointNorm[]>([]);
  const [manualLabel, setManualLabel] = useState('Custom reference');
  const [stageBox, setStageBox] = useState({ w: 0, h: 0 });
  const [dragScaleIdx, setDragScaleIdx] = useState<number | null>(null);

  // Step 3: Editable 4-corner wall trace review state
  const [detectingWalls, setDetectingWalls] = useState(false);
  const [wallEditCorner, setWallEditCorner] = useState<CaptureCornerKey>('Back-Right');
  const [wallDrafts, setWallDrafts] = useState<Partial<Record<CaptureCornerKey, number[][]>>>({});
  const [aiWallDrafts, setAiWallDrafts] = useState<Partial<Record<CaptureCornerKey, number[][]>>>({});
  const [wallStageBox, setWallStageBox] = useState({ w: 0, h: 0 });
  const [dragWallIdx, setDragWallIdx] = useState<number | null>(null);

  // Generated floor plan preview & 422 recovery state
  const [generated, setGenerated] = useState<CaptureGenerateResponse | null>(null);
  const [previewTab, setPreviewTab] = useState<PreviewTab>('plan');
  const [previewOverlayCorner, setPreviewOverlayCorner] = useState<CaptureCornerKey>('Back-Right');
  const [genError, setGenError] = useState<ParsedGenerateError | null>(null);
  const [manualDimsInput, setManualDimsInput] = useState<{ width?: string; depth?: string }>({});
  const [recoverCorner, setRecoverCorner] = useState<CaptureCornerKey>('Back-Right');
  const [tracingMode, setTracingMode] = useState(false);
  const [wallPoints, setWallPoints] = useState<PointNorm[]>([]);
  const [fullWallChecked, setFullWallChecked] = useState(false);
  const [placingWallRef, setPlacingWallRef] = useState(false);
  const [wallRefAxis, setWallRefAxis] = useState<'width' | 'height'>('width');
  const [wallRefLength, setWallRefLength] = useState('');
  const [wallRefPoints, setWallRefPoints] = useState<PointNorm[]>([]);
  const [savingTrace, setSavingTrace] = useState(false);
  const [recoverStageBox, setRecoverStageBox] = useState({ w: 0, h: 0 });
  const [previewStageBox, setPreviewStageBox] = useState({ w: 0, h: 0 });
  const [logStatus, setLogStatus] = useState<'idle' | 'sending' | 'sent' | 'err'>('idle');

  const handleSendLogs = async () => {
    if (logStatus === 'sending') return;
    triggerSelectionHaptic();
    setLogStatus('sending');
    logDebug('info', 'wizard.manualLogSend', 'User tapped Send Logs in wizard', {
      projectId,
      step,
      calibrateMode,
      activeCorner,
    });
    const res = await shipDebugLogs('manual');
    setLogStatus(res.ok ? 'sent' : 'err');
    setTimeout(() => setLogStatus('idle'), 2400);
  };

  const activeCandidate = candidates[candidateIdx] ?? null;
  const activeCorner: CaptureCornerKey =
    calibrateMode === 'ai' && activeCandidate ? activeCandidate.corner : manualCorner;

  const activePhotoSlot = session?.photos?.[activeCorner];
  const activeImgW =
    (calibrateMode === 'ai' && activeCandidate?.image_width) ||
    activePhotoSlot?.quality?.width ||
    1920;
  const activeImgH =
    (calibrateMode === 'ai' && activeCandidate?.image_height) ||
    activePhotoSlot?.quality?.height ||
    1440;

  const renderedRect = useMemo(
    () => fitRect(stageBox.w, stageBox.h, activeImgW, activeImgH),
    [stageBox.w, stageBox.h, activeImgW, activeImgH]
  );

  const runDetect = useCallback(async (pid: number) => {
    setDetecting(true);
    setEstimating(false);
    setError('');
    setDetectWarnings([]);
    setProgress({ percent: 1, message: 'Scanning walls for known objects…' });
    try {
      let res = await captureApi.detectReference(pid, ({ percent, message }) => {
        setProgress({
          percent: Math.max(1, Math.round(percent * 0.45)),
          message: percent < 100 ? message : 'Checking estimated scale…',
        });
      });
      if (!res.candidates?.length) {
        setDetecting(false);
        setEstimating(true);
        setProgress({ percent: 45, message: 'Checking for an estimated scale…' });
        res = await captureApi.estimateReference(pid, ({ percent, message }) => {
          setProgress({
            percent: 45 + Math.round(percent * 0.55),
            message,
          });
        });
      }
      const list = res.candidates || [];
      setCandidates(list);
      setCandidateIdx(0);
      setDetectWarnings(res.warnings || []);
      if (list.length > 0) {
        setCalibrateMode('ai');
        setLengthInput(String(list[0].suggested_length_m ?? 2.03));
        setLockDetectedSize(true);
        setManualCorner(list[0].corner);
        setManualPoints(candidateToLinePoints(list[0]));
      } else {
        setCalibrateMode('manual');
        setLockDetectedSize(false);
        setManualPoints([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not scan for scale references.');
      setCalibrateMode('manual');
    } finally {
      setDetecting(false);
      setEstimating(false);
      setProgress(null);
    }
  }, []);

  const runEstimate = useCallback(async () => {
    if (!projectId || estimating || detecting) return;
    setEstimating(true);
    setError('');
    setProgress({ percent: 1, message: 'Estimating room scale…' });
    try {
      const res = await captureApi.estimateReference(projectId, setProgress);
      const list = res.candidates || [];
      setCandidates(list);
      setCandidateIdx(0);
      setDetectWarnings(res.warnings || []);
      if (list.length > 0) {
        setCalibrateMode('ai');
        setLengthInput(String(list[0].suggested_length_m ?? 2.0));
        setLockDetectedSize(true);
        setManualCorner(list[0].corner);
        setManualPoints(candidateToLinePoints(list[0]));
      } else {
        setError('Could not estimate a scale from these photos. Tap 2 points manually instead.');
        setCalibrateMode('manual');
        setLockDetectedSize(false);
        setManualPoints([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not estimate scale.');
    } finally {
      setEstimating(false);
      setProgress(null);
    }
  }, [projectId, estimating, detecting]);

  useEffect(() => {
    if (!visible || !projectId) return;
    setError('');
    setGenError(null);
    setGenerated(null);
    setManualPoints([]);
    setManualDimsInput({});
    setTracingMode(false);
    setWallPoints([]);
    setWallRefPoints([]);
    setPreviewTab('plan');
    if (mode === 'photos') {
      setStep('calibrate');
      runDetect(projectId);
    } else {
      setStep('preview');
    }
  }, [visible, projectId, mode, runDetect]);

  const handleSelectCandidate = (idx: number) => {
    const next = candidates[idx];
    if (!next) return;
    triggerSelectionHaptic();
    setCandidateIdx(idx);
    setLengthInput(String(next.suggested_length_m ?? 2.03));
    setLockDetectedSize(true);
    setManualCorner(next.corner);
    setManualPoints(candidateToLinePoints(next));
  };

  const normFromStage = (
    locationX: number,
    locationY: number,
    rect: { x: number; y: number; w: number; h: number }
  ): PointNorm | null => {
    if (rect.w <= 0 || rect.h <= 0) return null;
    return {
      x: Math.max(0, Math.min(1, (locationX - rect.x) / rect.w)),
      y: Math.max(0, Math.min(1, (locationY - rect.y) / rect.h)),
    };
  };

  const handleScaleResponderGrant = (e: GestureResponderEvent) => {
    const pt = normFromStage(e.nativeEvent.locationX, e.nativeEvent.locationY, renderedRect);
    if (!pt) return;
    // Check if user grabbed an existing handle (within ~28 px)
    let hitIdx: number | null = null;
    let bestDist = 28;
    manualPoints.forEach((p, i) => {
      const dx = (p.x - pt.x) * renderedRect.w;
      const dy = (p.y - pt.y) * renderedRect.h;
      const d = Math.hypot(dx, dy);
      if (d <= bestDist) {
        bestDist = d;
        hitIdx = i;
      }
    });
    if (hitIdx !== null) {
      setDragScaleIdx(hitIdx);
      triggerSelectionHaptic();
      return;
    }
    setDragScaleIdx(null);
    triggerSelectionHaptic();
    setManualPoints((prev) => (prev.length >= 2 ? [pt] : [...prev, pt]));
  };

  const handleScaleResponderMove = (e: GestureResponderEvent) => {
    if (dragScaleIdx === null) return;
    const pt = normFromStage(e.nativeEvent.locationX, e.nativeEvent.locationY, renderedRect);
    if (!pt) return;
    setManualPoints((prev) => prev.map((p, i) => (i === dragScaleIdx ? pt : p)));
  };

  const manualPixelSpan = useMemo(() => {
    if (manualPoints.length !== 2) return 0;
    const dx = (manualPoints[1].x - manualPoints[0].x) * activeImgW;
    const dy = (manualPoints[1].y - manualPoints[0].y) * activeImgH;
    return Math.round(Math.hypot(dx, dy) * 10) / 10;
  }, [manualPoints, activeImgW, activeImgH]);

  const loadWallDrafts = useCallback(async (pid: number) => {
    setDetectingWalls(true);
    setError('');
    setProgress({ percent: 1, message: 'Preparing editable wall traces…' });
    try {
      const res = await captureApi.detectWalls(pid, setProgress);
      const nextAi: Partial<Record<CaptureCornerKey, number[][]>> = {};
      const nextDrafts: Partial<Record<CaptureCornerKey, number[][]>> = {};
      for (const w of CAPTURE_WALLS) {
        const entry = res?.walls?.[w.key];
        const saved = session?.traced_walls?.[w.key]?.polygon;
        if (entry?.polygon?.length && entry.polygon.length >= 3) {
          nextAi[w.key] = entry.polygon;
          nextDrafts[w.key] = saved?.length && saved.length >= 3 ? saved : entry.polygon;
        } else if (saved?.length && saved.length >= 3) {
          nextDrafts[w.key] = saved;
        }
      }
      setAiWallDrafts(nextAi);
      setWallDrafts(nextDrafts);
      if (res?.ai_unavailable && res?.warnings?.length) {
        setError(res.warnings[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load AI wall outlines. Tap 4 corners manually.');
    } finally {
      setDetectingWalls(false);
      setProgress(null);
    }
  }, [session?.traced_walls]);

  const handleConfirmAndGenerate = async () => {
    if (!projectId || generating) return;
    const parsedLength = Number(lengthInput.replace(',', '.').trim());
    if (!Number.isFinite(parsedLength) || parsedLength < 0.1 || parsedLength > 20) {
      setError('Enter a valid length in metres (0.1 – 20.0 m).');
      triggerWarningHaptic();
      return;
    }

    if (manualPoints.length !== 2 || manualPixelSpan < 10) {
      setError('Mark or adjust the two ends of a known object on the photo first.');
      triggerWarningHaptic();
      return;
    }

    const pixels = manualPixelSpan;
    const imageWidth = activeImgW;
    const imageHeight = activeImgH;
    const label =
      calibrateMode === 'ai' && activeCandidate ? activeCandidate.label : manualLabel;
    const estimated = calibrateMode === 'ai' && activeCandidate ? Boolean(activeCandidate.estimated) : false;
    const corner: CaptureCornerKey = activeCorner;

    setGenerating(true);
    setError('');
    setProgress({ percent: 1, message: 'Saving scale reference…' });
    try {
      const updatedSession = await captureApi.setCalibration(projectId, {
        length_m: parsedLength,
        pixels,
        image_width: imageWidth,
        image_height: imageHeight,
        label,
        estimated,
        corner,
      });
      onSessionUpdate(updatedSession);
      setStep('walls');
      setGenerating(false);
      setProgress(null);
      await loadWallDrafts(projectId);
      return;
    } catch (err) {
      triggerWarningHaptic();
      setError(err instanceof Error ? err.message : 'Could not save the scale reference.');
    } finally {
      setGenerating(false);
      setProgress(null);
    }
  };

  const wallEditSlot = session?.photos?.[wallEditCorner];
  const wallEditImgW = wallEditSlot?.quality?.width || 1920;
  const wallEditImgH = wallEditSlot?.quality?.height || 1440;
  const wallEditRect = useMemo(
    () => fitRect(wallStageBox.w, wallStageBox.h, wallEditImgW, wallEditImgH),
    [wallStageBox.w, wallStageBox.h, wallEditImgW, wallEditImgH]
  );

  const currentWallPointsNorm: PointNorm[] = useMemo(() => {
    const poly = wallDrafts[wallEditCorner] || [];
    return poly.map(([y, x]) => ({
      x: Math.max(0, Math.min(1, x / 1000)),
      y: Math.max(0, Math.min(1, y / 1000)),
    }));
  }, [wallDrafts, wallEditCorner]);

  const handleWallDraftResponderGrant = (e: GestureResponderEvent) => {
    const pt = normFromStage(e.nativeEvent.locationX, e.nativeEvent.locationY, wallEditRect);
    if (!pt) return;
    let hitIdx: number | null = null;
    let bestDist = 28;
    currentWallPointsNorm.forEach((p, i) => {
      const dx = (p.x - pt.x) * wallEditRect.w;
      const dy = (p.y - pt.y) * wallEditRect.h;
      const d = Math.hypot(dx, dy);
      if (d <= bestDist) {
        bestDist = d;
        hitIdx = i;
      }
    });
    if (hitIdx !== null) {
      setDragWallIdx(hitIdx);
      triggerSelectionHaptic();
      return;
    }
    setDragWallIdx(null);
    triggerSelectionHaptic();
    const nextPts = currentWallPointsNorm.length >= 4 ? [pt] : [...currentWallPointsNorm, pt];
    setWallDrafts((prev) => ({
      ...prev,
      [wallEditCorner]: nextPts.map((p) => [Math.round(p.y * 10000) / 10, Math.round(p.x * 10000) / 10]),
    }));
  };

  const handleWallDraftResponderMove = (e: GestureResponderEvent) => {
    if (dragWallIdx === null) return;
    const pt = normFromStage(e.nativeEvent.locationX, e.nativeEvent.locationY, wallEditRect);
    if (!pt) return;
    const nextPts = currentWallPointsNorm.map((p, i) => (i === dragWallIdx ? pt : p));
    setWallDrafts((prev) => ({
      ...prev,
      [wallEditCorner]: nextPts.map((p) => [Math.round(p.y * 10000) / 10, Math.round(p.x * 10000) / 10]),
    }));
  };

  const allWallDraftsReady = CAPTURE_WALLS.every((w) => (wallDrafts[w.key]?.length || 0) >= 4);

  const handleConfirmWallsAndMeasure = async () => {
    if (!projectId || generating || !allWallDraftsReady) return;
    setGenerating(true);
    setError('');
    setProgress({ percent: 5, message: 'Saving confirmed wall traces…' });
    try {
      const payload: Record<string, { polygon: number[][]; confirmed: boolean }> = {};
      for (const w of CAPTURE_WALLS) {
        payload[w.key] = {
          polygon: wallDrafts[w.key]!,
          confirmed: true,
        };
      }
      const savedSession = await captureApi.saveWalls(projectId, payload);
      onSessionUpdate(savedSession);

      const result = await captureApi.generate(projectId, undefined, setProgress);
      setGenerated(result);
      setGenError(null);
      setPreviewTab('plan');
      if (result.capture) onSessionUpdate(result.capture);
      setStep('preview');
      triggerSuccessHaptic();
    } catch (err) {
      triggerWarningHaptic();
      const parsed = parseGenerateError(err);
      setError(parsed.message);
      if (
        parsed.missingDimensions.length > 0 ||
        parsed.traceRequired.length > 0 ||
        parsed.unusable.length > 0 ||
        parsed.wallOverlays
      ) {
        setGenError(parsed);
        setStep('recover');
      }
    } finally {
      setGenerating(false);
      setProgress(null);
    }
  };

  const handleRegenerate = async (dimensions?: { width?: number; depth?: number }) => {
    if (!projectId || generating) return;
    setGenerating(true);
    setError('');
    setProgress({ percent: 1, message: 'Analyzing wall photos…' });
    try {
      const result = await captureApi.generate(projectId, dimensions, setProgress);
      setGenerated(result);
      setGenError(null);
      setPreviewTab('plan');
      if (result.capture) onSessionUpdate(result.capture);
      setStep('preview');
      triggerSuccessHaptic();
    } catch (err) {
      triggerWarningHaptic();
      const parsed = parseGenerateError(err);
      setError(parsed.message);
      if (
        parsed.missingDimensions.length > 0 ||
        parsed.traceRequired.length > 0 ||
        parsed.unusable.length > 0 ||
        parsed.wallOverlays
      ) {
        setGenError(parsed);
        setStep('recover');
      }
    } finally {
      setGenerating(false);
      setProgress(null);
    }
  };

  const handleSubmitMissingDimensions = async () => {
    if (!genError?.missingDimensions.length) return;
    const dims: { width?: number; depth?: number } = {};
    for (const dim of genError.missingDimensions) {
      const val = Number((manualDimsInput[dim] || '').replace(',', '.').trim());
      if (!Number.isFinite(val) || val < 1 || val > 200) {
        setError(`Enter a valid ${dim} in metres (1 – 200 m).`);
        triggerWarningHaptic();
        return;
      }
      dims[dim] = val;
    }
    await handleRegenerate(dims);
  };

  const recoverPhotoSlot = session?.photos?.[recoverCorner];
  const recoverImgW = recoverPhotoSlot?.quality?.width || 1920;
  const recoverImgH = recoverPhotoSlot?.quality?.height || 1440;
  const recoverRenderedRect = useMemo(
    () => fitRect(recoverStageBox.w, recoverStageBox.h, recoverImgW, recoverImgH),
    [recoverStageBox.w, recoverStageBox.h, recoverImgW, recoverImgH]
  );

  const previewOverlaySlot = session?.photos?.[previewOverlayCorner];
  const previewOverlayImgW = previewOverlaySlot?.quality?.width || 1920;
  const previewOverlayImgH = previewOverlaySlot?.quality?.height || 1440;
  const previewOverlayRect = useMemo(
    () => fitRect(previewStageBox.w, previewStageBox.h, previewOverlayImgW, previewOverlayImgH),
    [previewStageBox.w, previewStageBox.h, previewOverlayImgW, previewOverlayImgH]
  );

  const handleRecoverPhotoTap = (e: GestureResponderEvent) => {
    if (!tracingMode || recoverRenderedRect.w <= 0 || recoverRenderedRect.h <= 0) return;
    const { locationX, locationY } = e.nativeEvent;
    const nx = Math.max(0, Math.min(1, (locationX - recoverRenderedRect.x) / recoverRenderedRect.w));
    const ny = Math.max(0, Math.min(1, (locationY - recoverRenderedRect.y) / recoverRenderedRect.h));
    triggerSelectionHaptic();
    if (placingWallRef) {
      setWallRefPoints((prev) => (prev.length >= 2 ? [{ x: nx, y: ny }] : [...prev, { x: nx, y: ny }]));
      return;
    }
    setWallPoints((prev) => (prev.length >= 4 ? [{ x: nx, y: ny }] : [...prev, { x: nx, y: ny }]));
  };

  const handleSaveWallTrace = async (advanceToNext = false) => {
    if (!projectId || savingTrace) return;
    const savedTrace = session?.traced_walls?.[recoverCorner];
    const polygon =
      wallPoints.length === 4
        ? wallPoints.map((p) => [Math.round(p.y * 10000) / 10, Math.round(p.x * 10000) / 10])
        : savedTrace?.polygon;
    if (!polygon || polygon.length < 3) {
      setError('Tap the 4 corners of the wall clockwise starting at top-left.');
      triggerWarningHaptic();
      return;
    }

    let measurement:
      | {
          full_wall: boolean;
          reference?: { axis: 'width' | 'height'; length_m: number; points: number[][] };
        }
      | undefined;

    if (fullWallChecked) {
      if (wallRefLength.trim() || wallRefPoints.length > 0) {
        const len = Number(wallRefLength.replace(',', '.').trim());
        if (!Number.isFinite(len) || len < 0.1 || len > 200 || wallRefPoints.length !== 2) {
          setError('Enter a valid wall reference length (0.1–200 m) and tap both ends on the wall.');
          triggerWarningHaptic();
          return;
        }
        measurement = {
          full_wall: true,
          reference: {
            axis: wallRefAxis,
            length_m: len,
            points: wallRefPoints.map((p) => [Math.round(p.y * 10000) / 10, Math.round(p.x * 10000) / 10]),
          },
        };
      } else {
        measurement = { full_wall: true };
      }
    }

    setSavingTrace(true);
    setError('');
    try {
      const updated = await captureApi.traceWall(projectId, recoverCorner, polygon, measurement);
      onSessionUpdate(updated);
      setWallPoints([]);
      setWallRefPoints([]);
      setPlacingWallRef(false);
      triggerSuccessHaptic();

      if (advanceToNext) {
        const nextUntraced = CAPTURE_WALLS.find((w) => w.key !== recoverCorner && !updated.traced_walls?.[w.key]);
        if (nextUntraced) {
          setRecoverCorner(nextUntraced.key);
        } else {
          await handleRegenerate();
        }
      }
    } catch (err) {
      triggerWarningHaptic();
      setError(err instanceof Error ? err.message : 'Could not save wall outline.');
    } finally {
      setSavingTrace(false);
    }
  };

  const handleClearWallTrace = async () => {
    if (!projectId || savingTrace) return;
    setSavingTrace(true);
    setError('');
    try {
      const updated = await captureApi.traceWall(projectId, recoverCorner, null);
      onSessionUpdate(updated);
      setWallPoints([]);
      setWallRefPoints([]);
      setFullWallChecked(false);
      setPlacingWallRef(false);
      triggerSelectionHaptic();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not clear wall outline.');
    } finally {
      setSavingTrace(false);
    }
  };

  const handleApply = async () => {
    if (!projectId || applying) return;
    setApplying(true);
    setError('');
    try {
      if (mode === 'blueprint') {
        const rev = session?.blueprint?.revision ?? 1;
        await blueprintApi.apply(projectId, rev);
      } else {
        await captureApi.apply(projectId);
      }
      triggerSuccessHaptic();
      onApplied(projectId);
    } catch (err) {
      triggerWarningHaptic();
      setError(err instanceof Error ? err.message : 'Could not apply floor plan to project.');
    } finally {
      setApplying(false);
    }
  };

  const photoSource = imageSourceForCorner(activeCorner);

  // Blueprint dimensions helper
  const bpDims = session?.blueprint?.dimensions;
  const previewW = mode === 'blueprint' ? Number(bpDims?.width || 0) : Number(generated?.width || 0);
  const previewH = mode === 'blueprint' ? Number(bpDims?.height || 0) : Number(generated?.height || 0);
  const previewArea = previewW > 0 && previewH > 0 ? (previewW * previewH).toFixed(1) : null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.card,
            {
              width: Math.min(width - 28, 780),
              height: Math.min(height - 24, isLandscape ? 390 : 620),
            },
          ]}
        >
          {/* Header */}
          <View className="flex-row items-center justify-between border-b border-white/10 px-4 py-2.5">
            <View className="flex-row items-center gap-2.5">
              <View className="h-7 w-7 items-center justify-center rounded-lg" style={{ backgroundColor: 'rgba(96,165,250,0.2)' }}>
                {mode === 'blueprint' ? (
                  <IconDocument size={15} color="#93C5FD" />
                ) : (
                  <IconSpark size={15} color="#93C5FD" />
                )}
              </View>
              <View>
                <AppText variant="display-semibold" className="text-[14.5px] text-white">
                  {mode === 'blueprint'
                    ? 'Blueprint Ready'
                    : step === 'calibrate'
                      ? 'Step 2 · Confirm Scale Reference'
                      : step === 'walls'
                        ? 'Step 3 · Review Wall Traces'
                        : step === 'recover'
                          ? 'Step 3 · Resolve Wall Measurements'
                          : 'Step 4 · Venue Snapshot'}
                </AppText>
                <AppText className="text-[11px]" style={{ color: 'rgba(255,255,255,0.62)' }}>
                  {projectName}
                </AppText>
              </View>
            </View>

            <View className="flex-row items-center gap-2">
              <Pressable
                onPress={handleSendLogs}
                disabled={logStatus === 'sending'}
                accessibilityRole="button"
                accessibilityLabel="Send diagnostic logs to laptop"
                className="h-8 items-center justify-center rounded-full px-2.5"
                style={{
                  backgroundColor:
                    logStatus === 'sent'
                      ? 'rgba(22,163,74,0.34)'
                      : logStatus === 'err'
                        ? 'rgba(220,38,38,0.34)'
                        : 'rgba(255,255,255,0.1)',
                }}
              >
                <AppText variant="body-semibold" className="text-[10.5px] text-white">
                  {logStatus === 'sending'
                    ? 'Sending…'
                    : logStatus === 'sent'
                      ? 'Logs sent'
                      : logStatus === 'err'
                        ? 'Log failed'
                        : 'Send Logs'}
                </AppText>
              </Pressable>

              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel="Close wizard"
                hitSlop={8}
                className="h-8 w-8 items-center justify-center rounded-full"
                style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}
              >
                <IconX size={16} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>

          {/* Body */}
          {mode === 'photos' && step === 'calibrate' ? (
            <View className={isLandscape ? 'flex-1 flex-row' : 'flex-1'}>
              {/* Left: Photo + SVG overlay */}
              <View className="flex-1 bg-black/70 p-2.5">
                {/* Wall photo selector strip (manual mode or to inspect) */}
                <View className="mb-1.5 flex-row items-center justify-between gap-1.5">
                  <View className="flex-row gap-1">
                    {CAPTURE_WALLS.map((tab) => {
                      const active = activeCorner === tab.key;
                      return (
                        <Pressable
                          key={tab.key}
                          onPress={() => {
                            triggerSelectionHaptic();
                            setManualCorner(tab.key);
                            setManualPoints([]);
                            if (calibrateMode === 'ai') {
                              const idx = candidates.findIndex((c) => c.corner === tab.key);
                              if (idx >= 0) handleSelectCandidate(idx);
                              else setCalibrateMode('manual');
                            }
                          }}
                          className="rounded-full px-2.5 py-1"
                          style={{
                            backgroundColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.1)',
                          }}
                        >
                          <AppText
                            variant="body-semibold"
                            className="text-[10.5px]"
                            style={{ color: active ? palette.blue : 'rgba(255,255,255,0.8)' }}
                          >
                            {tab.shortLabel}
                          </AppText>
                        </Pressable>
                      );
                    })}
                  </View>

                  {calibrateMode === 'manual' && manualPoints.length > 0 ? (
                    <Pressable
                      onPress={() => setManualPoints([])}
                      className="rounded-full px-2.5 py-1"
                      style={{ backgroundColor: 'rgba(255,255,255,0.12)' }}
                    >
                      <AppText className="text-[10.5px] text-white">Reset pins</AppText>
                    </Pressable>
                  ) : null}
                </View>

                {/* Interactive Photo Stage (draggable 2-point scale trace) */}
                <View
                  onStartShouldSetResponder={() => true}
                  onResponderGrant={handleScaleResponderGrant}
                  onResponderMove={handleScaleResponderMove}
                  onResponderRelease={() => setDragScaleIdx(null)}
                  onLayout={(e) => {
                    const { width: w, height: h } = e.nativeEvent.layout;
                    setStageBox({ w, h });
                  }}
                  className="flex-1 overflow-hidden rounded-xl bg-black"
                >
                  {photoSource ? (
                    <Image source={photoSource} style={StyleSheet.absoluteFill} resizeMode="contain" />
                  ) : null}

                  {/* SVG Overlay: Editable 2-point trace */}
                  {renderedRect.w > 0 && renderedRect.h > 0 ? (
                    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
                      {manualPoints.length === 2 ? (
                        <Line
                          x1={renderedRect.x + manualPoints[0].x * renderedRect.w}
                          y1={renderedRect.y + manualPoints[0].y * renderedRect.h}
                          x2={renderedRect.x + manualPoints[1].x * renderedRect.w}
                          y2={renderedRect.y + manualPoints[1].y * renderedRect.h}
                          stroke={activeCandidate?.estimated ? '#F59E0B' : '#38BDF8'}
                          strokeWidth={3}
                        />
                      ) : null}

                      {manualPoints.map((pt, idx) => (
                        <Circle
                          key={`pt-${idx}`}
                          cx={renderedRect.x + pt.x * renderedRect.w}
                          cy={renderedRect.y + pt.y * renderedRect.h}
                          r={8}
                          fill={activeCandidate?.estimated ? '#F59E0B' : '#38BDF8'}
                          stroke="#FFFFFF"
                          strokeWidth={2.5}
                        />
                      ))}
                    </Svg>
                  ) : null}

                  {detecting || estimating || generating ? (
                    <View style={styles.overlaySpinner}>
                      <ActivityIndicator size="large" color="#FFFFFF" />
                      <AppText variant="body-semibold" className="mt-2.5 text-center text-[12px] text-white">
                        {progress?.message ||
                          (generating
                            ? 'Saving scale…'
                            : estimating
                              ? 'Estimating room scale…'
                              : 'Scanning walls for known objects…')}
                      </AppText>
                      {progress?.percent ? (
                        <AppText className="mt-1 text-[11px]" style={{ color: '#93C5FD' }}>
                          {progress.percent}%
                        </AppText>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              </View>

              {/* Right: Calibration Controls */}
              <View
                style={isLandscape ? { width: 270 } : undefined}
                className="border-l border-white/10 p-3"
              >
                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                  {/* Mode toggle: AI vs 2-Tap Manual */}
                  <View className="flex-row rounded-xl p-1" style={{ backgroundColor: 'rgba(255,255,255,0.08)' }}>
                    <Pressable
                      onPress={() => setCalibrateMode('ai')}
                      disabled={candidates.length === 0}
                      className="flex-1 items-center rounded-lg py-1.5"
                      style={{
                        backgroundColor: calibrateMode === 'ai' ? '#FFFFFF' : 'transparent',
                        opacity: candidates.length === 0 ? 0.4 : 1,
                      }}
                    >
                      <AppText
                        variant="body-semibold"
                        className="text-[11px]"
                        style={{ color: calibrateMode === 'ai' ? palette.blue : '#FFFFFF' }}
                      >
                        AI Detected ({candidates.length})
                      </AppText>
                    </Pressable>
                    <Pressable
                      onPress={() => setCalibrateMode('manual')}
                      className="flex-1 items-center rounded-lg py-1.5"
                      style={{
                        backgroundColor: calibrateMode === 'manual' ? '#FFFFFF' : 'transparent',
                      }}
                    >
                      <AppText
                        variant="body-semibold"
                        className="text-[11px]"
                        style={{ color: calibrateMode === 'manual' ? palette.blue : '#FFFFFF' }}
                      >
                        Tap 2 Points
                      </AppText>
                    </Pressable>
                  </View>

                  {calibrateMode === 'ai' && activeCandidate ? (
                    <View className="rounded-xl p-2.5" style={{ backgroundColor: 'rgba(56,189,248,0.14)' }}>
                      <AppText variant="body-semibold" className="text-[12px] text-white">
                        {activeCandidate.label}
                      </AppText>
                      <AppText className="mt-0.5 text-[10.5px]" style={{ color: 'rgba(255,255,255,0.72)' }}>
                        {wallShortLabel(activeCandidate.corner)} wall · {Math.round(activeCandidate.pixels)} px
                        {activeCandidate.estimated ? ' · Estimated' : ''}
                      </AppText>
                      {activeCandidate.basis ? (
                        <AppText className="mt-1 text-[10px] leading-3.5" style={{ color: 'rgba(255,255,255,0.68)' }}>
                          {activeCandidate.basis}
                        </AppText>
                      ) : null}
                      {activeCandidate.oblique ? (
                        <AppText className="mt-1 text-[10px]" style={{ color: '#FDE68A' }}>
                          Seen at an angle — it will measure short.
                        </AppText>
                      ) : null}
                      {activeCandidate.estimated && activeCandidate.reasoning ? (
                        <AppText className="mt-1 text-[10px] italic leading-3.5" style={{ color: '#FDE68A' }}>
                          {activeCandidate.reasoning}
                        </AppText>
                      ) : null}
                      {candidates.length > 1 ? (
                        <View className="mt-2 flex-row flex-wrap gap-1.5">
                          {candidates.slice(0, 4).map((c, idx) => (
                            <Pressable
                              key={`${c.corner}-${c.key}-${idx}`}
                              onPress={() => handleSelectCandidate(idx)}
                              className="rounded-md px-2 py-1"
                              style={{
                                backgroundColor:
                                  idx === candidateIdx ? '#38BDF8' : 'rgba(255,255,255,0.12)',
                              }}
                            >
                              <AppText
                                variant="body-semibold"
                                className="text-[10px]"
                                style={{ color: idx === candidateIdx ? '#0F172A' : '#FFFFFF' }}
                              >
                                #{idx + 1} {wallShortLabel(c.corner)}
                              </AppText>
                            </Pressable>
                          ))}
                        </View>
                      ) : null}
                    </View>
                  ) : (
                    <View className="rounded-xl p-2.5" style={{ backgroundColor: 'rgba(255,255,255,0.07)' }}>
                      <AppText variant="body-semibold" className="text-[11.5px] text-white">
                        {manualPoints.length === 0
                          ? 'Tap the first end of a door, table, or wall'
                          : manualPoints.length === 1
                            ? 'Now tap the opposite end'
                            : `Marked ${Math.round(manualPixelSpan)} px span`}
                      </AppText>
                      <View className="mt-2 flex-row flex-wrap gap-1">
                        {LENGTH_PRESETS.map((p) => (
                          <Pressable
                            key={p.label}
                            onPress={() => {
                              triggerSelectionHaptic();
                              setLengthInput(p.value);
                              setManualLabel(`${p.label} (${p.value} m)`);
                            }}
                            className="rounded-md px-2 py-1"
                            style={{ backgroundColor: 'rgba(255,255,255,0.12)' }}
                          >
                            <AppText className="text-[10px] text-white">
                              {p.label} {p.value}m
                            </AppText>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                  )}

                  {/* Length input + Use detected size lock */}
                  <View>
                    <AppText className="mb-1 text-[11px]" style={{ color: 'rgba(255,255,255,0.72)' }}>
                      Real-world length (metres)
                    </AppText>
                    <TextInput
                      value={lengthInput}
                      onChangeText={setLengthInput}
                      editable={!(calibrateMode === 'ai' && activeCandidate && lockDetectedSize)}
                      keyboardType="decimal-pad"
                      placeholder="2.03"
                      placeholderTextColor="rgba(255,255,255,0.4)"
                      style={[
                        styles.input,
                        calibrateMode === 'ai' && activeCandidate && lockDetectedSize
                          ? { opacity: 0.72 }
                          : undefined,
                      ]}
                    />
                    {calibrateMode === 'ai' && activeCandidate ? (
                      <Pressable
                        onPress={() => {
                          triggerSelectionHaptic();
                          const next = !lockDetectedSize;
                          setLockDetectedSize(next);
                          if (next) {
                            setLengthInput(String(activeCandidate.suggested_length_m ?? 2.03));
                          }
                        }}
                        className="mt-2 flex-row items-center gap-2"
                      >
                        <View
                          className="h-4 w-4 items-center justify-center rounded border"
                          style={{
                            borderColor: lockDetectedSize ? '#38BDF8' : 'rgba(255,255,255,0.4)',
                            backgroundColor: lockDetectedSize ? '#38BDF8' : 'transparent',
                          }}
                        >
                          {lockDetectedSize ? <IconCheck size={10} color="#0F172A" /> : null}
                        </View>
                        <AppText className="text-[11px] text-white">
                          Use detected size (uncheck to edit)
                        </AppText>
                      </Pressable>
                    ) : null}
                  </View>

                  {detectWarnings.length > 0 && !error ? (
                    <AppText className="text-[10.5px] leading-4" style={{ color: '#FDE68A' }}>
                      {detectWarnings[0]}
                    </AppText>
                  ) : null}

                  {generated?.measurements?.length ? (
                    <View className="gap-1.5 rounded-xl p-2.5" style={{ backgroundColor: 'rgba(255,255,255,0.06)' }}>
                      <AppText variant="body-semibold" className="text-[11px] text-white">
                        Wall Measurements
                      </AppText>
                      {generated.measurements.map((m, idx) => {
                        const used = m.orientation === 'facing' || m.perspective_corrected;
                        return (
                          <View key={`m-${idx}`} className="flex-row items-center justify-between gap-2">
                            <AppText className="flex-1 text-[10.5px] capitalize" style={{ color: 'rgba(255,255,255,0.78)' }}>
                              {m.label} ({wallShortLabel(m.corner)})
                              {!used ? (m.clipped?.length ? ' · Cut off' : ' · Oblique') : ''}
                            </AppText>
                            <AppText
                              variant="body-semibold"
                              className="text-[10.5px]"
                              style={{
                                color: used ? '#FFFFFF' : 'rgba(255,255,255,0.42)',
                                textDecorationLine: used ? 'none' : 'line-through',
                              }}
                            >
                              {m.metres} m
                            </AppText>
                          </View>
                        );
                      })}
                    </View>
                  ) : null}

                  {error ? (
                    <View className="flex-row items-start gap-1.5 rounded-lg p-2" style={{ backgroundColor: 'rgba(220,38,38,0.25)' }}>
                      <IconAlertCircle size={13} color="#FCA5A5" />
                      <AppText className="flex-1 text-[10.5px] leading-4" style={{ color: '#FECACA' }}>
                        {error}
                      </AppText>
                    </View>
                  ) : null}

                  {candidates.length === 0 && !detecting ? (
                    <Pressable
                      onPress={runEstimate}
                      disabled={estimating}
                      className="items-center rounded-xl py-2"
                      style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}
                    >
                      <AppText variant="body-semibold" className="text-[11.5px] text-white">
                        {estimating ? 'Estimating…' : 'Try AI Scale Estimate'}
                      </AppText>
                    </Pressable>
                  ) : null}

                  <Pressable
                    onPress={handleConfirmAndGenerate}
                    disabled={generating || detecting || estimating}
                    className="h-11 flex-row items-center justify-center gap-2 rounded-xl bg-white"
                    style={{ opacity: generating || detecting || estimating ? 0.55 : 1 }}
                  >
                    {generating ? (
                      <>
                        <ActivityIndicator size="small" color={palette.blue} />
                        <AppText variant="body-semibold" className="text-[12.5px]" style={{ color: palette.blue }}>
                          Generating plan…
                        </AppText>
                      </>
                    ) : (
                      <>
                        <IconSpark size={14} color={palette.blue} />
                        <AppText variant="body-semibold" className="text-[12.5px]" style={{ color: palette.blue }}>
                          Confirm Scale →
                        </AppText>
                      </>
                    )}
                  </Pressable>
                </ScrollView>
              </View>
            </View>
          ) : mode === 'photos' && step === 'walls' ? (
            /* Step 3: Editable 4-corner wall trace review */
            <View className={isLandscape ? 'flex-1 flex-row' : 'flex-1'}>
              <View className="flex-1 bg-black/70 p-2.5">
                <View className="mb-1.5 flex-row items-center justify-between gap-1.5">
                  <View className="flex-row gap-1">
                    {CAPTURE_WALLS.map((tab) => {
                      const active = wallEditCorner === tab.key;
                      const pts = wallDrafts[tab.key]?.length || 0;
                      const ready = pts >= 4;
                      return (
                        <Pressable
                          key={tab.key}
                          onPress={() => {
                            triggerSelectionHaptic();
                            setWallEditCorner(tab.key);
                          }}
                          className="rounded-full px-2.5 py-1"
                          style={{
                            backgroundColor: active
                              ? '#FFFFFF'
                              : ready
                                ? 'rgba(34,197,94,0.22)'
                                : 'rgba(255,255,255,0.1)',
                          }}
                        >
                          <AppText
                            variant="body-semibold"
                            className="text-[10.5px]"
                            style={{ color: active ? palette.blue : '#FFFFFF' }}
                          >
                            {ready ? '✓ ' : ''}
                            {tab.shortLabel}
                          </AppText>
                        </Pressable>
                      );
                    })}
                  </View>

                  <View className="flex-row gap-1.5">
                    {aiWallDrafts[wallEditCorner] ? (
                      <Pressable
                        onPress={() => {
                          triggerSelectionHaptic();
                          setWallDrafts((prev) => ({
                            ...prev,
                            [wallEditCorner]: aiWallDrafts[wallEditCorner],
                          }));
                        }}
                        className="rounded-full px-2.5 py-1"
                        style={{ backgroundColor: 'rgba(56,189,248,0.2)' }}
                      >
                        <AppText className="text-[10px] text-white">Reset AI</AppText>
                      </Pressable>
                    ) : null}
                    {currentWallPointsNorm.length > 0 ? (
                      <Pressable
                        onPress={() =>
                          setWallDrafts((prev) => ({ ...prev, [wallEditCorner]: [] }))
                        }
                        className="rounded-full px-2.5 py-1"
                        style={{ backgroundColor: 'rgba(255,255,255,0.12)' }}
                      >
                        <AppText className="text-[10px] text-white">Clear</AppText>
                      </Pressable>
                    ) : null}
                  </View>
                </View>

                <View
                  onStartShouldSetResponder={() => true}
                  onResponderGrant={handleWallDraftResponderGrant}
                  onResponderMove={handleWallDraftResponderMove}
                  onResponderRelease={() => setDragWallIdx(null)}
                  onLayout={(e) => {
                    const { width: w, height: h } = e.nativeEvent.layout;
                    setWallStageBox({ w, h });
                  }}
                  className="flex-1 overflow-hidden rounded-xl bg-black"
                >
                  {imageSourceForCorner(wallEditCorner) ? (
                    <Image
                      source={imageSourceForCorner(wallEditCorner)!}
                      style={StyleSheet.absoluteFill}
                      resizeMode="contain"
                    />
                  ) : null}

                  {wallEditRect.w > 0 && wallEditRect.h > 0 ? (
                    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
                      {currentWallPointsNorm.length >= 2 ? (
                        <Polygon
                          points={currentWallPointsNorm
                            .map(
                              (pt) =>
                                `${wallEditRect.x + pt.x * wallEditRect.w},${
                                  wallEditRect.y + pt.y * wallEditRect.h
                                }`
                            )
                            .join(' ')}
                          fill={
                            currentWallPointsNorm.length === 4
                              ? 'rgba(74,222,128,0.22)'
                              : 'rgba(245,158,11,0.2)'
                          }
                          stroke={currentWallPointsNorm.length === 4 ? '#4ADE80' : '#F59E0B'}
                          strokeWidth={2.5}
                        />
                      ) : null}
                      {currentWallPointsNorm.map((pt, idx) => (
                        <Circle
                          key={`wep-${idx}`}
                          cx={wallEditRect.x + pt.x * wallEditRect.w}
                          cy={wallEditRect.y + pt.y * wallEditRect.h}
                          r={8}
                          fill={currentWallPointsNorm.length === 4 ? '#4ADE80' : '#F59E0B'}
                          stroke="#FFFFFF"
                          strokeWidth={2.5}
                        />
                      ))}
                    </Svg>
                  ) : null}

                  {detectingWalls || generating ? (
                    <View style={styles.overlaySpinner}>
                      <ActivityIndicator size="large" color="#FFFFFF" />
                      <AppText variant="body-semibold" className="mt-2.5 text-center text-[12px] text-white">
                        {progress?.message ||
                          (detectingWalls ? 'Detecting wall outlines…' : 'Measuring venue…')}
                      </AppText>
                      {progress?.percent ? (
                        <AppText className="mt-1 text-[11px]" style={{ color: '#93C5FD' }}>
                          {progress.percent}%
                        </AppText>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              </View>

              <View
                style={isLandscape ? { width: 270 } : undefined}
                className="justify-between border-l border-white/10 p-3"
              >
                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  <View className="rounded-xl p-2.5" style={{ backgroundColor: 'rgba(255,255,255,0.07)' }}>
                    <AppText variant="body-semibold" className="text-[12px] text-white">
                      Adjust Wall Outlines
                    </AppText>
                    <AppText className="mt-0.5 text-[10.5px] leading-4" style={{ color: 'rgba(255,255,255,0.72)' }}>
                      Drag any corner handle if Gemini’s outline is off, then confirm to measure with OpenCV.
                    </AppText>
                  </View>

                  <View className="gap-1.5">
                    {CAPTURE_WALLS.map((w) => {
                      const pts = wallDrafts[w.key]?.length || 0;
                      const ready = pts >= 4;
                      return (
                        <Pressable
                          key={`chk-${w.key}`}
                          onPress={() => setWallEditCorner(w.key)}
                          className="flex-row items-center justify-between rounded-lg px-2.5 py-1.5"
                          style={{
                            backgroundColor:
                              wallEditCorner === w.key
                                ? 'rgba(56,189,248,0.2)'
                                : 'rgba(255,255,255,0.05)',
                          }}
                        >
                          <AppText className="text-[11px] text-white">{w.label}</AppText>
                          <AppText
                            variant="body-semibold"
                            className="text-[10.5px]"
                            style={{ color: ready ? '#4ADE80' : '#FDE68A' }}
                          >
                            {ready ? '✓ 4 corners' : `${pts}/4`}
                          </AppText>
                        </Pressable>
                      );
                    })}
                  </View>

                  {error ? (
                    <View className="flex-row items-start gap-1.5 rounded-lg p-2" style={{ backgroundColor: 'rgba(220,38,38,0.25)' }}>
                      <IconAlertCircle size={13} color="#FCA5A5" />
                      <AppText className="flex-1 text-[10.5px] leading-4" style={{ color: '#FECACA' }}>
                        {error}
                      </AppText>
                    </View>
                  ) : null}
                </ScrollView>

                <View className="mt-2 gap-1.5">
                  <Pressable
                    onPress={handleConfirmWallsAndMeasure}
                    disabled={!allWallDraftsReady || generating || detectingWalls}
                    className="h-11 flex-row items-center justify-center gap-2 rounded-xl bg-white"
                    style={{ opacity: !allWallDraftsReady || generating || detectingWalls ? 0.5 : 1 }}
                  >
                    <IconSpark size={14} color={palette.blue} />
                    <AppText variant="body-semibold" className="text-[12px]" style={{ color: palette.blue }}>
                      {generating ? 'Measuring…' : 'Confirm & Measure'}
                    </AppText>
                  </Pressable>
                  <Pressable
                    onPress={() => setStep('calibrate')}
                    disabled={generating || detectingWalls}
                    className="h-9 items-center justify-center rounded-xl"
                    style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}
                  >
                    <AppText variant="body-semibold" className="text-[11px] text-white">
                      ← Adjust Scale
                    </AppText>
                  </Pressable>
                </View>
              </View>
            </View>
          ) : step === 'recover' ? (
            /* Step 1.5: Structured 422 Recovery (wall overlays, manual 4-corner trace, missing dimensions, retake) */
            <View className={isLandscape ? 'flex-1 flex-row' : 'flex-1'}>
              <View className="flex-1 bg-black/70 p-2.5">
                <View className="mb-1.5 flex-row items-center justify-between gap-1.5">
                  <View className="flex-row gap-1">
                    {CAPTURE_WALLS.map((tab) => {
                      const active = recoverCorner === tab.key;
                      const isTraced = Boolean(session?.traced_walls?.[tab.key]);
                      const needsAttention =
                        genError?.traceRequired.includes(tab.key) || genError?.unusable.includes(tab.key);
                      return (
                        <Pressable
                          key={tab.key}
                          onPress={() => {
                            triggerSelectionHaptic();
                            setRecoverCorner(tab.key);
                            setWallPoints([]);
                            setWallRefPoints([]);
                            setPlacingWallRef(false);
                          }}
                          className="rounded-full px-2.5 py-1"
                          style={{
                            backgroundColor: active
                              ? '#FFFFFF'
                              : isTraced
                                ? 'rgba(34,197,94,0.22)'
                                : needsAttention
                                  ? 'rgba(245,158,11,0.24)'
                                  : 'rgba(255,255,255,0.1)',
                          }}
                        >
                          <AppText
                            variant="body-semibold"
                            className="text-[10.5px]"
                            style={{ color: active ? palette.blue : '#FFFFFF' }}
                          >
                            {isTraced ? '✓ ' : ''}
                            {tab.shortLabel}
                          </AppText>
                        </Pressable>
                      );
                    })}
                  </View>

                  <Pressable
                    onPress={() => {
                      triggerSelectionHaptic();
                      setTracingMode((v) => !v);
                      setPlacingWallRef(false);
                    }}
                    className="rounded-full px-2.5 py-1"
                    style={{ backgroundColor: tracingMode ? '#38BDF8' : 'rgba(255,255,255,0.14)' }}
                  >
                    <AppText
                      variant="body-semibold"
                      className="text-[10.5px]"
                      style={{ color: tracingMode ? '#0F172A' : '#FFFFFF' }}
                    >
                      {tracingMode ? 'Tracing Wall' : 'Trace Wall'}
                    </AppText>
                  </Pressable>
                </View>

                <Pressable
                  onPress={handleRecoverPhotoTap}
                  onLayout={(e) => {
                    const { width: w, height: h } = e.nativeEvent.layout;
                    setRecoverStageBox({ w, h });
                  }}
                  className="flex-1 overflow-hidden rounded-xl bg-black"
                >
                  {imageSourceForCorner(recoverCorner) ? (
                    <Image
                      source={imageSourceForCorner(recoverCorner)!}
                      style={StyleSheet.absoluteFill}
                      resizeMode="contain"
                    />
                  ) : null}

                  {recoverRenderedRect.w > 0 && recoverRenderedRect.h > 0 ? (
                    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
                      {!tracingMode &&
                        (genError?.wallOverlays?.[recoverCorner] || []).map((ov, idx) => {
                          const color = ov.position === 'center' ? '#38A5FF' : '#41E391';
                          return (
                            <Polygon
                              key={`ov-${idx}`}
                              points={ov.points
                                .map(
                                  ([px, py]) =>
                                    `${recoverRenderedRect.x + px * recoverRenderedRect.w},${
                                      recoverRenderedRect.y + py * recoverRenderedRect.h
                                    }`
                                )
                                .join(' ')}
                              fill={ov.position === 'center' ? 'rgba(56,165,255,0.24)' : 'rgba(65,227,145,0.22)'}
                              stroke={color}
                              strokeWidth={2}
                              strokeDasharray={ov.source === 'planner' ? '6,4' : undefined}
                            />
                          );
                        })}

                      {tracingMode &&
                        (() => {
                          const savedPts = (session?.traced_walls?.[recoverCorner]?.polygon || []).map(
                            ([y, x]) => ({ x: x / 1000, y: y / 1000 })
                          );
                          const activePts = wallPoints.length > 0 ? wallPoints : savedPts;
                          return (
                            <>
                              {activePts.length >= 2 ? (
                                <Polygon
                                  points={activePts
                                    .map(
                                      (pt) =>
                                        `${recoverRenderedRect.x + pt.x * recoverRenderedRect.w},${
                                          recoverRenderedRect.y + pt.y * recoverRenderedRect.h
                                        }`
                                    )
                                    .join(' ')}
                                  fill="rgba(245,158,11,0.2)"
                                  stroke="#F59E0B"
                                  strokeWidth={2.5}
                                />
                              ) : null}
                              {activePts.map((pt, idx) => (
                                <Circle
                                  key={`wp-${idx}`}
                                  cx={recoverRenderedRect.x + pt.x * recoverRenderedRect.w}
                                  cy={recoverRenderedRect.y + pt.y * recoverRenderedRect.h}
                                  r={6}
                                  fill="#F59E0B"
                                  stroke="#FFFFFF"
                                  strokeWidth={2}
                                />
                              ))}
                              {wallRefPoints.length === 2 ? (
                                <Line
                                  x1={recoverRenderedRect.x + wallRefPoints[0].x * recoverRenderedRect.w}
                                  y1={recoverRenderedRect.y + wallRefPoints[0].y * recoverRenderedRect.h}
                                  x2={recoverRenderedRect.x + wallRefPoints[1].x * recoverRenderedRect.w}
                                  y2={recoverRenderedRect.y + wallRefPoints[1].y * recoverRenderedRect.h}
                                  stroke="#38BDF8"
                                  strokeWidth={3}
                                />
                              ) : null}
                              {wallRefPoints.map((pt, idx) => (
                                <Circle
                                  key={`wr-${idx}`}
                                  cx={recoverRenderedRect.x + pt.x * recoverRenderedRect.w}
                                  cy={recoverRenderedRect.y + pt.y * recoverRenderedRect.h}
                                  r={6}
                                  fill="#38BDF8"
                                  stroke="#FFFFFF"
                                  strokeWidth={2}
                                />
                              ))}
                            </>
                          );
                        })()}
                    </Svg>
                  ) : null}

                  {generating ? (
                    <View style={styles.overlaySpinner}>
                      <ActivityIndicator size="large" color="#FFFFFF" />
                      <AppText variant="body-semibold" className="mt-2.5 text-center text-[12px] text-white">
                        {progress?.message || 'Re-measuring room…'}
                      </AppText>
                      {progress?.percent ? (
                        <AppText className="mt-1 text-[11px]" style={{ color: '#93C5FD' }}>
                          {progress.percent}%
                        </AppText>
                      ) : null}
                    </View>
                  ) : null}
                </Pressable>
              </View>

              <View
                style={isLandscape ? { width: 270 } : undefined}
                className="justify-between border-l border-white/10 p-3"
              >
                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  <View className="rounded-xl p-2.5" style={{ backgroundColor: 'rgba(245,158,11,0.16)' }}>
                    <AppText variant="body-semibold" className="text-[12px] text-white">
                      {genError?.missingDimensions.length
                        ? `Need room ${genError.missingDimensions.join(' & ')}`
                        : 'Check your wall photos'}
                    </AppText>
                    <AppText className="mt-0.5 text-[10.5px] leading-4" style={{ color: '#FEF3C7' }}>
                      {genError?.missingDimensions.length
                        ? genError.lowerBoundsByDim[genError.missingDimensions[0]]
                          ? `Wall photos clipped at edges — saw at least ${genError.lowerBoundsByDim[genError.missingDimensions[0]]} m.`
                          : `Enter the missing ${genError.missingDimensions.join(' and ')} or retake those walls.`
                        : error || genError?.message}
                    </AppText>
                  </View>

                  {genError?.missingDimensions.length ? (
                    <View className="gap-2 rounded-xl p-2.5" style={{ backgroundColor: 'rgba(255,255,255,0.09)' }}>
                      <AppText variant="body-semibold" className="text-[11.5px] text-white">
                        Enter missing dimension(s)
                      </AppText>
                      {genError.missingDimensions.map((dim) => {
                        const bound = genError.lowerBoundsByDim[dim];
                        return (
                          <View key={dim}>
                            <View className="mb-1 flex-row items-center justify-between gap-2">
                              <AppText className="text-[10.5px] capitalize" style={{ color: 'rgba(255,255,255,0.78)' }}>
                                Room {dim} (m)
                              </AppText>
                              {bound ? (
                                <Pressable
                                  onPress={() => {
                                    triggerSelectionHaptic();
                                    setManualDimsInput((prev) => ({ ...prev, [dim]: String(bound) }));
                                  }}
                                  className="rounded-full px-2 py-0.5"
                                  style={{ backgroundColor: 'rgba(56,189,248,0.22)' }}
                                >
                                  <AppText variant="body-semibold" className="text-[10px]" style={{ color: '#93C5FD' }}>
                                    Use ~{bound} m
                                  </AppText>
                                </Pressable>
                              ) : null}
                            </View>
                            <TextInput
                              value={manualDimsInput[dim] ?? ''}
                              onChangeText={(txt) => setManualDimsInput((prev) => ({ ...prev, [dim]: txt }))}
                              keyboardType="decimal-pad"
                              placeholder={bound ? `At least ${bound}` : 'e.g. 12.5'}
                              placeholderTextColor="rgba(255,255,255,0.4)"
                              style={[styles.input, { height: 36, fontSize: 12.5 }]}
                            />
                          </View>
                        );
                      })}
                      <Pressable
                        onPress={handleSubmitMissingDimensions}
                        disabled={generating}
                        className="items-center rounded-lg bg-white py-2"
                      >
                        <AppText variant="body-semibold" className="text-[11.5px]" style={{ color: palette.blue }}>
                          Review Floor Plan
                        </AppText>
                      </Pressable>
                    </View>
                  ) : null}

                  {tracingMode ? (
                    <View className="gap-2 rounded-xl p-2.5" style={{ backgroundColor: 'rgba(255,255,255,0.07)' }}>
                      <AppText variant="body-semibold" className="text-[11.5px] text-white">
                        {placingWallRef
                          ? `Tap 2 ends of known ${wallRefAxis} on ${wallShortLabel(recoverCorner)}`
                          : `Tap 4 corners of ${wallShortLabel(recoverCorner)} wall clockwise (${wallPoints.length}/4)`}
                      </AppText>

                      <Pressable
                        onPress={() => {
                          setFullWallChecked((v) => !v);
                          setPlacingWallRef(false);
                        }}
                        className="flex-row items-center gap-2"
                      >
                        <View
                          className="h-4 w-4 items-center justify-center rounded border"
                          style={{
                            borderColor: fullWallChecked ? '#38BDF8' : 'rgba(255,255,255,0.4)',
                            backgroundColor: fullWallChecked ? '#38BDF8' : 'transparent',
                          }}
                        >
                          {fullWallChecked ? <IconCheck size={10} color="#0F172A" /> : null}
                        </View>
                        <AppText className="flex-1 text-[10.5px] text-white">
                          Both wall ends visible
                        </AppText>
                      </Pressable>

                      {fullWallChecked ? (
                        <View className="gap-1.5">
                          <View className="flex-row gap-1.5">
                            {(['width', 'height'] as const).map((ax) => (
                              <Pressable
                                key={ax}
                                onPress={() => setWallRefAxis(ax)}
                                className="flex-1 items-center rounded-md py-1"
                                style={{
                                  backgroundColor: wallRefAxis === ax ? '#FFFFFF' : 'rgba(255,255,255,0.1)',
                                }}
                              >
                                <AppText
                                  variant="body-semibold"
                                  className="text-[10px] capitalize"
                                  style={{ color: wallRefAxis === ax ? palette.blue : '#FFFFFF' }}
                                >
                                  {ax}
                                </AppText>
                              </Pressable>
                            ))}
                          </View>
                          <View className="flex-row items-center gap-1.5">
                            <TextInput
                              value={wallRefLength}
                              onChangeText={setWallRefLength}
                              keyboardType="decimal-pad"
                              placeholder="Ref (m)"
                              placeholderTextColor="rgba(255,255,255,0.4)"
                              style={[styles.input, { flex: 1, height: 34, fontSize: 12 }]}
                            />
                            <Pressable
                              onPress={() => setPlacingWallRef((v) => !v)}
                              className="rounded-lg px-2.5 py-2"
                              style={{ backgroundColor: placingWallRef ? '#38BDF8' : 'rgba(255,255,255,0.14)' }}
                            >
                              <AppText
                                variant="body-semibold"
                                className="text-[10px]"
                                style={{ color: placingWallRef ? '#0F172A' : '#FFFFFF' }}
                              >
                                {placingWallRef ? `Points (${wallRefPoints.length}/2)` : 'Tap Ref'}
                              </AppText>
                            </Pressable>
                          </View>
                        </View>
                      ) : null}

                      <View className="flex-row gap-1.5">
                        <Pressable
                          onPress={() => handleSaveWallTrace(true)}
                          disabled={savingTrace}
                          className="flex-1 items-center rounded-lg bg-white py-2"
                        >
                          <AppText variant="body-semibold" className="text-[11px]" style={{ color: palette.blue }}>
                            {savingTrace ? 'Saving…' : 'Save & Next'}
                          </AppText>
                        </Pressable>
                        {wallPoints.length > 0 ? (
                          <Pressable
                            onPress={() => {
                              setWallPoints([]);
                              setWallRefPoints([]);
                            }}
                            className="items-center rounded-lg px-2.5 py-2"
                            style={{ backgroundColor: 'rgba(255,255,255,0.12)' }}
                          >
                            <AppText className="text-[10.5px] text-white">Reset</AppText>
                          </Pressable>
                        ) : session?.traced_walls?.[recoverCorner] ? (
                          <Pressable
                            onPress={handleClearWallTrace}
                            className="items-center rounded-lg px-2.5 py-2"
                            style={{ backgroundColor: 'rgba(220,38,38,0.28)' }}
                          >
                            <AppText className="text-[10.5px] text-white">Clear</AppText>
                          </Pressable>
                        ) : null}
                      </View>
                    </View>
                  ) : null}
                </ScrollView>

                <View className="mt-2 gap-1.5">
                  <Pressable
                    onPress={() => handleRegenerate()}
                    disabled={generating}
                    className="h-10 flex-row items-center justify-center gap-1.5 rounded-xl bg-white"
                  >
                    <IconRefresh size={13} color={palette.blue} />
                    <AppText variant="body-semibold" className="text-[12px]" style={{ color: palette.blue }}>
                      {generating ? 'Measuring…' : 'Measure Again'}
                    </AppText>
                  </Pressable>
                  <View className="flex-row gap-1.5">
                    {onRetakeWall ? (
                      <Pressable
                        onPress={() => onRetakeWall(recoverCorner)}
                        className="h-9 flex-1 items-center justify-center rounded-xl"
                        style={{ backgroundColor: 'rgba(255,255,255,0.12)' }}
                      >
                        <AppText variant="body-semibold" className="text-[11px] text-white">
                          Retake {wallShortLabel(recoverCorner)}
                        </AppText>
                      </Pressable>
                    ) : null}
                    <Pressable
                      onPress={() => setStep('calibrate')}
                      className="h-9 flex-1 items-center justify-center rounded-xl"
                      style={{ backgroundColor: 'rgba(255,255,255,0.12)' }}
                    >
                      <AppText variant="body-semibold" className="text-[11px] text-white">
                        Adjust Scale
                      </AppText>
                    </Pressable>
                  </View>
                </View>
              </View>
            </View>
          ) : (
            /* Step 2 (or Blueprint mode): Preview & Apply */
            <View className={isLandscape ? 'flex-1 flex-row' : 'flex-1'}>
              {/* Left: 2D SVG Floor Plan Preview or Wall Detections */}
              <View className="flex-1 bg-black/50 p-3">
                {mode === 'photos' && session?.diagnostics?.wall_overlays ? (
                  <View className="mb-2 flex-row items-center justify-between gap-2">
                    <View className="flex-row rounded-lg p-0.5" style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}>
                      {(
                        [
                          { id: 'plan' as const, label: 'Floor Plan' },
                          { id: 'overlays' as const, label: 'Wall Outlines' },
                        ] as const
                      ).map((tab) => (
                        <Pressable
                          key={tab.id}
                          onPress={() => setPreviewTab(tab.id)}
                          className="rounded-md px-2.5 py-1"
                          style={{ backgroundColor: previewTab === tab.id ? '#FFFFFF' : 'transparent' }}
                        >
                          <AppText
                            variant="body-semibold"
                            className="text-[10.5px]"
                            style={{ color: previewTab === tab.id ? palette.blue : '#FFFFFF' }}
                          >
                            {tab.label}
                          </AppText>
                        </Pressable>
                      ))}
                    </View>
                    {previewTab === 'overlays' ? (
                      <View className="flex-row gap-1">
                        {CAPTURE_WALLS.map((tab) => (
                          <Pressable
                            key={tab.key}
                            onPress={() => setPreviewOverlayCorner(tab.key)}
                            className="rounded-full px-2 py-0.5"
                            style={{
                              backgroundColor:
                                previewOverlayCorner === tab.key ? '#FFFFFF' : 'rgba(255,255,255,0.12)',
                            }}
                          >
                            <AppText
                              variant="body-semibold"
                              className="text-[10px]"
                              style={{ color: previewOverlayCorner === tab.key ? palette.blue : '#FFFFFF' }}
                            >
                              {tab.shortLabel}
                            </AppText>
                          </Pressable>
                        ))}
                      </View>
                    ) : null}
                  </View>
                ) : null}

                {previewTab === 'overlays' && mode === 'photos' && session?.diagnostics?.wall_overlays ? (
                  <View
                    onLayout={(e) => {
                      const { width: w, height: h } = e.nativeEvent.layout;
                      setPreviewStageBox({ w, h });
                    }}
                    className="flex-1 overflow-hidden rounded-xl bg-black"
                  >
                    {imageSourceForCorner(previewOverlayCorner) ? (
                      <Image
                        source={imageSourceForCorner(previewOverlayCorner)!}
                        style={StyleSheet.absoluteFill}
                        resizeMode="contain"
                      />
                    ) : null}
                    {previewOverlayRect.w > 0 && previewOverlayRect.h > 0 ? (
                      <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
                        {(session.diagnostics.wall_overlays[previewOverlayCorner] || []).map((ov, idx) => {
                          const color = ov.position === 'center' ? '#38A5FF' : '#41E391';
                          return (
                            <Polygon
                              key={`pov-${idx}`}
                              points={ov.points
                                .map(
                                  ([px, py]) =>
                                    `${previewOverlayRect.x + px * previewOverlayRect.w},${
                                      previewOverlayRect.y + py * previewOverlayRect.h
                                    }`
                                )
                                .join(' ')}
                              fill={ov.position === 'center' ? 'rgba(56,165,255,0.24)' : 'rgba(65,227,145,0.22)'}
                              stroke={color}
                              strokeWidth={2}
                              strokeDasharray={ov.source === 'planner' ? '6,4' : undefined}
                            />
                          );
                        })}
                      </Svg>
                    ) : null}
                  </View>
                ) : (
                  <View className="flex-1 items-center justify-center p-1">
                    {previewW > 0 && previewH > 0 ? (
                  <Svg width="100%" height="100%" viewBox="0 0 320 220">
                    {(() => {
                      const pad = 34;
                      const maxW = 320 - pad * 2;
                      const maxH = 220 - pad * 2;
                      const scale = Math.min(maxW / previewW, maxH / previewH);
                      const rw = previewW * scale;
                      const rh = previewH * scale;
                      const rx = (320 - rw) / 2;
                      const ry = (220 - rh) / 2;
                      return (
                        <>
                          <Rect
                            x={rx}
                            y={ry}
                            width={rw}
                            height={rh}
                            fill="rgba(56,189,248,0.12)"
                            stroke="#38BDF8"
                            strokeWidth={2.5}
                            rx={3}
                          />
                          {(generated?.doors || []).map((door, idx) => {
                            if (door.position == null || door.width == null || !door.wall) return null;
                            const horizontal = door.wall === 'top' || door.wall === 'bottom';
                            const doorScale = horizontal ? rw / previewW : rh / previewH;
                            const offset = door.position * doorScale;
                            const half = (door.width * doorScale) / 2;
                            const cx = horizontal ? rx + offset : door.wall === 'left' ? rx : rx + rw;
                            const cy = horizontal ? (door.wall === 'top' ? ry : ry + rh) : ry + offset;
                            const dx = horizontal ? half : 0;
                            const dy = horizontal ? 0 : half;
                            return (
                              <Line
                                key={door.id || `door-${idx}`}
                                x1={cx - dx}
                                y1={cy - dy}
                                x2={cx + dx}
                                y2={cy + dy}
                                stroke="#F59E0B"
                                strokeWidth={4.5}
                                strokeLinecap="round"
                              />
                            );
                          })}
                          <SvgText
                            x={rx + rw / 2}
                            y={ry - 10}
                            fill="#E2E8F0"
                            fontSize={12}
                            fontWeight="600"
                            textAnchor="middle"
                          >
                            {previewW.toFixed(2)} m
                          </SvgText>
                          <SvgText
                            x={rx + rw + 10}
                            y={ry + rh / 2 + 4}
                            fill="#E2E8F0"
                            fontSize={12}
                            fontWeight="600"
                            textAnchor="start"
                          >
                            {previewH.toFixed(2)} m
                          </SvgText>
                          <SvgText
                            x={rx + rw / 2}
                            y={ry + rh / 2 + 4}
                            fill="#93C5FD"
                            fontSize={13}
                            fontWeight="700"
                            textAnchor="middle"
                          >
                            {previewArea} m²
                          </SvgText>
                        </>
                      );
                    })()}
                  </Svg>
                ) : (
                  <View className="items-center">
                    <IconCheck size={34} color="#4ADE80" />
                    <AppText variant="body-semibold" className="mt-2 text-[14px] text-white">
                      {mode === 'blueprint' ? 'Blueprint geometry traced' : 'Floor plan ready'}
                    </AppText>
                  </View>
                )}
                  </View>
                )}
              </View>

              {/* Right: Summary & Apply Actions */}
              <View
                style={isLandscape ? { width: 270 } : undefined}
                className="justify-between border-l border-white/10 p-4"
              >
                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                  <View className="rounded-xl p-3" style={{ backgroundColor: 'rgba(255,255,255,0.07)' }}>
                    <AppText className="text-[11px]" style={{ color: 'rgba(255,255,255,0.62)' }}>
                      Derived Venue Dimensions
                    </AppText>
                    <AppText variant="display-semibold" className="mt-1 text-[17px] text-white">
                      {previewW > 0 && previewH > 0
                        ? `${previewW.toFixed(2)} m × ${previewH.toFixed(2)} m`
                        : 'Traced Geometry'}
                    </AppText>
                    <AppText className="mt-0.5 text-[11.5px]" style={{ color: 'rgba(255,255,255,0.72)' }}>
                      {previewArea ? `${previewArea} m²` : ''}
                      {generated?.confidence ? ` · ${generated.confidence} confidence` : ''}
                      {generated?.doors?.length ? ` · ${generated.doors.length} door(s)` : ''}
                    </AppText>
                  </View>

                  {generated?.warnings?.length ? (
                    <View className="gap-1.5 rounded-xl p-2.5" style={{ backgroundColor: 'rgba(217,119,6,0.2)' }}>
                      {generated.warnings.map((w, idx) => (
                        <View key={`warn-${idx}`} className="flex-row items-start gap-1.5">
                          <IconWarning size={13} color="#FDE68A" />
                          <AppText className="flex-1 text-[11px] leading-4" style={{ color: '#FEF3C7' }}>
                            {w}
                          </AppText>
                        </View>
                      ))}
                    </View>
                  ) : null}

                  {generated?.door_review_walls?.length ? (
                    <View className="flex-row items-start gap-1.5 rounded-xl p-2.5" style={{ backgroundColor: 'rgba(56,189,248,0.16)' }}>
                      <IconAlertCircle size={13} color="#93C5FD" />
                      <AppText className="flex-1 text-[11px] leading-4" style={{ color: '#E0F2FE' }}>
                        Check door positions on {generated.door_review_walls.join(', ')} wall(s) in the floor plan editor.
                      </AppText>
                    </View>
                  ) : null}

                  {generated?.measurements?.length ? (
                    <View className="gap-1.5 rounded-xl p-2.5" style={{ backgroundColor: 'rgba(255,255,255,0.06)' }}>
                      <AppText variant="body-semibold" className="text-[11px] text-white">
                        Wall Measurements
                      </AppText>
                      {generated.measurements.map((m, idx) => {
                        const used = m.orientation === 'facing' || m.perspective_corrected;
                        return (
                          <View key={`m-${idx}`} className="flex-row items-center justify-between gap-2">
                            <AppText className="flex-1 text-[10.5px] capitalize" style={{ color: 'rgba(255,255,255,0.78)' }}>
                              {m.label} ({wallShortLabel(m.corner)})
                              {!used ? (m.clipped?.length ? ' · Cut off' : ' · Oblique') : ''}
                            </AppText>
                            <AppText
                              variant="body-semibold"
                              className="text-[10.5px]"
                              style={{
                                color: used ? '#FFFFFF' : 'rgba(255,255,255,0.42)',
                                textDecorationLine: used ? 'none' : 'line-through',
                              }}
                            >
                              {m.metres} m
                            </AppText>
                          </View>
                        );
                      })}
                    </View>
                  ) : null}

                  {error ? (
                    <View className="flex-row items-start gap-1.5 rounded-xl p-2.5" style={{ backgroundColor: 'rgba(220,38,38,0.25)' }}>
                      <IconAlertCircle size={13} color="#FCA5A5" />
                      <AppText className="flex-1 text-[11px] leading-4" style={{ color: '#FECACA' }}>
                        {error}
                      </AppText>
                    </View>
                  ) : null}
                </ScrollView>

                <View className="mt-3 gap-2">
                  <Pressable
                    onPress={handleApply}
                    disabled={applying || generating}
                    className="h-11 flex-row items-center justify-center gap-2 rounded-xl bg-white"
                    style={{ opacity: applying || generating ? 0.55 : 1 }}
                  >
                    {applying ? (
                      <ActivityIndicator size="small" color={palette.blue} />
                    ) : (
                      <IconCheck size={15} color={palette.blue} />
                    )}
                    <AppText variant="body-semibold" className="text-[13px]" style={{ color: palette.blue }}>
                      {applying ? 'Applying…' : 'Apply & Open Floor Plan'}
                    </AppText>
                  </Pressable>

                  {mode === 'photos' ? (
                    <View className="flex-row gap-2">
                      <Pressable
                        onPress={() => {
                          setError('');
                          setStep('walls');
                        }}
                        disabled={generating || applying}
                        className="h-10 flex-1 items-center justify-center rounded-xl"
                        style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}
                      >
                        <AppText variant="body-semibold" className="text-[11.5px] text-white">
                          Adjust Walls
                        </AppText>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          setError('');
                          setStep('calibrate');
                        }}
                        disabled={generating || applying}
                        className="h-10 flex-1 items-center justify-center rounded-xl"
                        style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}
                      >
                        <AppText variant="body-semibold" className="text-[11.5px] text-white">
                          Adjust Scale
                        </AppText>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              </View>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 18, 0.88)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    backgroundColor: '#0F172A',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    overflow: 'hidden',
  },
  overlaySpinner: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(6, 10, 22, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    backgroundColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 12,
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
});
