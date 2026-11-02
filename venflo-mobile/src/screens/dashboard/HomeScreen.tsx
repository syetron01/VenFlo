import { useCallback, useEffect, useMemo } from 'react';
import { RefreshControl, ScrollView, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchProjects, type Project } from '../../store/projectSlice';
import { fetchNotifications } from '../../store/notificationSlice';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import MetricCard from '../../components/MetricCard';
import SectionHeader from '../../components/SectionHeader';
import ScoreBadge from '../../components/ScoreBadge';
import StatusChip from '../../components/StatusChip';
import VersionBadge from '../../components/VersionBadge';
import EmptyState from '../../components/EmptyState';
import { useTheme } from '../../theme/ThemeProvider';
import type { AppTabParamList } from '../../navigation/types';

const CLEAR = 80;
const WATCH = 60;

export default function HomeScreen() {
  const dispatch = useAppDispatch();
  const navigation = useNavigation<NavigationProp<AppTabParamList>>();
  const { palette } = useTheme();
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const { projects, status } = useAppSelector((state) => state.projects);
  const unread = useAppSelector((state) => state.notifications.notifications.filter((n) => !n.Notif_ReadFlag).length);

  const load = useCallback(() => {
    dispatch(fetchProjects());
    dispatch(fetchNotifications());
  }, [dispatch]);

  useEffect(() => {
    load();
  }, [load]);

  const counts = useMemo(() => {
    let active = 0;
    let belowThreshold = 0;
    let unchecked = 0;
    let compliant = 0;
    for (const p of projects) {
      if (p.Proj_Status === 'active' || p.Proj_Status === 'draft') active += 1;
      if (p.Proj_ComplianceScore == null) unchecked += 1;
      else if (p.Proj_ComplianceScore < WATCH) belowThreshold += 1;
      else if (p.Proj_ComplianceScore >= CLEAR) compliant += 1;
    }
    return { active, belowThreshold, unchecked, compliant };
  }, [projects]);

  const isFree = currentUser?.User_Tier === 'free';
  const atProjectLimit = isFree && projects.length >= 2;
  const recent = projects.slice(0, 3);
  const loading = status === 'loading' && projects.length === 0;

  const openProject = (project: Project) => {
    // `initial: false` mounts the project list beneath the project screen, so
    // the workspace's "← Projects" back and hardware back always have a target.
    navigation.navigate('ProjectsTab', { screen: 'FloorPlanViewer', params: { projectId: project.Proj_ID }, initial: false });
  };

  const openVersions = (project: Project) => {
    navigation.navigate('ProjectsTab', {
      screen: 'Reports',
      params: { projectId: project.Proj_ID },
      initial: false,
    });
  };

  return (
    <SafeAreaView className="flex-1 bg-white" edges={['top', 'bottom']}>
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 20, paddingBottom: 40, backgroundColor: '#FFFFFF' }}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={load} tintColor={palette.blue} colors={[palette.blue]} />
        }
      >
        <AppText variant="display" className="text-[24px] leading-[29px] text-venflo-blue-dark">
          Hi, {currentUser?.User_FirstName || 'there'}
        </AppText>
        <AppText tone="soft" className="mt-1 text-[13px] leading-relaxed">
          {unread > 0
            ? `${unread} unread notification${unread === 1 ? '' : 's'} · ${projects.length} project${projects.length === 1 ? '' : 's'}`
            : `${projects.length} project${projects.length === 1 ? '' : 's'} in your workspace`}
        </AppText>

        <View className="mt-4 flex-row gap-3">
          <MetricCard label="Active" value={String(counts.active)} variant="dashboard" />
          <MetricCard label="Below threshold" value={String(counts.belowThreshold)} tone="red" variant="dashboard" />
        </View>
        <View className="mt-3 flex-row gap-3">
          <MetricCard label="Not measured" value={String(counts.unchecked)} tone="amber" variant="dashboard" />
          <MetricCard label="Compliant" value={String(counts.compliant)} tone="green" variant="dashboard" />
        </View>

        {atProjectLimit ? (
          <View className="mt-4">
            <Banner
              tone="info"
              message="2 of 2 projects used. Free tier is limited to 2 active projects — upgrade on venflo-web to create more."
            />
          </View>
        ) : null}

        <SectionHeader title="Recent projects" actionLabel="View all" onAction={() => navigation.navigate('ProjectsTab', { screen: 'ProjectList' })} actionPill />

        {recent.length === 0 ? (
          <EmptyState
            title="No projects yet"
            body="Create a project on venflo-web and it will appear here for on-site viewing."
          />
        ) : (
          recent.map((project) => (
            <TouchableOpacity
              key={project.Proj_ID}
              activeOpacity={0.85}
              onPress={() => openProject(project)}
              className="mb-3 rounded-[20px] border border-venflo-border bg-white p-4"
              style={{
                shadowColor: '#0F285F',
                shadowOpacity: 0.05,
                shadowRadius: 16,
                shadowOffset: { width: 0, height: 8 },
                elevation: 2,
              }}
            >
              <View className="flex-row items-start justify-between gap-2">
                <View className="flex-1">
                  <AppText variant="body-bold" className="text-[15px] text-venflo-blue-dark" numberOfLines={1}>
                    {project.Proj_Name}
                  </AppText>
                  <AppText tone="soft" className="mt-0.5 text-[12.5px]" numberOfLines={1}>
                    {project.Proj_VenueName || 'No venue named'}
                  </AppText>
                </View>
                <StatusChip status={project.Proj_Status} />
              </View>
              <View className="mt-3 flex-row items-center justify-between">
                <ScoreBadge score={project.Proj_ComplianceScore} size="sm" />
                <VersionBadge version={project.Proj_Version} onPress={() => openVersions(project)} />
              </View>
            </TouchableOpacity>
          ))
        )}

        <SectionHeader title="Alerts" actionLabel="Open" onAction={() => navigation.navigate('NotificationsTab')} actionPill />
        <View
          className="rounded-[20px] border border-venflo-border bg-white p-4"
          style={{
            shadowColor: '#0F285F',
            shadowOpacity: 0.05,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 8 },
            elevation: 2,
          }}
        >
          <AppText className="text-[13px] leading-relaxed text-venflo-text">
            {unread > 0 ? `${unread} notification${unread === 1 ? '' : 's'} need your attention.` : 'You are all caught up.'}
          </AppText>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
