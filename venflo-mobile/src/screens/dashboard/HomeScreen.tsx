import { useCallback, useEffect, useMemo } from 'react';
import { Pressable, RefreshControl, ScrollView, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchProjects, type Project } from '../../store/projectSlice';
import { fetchNotifications } from '../../store/notificationSlice';
import AppText from '../../components/AppText';
import EmptyState from '../../components/EmptyState';
import PlannerAvatar from '../../components/PlannerAvatar';
import { IconGear } from '../../components/icons/Icons';
import { useTheme } from '../../theme/ThemeProvider';
import type { AppTabParamList, RootStackParamList } from '../../navigation/types';

const CLEAR = 80;
const WATCH = 60;

const PAGE_BG = '#F3F5FA';
const TEXT_PRIMARY = '#0F172A';
const TEXT_SECONDARY = '#475569';
const SUMMARY_LABEL = '#C7D0F0';
const LEGEND_LABEL = '#DDE3F8';
const ACTIVE_PILL_BG = '#E4E9FA';
const COMPLIANT_COLOR = '#4ADE80';
const BELOW_COLOR = '#F87171';
const NOT_MEASURED_COLOR = '#FBBF24';

export default function HomeScreen() {
  const dispatch = useAppDispatch();
  const navigation = useNavigation<NavigationProp<AppTabParamList>>();
  const { palette } = useTheme();
  const tabBarHeight = useBottomTabBarHeight();
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const { projects, status } = useAppSelector((state) => state.projects);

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

  const recent = projects.slice(0, 3);
  const loading = status === 'loading' && projects.length === 0;

  const openProject = (project: Project) => {
    navigation.navigate('ProjectsTab', { screen: 'FloorPlanViewer', params: { projectId: project.Proj_ID }, initial: false });
  };

  const openVersions = (project: Project) => {
    navigation.navigate('ProjectsTab', {
      screen: 'Reports',
      params: { projectId: project.Proj_ID },
      initial: false,
    });
  };

  const openSettings = () => {
    navigation.getParent<NavigationProp<RootStackParamList>>()?.navigate('Settings');
  };

  return (
    <SafeAreaView className="flex-1" style={{ backgroundColor: PAGE_BG }} edges={['top']}>
      <ScrollView
        className="flex-1"
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 8,
          paddingBottom: tabBarHeight + 16,
          gap: 18,
          backgroundColor: PAGE_BG,
        }}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={load} tintColor={palette.blue} colors={[palette.blue]} />
        }
      >
        <View className="flex-row items-center justify-between">
          <View>
            <AppText className="text-[14px]" style={{ color: TEXT_SECONDARY }}>
              Good morning
            </AppText>
            <AppText variant="display" className="mt-0.5 text-[28px] leading-[32px]" style={{ color: TEXT_PRIMARY }}>
              {currentUser?.User_FirstName || 'there'}
            </AppText>
          </View>
          <View className="flex-row items-center" style={{ gap: 10 }}>
            <View
              style={{
                width: 52,
                height: 52,
                borderRadius: 26,
                overflow: 'hidden',
                backgroundColor: palette.blueTint,
              }}
            >
              <PlannerAvatar avatarId={currentUser?.User_Avatar} size={52} />
            </View>
            <Pressable
              onPress={openSettings}
              accessibilityRole="button"
              accessibilityLabel="Open settings"
              hitSlop={6}
              style={({ pressed }) => ({
                width: 44,
                height: 44,
                borderRadius: 22,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: '#FFFFFF',
                borderWidth: 1,
                borderColor: '#E2E5EE',
                opacity: pressed ? 0.72 : 1,
              })}
            >
              <IconGear size={22} color={palette.blue} />
            </Pressable>
          </View>
        </View>

        <View className="rounded-[24px] p-5" style={{ backgroundColor: palette.blue }}>
          <View className="flex-row items-start justify-between">
            <View>
              <AppText className="text-[13px]" style={{ color: SUMMARY_LABEL }}>
                Active projects
              </AppText>
              <AppText variant="display" className="mt-1 text-[48px] leading-[52px] text-white">
                {counts.active}
              </AppText>
            </View>
            <AppText className="mt-2 text-[13px]" style={{ color: SUMMARY_LABEL }}>
              of {projects.length} total
            </AppText>
          </View>

          <View
            className="mt-4 flex-row"
            style={{ height: 10, borderRadius: 5, gap: 3, backgroundColor: 'rgba(255,255,255,0.14)' }}
          >
            {counts.compliant > 0 ? (
              <View style={{ flex: counts.compliant, height: 10, borderRadius: 5, backgroundColor: COMPLIANT_COLOR }} />
            ) : null}
            {counts.belowThreshold > 0 ? (
              <View style={{ flex: counts.belowThreshold, height: 10, borderRadius: 5, backgroundColor: BELOW_COLOR }} />
            ) : null}
            {counts.unchecked > 0 ? (
              <View style={{ flex: counts.unchecked, height: 10, borderRadius: 5, backgroundColor: NOT_MEASURED_COLOR }} />
            ) : null}
          </View>

          <View className="mt-4 flex-row">
            <View className="flex-1">
              <AppText variant="display" className="text-[22px] text-white">
                {counts.compliant}
              </AppText>
              <View className="mt-1 flex-row items-center gap-1.5">
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: COMPLIANT_COLOR }} />
                <AppText className="text-[12px]" style={{ color: LEGEND_LABEL }}>
                  Compliant
                </AppText>
              </View>
            </View>
            <View className="flex-1" style={{ paddingLeft: 12 }}>
              <AppText variant="display" className="text-[22px] text-white">
                {counts.belowThreshold}
              </AppText>
              <View className="mt-1 flex-row items-center gap-1.5">
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: BELOW_COLOR }} />
                <AppText className="text-[12px]" style={{ color: LEGEND_LABEL }}>
                  Below threshold
                </AppText>
              </View>
            </View>
            <View className="flex-1" style={{ paddingLeft: 12 }}>
              <AppText variant="display" className="text-[22px] text-white">
                {counts.unchecked}
              </AppText>
              <View className="mt-1 flex-row items-center gap-1.5">
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: NOT_MEASURED_COLOR }} />
                <AppText className="text-[12px]" style={{ color: LEGEND_LABEL }}>
                  Not measured
                </AppText>
              </View>
            </View>
          </View>
        </View>

        <View className="gap-2.5">
          <View className="flex-row items-center justify-between">
            <AppText variant="display" className="text-[18px]" style={{ color: TEXT_PRIMARY }}>
              Recent projects
            </AppText>
            <TouchableOpacity
              onPress={() => navigation.navigate('ProjectsTab', { screen: 'ProjectList' })}
              accessibilityRole="button"
              accessibilityLabel="View all projects"
              hitSlop={8}
              className="min-h-[44px] justify-center pl-3"
            >
              <AppText variant="body-semibold" className="text-[14px]" style={{ color: palette.blue }}>
                View all
              </AppText>
            </TouchableOpacity>
          </View>

          {recent.length === 0 ? (
            <EmptyState
              title="No projects yet"
              body="Create a project on venflo-web and it will appear here for on-site viewing."
            />
          ) : (
            <View className="gap-2.5">
              {recent.map((project) => {
                const isDraft = project.Proj_Status === 'draft';
                const isActive = project.Proj_Status === 'active';
                const pillBg = isDraft ? '#FEF3C7' : isActive ? ACTIVE_PILL_BG : '#F1F5F9';
                const pillColor = isDraft ? '#92400E' : isActive ? palette.blue : TEXT_SECONDARY;
                const statusLabel = project.Proj_Status
                  ? project.Proj_Status.charAt(0).toUpperCase() + project.Proj_Status.slice(1)
                  : 'Project';

                const score = project.Proj_ComplianceScore;
                const measured = score != null;
                const pct = measured ? Math.max(0, Math.min(100, Math.round(score))) : 0;
                const band = !measured ? null : score >= CLEAR ? 'clear' : score < WATCH ? 'fail' : 'watch';
                const fill = band === 'clear' ? '#16A34A' : band === 'watch' ? '#D97706' : '#DC2626';
                const tone = band === 'clear' ? '#15803D' : band === 'watch' ? '#92400E' : '#B91C1C';
                const bandLabel = band === 'clear' ? 'Clear' : band === 'watch' ? 'Watch' : 'Violations';

                return (
                  <TouchableOpacity
                    key={project.Proj_ID}
                    activeOpacity={0.85}
                    onPress={() => openProject(project)}
                    className="rounded-[18px] bg-white"
                    style={{
                      paddingVertical: 14,
                      paddingHorizontal: 16,
                      shadowColor: '#0F172A',
                      shadowOpacity: 0.06,
                      shadowRadius: 2,
                      shadowOffset: { width: 0, height: 1 },
                      elevation: 1,
                    }}
                  >
                    <View className="flex-row items-center justify-between gap-2">
                      <AppText variant="body-semibold" className="flex-1 text-[16px]" style={{ color: TEXT_PRIMARY }} numberOfLines={1}>
                        {project.Proj_Name}
                      </AppText>
                      <View style={{ backgroundColor: pillBg, paddingVertical: 3, paddingHorizontal: 10, borderRadius: 999 }}>
                        <AppText variant="body-semibold" className="text-[12px]" style={{ color: pillColor }}>
                          {statusLabel}
                        </AppText>
                      </View>
                    </View>

                    <AppText className="mt-0.5 text-[13px]" style={{ color: TEXT_SECONDARY }} numberOfLines={1}>
                      {project.Proj_VenueName || 'No venue named'}
                    </AppText>

                    {measured ? (
                      <View className="mt-2.5 flex-row items-center gap-2">
                        <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: '#E2E8F0', overflow: 'hidden' }}>
                          <View style={{ width: `${pct}%`, height: 6, borderRadius: 3, backgroundColor: fill }} />
                        </View>
                        <AppText variant="body-semibold" className="text-[12px]" style={{ color: tone }}>
                          {pct}% · {bandLabel}
                        </AppText>
                        <TouchableOpacity
                          onPress={() => openVersions(project)}
                          accessibilityRole="button"
                          accessibilityLabel={`Open versions for ${project.Proj_Name}`}
                          hitSlop={8}
                        >
                          <AppText className="text-[12px]" style={{ color: TEXT_SECONDARY }}>
                            v{project.Proj_Version}
                          </AppText>
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <TouchableOpacity
                        onPress={() => openVersions(project)}
                        accessibilityRole="button"
                        accessibilityLabel={`Open versions for ${project.Proj_Name}`}
                        hitSlop={8}
                        className="mt-2.5 self-start"
                      >
                        <AppText className="text-[12px]" style={{ color: TEXT_SECONDARY }}>
                          Not measured · v{project.Proj_Version}
                        </AppText>
                      </TouchableOpacity>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
