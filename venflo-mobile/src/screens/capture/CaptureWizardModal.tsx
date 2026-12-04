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
import type {
  CaptureCalibrationCandidate,
  CaptureCornerKey,
  CaptureGenerateResponse,
  CaptureInputKind,
  CaptureSessionOut,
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

const WALL_TABS: { key: CaptureCornerKey; shortLabel: string }[] = [
  { key: 'Back-Right', shortLabel: 'Back-R' },
  { key: 'Back-Left', shortLabel: 'Back-L' },
  { key: 'Front-Left', shortLabel: 'Front-L' },
  { key: 'Front-Right', shortLabel: 'Front-R' },
];

const LENGTH_PRESETS = [
  { label: 'Door', value: '2.03' },
  { label: 'Frame', value: '2.10' },
  { label: 'Ceiling', value: '3.00' },
  { label: 'Table', value: '1.50' },
];

type WizardStep = 'calibrate' | 'preview';
type CalibrateMode = 'ai' | 'manual';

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
  const [error, setError] = useState('');

  const [candidates, setCandidates] = useState<CaptureCalibrationCandidate[]>([]);
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [detectWarnings, setDetectWarnings] = useState<string[]>([]);
  const [lengthInput, setLengthInput] = useState('2.03');

  // Manual 2-tap calibration state
  const [manualCorner, setManualCorner] = useState<CaptureCornerKey>('Back-Right');
  const [manualPoints, setManualPoints] = useState<PointNorm[]>([]);
  const [manualLabel, setManualLabel] = useState('Custom reference');
  const [stageBox, setStageBox] = useState({ w: 0, h: 0 });

  // Generated floor plan preview state
  const [generated, setGenerated] = useState<CaptureGenerateResponse | null>(null);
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
    setError('');
    setDetectWarnings([]);
    try {
      const res = await captureApi.detectReference(pid);
      const list = res.candidates || [];
      setCandidates(list);
      setCandidateIdx(0);
      setDetectWarnings(res.warnings || []);
      if (list.length > 0) {
        setCalibrateMode('ai');
        setLengthInput(String(list[0].suggested_length_m ?? 2.03));
        setManualCorner(list[0].corner);
      } else {
        setCalibrateMode('manual');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not scan for scale references.');
      setCalibrateMode('manual');
    } finally {
      setDetecting(false);
    }
  }, []);

  const runEstimate = useCallback(async () => {
    if (!projectId || estimating || detecting) return;
    setEstimating(true);
    setError('');
    try {
      const res = await captureApi.estimateReference(projectId);
      const list = res.candidates || [];
      setCandidates(list);
      setCandidateIdx(0);
      setDetectWarnings(res.warnings || []);
      if (list.length > 0) {
        setCalibrateMode('ai');
        setLengthInput(String(list[0].suggested_length_m ?? 2.0));
        setManualCorner(list[0].corner);
      } else {
        setError('Could not estimate a scale from these photos. Tap 2 points manually instead.');
        setCalibrateMode('manual');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not estimate scale.');
    } finally {
      setEstimating(false);
    }
  }, [projectId, estimating, detecting]);

  useEffect(() => {
    if (!visible || !projectId) return;
    setError('');
    setGenerated(null);
    setManualPoints([]);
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
    setManualCorner(next.corner);
  };

  const handlePhotoTap = (e: GestureResponderEvent) => {
    if (calibrateMode !== 'manual' || renderedRect.w <= 0 || renderedRect.h <= 0) return;
    const { locationX, locationY } = e.nativeEvent;
    const nx = Math.max(0, Math.min(1, (locationX - renderedRect.x) / renderedRect.w));
    const ny = Math.max(0, Math.min(1, (locationY - renderedRect.y) / renderedRect.h));
    triggerSelectionHaptic();
    setManualPoints((prev) => (prev.length >= 2 ? [{ x: nx, y: ny }] : [...prev, { x: nx, y: ny }]));
  };

  const manualPixelSpan = useMemo(() => {
    if (manualPoints.length !== 2) return 0;
    const dx = (manualPoints[1].x - manualPoints[0].x) * activeImgW;
    const dy = (manualPoints[1].y - manualPoints[0].y) * activeImgH;
    return Math.round(Math.hypot(dx, dy) * 10) / 10;
  }, [manualPoints, activeImgW, activeImgH]);

  const handleConfirmAndGenerate = async () => {
    if (!projectId || generating) return;
    const parsedLength = Number(lengthInput.replace(',', '.').trim());
    if (!Number.isFinite(parsedLength) || parsedLength < 0.1 || parsedLength > 20) {
      setError('Enter a valid length in metres (0.1 – 20.0 m).');
      triggerWarningHaptic();
      return;
    }

    let pixels = 0;
    let imageWidth = activeImgW;
    let label = 'Custom reference';
    let estimated = false;
    let corner: CaptureCornerKey = activeCorner;

    if (calibrateMode === 'ai' && activeCandidate) {
      pixels = activeCandidate.pixels;
      imageWidth = activeCandidate.image_width;
      label = activeCandidate.label;
      estimated = Boolean(activeCandidate.estimated);
      corner = activeCandidate.corner;
    } else {
      if (manualPoints.length !== 2 || manualPixelSpan < 10) {
        setError('Tap the two ends of a known object on the photo first.');
        triggerWarningHaptic();
        return;
      }
      pixels = manualPixelSpan;
      imageWidth = activeImgW;
      label = manualLabel;
      estimated = false;
      corner = manualCorner;
    }

    setGenerating(true);
    setError('');
    try {
      const updatedSession = await captureApi.setCalibration(projectId, {
        length_m: parsedLength,
        pixels,
        image_width: imageWidth,
        label,
        estimated,
        corner,
      });
      onSessionUpdate(updatedSession);

      const result = await captureApi.generate(projectId);
      setGenerated(result);
      if (result.capture) onSessionUpdate(result.capture);
      setStep('preview');
      triggerSuccessHaptic();
    } catch (err) {
      triggerWarningHaptic();
      setError(err instanceof Error ? err.message : 'Could not generate the floor plan. Try adjusting the scale.');
    } finally {
      setGenerating(false);
    }
  };

  const handleRegenerate = async () => {
    if (!projectId || generating) return;
    setGenerating(true);
    setError('');
    try {
      const result = await captureApi.generate(projectId);
      setGenerated(result);
      if (result.capture) onSessionUpdate(result.capture);
      triggerSuccessHaptic();
    } catch (err) {
      triggerWarningHaptic();
      setError(err instanceof Error ? err.message : 'Could not regenerate the floor plan.');
    } finally {
      setGenerating(false);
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
                      ? 'Step 1 · Confirm Scale Reference'
                      : 'Step 2 · Review 2D Floor Plan'}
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
                    {WALL_TABS.map((tab) => {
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

                {/* Interactive Photo Stage */}
                <Pressable
                  onPress={handlePhotoTap}
                  onLayout={(e) => {
                    const { width: w, height: h } = e.nativeEvent.layout;
                    setStageBox({ w, h });
                  }}
                  className="flex-1 overflow-hidden rounded-xl bg-black"
                >
                  {photoSource ? (
                    <Image source={photoSource} style={StyleSheet.absoluteFill} resizeMode="contain" />
                  ) : null}

                  {/* SVG Overlay: AI polygon or Manual 2-tap line */}
                  {renderedRect.w > 0 && renderedRect.h > 0 ? (
                    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
                      {calibrateMode === 'ai' && activeCandidate?.polygon?.length ? (
                        <Polygon
                          points={activeCandidate.polygon
                            .map(
                              ([px, py]) =>
                                `${renderedRect.x + (px / activeImgW) * renderedRect.w},${
                                  renderedRect.y + (py / activeImgH) * renderedRect.h
                                }`
                            )
                            .join(' ')}
                          fill="rgba(56, 189, 248, 0.22)"
                          stroke="#38BDF8"
                          strokeWidth={2.5}
                        />
                      ) : null}

                      {calibrateMode === 'manual' && manualPoints.length === 2 ? (
                        <Line
                          x1={renderedRect.x + manualPoints[0].x * renderedRect.w}
                          y1={renderedRect.y + manualPoints[0].y * renderedRect.h}
                          x2={renderedRect.x + manualPoints[1].x * renderedRect.w}
                          y2={renderedRect.y + manualPoints[1].y * renderedRect.h}
                          stroke="#38BDF8"
                          strokeWidth={3}
                        />
                      ) : null}

                      {calibrateMode === 'manual'
                        ? manualPoints.map((pt, idx) => (
                            <Circle
                              key={`pt-${idx}`}
                              cx={renderedRect.x + pt.x * renderedRect.w}
                              cy={renderedRect.y + pt.y * renderedRect.h}
                              r={7}
                              fill="#38BDF8"
                              stroke="#FFFFFF"
                              strokeWidth={2}
                            />
                          ))
                        : null}
                    </Svg>
                  ) : null}

                  {detecting || estimating ? (
                    <View style={styles.overlaySpinner}>
                      <ActivityIndicator size="large" color="#FFFFFF" />
                      <AppText variant="body-semibold" className="mt-2.5 text-[12px] text-white">
                        {estimating ? 'Estimating room scale…' : 'Scanning walls for known objects…'}
                      </AppText>
                    </View>
                  ) : null}
                </Pressable>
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
                        {activeCandidate.corner} · {Math.round(activeCandidate.pixels)} px
                        {activeCandidate.estimated ? ' · Estimated' : ''}
                      </AppText>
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
                                #{idx + 1} {c.corner.split('-')[0]}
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

                  {/* Length input */}
                  <View>
                    <AppText className="mb-1 text-[11px]" style={{ color: 'rgba(255,255,255,0.72)' }}>
                      Real-world length (metres)
                    </AppText>
                    <TextInput
                      value={lengthInput}
                      onChangeText={setLengthInput}
                      keyboardType="decimal-pad"
                      placeholder="2.03"
                      placeholderTextColor="rgba(255,255,255,0.4)"
                      style={styles.input}
                    />
                  </View>

                  {detectWarnings.length > 0 && !error ? (
                    <AppText className="text-[10.5px] leading-4" style={{ color: '#FDE68A' }}>
                      {detectWarnings[0]}
                    </AppText>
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
                          Confirm & Generate
                        </AppText>
                      </>
                    )}
                  </Pressable>
                </ScrollView>
              </View>
            </View>
          ) : (
            /* Step 2 (or Blueprint mode): Preview & Apply */
            <View className={isLandscape ? 'flex-1 flex-row' : 'flex-1'}>
              {/* Left: 2D SVG Floor Plan Preview */}
              <View className="flex-1 items-center justify-center bg-black/50 p-4">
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
                    <View className="flex-row items-start gap-1.5 rounded-xl p-2.5" style={{ backgroundColor: 'rgba(217,119,6,0.2)' }}>
                      <IconWarning size={13} color="#FDE68A" />
                      <AppText className="flex-1 text-[11px] leading-4" style={{ color: '#FEF3C7' }}>
                        {generated.warnings[0]}
                      </AppText>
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
                        onPress={handleRegenerate}
                        disabled={generating || applying}
                        className="h-10 flex-1 flex-row items-center justify-center gap-1.5 rounded-xl"
                        style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}
                      >
                        <IconRefresh size={13} color="#FFFFFF" />
                        <AppText variant="body-semibold" className="text-[11.5px] text-white">
                          {generating ? 'Working…' : 'Regenerate'}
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
