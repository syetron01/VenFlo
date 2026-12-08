import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Switch,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import type { ProjectStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { updatePreferencesAsync } from '../../store/authSlice';
import { fetchAssets, fetchPlacements, fetchProject, fetchVenueTypes } from '../../store/projectSlice';
import { fetchRules, fetchViolations, resolveViolationAsync, runCheck, setCheckSummary } from '../../store/complianceSlice';
import { fetchArticles } from '../../store/kbSlice';
import { complianceApi } from '../../api/endpoints';
import FloorPlanCanvas, { type CanvasPlacement, type CanvasViolation } from '../floorplan/FloorPlanCanvas';
import { useBlueprint } from '../floorplan/useBlueprint';
import EmptyState from '../../components/EmptyState';
import ProjectShell from '../../components/ProjectShell';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import Card from '../../components/Card';
import SegmentedControl from '../../components/SegmentedControl';
import type { ChipOption } from '../../components/FilterChips';
import {
  IconChart,
  IconChevronDown,
  IconChevronRight,
  IconDownload,
  IconLock,
  IconShield,
  IconThunder,
  IconWarning,
  IconX,
} from '../../components/icons/Icons';
import AutoResolveSheet from './AutoResolveSheet';
import ReferenceOverlayModal from './ReferenceOverlayModal';
import ComplianceReviews, { type LayoutReview } from './ComplianceReviews';
import OccupancyReview from './OccupancyReview';
import FloatingFireCodeBot from './FloatingFireCodeBot';
import { CHECK_LABELS, CLEARANCE_METRICS, checkColor, describeEgress, summarizeClearances } from './complianceReview';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { generateAndShareReport } from '../../utils/reportExport';
import { useTheme } from '../../theme/ThemeProvider';
import type {
  AutoResolveApplyResult,
  ComplianceCheckItem,
  ComplianceCheckResponse,
  NlpQueryCitation,
  ViolationOut,
} from '../../api/types';

type Props = NativeStackScreenProps<ProjectStackParamList, 'ComplianceReport'>;

const PANEL_WIDTH = 312;
const PLAN_MIN_HEIGHT = 220;
const TOOLBAR_HEIGHT = 40;

type BannerState = { tone: 'error' | 'success' | 'info'; message: string } | null;
type ListTab = 'violations' | 'rules';
type RuleFilter = 'all' | 'flagged' | 'review' | 'passed';

interface ViolationGroup {
  key: string;
  ruleTitle: string;
  severity: 'critical' | 'warning';
  items: ViolationOut[];
}

const RULE_FILTERS: ChipOption<RuleFilter>[] = [
  { value: 'all', label: 'All' },
  { value: 'flagged', label: 'Flagged' },
  { value: 'review', label: 'Needs review' },
  { value: 'passed', label: 'Passed' },
];

const EMPTY_LIST: never[] = [];

const CHECK_RANK: Record<ComplianceCheckItem['status'], number> = {
  fail: 0,
  warn: 1,
  not_evaluated: 2,
  pass: 3,
};

const CATEGORY_COLOR: Record<string, string> = {
  table: '#4FA8E8',
  seating: '#4FA8E8',
  booth: '#E0A82E',
  stage: '#D33B3B',
  bar: '#1E8E5A',
  default: '#6B7280',
};

export default function ComplianceReportScreen({ route, navigation }: Props) {
  const { projectId } = route.params;
  const dispatch = useAppDispatch();
  const isFocused = useIsFocused();
  const prefs = useDateTimePrefs();
  const { palette } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const landscape = windowWidth > windowHeight;
  const safeLeft = Math.max(16, insets.left);
  const safeRight = Math.max(16, insets.right);
  const scrollBottomPadding = 16 + insets.bottom;
  const [contentHeight, setContentHeight] = useState(0);
  const planHeight = landscape
    ? Math.max(PLAN_MIN_HEIGHT, contentHeight - TOOLBAR_HEIGHT - 32)
    : Math.max(PLAN_MIN_HEIGHT, Math.min(windowHeight * 0.55, 360));

  const project = useAppSelector((state) => state.projects.projects.find((p) => p.Proj_ID === projectId)
    || (state.projects.currentProject?.Proj_ID === projectId ? state.projects.currentProject : null));
  const violations = useAppSelector((state) => state.compliance.violationsByProject[projectId] || EMPTY_LIST);
  const summary = useAppSelector((state) => state.compliance.lastCheckByProject[projectId]);
  const rules = useAppSelector((state) => state.compliance.rules);
  const placements = useAppSelector((state) => state.projects.placements[projectId] || EMPTY_LIST);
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
  const [listTab, setListTab] = useState<ListTab>('violations');
  const [ruleFilter, setRuleFilter] = useState<RuleFilter>('all');
  const [expandedGroupKeys, setExpandedGroupKeys] = useState<string[]>([]);
  const [expandedViolationIds, setExpandedViolationIds] = useState<number[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [aiQuestion, setAiQuestion] = useState('');
  const checkPending = useRef(false);
  const checkRequest = useRef(0);
  const activeProject = useRef(projectId);
  activeProject.current = projectId;
  const rightScrollRef = useRef<ScrollView>(null);
  const rowRefs = useRef<Record<number, unknown>>({});
  const groupsInitialized = useRef(false);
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
    setReferenceRuleId(null); setReferenceArticleId(null);
    setListTab('violations'); setRuleFilter('all'); setExpandedGroupKeys([]); setExpandedViolationIds([]);
    setChatOpen(false); setAiQuestion(''); groupsInitialized.current = false;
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
      message: `Auto-resolve applied — ${result.applied} change${result.applied === 1 ? '' : 's'}. New score ${result.summary.score}.`,
    });
  };

  const handleFixFailed = (message: string) => {
    setBanner({
      tone: 'error',
      message: `Auto-resolve not saved — the layout is unchanged. ${message}`,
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
      setBanner({ tone: 'info', message: 'Auto-resolve reverted — the previous layout is restored.' });
    } catch (err) {
      setBanner({ tone: 'error', message: err instanceof Error ? err.message : 'Could not undo the auto-resolve.' });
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
          config: p.AsstP_Config ?? null,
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

  // The stored project score is a valid reading too: opening Violations must
  // show the last result without requiring another Re-check.
  const complianceScore = summary?.score ?? project?.Proj_ComplianceScore ?? null;
  const scoreIncomplete = summary?.assessment_complete === false;
  const scorePercent = complianceScore == null ? 0 : Math.max(0, Math.min(100, complianceScore));
  const scoreRingRadius = 22;
  const scoreRingCircumference = 2 * Math.PI * scoreRingRadius;
  const scoreRingOffset = scoreRingCircumference * (1 - scorePercent / 100);
  const scoreRingColor = scorePercent >= 70 ? '#1E8E5A' : scorePercent >= 40 ? '#E0A82E' : '#D33B3B';

  const selectedViolation = selectedViolationId != null ? activeViolations.find((v) => v.Vltn_ID === selectedViolationId) ?? null : null;

  const scale = containerWidth > 0 ? Math.min((containerWidth - 32) / venueWidth, planHeight / venueHeight) : 16;

  // Popover anchoring — the pin tip is at (pad + x·scale) in the SVG; the SVG
  // is centred in the plan canvas box.
  const svgWidth = venueWidth * scale + 20;
  const svgHeight = venueHeight * scale + 20;
  const originX = containerWidth > 0 ? (containerWidth - svgWidth) / 2 + 10 : 10;
  const originY = (planHeight - svgHeight) / 2 + 10;
  const popoverWidth = containerWidth > 0 ? Math.min(236, containerWidth - 24) : 236;
  const popoverPos =
    selectedViolation && selectedViolation.Vltn_X != null && selectedViolation.Vltn_Y != null
      ? (() => {
          const px = originX + (selectedViolation.Vltn_X as number) * scale;
          const py = originY + (selectedViolation.Vltn_Y as number) * scale;
          const left = Math.min(Math.max(px - 110, 8), Math.max(8, containerWidth - popoverWidth - 8));
          let top = py - popoverHeight - 30;
          if (top < 8) top = Math.min(py + 18, planHeight - popoverHeight - 8);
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
  const articles = useAppSelector((state) => state.kb.articles);

  const [referenceRuleId, setReferenceRuleId] = useState<number | null>(null);
  const [referenceArticleId, setReferenceArticleId] = useState<number | null>(null);

  // Citations open the provision itself. The reference list is loaded once
  // here when the reporter has not visited Codes yet; a failed load simply
  // leaves the citation plain.
  useEffect(() => {
    if (articlesStatus === 'idle') dispatch(fetchArticles());
  }, [articlesStatus, dispatch]);

  const openRule = (ruleId: number) => {
    setReferenceArticleId(null);
    setReferenceRuleId(ruleId);
  };

  /** Where a citation points: its article, else the rule behind it. */
  const openCitation = (citation: NlpQueryCitation) => {
    if (citation.article_id != null) {
      setReferenceRuleId(null);
      setReferenceArticleId(citation.article_id);
      return;
    }
    const ruleId = citation.rule_id
      ?? rules.find((rule) => citation.metric && rule.Frcode_Metric === citation.metric)?.Frcode_ID;
    if (ruleId != null) openRule(ruleId);
  };

  const referenceRule = useMemo(() => {
    if (referenceRuleId != null) {
      return rules.find((r) => r.Frcode_ID === referenceRuleId) || ruleFor.get(referenceRuleId);
    }
    if (referenceArticleId != null) {
      const art = articles.find((a) => a.FrcA_ID === referenceArticleId);
      if (art?.Frcode_ID != null) {
        return rules.find((r) => r.Frcode_ID === art.Frcode_ID) || ruleFor.get(art.Frcode_ID);
      }
    }
    return undefined;
  }, [referenceRuleId, referenceArticleId, rules, ruleFor, articles]);

  const referenceArticle = useMemo(() => {
    if (referenceArticleId != null) {
      return articles.find((a) => a.FrcA_ID === referenceArticleId);
    }
    if (referenceRuleId != null) {
      return articles.find((a) => a.Frcode_ID === referenceRuleId);
    }
    return undefined;
  }, [referenceArticleId, referenceRuleId, articles]);

  const referenceCheck = useMemo(() => {
    if (!summary?.checks || (!referenceRule && !referenceArticle)) return undefined;
    const ruleId = referenceRule?.Frcode_ID;
    const metric = referenceRule?.Frcode_Metric || referenceArticle?.FrcA_Metric;
    return summary.checks.find(
      (c) => (ruleId != null && c.rule_id === String(ruleId)) || (metric && c.metric === metric)
    );
  }, [summary, referenceRule, referenceArticle]);

  const violationGroups = useMemo<ViolationGroup[]>(() => {
    const groups = new Map<string, ViolationGroup>();
    activeViolations.forEach((violation) => {
      const rule = violation.Frcode_ID != null ? ruleFor.get(violation.Frcode_ID) : undefined;
      const ruleTitle = rule?.Frcode_Title || 'Rule';
      const key = violation.Frcode_ID != null ? `rule-${violation.Frcode_ID}` : `other-${ruleTitle}`;
      const existing = groups.get(key);
      if (existing) {
        existing.items.push(violation);
        if (violation.Vltn_Severity === 'critical') existing.severity = 'critical';
      } else {
        groups.set(key, { key, ruleTitle, severity: violation.Vltn_Severity, items: [violation] });
      }
    });
    return [...groups.values()].sort((a, b) => {
      const severity = (a.severity === 'critical' ? 0 : 1) - (b.severity === 'critical' ? 0 : 1);
      return severity || a.ruleTitle.localeCompare(b.ruleTitle);
    });
  }, [activeViolations, ruleFor]);

  const ruleChecks = useMemo(() => {
    const checks = summary?.checks ?? [];
    const filtered = checks.filter((check) => {
      if (ruleFilter === 'all') return true;
      if (ruleFilter === 'flagged') return check.status === 'fail';
      if (ruleFilter === 'review') return check.status === 'warn' || check.status === 'not_evaluated';
      return check.status === 'pass';
    });
    return [...filtered].sort((a, b) => CHECK_RANK[a.status] - CHECK_RANK[b.status]);
  }, [ruleFilter, summary]);

  const listTabOptions = useMemo<ChipOption<ListTab>[]>(() => [
    { value: 'violations', label: `Findings (${activeViolations.length})` },
    { value: 'rules', label: `Rule (${summary?.checks.length ?? 0})` },
  ], [activeViolations.length, summary?.checks.length]);

  useEffect(() => {
    if (groupsInitialized.current || violationGroups.length === 0) return;
    groupsInitialized.current = true;
    setExpandedGroupKeys([violationGroups[0].key]);
  }, [violationGroups]);

  // Selecting a pin (or “View on plan”) brings its row into view. The row can
  // be inside a collapsed rule group, so open that group first and wait for
  // the row/group offsets to settle.
  useEffect(() => {
    if (selectedViolationId == null) return undefined;
    const group = violationGroups.find((item) => item.items.some((violation) => violation.Vltn_ID === selectedViolationId));
    if (!group) return undefined;
    setListTab('violations');
    setExpandedGroupKeys((current) => current.includes(group.key) ? current : [...current, group.key]);
    const timer = setTimeout(() => {
      const row = rowRefs.current[selectedViolationId] as {
        measureLayout?: (
          target: unknown,
          onSuccess: (x: number, y: number) => void,
          onFailure?: () => void
        ) => void;
      } | undefined;
      const scroll = rightScrollRef.current as unknown as {
        getInnerViewNode?: () => unknown;
        scrollTo: (options: { y: number; animated: boolean }) => void;
      } | null;
      if (!row?.measureLayout || !scroll) return;
      const inner = scroll.getInnerViewNode?.() ?? scroll;
      row.measureLayout(inner, (_x, y) => {
        scroll.scrollTo({ y: Math.max(0, y - 8), animated: true });
      }, () => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [selectedViolationId, violationGroups]);

  const toggleGroup = (key: string) => {
    setExpandedGroupKeys((current) => current.includes(key) ? current.filter((item) => item !== key) : [...current, key]);
  };

  const toggleViolation = (id: number) => {
    setExpandedViolationIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };

  const askAi = (violation: ViolationOut) => {
    setAiQuestion(`Why is this a violation, and how can I fix it? ${violation.Vltn_Description}`);
    setChatOpen(true);
  };

  const recheck = (
    <TouchableOpacity
      onPress={() => runAudit(true)}
      disabled={checking}
      style={{ backgroundColor: palette.blue }}
      className={`rounded-lg px-3 py-2 ${checking ? 'opacity-60' : ''}`}
    >
      {checking && !auditBusy ? (
        <ActivityIndicator color="#fff" size="small" />
      ) : (
        <AppText variant="body-bold" className="text-[12px] text-white">
          {project?.Proj_LastCheckedAt ? 'Re-check' : 'Run check'}
        </AppText>
      )}
    </TouchableOpacity>
  );

  const toolbar = (
    <View className="flex-row gap-2" style={{ height: TOOLBAR_HEIGHT }}>
      <ActionToolbarButton
        icon={<IconShield size={16} color={palette.blue} />}
        label="Validate"
        hint={focusMode ? 'Highlighting clearance pins' : 'Exit width, aisle, clearance'}
        active={focusMode != null}
        onPress={handleClearance}
        disabled={checking}
      />
      <ActionToolbarButton
        icon={<IconChart size={16} color={palette.blue} />}
        label="Egress"
        hint={traceOn ? 'Showing farthest walk' : 'Farthest walkable route'}
        active={traceOn}
        onPress={handleTrace}
        disabled={checking}
      />
      <ActionToolbarButton
        icon={<IconThunder size={16} color="#FFFFFF" />}
        label="Auto-Resolve"
        hint={isPremium ? 'Preview every change' : 'Premium feature'}
        filled
        disabled={!isPremium}
        onPress={() => {
          if (!isPremium) {
            setBanner({ tone: 'info', message: 'Auto-Resolve is a Premium feature — upgrade in Settings to unlock it.' });
            return;
          }
          setFixOpen(true);
        }}
        lock={!isPremium}
      />
      <ActionToolbarButton
        icon={auditBusy ? <ActivityIndicator size="small" color={palette.blue} /> : <IconDownload size={16} color={palette.blue} />}
        label="RA 9514"
        hint={isPremium ? 'Generate and share' : 'Premium feature'}
        disabled={!isPremium || auditBusy}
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
  );

  const bannerNode = banner ? <Banner tone={banner.tone} message={banner.message} onDismiss={() => setBanner(null)} /> : null;

  const planNode = (
    <Card className="overflow-hidden p-2">
      <View pointerEvents="none" style={{ position: 'absolute', top: 4, left: 6, zIndex: 20 }}>
        <AppText variant="mono" tone="soft" className="text-[9px] uppercase tracking-[0.12em]">PLAN</AppText>
      </View>
      {currentReview ? (
        <TouchableOpacity
          onPress={() => { setReview(null); setFocusMode(null); setTraceOn(false); }}
          style={{ position: 'absolute', top: 4, right: 6, zIndex: 20 }}
          accessibilityRole="button"
          accessibilityLabel="Close review"
        >
          <AppText variant="body-semibold" tone="blue" className="text-[10.5px]">Close review</AppText>
        </TouchableOpacity>
      ) : null}
      <View
          style={{ height: planHeight }}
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

          {containerWidth > 0 && project ? (
            <View
              style={{ position: 'absolute', bottom: 8, left: 8 }}
              className="z-10 flex-row items-center gap-2 rounded-full border border-venflo-border bg-white px-2 py-1"
            >
              <View className="flex-row items-center gap-1">
                <View className="h-1.5 w-1.5 rounded-full bg-venflo-red" />
                <AppText tone="soft" className="text-[9.5px]">Critical</AppText>
              </View>
              <View className="flex-row items-center gap-1">
                <View className="h-1.5 w-1.5 rounded-full bg-venflo-accent" />
                <AppText tone="soft" className="text-[9.5px]">Warning</AppText>
              </View>
            </View>
          ) : null}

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
                <IconWarning size={13} color={selectedViolation.Vltn_Severity === 'critical' ? '#D33B3B' : '#9A6B00'} />
                <AppText variant="body-bold" className="flex-1 text-[12px]" style={{ color: selectedViolation.Vltn_Severity === 'critical' ? '#D33B3B' : '#9A6B00' }}>
                  {selectedViolation.Vltn_Severity === 'critical' ? 'Critical' : 'Warning'} Violation
                </AppText>
                <TouchableOpacity onPress={() => setSelectedViolationId(null)} hitSlop={8} accessibilityLabel="Close violation details">
                  <IconX size={13} color="#6B7280" />
                </TouchableOpacity>
              </View>
              <AppText tone="soft" className="mt-1.5 text-[11.5px] leading-relaxed">{selectedViolation.Vltn_Description}</AppText>
              {selectedViolation.Frcode_ID != null && ruleFor.get(selectedViolation.Frcode_ID) ? (
                <TouchableOpacity onPress={() => openRule(selectedViolation.Frcode_ID as number)} className="mt-2">
                  <AppText variant="body-bold" tone="blue" className="text-[11.5px]">
                    See Rule ({ruleFor.get(selectedViolation.Frcode_ID)?.Frcode_Section || 'RA 9514'}) â†’
                  </AppText>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                onPress={() => handleResolveViolation(selectedViolation.Vltn_ID)}
                disabled={resolvingId === selectedViolation.Vltn_ID}
                className={`mt-2 items-center rounded-md border border-venflo-green/30 bg-venflo-green-tint py-1.5 ${resolvingId === selectedViolation.Vltn_ID ? 'opacity-60' : ''}`}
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
            <AppText variant="body-semibold" tone="blue" className="text-[10.5px]">Clearance focus — dimmed pins are other rule types</AppText>
          </View>
        ) : null}
    </Card>
  );

  const detailsNode = (
    <>
      {analysisStale && <View accessibilityLiveRegion="polite" className="mt-3 rounded-lg bg-venflo-accent-light p-3"><AppText className="text-[12px]" style={{ color: '#9A6B00' }}>The layout or check inputs changed. Run a clearance review or egress trace to see current results.</AppText></View>}
      {currentReview && <ComplianceReviews review={currentReview} rules={rules} onClose={() => { setReview(null); setFocusMode(null); setTraceOn(false); }} />}
      {project && <OccupancyReview project={project} summary={summary} checking={checking} onUpdated={() => runAudit(true)} />}
      {appliedFix ? (
        <TouchableOpacity onPress={handleUndoFix} disabled={checking} className="mt-3 flex-row items-center justify-center gap-1.5 rounded-xl border border-venflo-border bg-white py-2.5">
          <AppText variant="body-semibold" tone="blue" className="text-[12px]">Undo the {appliedFix.applied}-change auto-resolve</AppText>
        </TouchableOpacity>
      ) : null}
    </>
  );

  const summaryNode = (
    <Card className="p-3">
      <View className="flex-row items-start justify-between gap-2">
        <View className="min-w-0 flex-1">
          <View className="flex-row flex-wrap items-center gap-2">
            <AppText variant="body-bold" className="text-[14px]">Compliance summary</AppText>
            {summary?.assessment_complete === false ? (
              <AppText variant="body-bold" className="text-[10px] uppercase tracking-[0.05em]" style={{ color: '#9A6B00' }}>Assessment incomplete</AppText>
            ) : null}
          </View>
          <AppText tone="soft" className="mt-1 text-[10.5px]">
            {project?.Proj_LastCheckedAt ? `Last checked ${formatDateTime(project.Proj_LastCheckedAt, prefs)}` : 'Never checked'}
          </AppText>
        </View>
        {recheck}
      </View>

      <View className="mt-2 flex-row gap-2">
        <View className="flex-1 rounded-lg bg-venflo-gray-50 p-2">
          <AppText tone="soft" className="text-[9.5px] uppercase tracking-[0.08em]">Findings</AppText>
          <View className="mt-1.5 flex-row gap-2">
            <SummaryMetric label="Critical" value={critical} color="#D33B3B" />
            <SummaryMetric label="Warnings" value={moderate} color="#9A6B00" />
          </View>
        </View>
        <View className="flex-1 rounded-lg bg-venflo-gray-50 p-2">
          <AppText tone="soft" className="text-[9.5px] uppercase tracking-[0.08em]">Rules</AppText>
          <View className="mt-1.5 flex-row items-center gap-1.5">
            <AppText variant="body-bold" className="text-[12px]" style={{ color: '#1E8E5A' }}>
              {passed == null ? '—' : passed} of {totalChecks == null ? '—' : totalChecks} passed
            </AppText>
          </View>
        </View>
      </View>

      <SummaryBar critical={critical} warning={moderate} passed={passed ?? 0} />
    </Card>
  );

  const scoreNode = (
    <Card className="mb-2 p-3">
      <View className="flex-row items-center gap-3">
        <View style={{ width: 52, height: 52, alignItems: 'center', justifyContent: 'center' }}>
          {checking ? (
            <ActivityIndicator size="small" color={palette.blue} />
          ) : (
            <Svg width={52} height={52} viewBox="0 0 52 52">
              <Circle cx="26" cy="26" r={scoreRingRadius} stroke="#E2E5EE" strokeWidth={5} fill="none" />
              <Circle
                cx="26"
                cy="26"
                r={scoreRingRadius}
                stroke={scoreRingColor}
                strokeWidth={5}
                fill="none"
                strokeLinecap="round"
                strokeDasharray={`${scoreRingCircumference} ${scoreRingCircumference}`}
                strokeDashoffset={scoreRingOffset}
                transform="rotate(-90 26 26)"
              />
            </Svg>
          )}
          {!checking ? (
            <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' }}>
              <AppText variant="body-bold" style={{ fontSize: 11.5, color: palette.blue }}>
                {complianceScore == null ? '—' : `${Math.round(complianceScore)}%`}
              </AppText>
            </View>
          ) : null}
        </View>

        <View style={{ flex: 1, minWidth: 0 }}>
          <View className="flex-row flex-wrap items-center gap-1.5">
            <AppText variant="body-bold" style={{ fontSize: 10, letterSpacing: 0.5, textTransform: 'uppercase', color: '#64748B' }}>
              Safety Compliance Score
            </AppText>
            {checking ? (
              <View className="rounded-full px-1.5 py-0.5" style={{ backgroundColor: palette.blueTint }}>
                <AppText variant="body-semibold" style={{ fontSize: 9.5, color: palette.blue }}>
                  Updating…
                </AppText>
              </View>
            ) : null}
          </View>
          <AppText variant="body-bold" style={{ marginTop: 2, fontSize: 12.5, color: '#0F172A' }}>
            {scoreIncomplete
              ? 'Assessment incomplete'
              : complianceScore == null
                ? 'Not checked yet'
                : `${Math.round(complianceScore)}% — Overall layout & space compliance`}
          </AppText>
        </View>
      </View>
    </Card>
  );

  const autoCheckRow = (
    <View className="mb-2 flex-row items-start justify-between gap-2 border-b border-venflo-border bg-white px-3 py-2">
      <View className="min-w-0 flex-1">
        <AppText variant="body-semibold" className="text-[11.5px] leading-snug">Run Real-Time Compliance Auditing</AppText>
        <AppText tone="soft" className="mt-0.5 text-[10px] leading-snug">Automatically check this project when you open Violations</AppText>
      </View>
      <Switch
        value={auditorEnabled}
        onValueChange={setAuditorEnabled}
        disabled={auditorSaving}
        trackColor={{ true: palette.blue, false: '#CDD1DC' }}
        accessibilityLabel="Run Real-Time Compliance Auditing"
      />
    </View>
  );

  const listNode = (
    <View className="mt-3">
      <View className="w-full">
        <SegmentedControl options={listTabOptions} value={listTab} onChange={setListTab} />
      </View>
      {listTab === 'violations' ? (
        <View className="mt-2">
          {activeViolations.length === 0 ? (
            <EmptyState title="No active violations" body="Everything on record is resolved, or no check has found a breach. Re-check to validate the current layout." />
          ) : (
            <View>
              {violationGroups.map((group) => {
                const expanded = expandedGroupKeys.includes(group.key);
                const isCritical = group.severity === 'critical';
                const accent = isCritical ? '#D33B3B' : '#9A6B00';
                return (
                  <View key={group.key} className="mb-2">
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityState={{ expanded }}
                      onPress={() => toggleGroup(group.key)}
                      className={`flex-row items-center gap-2 rounded-lg px-2.5 py-2 ${isCritical ? 'bg-venflo-red-tint' : 'bg-venflo-accent-light'}`}
                    >
                      <IconWarning size={13} color={accent} />
                      <AppText variant="body-semibold" numberOfLines={1} className="min-w-0 flex-1 text-[11.5px]" style={{ color: accent }}>
                        {group.ruleTitle}
                      </AppText>
                      <View className="min-w-[20px] items-center rounded-full bg-white/70 px-1.5 py-0.5">
                        <AppText variant="mono" className="text-[9px]" style={{ color: accent }}>{group.items.length}</AppText>
                      </View>
                      {expanded ? <IconChevronDown size={14} color={accent} /> : <IconChevronRight size={14} color={accent} />}
                    </TouchableOpacity>
                    {expanded ? (
                      <View className="mt-1 gap-1.5">
                        {group.items.map((violation) => {
                          const selected = violation.Vltn_ID === selectedViolationId;
                          const messageExpanded = expandedViolationIds.includes(violation.Vltn_ID);
                          return (
                            <View
                              key={violation.Vltn_ID}
                              ref={(node) => { rowRefs.current[violation.Vltn_ID] = node; }}
                              style={selected ? { borderColor: '#1A2B6D' } : undefined}
                              className={`rounded-lg border bg-white p-2.5 ${selected ? 'border-venflo-blue' : 'border-venflo-border'}`}
                            >
                              <Pressable onPress={() => toggleViolation(violation.Vltn_ID)} accessibilityRole="button" accessibilityState={{ expanded: messageExpanded }}>
                                <AppText tone="soft" numberOfLines={messageExpanded ? undefined : 2} className="text-[11.5px] leading-relaxed">
                                  {violation.Vltn_Description}
                                </AppText>
                              </Pressable>
                              <View className="mt-2 flex-row items-center gap-4">
                                <TouchableOpacity onPress={() => setSelectedViolationId(violation.Vltn_ID)} accessibilityRole="link">
                                  <AppText variant="body-bold" tone="blue" className="text-[11px]">View on plan</AppText>
                                </TouchableOpacity>
                                {violation.Frcode_ID != null && (
                                  <TouchableOpacity onPress={() => openRule(violation.Frcode_ID as number)} accessibilityRole="link">
                                    <AppText variant="body-bold" tone="blue" className="text-[11px]">See Reference</AppText>
                                  </TouchableOpacity>
                                )}
                                <TouchableOpacity onPress={() => askAi(violation)} accessibilityRole="link">
                                  <AppText variant="body-bold" tone="blue" className="text-[11px]">Ask AI</AppText>
                                </TouchableOpacity>
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          )}
        </View>
      ) : (
        <View className="mt-2">
          <View className="flex-row gap-1">
            {RULE_FILTERS.map((option) => {
              const active = option.value === ruleFilter;
              return (
                <TouchableOpacity
                  key={option.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => setRuleFilter(option.value)}
                  style={{
                    flex: 1,
                    backgroundColor: active ? palette.blue : '#FFFFFF',
                    borderColor: active ? palette.blue : '#E2E5EE',
                  }}
                  className="min-h-[36px] items-center justify-center rounded-full border px-1 py-1"
                >
                  <AppText
                    variant="body-semibold"
                    numberOfLines={1}
                    className="text-[9.5px]"
                    style={{ color: active ? '#FFFFFF' : '#6B7280' }}
                  >
                    {option.label}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>
          {ruleChecks.length === 0 ? (
            <AppText tone="soft" className="mt-3 text-[12px]">
              {summary ? 'No checks match this filter.' : (checking ? 'Running the compliance engine…' : 'Run a re-check to see the rule-by-rule verdict.')}
            </AppText>
          ) : (
            <View className="mt-2">
              {ruleChecks.map((check) => {
                const ruleId = typeof check.rule_id === 'number' ? check.rule_id : Number(check.rule_id);
                const canOpen = Number.isFinite(ruleId) && ruleId > 0;
                return (
                  <RuleCheckRow
                    key={`${check.rule_id}-${check.metric}`}
                    check={check}
                    onPress={canOpen ? () => openRule(ruleId) : undefined}
                  />
                );
              })}
            </View>
          )}
        </View>
      )}
    </View>
  );

  const rightNode = <>{scoreNode}{autoCheckRow}{summaryNode}{listNode}</>;

  const scrollCommon = {
    paddingBottom: scrollBottomPadding,
    paddingTop: 8,
  } as const;

  return (
    <ProjectShell projectId={projectId} active="compliance">
      <View style={{ flex: 1 }} onLayout={(e) => setContentHeight(e.nativeEvent.layout.height)}>
        {landscape ? (
          <View style={{ flex: 1, flexDirection: 'row' }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <ScrollView
                className="flex-1"
                automaticallyAdjustKeyboardInsets
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ ...scrollCommon, paddingLeft: safeLeft, paddingRight: 12, gap: 8 }}
              >
                {bannerNode}
                {toolbar}
                {planNode}
                {detailsNode}
              </ScrollView>
            </View>
            <View style={{ width: PANEL_WIDTH, borderLeftWidth: 1, borderLeftColor: '#E2E5EE', flexDirection: 'column' }}>
              <ScrollView
                ref={rightScrollRef}
                className="flex-1"
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ ...scrollCommon, paddingLeft: 12, paddingRight: safeRight }}
              >
                {rightNode}
              </ScrollView>
            </View>
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            <ScrollView
              ref={rightScrollRef}
              className="flex-1"
              automaticallyAdjustKeyboardInsets
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ ...scrollCommon, paddingLeft: safeLeft, paddingRight: safeRight, gap: 8 }}
            >
              {bannerNode}
              {toolbar}
              {planNode}
              {detailsNode}
              {rightNode}
            </ScrollView>
          </View>
        )}

        <FloatingFireCodeBot
          projectId={projectId}
          open={chatOpen}
          onOpen={() => setChatOpen(true)}
          onClose={() => setChatOpen(false)}
          onOpenCitation={openCitation}
          question={aiQuestion}
          onQuestionHandled={() => setAiQuestion('')}
        />
      </View>

      <AutoResolveSheet
        projectId={projectId}
        visible={fixOpen}
        onClose={() => setFixOpen(false)}
        onApplied={handleFixApplied}
        onApplyFailed={handleFixFailed}
      />

      <ReferenceOverlayModal
        visible={referenceRuleId != null || referenceArticleId != null}
        onClose={() => {
          setReferenceRuleId(null);
          setReferenceArticleId(null);
        }}
        rule={referenceRule}
        article={referenceArticle}
        check={referenceCheck}
      />
    </ProjectShell>
  );
}

function SummaryMetric({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View className="flex-row items-center gap-1">
      <AppText variant="body-bold" className="text-[12px]" style={{ color }}>{value}</AppText>
      <AppText tone="soft" className="text-[9.5px]">{label}</AppText>
    </View>
  );
}

function SummaryBar({ critical, warning, passed }: { critical: number; warning: number; passed: number }) {
  const total = critical + warning + passed;
  return (
    <View className="mt-1.5 h-1.5 flex-row overflow-hidden rounded-full bg-venflo-gray-200">
      {total > 0 ? (
        <>
          {critical > 0 ? <View style={{ flex: critical, backgroundColor: '#D33B3B' }} /> : null}
          {warning > 0 ? <View style={{ flex: warning, backgroundColor: '#E0A82E' }} /> : null}
          {passed > 0 ? <View style={{ flex: passed, backgroundColor: '#1E8E5A' }} /> : null}
        </>
      ) : null}
    </View>
  );
}

function RuleCheckRow({ check, onPress }: { check: ComplianceCheckItem; onPress?: () => void }) {
  const color = checkColor(check.status);
  const content = (
    <View className="mb-1.5 flex-row items-start gap-2 rounded-lg border border-venflo-border bg-white px-2.5 py-2">
      <View style={{ backgroundColor: color }} className="mt-1.5 h-2 w-2 rounded-full" />
      <View className="min-w-0 flex-1">
        <View className="flex-row items-center gap-2">
          <AppText variant="body-semibold" numberOfLines={1} ellipsizeMode="tail" className="min-w-0 flex-1 text-[12px]">{check.title}</AppText>
          <AppText variant="mono" numberOfLines={1} style={{ color, flexShrink: 0 }} className="text-[9px] uppercase tracking-[0.08em]">
            {CHECK_LABELS[check.status]}
          </AppText>
        </View>
        <AppText tone="soft" numberOfLines={1} className="mt-0.5 text-[10.5px]">{check.detail}</AppText>
      </View>
    </View>
  );

  if (onPress) {
    return (
      <TouchableOpacity onPress={onPress} activeOpacity={0.7} accessibilityRole="button">
        {content}
      </TouchableOpacity>
    );
  }
  return content;
}

function ActionToolbarButton({
  icon,
  label,
  hint,
  filled,
  active,
  disabled,
  onPress,
  lock,
}: {
  icon: ReactNode;
  label: string;
  hint: string;
  filled?: boolean;
  active?: boolean;
  disabled?: boolean;
  onPress: () => void;
  lock?: boolean;
}) {
  const { palette } = useTheme();
  const labelColor = filled ? '#FFFFFF' : active ? palette.blue : '#1B1D29';
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityHint={hint}
      accessibilityState={{ disabled: Boolean(disabled), selected: Boolean(active) }}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.85}
      style={{
        flex: 1,
        minWidth: 0,
        height: TOOLBAR_HEIGHT,
        justifyContent: 'center',
        paddingHorizontal: 8,
        backgroundColor: filled ? palette.blue : active ? '#EAF0FF' : '#FFFFFF',
        borderColor: filled ? 'transparent' : active ? palette.blue : '#E2E5EE',
      }}
      className={`flex-row items-center gap-1 rounded-full border ${disabled ? 'opacity-60' : ''}`}
    >
      {icon}
      <AppText variant="body-semibold" numberOfLines={1} className="min-w-0 text-[11.5px]" style={{ color: labelColor }}>{label}</AppText>
      {lock ? <IconLock size={11} color={filled ? '#FFFFFF' : '#6B7280'} /> : null}
    </TouchableOpacity>
  );
}


