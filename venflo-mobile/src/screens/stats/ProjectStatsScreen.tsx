import { useEffect, useMemo, useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScrollView, View } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { ProjectStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchProject, fetchProjectStats } from '../../store/projectSlice';
import { fetchRuns, exportRunCsv } from '../../store/simulationSlice';
import { complianceApi } from '../../api/endpoints';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import Card from '../../components/Card';
import EmptyState from '../../components/EmptyState';
import MetricCard from '../../components/MetricCard';
import PrimaryButton from '../../components/PrimaryButton';
import ProjectShell from '../../components/ProjectShell';
import SectionHeader from '../../components/SectionHeader';
import { formatDate } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';

type Props = NativeStackScreenProps<ProjectStackParamList, 'ProjectStats'>;

function fmt(value: number | null | undefined): string {
  return value == null ? '—' : `${Math.round(value)}%`;
}

function csvEscape(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

export default function ProjectStatsScreen({ route }: Props) {
  const { projectId } = route.params;
  const dispatch = useAppDispatch();
  const prefs = useDateTimePrefs();

  const project = useAppSelector((state) => state.projects.projects.find((p) => p.Proj_ID === projectId) || state.projects.currentProject);
  const stats = useAppSelector((state) => state.projects.projectStats[projectId] || []);
  const runs = useAppSelector((state) => state.simulation.runsByProject[projectId] || []);
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const isPremium = currentUser?.User_Tier === 'premium';

  const [busy, setBusy] = useState<'versions' | 'audit' | 'flow' | null>(null);
  const [banner, setBanner] = useState<{ tone: 'error' | 'success' | 'info'; message: string } | null>(null);

  useEffect(() => {
    dispatch(fetchProject(projectId));
    dispatch(fetchProjectStats(projectId));
    if (isPremium) dispatch(fetchRuns(projectId));
  }, [dispatch, projectId, isPremium]);

  const first = stats[0] ?? null;
  const latest = stats.length > 0 ? stats[stats.length - 1] : null;

  const metrics = useMemo(
    () => [
      {
        label: 'Layout accuracy',
        value: latest?.ProjV_LayoutAccuracy ?? null,
        delta:
          latest && first && latest.ProjV_LayoutAccuracy != null && first.ProjV_LayoutAccuracy != null
            ? latest.ProjV_LayoutAccuracy - first.ProjV_LayoutAccuracy
            : null,
      },
      {
        label: 'Safety compliance',
        value: latest?.ProjV_SafetyCompliance ?? project?.Proj_ComplianceScore ?? null,
        delta:
          latest && first && latest.ProjV_SafetyCompliance != null && first.ProjV_SafetyCompliance != null
            ? latest.ProjV_SafetyCompliance - first.ProjV_SafetyCompliance
            : null,
      },
      {
        label: 'Optimization',
        value: latest?.ProjV_Optimization ?? project?.Proj_OptimizationScore ?? null,
        delta:
          latest && first && latest.ProjV_Optimization != null && first.ProjV_Optimization != null
            ? latest.ProjV_Optimization - first.ProjV_Optimization
            : null,
      },
    ],
    [latest, first, project]
  );

  const handleExportVersions = async () => {
    setBusy('versions');
    setBanner(null);
    try {
      const header = 'Version,Date,Layout accuracy,Safety compliance,Optimization,Changes';
      const rows = stats.map((v) =>
        [
          String(v.ProjV_Version),
          csvEscape(v.ProjV_CreatedAt ? formatDate(v.ProjV_CreatedAt, prefs) : ''),
          v.ProjV_LayoutAccuracy ?? '',
          v.ProjV_SafetyCompliance ?? '',
          v.ProjV_Optimization ?? '',
          csvEscape(v.ProjV_Changes ?? ''),
        ].join(',')
      );
      const csv = [header, ...rows].join('\n');
      const file = new File(Paths.cache, `venflo-project-${projectId}-versions.csv`);
      if (file.exists) file.delete();
      file.create();
      file.write(csv);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle: 'Project version history' });
      } else {
        setBanner({ tone: 'success', message: 'CSV saved to the app cache.' });
      }
    } catch (err) {
      setBanner({ tone: 'error', message: err instanceof Error ? err.message : 'Could not export the version history.' });
    } finally {
      setBusy(null);
    }
  };

  const handleAudit = async () => {
    if (!isPremium) {
      setBanner({ tone: 'info', message: 'The BFP audit export is a Premium feature — upgrade in Settings to unlock it.' });
      return;
    }
    setBusy('audit');
    setBanner(null);
    try {
      const uri = await complianceApi.downloadAudit(projectId, `BFP-Audit-${projectId}.pdf`);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'BFP compliance audit' });
      } else {
        setBanner({ tone: 'success', message: 'Audit PDF saved to the app cache.' });
      }
    } catch (err) {
      setBanner({ tone: 'error', message: err instanceof Error ? err.message : 'Could not generate the audit PDF.' });
    } finally {
      setBusy(null);
    }
  };

  const handleFlowCsv = async () => {
    if (!isPremium) {
      setBanner({ tone: 'info', message: 'The flow analytics export is a Premium feature — upgrade in Settings to unlock it.' });
      return;
    }
    const run = runs[0];
    if (!run) {
      setBanner({ tone: 'info', message: 'No simulation run to export yet.' });
      return;
    }
    setBusy('flow');
    setBanner(null);
    try {
      const uri = await dispatch(exportRunCsv(run.Sim_ID)).unwrap();
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'text/csv', dialogTitle: 'Flow analytics CSV' });
      } else {
        setBanner({ tone: 'success', message: 'CSV saved to the app cache.' });
      }
    } catch (err) {
      setBanner({ tone: 'error', message: typeof err === 'string' ? err : 'Could not export the flow analytics.' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <ProjectShell projectId={projectId} active="stats">
      <ScrollView className="flex-1" contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {banner ? <Banner tone={banner.tone} message={banner.message} onDismiss={() => setBanner(null)} /> : null}

        <View className="flex-row gap-3">
          {metrics.map((metric) => (
            <MetricCard
              key={metric.label}
              label={metric.label}
              value={fmt(metric.value)}
              hint={metric.delta == null ? 'no history yet' : `${metric.delta >= 0 ? '+' : ''}${metric.delta.toFixed(0)} since v1`}
              tone={metric.value != null && metric.value >= 80 ? 'green' : metric.value != null && metric.value < 60 ? 'red' : 'default'}
            />
          ))}
        </View>

        <SectionHeader title="Version history" />
        {stats.length === 0 ? (
          <EmptyState
            title="No versions recorded yet"
            body="Version rows accumulate as this project changes. Until the backend records its first version, the headline metrics above show the project's current scores."
          />
        ) : (
          <Card>
            {[...stats].reverse().map((version, index) => (
              <View
                key={version.ProjV_ID}
                className={`px-4 py-3 ${index === stats.length - 1 ? '' : 'border-b border-venflo-border'}`}
              >
                <View className="flex-row items-center justify-between">
                  <AppText variant="body-semibold" className="text-[12.5px]">
                    v{version.ProjV_Version}
                  </AppText>
                  <AppText variant="mono" tone="soft" className="text-[10.5px]">
                    {formatDate(version.ProjV_CreatedAt, prefs)}
                  </AppText>
                </View>
                <View className="mt-1 flex-row gap-4">
                  <AppText tone="soft" className="text-[11px]">
                    Accuracy {fmt(version.ProjV_LayoutAccuracy)}
                  </AppText>
                  <AppText tone="soft" className="text-[11px]">
                    Safety {fmt(version.ProjV_SafetyCompliance)}
                  </AppText>
                  <AppText tone="soft" className="text-[11px]">
                    Optimization {fmt(version.ProjV_Optimization)}
                  </AppText>
                </View>
                {version.ProjV_Changes ? (
                  <AppText tone="soft" className="mt-1 text-[11px] leading-snug">
                    {version.ProjV_Changes}
                  </AppText>
                ) : null}
              </View>
            ))}
          </Card>
        )}

        <SectionHeader title="Generate and export reports" />
        <PrimaryButton
          label={busy === 'versions' ? 'Preparing CSV…' : 'Export version history (CSV)'}
          variant="secondary"
          busy={busy === 'versions'}
          disabled={stats.length === 0 || busy != null}
          onPress={handleExportVersions}
          className="mb-3"
        />
        <PrimaryButton
          label={busy === 'audit' ? 'Generating PDF…' : 'BFP compliance audit (PDF)'}
          busy={busy === 'audit'}
          disabled={busy != null}
          onPress={handleAudit}
          className="mb-3"
        />
        <PrimaryButton
          label={busy === 'flow' ? 'Preparing CSV…' : 'Flow analytics heat map (CSV)'}
          busy={busy === 'flow'}
          disabled={busy != null || runs.length === 0}
          onPress={handleFlowCsv}
        />
        {!isPremium ? (
          <AppText tone="soft" className="mt-2 text-[10.5px]">
            BFP audit and flow exports are Premium features.
          </AppText>
        ) : null}
      </ScrollView>
    </ProjectShell>
  );
}
