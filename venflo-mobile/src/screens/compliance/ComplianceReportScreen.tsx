import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';
import { ActivityIndicator, ScrollView, Switch, TouchableOpacity, View } from 'react-native';
import Svg from 'react-native-svg';
import type { ProjectStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { updatePreferencesAsync } from '../../store/authSlice';
import { fetchAssets, fetchPlacements, fetchProject, fetchVenueTypes } from '../../store/projectSlice';
import { fetchRules, fetchViolations, resolveViolationAsync, runCheck, setCheckSummary } from '../../store/complianceSlice';
import { fetchArticles } from '../../store/kbSlice';
import { complianceApi } from '../../api/endpoints';
import FloorPlanCanvas, { type CanvasPlacement, type CanvasViolation } from '../floorplan/FloorPlanCanvas';
import { useBlueprint } from '../floorplan/useBlueprint';
import ScoreBadge from '../../components/ScoreBadge';
import EmptyState from '../../components/EmptyState';
import ProjectShell from '../../components/ProjectShell';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import Card from '../../components/Card';
import ProgressBar from '../../components/ProgressBar';
import SectionHeader from '../../components/SectionHeader';
import { IconChart, IconDownload, IconLock, IconShield, IconThunder, IconWarning, IconX } from '../../components/icons/Icons';
import ComplianceChat from './ComplianceChat';
import AutoResolveSheet from './AutoResolveSheet';
import ComplianceReviews, { type LayoutReview } from './ComplianceReviews';
import OccupancyReview from './OccupancyReview';
import { CHECK_LABELS, CLEARANCE_METRICS, checkColor, describeEgress, summarizeClearances } from './complianceReview';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { generateAndShareReport } from '../../utils/reportExport';
import { useTheme } from '../../theme/ThemeProvider';
import type { AutoResolveApplyResult, ComplianceCheckItem, ComplianceCheckResponse, NlpQueryCitation, ViolationOut } from '../../api/types';

type Props = NativeStackScreenProps<ProjectStackParamList, 'ComplianceReport'>;

/** Fixed canvas height used by the plan preview (see the render below). */
const PLAN_HEIGHT = 250;

const CATEGORY_COLOR: Record<string, string> = {
  table: '#4FA8E8',
  seating: '#4FA8E8',
  booth: '#E0A82E',
  stage: '#D33B3B',
  bar: '#1E8E5A',
  default: '#6B7280',
};

type BannerState = { tone: 'error' | 'success' | 'info'; message: string } | null;

export default function ComplianceReportScreen({ route, navigation }: Props) {
  const { projectId } = route.params;
  const dispatch = useAppDispatch();
  const isFocused = useIsFocused();
  const prefs = useDateTimePrefs();
  const { palette } = useTheme();

  const project = useAppSelector((state) => state.projects.projects.find((p) => p.Proj_ID === projectId)
    || (state.projects.currentProject?.Proj_ID === projectId ? state.projects.currentProject : null));
  const violations = useAppSelector((state) => state.compliance.violationsByProject[projectId] || []);
  const summary = useAppSelector((state) => state.compliance.lastCheckByProject[projectId]);
  const rules = useAppSelector((state) => state.compliance.rules);
  const placements = useAppSelector((state) => state.projects.placements[projectId] || []);
  const assets = useAppSelector((state) => state.projects.assets);
  const venueTypes = useAppSelector((state) => state.projects.venueTypes);
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const isPremium = currentUser?.User_Tier === 'premium';
  const auditorEnabled = currentUser?.User_Preferences?.realTimeAuditor !== false;

  const [checking, setChecking] = useState(false);
  const [auditorSaving, setAuditorSaving] = useState(false);
  const [focusMode, setFocusMode] = useState<'clearance' | null>(null);
  const [traceOn, setTraceOn] = useState(false);
  const [selectedViolationId, setSelectedViolationId] = useState<number | null>(null);
  const [fixOpen, setFixOpen] = useState(false);
  const [appliedFix, setAppliedFix] = useState<{ applied: number; undo: unknown[] } | null>(null);
  const [auditBusy, setAuditBusy] = useState(false);
  const [banner, setBanner] = useState<BannerState>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const [resolvingId, setResolvingId] = useState<number | null>(null);
  const [popoverHeight, setPopoverHeight] = useState(150);
  const [review, setReview] = useState<LayoutReview | null>(null);
  const [analysisStale, setAnalysisStale] = useState(false);
  const checkPending = useRef(false);
  const checkRequest = useRef(0);
  const activeProject = useRef(projectId);
  activeProject.current = projectId;
  const layoutKey = JSON.stringify({ projectId, geometry: project?.Proj_CustomDimensions,
    template: venueTypes.find((venue) => venue.Vntyp_ID === project?.Vntyp_ID), occupancy: project?.Proj_Occupancy, classification: project?.Proj_OccupancyClass,
    confirmed: project?.Proj_OccupancyClassConfirmed, placements,
    rules: rules.map((rule) => [rule.Frcode_ID, rule.Frcode_Value, rule.Frcode_Metric, rule.Frcode_Version, rule.Frcode_IsActive, rule.Frcode_OccupancyClass]),
  });
  const layoutKeyRef = useRef(layoutKey);
  layoutKeyRef.current = layoutKey;
  const currentReview = review?.layoutKey === layoutKey ? review : null;
  useEffect(() => {
    if (review && review.layoutKey !== layoutKey) {
      setReview(null); setFocusMode(null); setTraceOn(false); setAnalysisStale(true);
    }
  }, [layoutKey, review]);
  useEffect(() => {
    checkRequest.current += 1; checkPending.current = false; setChecking(false);
    setReview(null); setFocusMode(null); setTraceOn(false); setAnalysisStale(false); setSelectedViolationId(null);
    return () => { checkRequest.current += 1; checkPending.current = false; };
  }, [projectId]);

  useEffect(() => {
    dispatch(fetchRules());
    dispatch(fetchAssets());
    dispatch(fetchVenueTypes());
  }, [dispatch, projectId]);

  const runAudit = useCallback(
    async (announce = true): Promise<ComplianceCheckResponse | null> => {
      if (checkPending.current) return null;
      checkPending.current = true;
      const request = ++checkRequest.current;
      setChecking(true);
      try {
        const result = await dispatch(runCheck(projectId)).unwrap();
        if (activeProject.current !== projectId || request !== checkRequest.current) return null;
        await Promise.all([dispatch(fetchProject(projectId)).unwrap(), dispatch(fetchPlacements(projectId)).unwrap()]);
        if (activeProject.current !== projectId || request !== checkRequest.current) return null;
        if (announce) {
          setBanner({ tone: result.summary.assessment_complete === false ? 'info' : 'success', message: result.summary.assessment_complete === false
            ? 'Assessment incomplete — review the checks requiring verification.' : `Check complete — overall layout score ${result.summary.score}%.` });
        }
        return result;
      } catch (err) {
        if (activeProject.current === projectId && request === checkRequest.current) setBanner({ tone: 'error', message: typeof err === 'string' ? err : 'Could not run the check or refresh its layout. Try Re-check.' });
        return null;
      } finally {
        if (request === checkRequest.current) { checkPending.current = false; setChecking(false); }
      }
    },
    [dispatch, projectId]
  );

  const setAuditorEnabled = async (enabled: boolean) => {
    setAuditorSaving(true);
    try {
      await dispatch(updatePreferencesAsync({ realTimeAuditor: enabled })).unwrap();
      setBanner({
        tone: 'success',
        message: enabled ? 'Real-Time Auditor enabled for this account.' : 'Real-Time Auditor disabled.',
      });
    } catch (err) {
      setBanner({ tone: 'error', message: typeof err === 'string' ? err : 'Could not update the auditor setting.' });
    } finally {
      setAuditorSaving(false);
    }
  };

  // The project can change on the web while this screen stays mounted in the
  // navigation stack. Check again on focus so a cached summary cannot hide it.
  useEffect(() => {
    if (!isFocused) return;
    let active = true;
    Promise.all([dispatch(fetchProject(projectId)).unwrap(), dispatch(fetchPlacements(projectId)).unwrap()])
      .then(() => {
        if (!active) return;
        if (auditorEnabled) void runAudit(false);
        else dispatch(fetchViolations(projectId));
      }).catch(() => { if (active) setBanner({ tone: 'error', message: 'Could not refresh this layout. Try Re-check.' }); });
    return () => { active = false; };
  }, [auditorEnabled, dispatch, isFocused, projectId, runAudit]);

  const refreshAfterChange = useCallback(async () => {
    await dispatch(fetchPlacements(projectId));
    dispatch(fetchProject(projectId));
    dispatch(fetchViolations(projectId));
  }, [dispatch, projectId]);

  const handleClearance = async () => {
    if (focusMode) {
      setFocusMode(null);
      setReview(null);
      return;
    }
    const key = layoutKeyRef.current;
    const result = await runAudit(false);
    if (!result) return;
    if (layoutKeyRef.current !== key) { setAnalysisStale(true); return; }
    setTraceOn(false);
    setFocusMode('clearance');
    setReview({ kind: 'clearance', summary: result.summary, violations: result.violations, checkedAt: new Date().toISOString(), layoutKey: key });
    setAnalysisStale(false);
    const findings = summarizeClearances(result.violations, result.summary, rules);
    setBanner({ tone: findings.clear ? 'success' : 'info', message: findings.clear ? 'All three evaluated clearance checks passed.' : 'Clearance review ready — review flagged findings and checks needing verification.' });
  };

  const handleTrace = async () => {
    if (traceOn) {
      setTraceOn(false);
      setReview(null);
      return;
    }
    const key = layoutKeyRef.current;
    const result = await runAudit(false);
    if (!result) return;
    if (layoutKeyRef.current !== key) { setAnalysisStale(true); return; }
    setFocusMode(null);
    setSelectedViolationId(null);
    setTraceOn(true);
    setReview({ kind: 'egress', summary: result.summary, violations: result.violations, checkedAt: new Date().toISOString(), layoutKey: key });
    setAnalysisStale(false);
    setBanner(null);
  };

  const handleAuditPdf = async () => {
    setAuditBusy(true);
    setBanner(null);
    try {
      // Generates a frozen Compliance Audit snapshot (also recorded in the
      // project's Generated Reports history), then shares the stored PDF.
      const result = await generateAndShareReport(projectId, {
        Rprt_Type: 'Compliance Audit',
        Rprt_Format: 'PDF',
      });
      setBanner({
        tone: 'success',
        message: result === 'cached' ? 'Report PDF saved to the app cache.' : 'Preliminary RA 9514 report generated and shared.',
      });
    } catch (err) {
      setBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Could not generate the RA 9514 report PDF.',
      });
    } finally {
      setAuditBusy(false);
    }
  };

  const handleFixApplied = async (result: AutoResolveApplyResult) => {
    dispatch(setCheckSummary({ projId: projectId, summary: result.summary }));
    setAppliedFix({ applied: result.applied, undo: result.undo });
    setFixOpen(false);
    setFocusMode(null);
    setTraceOn(false);
    setReview(null);
    await refreshAfterChange();
    setBanner({
      tone: 'success',
      message: `Auto-fix applied — ${result.applied} change${result.applied === 1 ? '' : 's'}. New score ${result.summary.score}.`,
    });
  };

  const handleFixFailed = (message: string) => {
    setBanner({
      tone: 'error',
      message: `Auto-fix not saved — the layout is unchanged. ${message}`,
    });
  };

  const handleUndoFix = async () => {
    if (!appliedFix) return;
    setChecking(true);
    setBanner(null);
    try {
      const { summary: restored } = await complianceApi.undoAutoResolve(projectId, appliedFix.undo);
      dispatch(setCheckSummary({ projId: projectId, summary: restored }));
      setAppliedFix(null);
      setReview(null); setTraceOn(false); setFocusMode(null);
      await refreshAfterChange();
      setBanner({ tone: 'info', message: 'Auto-fix undone — the previous layout is restored.' });
    } catch (err) {
      setBanner({ tone: 'error', message: err instanceof Error ? err.message : 'Could not undo the auto-fix.' });
    } finally {
      setChecking(false);
    }
  };

  const ruleMetricById = useMemo(() => new Map(rules.map((r) => [r.Frcode_ID, r.Frcode_Metric])), [rules]);
  const ruleFor = useMemo(() => new Map(rules.map((r) => [r.Frcode_ID, r])), [rules]);

  const blueprint = useBlueprint(project);
  const { width: venueWidth, height: venueHeight, doors: blueprintDoors, windows: blueprintWindows } = blueprint;

  const canvasPlacements: CanvasPlacement[] = useMemo(
    () =>
      placements.map((p) => {
        const asset = assets.find((a) => a.Asset_ID === p.Asset_ID);
        return {
          AsstP_ID: p.AsstP_ID,
          x: p.AsstP_X,
          y: p.AsstP_Y,
          w: p.AsstP_Width || asset?.Asset_Width || 1,
          h: p.AsstP_Height || asset?.Asset_Length || 1,
          label: p.AsstP_Label || asset?.Asset_Name || '',
          name: asset?.Asset_Name, artworkKey: asset?.Asset_ArtworkKey, artworkImage: asset?.Asset_ArtworkImage,
          color: asset?.Asset_Color || CATEGORY_COLOR[asset?.Asset_Category || 'default'] || CATEGORY_COLOR.default,
          rotation: p.AsstP_Rotation || 0,
        };
      }),
    [placements, assets]
  );

  /** Only unresolved breaches are plotted, listed, and counted — like web. */
  const activeViolations = useMemo(() => violations.filter((v) => !v.Vltn_ResolvedFlag), [violations]);

  const canvasViolations: CanvasViolation[] = useMemo(
    () =>
      activeViolations
        .filter((v) => v.Vltn_X != null && v.Vltn_Y != null)
        .map((v) => {
          const metric = v.Frcode_ID ? ruleMetricById.get(v.Frcode_ID) ?? null : null;
          return {
            Vltn_ID: v.Vltn_ID,
            x: v.Vltn_X as number,
            y: v.Vltn_Y as number,
            severity: v.Vltn_Severity,
            ruleMetric: metric,
            dimmed: focusMode === 'clearance' && !(metric != null && CLEARANCE_METRICS.has(metric)),
          };
        }),
    [activeViolations, ruleMetricById, focusMode]
  );

  const critical = activeViolations.filter((v) => v.Vltn_Severity === 'critical').length;
  const moderate = activeViolations.filter((v) => v.Vltn_Severity === 'warning').length;
  const passed = summary ? summary.checks.filter((c) => c.status === 'pass').length : null;
  const totalChecks = summary?.checks.length ?? null;

  const selectedViolation = selectedViolationId != null ? activeViolations.find((v) => v.Vltn_ID === selectedViolationId) ?? null : null;

  const scale = containerWidth > 0 ? Math.min((containerWidth - 32) / venueWidth, PLAN_HEIGHT / venueHeight) : 16;

  // Popover anchoring — the pin tip is at (pad + x·scale) in the SVG; the SVG
  // is centred in the 250 px canvas box.
  const svgWidth = venueWidth * scale + 20;
  const svgHeight = venueHeight * scale + 20;
  const originX = containerWidth > 0 ? (containerWidth - svgWidth) / 2 + 10 : 10;
  const originY = (PLAN_HEIGHT - svgHeight) / 2 + 10;
  const popoverWidth = containerWidth > 0 ? Math.min(236, containerWidth - 24) : 236;
  const popoverPos =
    selectedViolation && selectedViolation.Vltn_X != null && selectedViolation.Vltn_Y != null
      ? (() => {
          const px = originX + (selectedViolation.Vltn_X as number) * scale;
          const py = originY + (selectedViolation.Vltn_Y as number) * scale;
          const left = Math.min(Math.max(px - 110, 8), Math.max(8, containerWidth - popoverWidth - 8));
          let top = py - popoverHeight - 30;
          if (top < 8) top = Math.min(py + 18, PLAN_HEIGHT - popoverHeight - 8);
          return { left, top: Math.max(8, top) };
        })()
      : null;

  const handleResolveViolation = async (violationId: number) => {
    setResolvingId(violationId);
    try {
      await dispatch(resolveViolationAsync(violationId)).unwrap();
      setReview(null); setTraceOn(false); setFocusMode(null); setAnalysisStale(true);
      setSelectedViolationId(null);
      setBanner({ tone: 'success', message: 'Violation marked as resolved.' });
    } catch (err) {
      setBanner({ tone: 'error', message: typeof err === 'string' ? err : 'Could not resolve the violation.' });
    } finally {
      setResolvingId(null);
    }
  };

  const articlesStatus = useAppSelector((state) => state.kb.articlesStatus);

  // Citations open the provision itself. The reference list is loaded once
  // here when the reporter has not visited Codes yet; a failed load simply
  // leaves the citation plain.
  useEffect(() => {
    if (articlesStatus === 'idle') dispatch(fetchArticles());
  }, [articlesStatus, dispatch]);

  const openRule = (ruleId: number) => {
    const tabNav = navigation.getParent() as unknown as
      | { navigate: (name: string, params?: unknown) => void }
      | undefined;
    tabNav?.navigate('RegulationsTab', { screen: 'RegulationsHome', params: { focusRuleId: ruleId } });
  };

  /** Where a citation points: its article, else the rule behind it. */
  const openCitation = (citation: NlpQueryCitation) => {
    if (citation.article_id != null) {
      const tabNav = navigation.getParent() as unknown as
        | { navigate: (name: string, params?: unknown) => void }
        | undefined;
      tabNav?.navigate('RegulationsTab', { screen: 'FireCodeArticle', params: { articleId: citation.article_id, projectId } });
      return;
    }
    const ruleId = citation.rule_id
      ?? rules.find((rule) => citation.metric && rule.Frcode_Metric === citation.metric)?.Frcode_ID;
    if (ruleId != null) openRule(ruleId);
  };

  return (
    <ProjectShell projectId={projectId} active="compliance">
      <ScrollView className="flex-1" automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {banner ? <Banner tone={banner.tone} message={banner.message} onDismiss={() => setBanner(null)} /> : null}

        {/* Score card */}
        <Card className="p-4">
          <View className="flex-row items-center justify-between">
            <View>
              {summary?.assessment_complete === false ? <AppText variant="body-bold" className="text-[14px]" style={{ color: '#9A6B00' }}>Assessment incomplete</AppText> : <ScoreBadge score={project?.Proj_ComplianceScore} />}
              <AppText tone="soft" className="mt-1 text-[11px]">
                {project?.Proj_LastCheckedAt
                  ? `Last checked ${formatDateTime(project.Proj_LastCheckedAt, prefs)}`
                  : 'Never checked'}
              </AppText>
            </View>
            <TouchableOpacity
              onPress={() => runAudit(true)}
              disabled={checking}
              style={{ backgroundColor: palette.blue }}
              className={`rounded-xl px-4 py-2.5 ${checking ? 'opacity-60' : ''}`}
            >
              {checking && !auditBusy ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <AppText variant="body-bold" className="text-[12.5px] text-white">
                  {project?.Proj_LastCheckedAt ? 'Re-check' : 'Run check'}
                </AppText>
              )}
            </TouchableOpacity>
          </View>

          <View className="mt-4 flex-row gap-2">
            <Breakdown label="Critical" value={critical} color="#D33B3B" />
            <Breakdown label="Warnings" value={moderate} color="#9A6B00" />
            <Breakdown label="Passed" value={passed} sub={totalChecks != null ? `of ${totalChecks}` : undefined} color="#1E8E5A" />
          </View>
          <View className="mt-3 flex-row items-center justify-between border-t border-venflo-border pt-3">
            <View className="mr-3 flex-1">
              <AppText variant="body-semibold" className="text-[12.5px]">
                Run Real-Time Compliance Auditing
              </AppText>
              <AppText tone="soft" className="text-[10.5px]">
                Automatically check this project when you open Violations
              </AppText>
            </View>
            <Switch
              value={auditorEnabled}
              onValueChange={setAuditorEnabled}
              disabled={auditorSaving}
              trackColor={{ true: palette.blue, false: '#CDD1DC' }}
              accessibilityLabel="Run Real-Time Compliance Auditing"
            />
          </View>
          {summary && summary.assessment_complete !== false ? (
            <View className="mt-3">
              <ProgressBar value={summary.score} tone={summary.score >= 80 ? 'green' : summary.score >= 60 ? 'amber' : 'red'} />
            </View>
          ) : null}
        </Card>

        {project && <OccupancyReview project={project} summary={summary} checking={checking} onUpdated={() => runAudit(true)} />}
        {analysisStale && <View accessibilityLiveRegion="polite" className="mt-4 rounded-lg bg-venflo-accent-light p-3"><AppText className="text-[12px]" style={{ color: '#9A6B00' }}>The layout or check inputs changed. Run a clearance review or egress trace to see current results.</AppText></View>}
        {currentReview && <ComplianceReviews review={currentReview} rules={rules} onClose={() => { setReview(null); setFocusMode(null); setTraceOn(false); }} />}

        {/* Plan with overlays */}
        <SectionHeader
          title="Plan"
          actionLabel={currentReview ? 'Close review' : undefined}
          onAction={currentReview ? () => { setReview(null); setFocusMode(null); setTraceOn(false); } : undefined}
        />
        <Card className="overflow-hidden p-2">
          <View
            style={{ height: PLAN_HEIGHT }}
            className="items-center justify-center"
            onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
          >
            {containerWidth > 0 && project ? (
              <Svg width={venueWidth * scale + 20} height={venueHeight * scale + 20} viewBox={`-10 -10 ${venueWidth * scale + 20} ${venueHeight * scale + 20}`}>
                <FloorPlanCanvas
                  boundary={blueprint.boundary}
                  width={venueWidth}
                  height={venueHeight}
                  doors={blueprintDoors}
                  windows={blueprintWindows}
                  scale={scale}
                  placements={canvasPlacements}
                  violations={canvasViolations}
                  travelTrace={traceOn && currentReview?.kind === 'egress' ? currentReview.summary.travel_trace ?? null : null}
                  travelTraceColor={checkColor(currentReview ? describeEgress(currentReview.summary).check?.status : undefined)}
                  unreachableAt={currentReview?.kind === 'egress' ? describeEgress(currentReview.summary).unreachableAt : null}
                  selectedViolationId={selectedViolationId}
                  showLabels={false}
                  onSelectViolation={(id) => setSelectedViolationId(id === selectedViolationId ? null : id)}
                  onPressBackground={() => setSelectedViolationId(null)}
                />
              </Svg>
            ) : (
              <EmptyState title="No layout to audit yet" body="Place assets on this project in the web editor first." />
            )}

            {/* Legend */}
            {containerWidth > 0 && project ? (
              <View
                style={{ position: 'absolute', bottom: 10, left: 10 }}
                className="z-10 flex-row items-center gap-3 rounded-lg border border-venflo-border bg-white px-2.5 py-1.5"
              >
                <View className="flex-row items-center gap-1">
                  <View className="h-2 w-2 rounded-full bg-venflo-red" />
                  <AppText tone="soft" className="text-[10px]">
                    Critical violation
                  </AppText>
                </View>
                <View className="flex-row items-center gap-1">
                  <View className="h-2 w-2 rounded-full bg-venflo-accent" />
                  <AppText tone="soft" className="text-[10px]">
                    Warning
                  </AppText>
                </View>
              </View>
            ) : null}

            {/* Violation popover — anchored to the open pin, web-style */}
            {selectedViolation && popoverPos ? (
              <View
                onLayout={(e) => setPopoverHeight(e.nativeEvent.layout.height)}
                style={{
                  position: 'absolute',
                  left: popoverPos.left,
                  top: popoverPos.top,
                  width: popoverWidth,
                  elevation: 6,
                  shadowColor: '#0A0F28',
                  shadowOpacity: 0.18,
                  shadowRadius: 14,
                  shadowOffset: { width: 0, height: 12 },
                }}
                className="z-20 rounded-xl border border-venflo-border bg-white p-3"
              >
                <View className="flex-row items-center gap-1.5">
                  <IconWarning
                    size={13}
                    color={selectedViolation.Vltn_Severity === 'critical' ? '#D33B3B' : '#9A6B00'}
                  />
                  <AppText
                    variant="body-bold"
                    className="flex-1 text-[12px]"
                    style={{ color: selectedViolation.Vltn_Severity === 'critical' ? '#D33B3B' : '#9A6B00' }}
                  >
                    {selectedViolation.Vltn_Severity === 'critical' ? 'Critical' : 'Warning'} Violation
                  </AppText>
                  <TouchableOpacity onPress={() => setSelectedViolationId(null)} hitSlop={8} accessibilityLabel="Close violation details">
                    <IconX size={13} color="#6B7280" />
                  </TouchableOpacity>
                </View>
                <AppText tone="soft" className="mt-1.5 text-[11.5px] leading-relaxed">
                  {selectedViolation.Vltn_Description}
                </AppText>
                {selectedViolation.Frcode_ID != null && ruleFor.get(selectedViolation.Frcode_ID) ? (
                  <TouchableOpacity onPress={() => openRule(selectedViolation.Frcode_ID as number)} className="mt-2">
                    <AppText variant="body-bold" tone="blue" className="text-[11.5px]">
                      See Rule ({ruleFor.get(selectedViolation.Frcode_ID)?.Frcode_Section || 'RA 9514'}) →
                    </AppText>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity
                  onPress={() => handleResolveViolation(selectedViolation.Vltn_ID)}
                  disabled={resolvingId === selectedViolation.Vltn_ID}
                  className={`mt-2 items-center rounded-md border border-venflo-green/30 bg-venflo-green-tint py-1.5 ${
                    resolvingId === selectedViolation.Vltn_ID ? 'opacity-60' : ''
                  }`}
                >
                  <AppText variant="body-bold" tone="green" className="text-[11.5px]">
                    {resolvingId === selectedViolation.Vltn_ID ? 'Resolving…' : 'Mark as Resolved'}
                  </AppText>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
          {focusMode === 'clearance' ? (
            <View className="flex-row items-center justify-center gap-1.5 pb-1">
              <IconShield size={12} color={palette.blue} />
              <AppText variant="body-semibold" tone="blue" className="text-[10.5px]">
                Clearance focus — dimmed pins are other rule types
              </AppText>
            </View>
          ) : null}
        </Card>

        {/* Actions */}
        <SectionHeader title="Actions" />
        <View className="flex-row gap-3">
          <ActionTile
            icon={<IconShield size={18} color={focusMode ? '#FFFFFF' : palette.blue} />}
            title="Validate clearances"
            subtitle={focusMode ? 'Highlighting clearance pins' : 'Exit width, aisle, clearance'}
            active={focusMode != null}
            accent={palette.blue}
            onPress={handleClearance}
            disabled={checking}
          />
          <ActionTile
            icon={<IconChart size={18} color={traceOn ? '#FFFFFF' : palette.blue} />}
            title="Trace egress"
            subtitle={traceOn ? 'Showing farthest walk' : 'Farthest walkable route'}
            active={traceOn}
            accent={palette.blue}
            onPress={handleTrace}
            disabled={checking}
          />
        </View>
        <View className="mt-3 flex-row gap-3">
          <ActionTile
            icon={<IconThunder size={18} color={isPremium ? '#FFFFFF' : '#6B7280'} />}
            title="AI Auto Fix"
            subtitle={isPremium ? 'Preview every change' : 'Premium feature'}
            active={isPremium}
            disabled={!isPremium}
            accent={palette.blue}
            onPress={() => {
              if (!isPremium) {
                setBanner({ tone: 'info', message: 'AI Auto Fix is a Premium feature — upgrade in Settings to unlock it.' });
                return;
              }
              setFixOpen(true);
            }}
            lock={!isPremium}
          />
          <ActionTile
            icon={auditBusy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <IconDownload size={18} color={isPremium ? '#FFFFFF' : '#6B7280'} />}
            title="RA 9514 Report (PDF)"
            subtitle={isPremium ? 'Generate and share' : 'Premium feature'}
            active={isPremium}
            disabled={!isPremium || auditBusy}
            accent={palette.blue}
            onPress={() => {
              if (!isPremium) {
                setBanner({ tone: 'info', message: 'The RA 9514 report export is a Premium feature — upgrade in Settings to unlock it.' });
                return;
              }
              handleAuditPdf();
            }}
            lock={!isPremium}
          />
        </View>

        {appliedFix ? (
          <TouchableOpacity onPress={handleUndoFix} disabled={checking} className="mt-3 flex-row items-center justify-center gap-1.5 rounded-xl border border-venflo-border bg-white py-2.5">
            <AppText variant="body-semibold" tone="blue" className="text-[12px]">
              Undo the {appliedFix.applied}-change auto-fix
            </AppText>
          </TouchableOpacity>
        ) : null}

        {/* Rule-by-rule verdicts */}
        <SectionHeader title="Rule checks" />
        {summary ? (
          <Card>
            {summary.checks.map((check, index) => (
              <CheckRow key={`${check.rule_id}-${index}`} check={check} last={index === summary.checks.length - 1} />
            ))}
          </Card>
        ) : (
          <Card className="p-4">
            <AppText tone="soft" className="text-[12px]">
              {checking ? 'Running the compliance engine…' : 'Run a re-check to see the rule-by-rule verdict.'}
            </AppText>
          </Card>
        )}

        {/* Violations */}
        <SectionHeader title={`Violations (${activeViolations.length})`} />
        {activeViolations.length === 0 ? (
          <EmptyState
            title="No active violations"
            body="Everything on record is resolved, or no check has found a breach. Re-check to validate the current layout."
          />
        ) : (
          activeViolations.map((violation) => (
            <ViolationRow
              key={violation.Vltn_ID}
              violation={violation}
              rule={violation.Frcode_ID != null ? ruleFor.get(violation.Frcode_ID) : undefined}
              focused={violation.Vltn_ID === selectedViolationId}
              onPress={() => setSelectedViolationId(violation.Vltn_ID)}
            />
          ))
        )}

        <ComplianceChat projectId={projectId} onOpenCitation={openCitation} />
      </ScrollView>

      <AutoResolveSheet
        projectId={projectId}
        visible={fixOpen}
        onClose={() => setFixOpen(false)}
        onApplied={handleFixApplied}
        onApplyFailed={handleFixFailed}
      />
    </ProjectShell>
  );
}

function Breakdown({ label, value, sub, color }: { label: string; value: number | null; sub?: string; color: string }) {
  return (
    <View className="flex-1 rounded-lg bg-venflo-gray-50 p-3">
      <AppText variant="display" className="text-[18px]" style={{ color }}>
        {value == null ? '—' : value}
      </AppText>
      <AppText tone="soft" className="text-[10.5px]">
        {label}
      </AppText>
      {sub ? (
        <AppText tone="soft" className="text-[9.5px]">
          {sub}
        </AppText>
      ) : null}
    </View>
  );
}

function CheckRow({ check, last }: { check: ComplianceCheckItem; last: boolean }) {
  const color = checkColor(check.status);
  return (
    <View className={`flex-row items-start gap-2.5 p-3.5 ${last ? '' : 'border-b border-venflo-border'}`}>
      <View style={{ backgroundColor: color }} className="mt-1 h-2 w-2 rounded-full" />
      <View className="flex-1">
        <AppText variant="body-semibold" className="text-[12.5px]">
          {check.title}
        </AppText>
        <AppText tone="soft" className="mt-0.5 text-[11px] leading-relaxed">
          {check.detail}
        </AppText>
      </View>
      <AppText variant="mono" className="text-[9.5px] uppercase tracking-[0.08em]" style={{ color }}>
        {CHECK_LABELS[check.status]}
      </AppText>
    </View>
  );
}

function ViolationRow({
  violation,
  rule,
  focused,
  onPress,
}: {
  violation: ViolationOut;
  rule?: { Frcode_Section?: string | null; Frcode_Title: string };
  focused: boolean;
  onPress: () => void;
}) {
  const isCritical = violation.Vltn_Severity === 'critical';
  const accent = isCritical ? '#D33B3B' : '#9A6B00';
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ selected: focused }}
      onPress={onPress}
      activeOpacity={0.85}
      style={focused ? { borderColor: '#1A2B6D' } : undefined}
      className={`mb-2.5 rounded-xl border p-3.5 ${
        isCritical ? 'border-[#F3D3D3] bg-venflo-red-tint' : 'border-[#F0DDB0] bg-venflo-accent-light'
      }`}
    >
      <View className="mb-1.5 flex-row items-center gap-1.5">
        <IconWarning size={12} color={accent} />
        <AppText variant="body-bold" className="flex-1 text-[11.5px]" style={{ color: accent }}>
          {isCritical ? 'Critical' : 'Warning'} — {rule?.Frcode_Title || 'Rule'}
        </AppText>
      </View>
      <AppText tone="soft" className="text-[11.5px] leading-relaxed">
        {violation.Vltn_Description}
      </AppText>
      <AppText variant="body-bold" tone="blue" className="mt-2 text-[11px]">
        View on plan →
      </AppText>
    </TouchableOpacity>
  );
}

function ActionTile({
  icon,
  title,
  subtitle,
  active,
  disabled,
  accent,
  onPress,
  lock,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  active: boolean;
  disabled?: boolean;
  accent: string;
  onPress: () => void;
  lock?: boolean;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled), selected: active }}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.85}
      style={active ? { backgroundColor: accent } : undefined}
      className={`flex-1 rounded-xl border p-3.5 ${
        active ? 'border-transparent' : 'border-venflo-border bg-white'
      } ${disabled ? 'opacity-60' : ''}`}
    >
      <View className="flex-row items-center justify-between">
        {icon}
        {lock ? <IconLock size={12} color="#6B7280" /> : null}
      </View>
      <AppText variant="body-semibold" tone={active ? 'white' : 'default'} className="mt-2 text-[12.5px]">
        {title}
      </AppText>
      <AppText tone={active ? 'white' : 'soft'} className="mt-0.5 text-[10px] leading-snug">
        {subtitle}
      </AppText>
    </TouchableOpacity>
  );
}
