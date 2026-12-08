import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, TouchableOpacity, View } from 'react-native';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchProjectStats } from '../../store/projectSlice';
import { resolveBlueprint } from '../floorplan/blueprint';
import { generateAndShareReport } from '../../utils/reportExport';
import { formatDate } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { useTheme } from '../../theme/ThemeProvider';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import Card from '../../components/Card';
import EmptyState from '../../components/EmptyState';
import PremiumLock from '../../components/PremiumLock';
import PrimaryButton from '../../components/PrimaryButton';
import ScoreTrend from '../../components/ScoreTrend';
import SectionHeader from '../../components/SectionHeader';
import { IconDots } from '../../components/icons/Icons';

interface StatisticsTabProps {
  projectId: number;
  isPremium: boolean;
}

type TabBanner = { tone: 'error' | 'success' | 'info'; message: string };

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row items-start justify-between gap-4 py-1.5">
      <AppText tone="soft" variant="body-semibold" className="text-[11.5px]">
        {label}
      </AppText>
      <AppText variant="body-semibold" className="flex-1 text-right text-[11.5px]">
        {value}
      </AppText>
    </View>
  );
}

export default function StatisticsTab({ projectId, isPremium }: StatisticsTabProps) {
  const dispatch = useAppDispatch();
  const prefs = useDateTimePrefs();
  const { palette } = useTheme();
  const project = useAppSelector(
    (state) => state.projects.projects.find((p) => p.Proj_ID === projectId) || state.projects.currentProject
  );
  const stats = useAppSelector((state) => state.projects.projectStats[projectId]);
  const venueTypes = useAppSelector((state) => state.projects.venueTypes);
  const summary = useAppSelector((state) => state.compliance.lastCheckByProject[projectId]);

  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [busy, setBusy] = useState<'pdf' | null>(null);
  const [banner, setBanner] = useState<TabBanner | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadFailed(false);
    dispatch(fetchProjectStats(projectId))
      .unwrap()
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

  const handleExport = async () => {
    if (!isPremium) {
      setBanner({ tone: 'info', message: 'Generating reports is a Premium feature — upgrade in Settings to unlock it.' });
      return;
    }
    setBusy('pdf');
    setBanner(null);
    try {
      const result = await generateAndShareReport(projectId, {
        Rprt_Type: 'Project Statistics',
        Rprt_Format: 'PDF',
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

  // The same precedence the engine measures against: project custom geometry,
  // then the venue template's, then the default room — which is reported as
  // "Not measured" rather than a room nobody measured.
  const room = useMemo(() => {
    const template = venueTypes.find((vt) => vt.Vntyp_ID === project?.Vntyp_ID);
    return resolveBlueprint(
      project?.Proj_CustomDimensions,
      template?.Vntyp_Dimensions,
      template?.Vntyp_StructuralData
    );
  }, [project?.Proj_CustomDimensions, project?.Vntyp_ID, venueTypes]);
  const dimsText = room.usingDefaults
    ? 'Not measured'
    : `${room.width} m × ${room.height} m (${(room.width * room.height).toFixed(1)} m²)`;
  const occupancyText =
    project?.Proj_Occupancy != null
      ? `${project.Proj_Occupancy} persons${project.Proj_OccupancyClass ? ` · Class ${project.Proj_OccupancyClass}` : ''}`
      : 'Not set';

  const renderLoadState = () =>
    loading ? (
      <Card className="items-center p-5">
        <ActivityIndicator color={palette.blue} />
      </Card>
    ) : loadFailed ? (
      <Card className="p-5">
        <AppText variant="body-bold" className="text-[13px]">
          Could not load the version history
        </AppText>
        <AppText tone="soft" className="mt-1 text-[11.5px] leading-snug">
          The server did not answer. Check your connection and try again.
        </AppText>
        <PrimaryButton
          label="Try again"
          variant="secondary"
          className="mt-3"
          onPress={() => setReloadKey((k) => k + 1)}
        />
      </Card>
    ) : null;

  return (
    <View>
      {banner ? <Banner tone={banner.tone} message={banner.message} onDismiss={() => setBanner(null)} /> : null}

      <View className="mb-2 mt-5 flex-row items-center justify-between">
        <AppText variant="mono" tone="soft" className="text-[10.5px] uppercase tracking-[0.12em]">
          Project &amp; venue
        </AppText>
        <TouchableOpacity
          onPress={() => setMenuOpen((open) => !open)}
          accessibilityRole="button"
          accessibilityLabel="Project statistics options"
          accessibilityState={{ expanded: menuOpen }}
          hitSlop={8}
          style={{
            height: 32,
            width: 32,
            borderRadius: 16,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 1,
            borderColor: menuOpen ? palette.blue : '#E2E8F0',
            backgroundColor: menuOpen ? '#EEF1FB' : '#FFFFFF',
          }}
        >
          <IconDots size={16} color={menuOpen ? palette.blue : '#475569'} />
        </TouchableOpacity>
      </View>

      {menuOpen ? (
        <View
          style={{
            marginBottom: 8,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: '#E2E8F0',
            backgroundColor: '#FFFFFF',
            overflow: 'hidden',
          }}
        >
          <TouchableOpacity
            onPress={() => {
              setMenuOpen(false);
              handleExport();
            }}
            accessibilityRole="button"
            accessibilityLabel="Generate Export PDF"
            style={{
              minHeight: 44,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: 14,
            }}
          >
            <AppText variant="body-semibold" style={{ fontSize: 13, color: '#0F172A' }}>
              Generate Export PDF
            </AppText>
            {busy === 'pdf' ? <ActivityIndicator size="small" color={palette.blue} /> : null}
          </TouchableOpacity>
        </View>
      ) : null}
      <Card className="p-4">
        <DetailRow label="Project" value={project?.Proj_Name ?? '—'} />
        <DetailRow label="Venue" value={project?.Proj_VenueName || 'Not recorded'} />
        <DetailRow
          label="Event date"
          value={project?.Proj_EventDate ? formatDate(project.Proj_EventDate, prefs) : 'Not scheduled'}
        />
        <DetailRow label="Dimensions" value={dimsText} />
        <DetailRow label="Occupancy" value={occupancyText} />
        <DetailRow label="Occupancy classification" value={summary?.occupancy_class_label || project?.Proj_OccupancyClass || 'Not assessed'} />
        {project?.Proj_OccupancyClassConfirmed === false && <AppText className="mt-2 text-[12px]" style={{ color: '#9A6B00' }}>Classification requires confirmation in Violation Check.</AppText>}
        <DetailRow label="Latest version" value={`v${project?.Proj_Version ?? 1}`} />
        <DetailRow
          label="Last checked"
          value={project?.Proj_LastCheckedAt ? formatDate(project.Proj_LastCheckedAt, prefs) : 'Never checked'}
        />
      </Card>

      <SectionHeader title="Compliance-score trend" />
      {loading || loadFailed ? (
        renderLoadState()
      ) : (
        <Card className="p-4">
          <ScoreTrend versions={stats ?? []} />
        </Card>
      )}

      <SectionHeader title="Version history" />
      {loading || loadFailed ? (
        renderLoadState()
      ) : (stats ?? []).length === 0 ? (
        <EmptyState
          title="No versions recorded yet"
          body="Every project starts at v1 when it is created. Save a version on the web to record later checkpoints."
        />
      ) : (
        <Card>
          {[...(stats ?? [])].reverse().map((version, index) => (
            <View
              key={version.ProjV_ID}
              className={`px-4 py-3 ${index === (stats ?? []).length - 1 ? '' : 'border-b border-venflo-border'}`}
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
                  Compliance{' '}
                  {version.ProjV_SafetyCompliance == null
                    ? 'Not measured'
                    : `${Math.round(version.ProjV_SafetyCompliance)}%`}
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

      <SectionHeader title="Export" />
      <PrimaryButton
        label={busy === 'pdf' ? 'Generating…' : 'Export statistics (PDF)'}
        busy={busy === 'pdf'}
        disabled={!isPremium || busy != null || !(stats ?? []).length}
        onPress={handleExport}
      />
      {!isPremium ? (
        <View className="mt-3">
          <PremiumLock message="Generating and exporting reports is a Premium feature — upgrade in Settings to unlock it." />
        </View>
      ) : null}
    </View>
  );
}
