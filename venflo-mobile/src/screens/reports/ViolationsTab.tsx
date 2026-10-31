import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { ProjectStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchRules, fetchViolations } from '../../store/complianceSlice';
import { generateAndShareReport } from '../../utils/reportExport';
import { formatDate, formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { useTheme } from '../../theme/ThemeProvider';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import Card from '../../components/Card';
import PremiumLock from '../../components/PremiumLock';
import PrimaryButton from '../../components/PrimaryButton';
import ScoreBadge from '../../components/ScoreBadge';
import SectionHeader from '../../components/SectionHeader';

interface ViolationsTabProps {
  projectId: number;
  isPremium: boolean;
}

type TabBanner = { tone: 'error' | 'success' | 'info'; message: string };

export default function ViolationsTab({ projectId, isPremium }: ViolationsTabProps) {
  const dispatch = useAppDispatch();
  const navigation = useNavigation<NativeStackNavigationProp<ProjectStackParamList>>();
  const prefs = useDateTimePrefs();
  const { palette } = useTheme();
  const project = useAppSelector(
    (state) => state.projects.projects.find((p) => p.Proj_ID === projectId) || state.projects.currentProject
  );
  const violations = useAppSelector((state) => state.compliance.violationsByProject[projectId]);
  const summary = useAppSelector((state) => state.compliance.lastCheckByProject[projectId]);
  const rules = useAppSelector((state) => state.compliance.rules);

  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<TabBanner | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadFailed(false);
    Promise.all([dispatch(fetchViolations(projectId)).unwrap(), dispatch(fetchRules()).unwrap()])
      .catch(() => {
        if (active) setLoadFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [dispatch, projectId, reloadKey]);

  const handleExportAudit = async () => {
    if (!isPremium) {
      setBanner({ tone: 'info', message: 'The RA 9514 report export is a Premium feature — upgrade in Settings to unlock it.' });
      return;
    }
    setBusy(true);
    setBanner(null);
    try {
      const result = await generateAndShareReport(projectId, {
        Rprt_Type: 'Compliance Audit',
        Rprt_Format: 'PDF',
      });
      setBanner({
        tone: 'success',
        message: result === 'cached' ? 'Report PDF saved to the app cache.' : 'Preliminary RA 9514 report generated and shared.',
      });
    } catch (err) {
      setBanner({ tone: 'error', message: err instanceof Error ? err.message : 'Could not generate the audit PDF.' });
    } finally {
      setBusy(false);
    }
  };

  const ruleFor = (frcodeId?: number | null) => rules.find((r) => r.Frcode_ID === frcodeId);
  const unresolved = (violations ?? []).filter((v) => !v.Vltn_ResolvedFlag);
  const unverified = (summary?.checks ?? []).filter((c) => c.status === 'warn' || c.status === 'not_evaluated');
  const fmtNum = (value?: number | null, suffix = '') =>
    value == null ? 'Not measured' : `${Math.round(value * 10) / 10}${suffix}`;

  return (
    <View>
      {banner ? <Banner tone={banner.tone} message={banner.message} onDismiss={() => setBanner(null)} /> : null}

      <Card className="mb-4 p-3.5">
        <AppText variant="body-semibold" className="text-[12px]">
          Planning assessment — not BFP certification.
        </AppText>
        <AppText tone="soft" className="mt-1 text-[11.5px] leading-snug">
          Produced by the RA 9514 rule engine from the current layout. Fire safety
          certification is issued solely by the Bureau of Fire Protection after inspection.
        </AppText>
      </Card>

      <SectionHeader title="Evaluated layout" />
      <Card className="p-4">
        <View className="flex-row items-center justify-between">
          <AppText tone="soft" variant="body-semibold" className="text-[11.5px]">
            Stored compliance score
          </AppText>
          {summary?.assessment_complete === false ? <AppText className="text-[12px]" style={{ color: '#9A6B00' }}>Assessment incomplete</AppText> : <ScoreBadge score={project?.Proj_ComplianceScore} size="sm" />}
        </View>
        <View className="mt-2 flex-row items-start justify-between gap-4">
          <AppText tone="soft" variant="body-semibold" className="text-[11.5px]">
            Last checked
          </AppText>
          <AppText variant="body-semibold" className="flex-1 text-right text-[11.5px]">
            {project?.Proj_LastCheckedAt ? formatDateTime(project.Proj_LastCheckedAt, prefs) : 'Never checked'}
          </AppText>
        </View>
        <View className="mt-2 flex-row items-start justify-between gap-4">
          <AppText tone="soft" variant="body-semibold" className="text-[11.5px]">
            Occupant load
          </AppText>
          <AppText variant="body-semibold" className="flex-1 text-right text-[11.5px]">
            {summary ? fmtNum(summary.occupant_load, ' persons') : 'Not measured'}
          </AppText>
        </View>
        <View className="mt-2 flex-row items-start justify-between gap-4">
          <AppText tone="soft" variant="body-semibold" className="text-[11.5px]">
            Occupancy classification
          </AppText>
          <AppText variant="body-semibold" className="flex-1 text-right text-[11.5px]">
            {summary?.occupancy_class_label || summary?.occupancy_class || project?.Proj_OccupancyClass || 'Not set'}
          </AppText>
        </View>
        {!summary ? (
          <AppText tone="soft" className="mt-3 text-[11px] leading-snug">
            Per-rule details and occupant-load measurements appear here after a compliance
            check is run in the full report.
          </AppText>
        ) : null}
      </Card>

      <SectionHeader title="Findings requiring correction" />
      {loading ? (
        <Card className="items-center p-5">
          <ActivityIndicator color={palette.blue} />
        </Card>
      ) : loadFailed ? (
        <Card className="p-5">
          <AppText variant="body-bold" className="text-[13px]">
            Could not load findings
          </AppText>
          <PrimaryButton
            label="Try again"
            variant="secondary"
            className="mt-3"
            onPress={() => setReloadKey((k) => k + 1)}
          />
        </Card>
      ) : unresolved.length === 0 ? (
        <Card className="p-4">
          <AppText tone="soft" className="text-[11.5px] leading-snug">
            No unresolved findings on record for this layout. Run a fresh check in the full
            report to re-evaluate after edits.
          </AppText>
        </Card>
      ) : (
        <Card>
          {unresolved.map((v, index) => {
            const rule = ruleFor(v.Frcode_ID);
            return (
              <View
                key={v.Vltn_ID}
                className={`px-4 py-3 ${index === unresolved.length - 1 ? '' : 'border-b border-venflo-border'}`}
              >
                <AppText
                  variant="body-bold"
                  tone={v.Vltn_Severity === 'critical' ? 'red' : 'amber'}
                  className="text-[11.5px]"
                >
                  {v.Vltn_Severity === 'critical' ? 'Critical' : 'Warning'} — {rule?.Frcode_Title || 'RA 9514 finding'}
                </AppText>
                <AppText className="mt-1 text-[12px] leading-snug">{v.Vltn_Description}</AppText>
                <View className="mt-1 flex-row flex-wrap gap-x-4">
                  <AppText variant="mono" tone="soft" className="text-[10px]">
                    {rule?.Frcode_Section || 'RA 9514 RIRR 2019'}
                  </AppText>
                  {v.Vltn_X != null && v.Vltn_Y != null ? (
                    <AppText variant="mono" tone="soft" className="text-[10px]">
                      at {v.Vltn_X}, {v.Vltn_Y} m
                    </AppText>
                  ) : null}
                  {v.Vltn_DetectedAt ? (
                    <AppText variant="mono" tone="soft" className="text-[10px]">
                      detected {formatDate(v.Vltn_DetectedAt, prefs)}
                    </AppText>
                  ) : null}
                </View>
              </View>
            );
          })}
        </Card>
      )}

      <SectionHeader title="Unverified checks" />
      <Card className="p-4">
        {summary ? (
          unverified.length === 0 ? (
            <AppText tone="soft" className="text-[11.5px] leading-snug">
              Every rule the engine evaluates produced a pass or fail result.
            </AppText>
          ) : (
            unverified.map((c) => (
              <AppText key={`${c.rule_id}-${c.title}`} tone="soft" className="text-[11.5px] leading-snug">
                • {c.title}: {c.detail}
              </AppText>
            ))
          )
        ) : (
          <AppText tone="soft" className="text-[11.5px] leading-snug">
            Per-rule verification appears here after a compliance check is run.
          </AppText>
        )}
      </Card>

      <SectionHeader title="Export" />
      <PrimaryButton
        label={busy ? 'Generating…' : 'Export RA 9514 report (PDF)'}
        busy={busy}
        disabled={busy || !isPremium}
        onPress={handleExportAudit}
        className="mb-3"
      />
      <PrimaryButton
        label="Open full compliance report"
        variant="secondary"
        onPress={() => navigation.navigate('ComplianceReport', { projectId })}
      />
      {!isPremium ? (
        <View className="mt-3">
          <PremiumLock message="The RA 9514 report export is a Premium feature — upgrade in Settings to unlock it." />
        </View>
      ) : null}
    </View>
  );
}
