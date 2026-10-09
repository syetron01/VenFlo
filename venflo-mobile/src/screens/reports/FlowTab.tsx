import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { ProjectStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchAnalytics, fetchRuns } from '../../store/simulationSlice';
import { generateAndShareReport } from '../../utils/reportExport';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { useTheme } from '../../theme/ThemeProvider';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import Card from '../../components/Card';
import EmptyState from '../../components/EmptyState';
import FilterChips from '../../components/FilterChips';
import MetricCard from '../../components/MetricCard';
import PremiumLock from '../../components/PremiumLock';
import PrimaryButton from '../../components/PrimaryButton';
import SectionHeader from '../../components/SectionHeader';

interface FlowTabProps {
  projectId: number;
  isPremium: boolean;
}

type TabBanner = { tone: 'error' | 'success' | 'info'; message: string };

/* Zone-fallback caveat names, matching the planner-facing copy: a fallback
 * food/booth/stage zone means the layout had no asset of that role. */
const FALLBACK_ZONE_NAMES: Record<string, string> = { food: 'buffet', booth: 'booth', stage: 'stage' };

export default function FlowTab({ projectId, isPremium }: FlowTabProps) {
  const dispatch = useAppDispatch();
  const navigation = useNavigation<NativeStackNavigationProp<ProjectStackParamList>>();
  const prefs = useDateTimePrefs();
  const { palette } = useTheme();
  const runs = useAppSelector((state) => state.simulation.runsByProject[projectId]);
  const simStatus = useAppSelector((state) => state.simulation.status);
  const simError = useAppSelector((state) => state.simulation.error);
  const analyticsByRun = useAppSelector((state) => state.simulation.analyticsByRun);

  const [runValue, setRunValue] = useState('');
  const [busy, setBusy] = useState<'csv' | 'pdf' | null>(null);
  const [banner, setBanner] = useState<TabBanner | null>(null);

  const completed = (runs ?? []).filter((r) => r.has_analytics);

  useEffect(() => {
    if (isPremium) dispatch(fetchRuns(projectId));
  }, [dispatch, projectId, isPremium]);

  useEffect(() => {
    if (completed.length > 0 && !completed.some((r) => String(r.Sim_ID) === runValue)) {
      setRunValue(String(completed[0].Sim_ID));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runs, runValue]);

  const runId = runValue ? Number(runValue) : null;

  useEffect(() => {
    if (runId != null && !analyticsByRun[runId]) dispatch(fetchAnalytics(runId));
  }, [dispatch, runId, analyticsByRun]);

  const analytics = runId != null ? analyticsByRun[runId] : undefined;
  const selectedRun = completed.find((r) => r.Sim_ID === runId) ?? null;

  const handleExport = async (format: 'CSV' | 'PDF') => {
    if (!isPremium || runId == null) return;
    setBusy(format === 'CSV' ? 'csv' : 'pdf');
    setBanner(null);
    try {
      const result = await generateAndShareReport(projectId, {
        Rprt_Type: 'Flow Analytics',
        Rprt_Format: format,
        Sim_ID: runId,
      });
      setBanner({
        tone: 'success',
        message: result === 'cached' ? 'Report saved to the app cache.' : 'Report generated and shared.',
      });
    } catch (err) {
      setBanner({ tone: 'error', message: err instanceof Error ? err.message : 'Could not generate the report.' });
    } finally {
      setBusy(null);
    }
  };

  if (!isPremium) {
    return (
      <View>
        <PremiumLock message="Flow analytics is a Premium feature — heatmaps, crowd status, and simulation reports unlock with the full engine." />
        <AppText tone="soft" className="mt-3 text-[11.5px] leading-snug">
          Free accounts can still view project statistics and the compliance report.
        </AppText>
      </View>
    );
  }

  if (completed.length === 0) {
    if (runs === undefined && simStatus === 'failed') {
      return (
        <Card className="p-5">
          <AppText variant="body-bold" className="text-[13px]">
            Could not load simulation runs
          </AppText>
          <AppText tone="soft" className="mt-1 text-[11.5px] leading-snug">
            {simError || 'The server did not answer. Check your connection and try again.'}
          </AppText>
          <PrimaryButton
            label="Try again"
            variant="secondary"
            className="mt-3"
            onPress={() => dispatch(fetchRuns(projectId))}
          />
        </Card>
      );
    }
    if (runs === undefined) {
      return (
        <Card className="items-center p-5">
          <ActivityIndicator color={palette.blue} />
        </Card>
      );
    }
    return (
      <View>
        <EmptyState
          title="No completed simulation run"
          body="A flow analytics report can only be generated from a completed simulation run. Run a phase in Simulation first."
        />
        <PrimaryButton
          label="Go to Simulation"
          className="mt-3"
          onPress={() => navigation.navigate('Simulation', { projectId })}
        />
      </View>
    );
  }

  const fmtNum = (value?: number | null, suffix = '') =>
    value == null ? 'Not measured' : `${Math.round(value * 10) / 10}${suffix}`;
  const rset = analytics?.Far_Rset ?? null;
  const aset = analytics?.Far_Aset ?? null;

  /* Stored phase names are rendered verbatim; the only era-aware copy is the
   * RSET hint, where the legacy `Event Close` label must keep its own name. */
  const phaseName = analytics?.phase || selectedRun?.Sim_EventPhase || '';
  const evacuationLabel = phaseName === 'Event Close' ? 'Event Close' : 'Evacuation';

  const fallbackZones = Object.entries(analytics?.zone_sources ?? {})
    .filter(([zone, source]) => source === 'fallback' && zone in FALLBACK_ZONE_NAMES)
    .map(([zone]) => FALLBACK_ZONE_NAMES[zone] ?? zone);

  const limitations = [
    analytics?.requested_occupancy != null &&
    analytics.agent_count != null &&
    analytics.agent_count < analytics.requested_occupancy
      ? `Only ${analytics.agent_count} of ${analytics.requested_occupancy} occupants were simulated.`
      : null,
    fallbackZones.length
      ? `No ${fallbackZones.join('/')} asset placed — a default position was used for that zone.`
      : null,
    analytics?.ejected_count
      ? `${analytics.ejected_count} agent(s) were lost to the venue geometry.`
      : null,
    analytics?.spawn_failed_count
      ? `${analytics.spawn_failed_count} agent(s) could not be placed in the venue.`
      : null,
    analytics?.unseated_count
      ? `${analytics.unseated_count} occupant(s) had no seat and were simulated standing.`
      : null,
    analytics?.Far_Aset != null
      ? `ASET uses the '${analytics.aset_model ?? 'unspecified'}' model, a placeholder function of floor area, not a fire model.`
      : null,
  ].filter(Boolean) as string[];

  return (
    <View>
      {banner ? <Banner tone={banner.tone} message={banner.message} onDismiss={() => setBanner(null)} /> : null}

      <SectionHeader title="Completed run" />
      <FilterChips
        options={completed.map((r) => ({
          label: `${r.Sim_EventPhase}${r.Sim_RunAt ? ` · ${formatDateTime(r.Sim_RunAt, prefs)}` : ''}`,
          value: String(r.Sim_ID),
        }))}
        value={runValue}
        onChange={setRunValue}
      />

      {!analytics ? (
        <Card className="mt-3 items-center p-5">
          <ActivityIndicator color={palette.blue} />
        </Card>
      ) : (
        <>
          <SectionHeader title="Configuration" />
          <Card className="p-4">
            <View className="flex-row items-start justify-between gap-4 py-1.5">
              <AppText tone="soft" variant="body-semibold" className="text-[11.5px]">Phase</AppText>
              <AppText variant="body-semibold" className="flex-1 text-right text-[11.5px]">
                {analytics.phase || selectedRun?.Sim_EventPhase || '—'}
              </AppText>
            </View>
            <View className="flex-row items-start justify-between gap-4 py-1.5">
              <AppText tone="soft" variant="body-semibold" className="text-[11.5px]">Speed multiplier</AppText>
              <AppText variant="body-semibold" className="flex-1 text-right text-[11.5px]">
                {selectedRun?.Sim_SpeedMultiplier ?? 'Not recorded'}
              </AppText>
            </View>
            <View className="flex-row items-start justify-between gap-4 py-1.5">
              <AppText tone="soft" variant="body-semibold" className="text-[11.5px]">Agents simulated</AppText>
              <AppText variant="body-semibold" className="flex-1 text-right text-[11.5px]">
                {fmtNum(analytics.agent_count)}
              </AppText>
            </View>
          </Card>

          <SectionHeader title="Measured metrics" />
          <View className="mb-3 flex-row gap-3">
            <MetricCard
              label="RSET"
              value={rset == null ? 'Not measured' : `${Math.round(rset * 10) / 10} s`}
              hint={rset == null ? `Only ${evacuationLabel} runs measure evacuation` : undefined}
            />
            <MetricCard
              label="ASET"
              value={aset == null ? 'Not measured' : `${Math.round(aset * 10) / 10} s`}
              hint={analytics.aset_model ?? 'placeholder model'}
            />
          </View>
          <View className="mb-3 flex-row gap-3">
            <MetricCard label="Avg time to zone" value={fmtNum(analytics.Far_AvgTimeToZone, ' s')} />
            <MetricCard
              label="Crowd reached zone"
              value={
                analytics.Far_CrowdReachPercent == null
                  ? 'Not measured'
                  : `${Math.round(analytics.Far_CrowdReachPercent)}%`
              }
            />
          </View>
          <View className="mb-3 flex-row gap-3">
            <MetricCard label="Max crowd (zone)" value={fmtNum(analytics.Far_MaxCrowdCount)} />
            <MetricCard label="Nearest exit" value={fmtNum(analytics.Far_NearestExitDist, ' m')} />
          </View>
          {rset != null && aset != null ? (
            <MetricCard
              label="Evacuation"
              value={rset < aset ? 'PASS' : 'AT RISK'}
              tone={rset < aset ? 'green' : 'red'}
              hint={`RSET ${Math.round(rset * 10) / 10} s vs ASET ${Math.round(aset * 10) / 10} s`}
            />
          ) : null}

          <SectionHeader title="Limitations" />
          <Card className="p-4">
            {limitations.length === 0 ? (
              <AppText tone="soft" className="text-[11.5px] leading-snug">
                No integrity caveats were recorded for this run.
              </AppText>
            ) : (
              limitations.map((line) => (
                <AppText key={line} tone="soft" className="text-[11.5px] leading-snug">
                  • {line}
                </AppText>
              ))
            )}
          </Card>
        </>
      )}

      <SectionHeader title="Export" />
      <PrimaryButton
        label={busy === 'csv' ? 'Generating…' : 'Export flow analytics (CSV)'}
        variant="secondary"
        busy={busy === 'csv'}
        disabled={busy != null || runId == null}
        onPress={() => handleExport('CSV')}
        className="mb-3"
      />
      <PrimaryButton
        label={busy === 'pdf' ? 'Generating…' : 'Export flow analytics (PDF)'}
        busy={busy === 'pdf'}
        disabled={busy != null || runId == null}
        onPress={() => handleExport('PDF')}
        className="mb-3"
      />
      <PrimaryButton
        label="Open heat map"
        variant="secondary"
        onPress={() => navigation.navigate('FlowAnalytics', { projectId })}
      />
    </View>
  );
}
