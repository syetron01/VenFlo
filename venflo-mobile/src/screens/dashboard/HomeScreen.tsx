import { useCallback, useEffect, useMemo, useState } from 'react';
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
import MetricCard from '../../components/MetricCard';
import SectionHeader from '../../components/SectionHeader';
import {
  IconAlertCircle,
  IconGear,
  IconProjects,
  IconShield,
  IconWarning,
} from '../../components/icons/Icons';
import { useTheme } from '../../theme/ThemeProvider';
import type { AppTabParamList, RootStackParamList } from '../../navigation/types';

const CLEAR = 80;
const WATCH = 60;

const PAGE_BG = '#F3F5FA';
const TEXT_PRIMARY = '#0F172A';
const TEXT_SECONDARY = '#475569';

/** Rank worst-first, exactly like the web dashboard. An unmeasured venue
 *  outranks a passing one because it has no evidence behind it yet. */
const risk = (project: Project) =>
  project.Proj_ComplianceScore == null ? 70 : project.Proj_ComplianceScore;

function ago(iso?: string | null): string | null {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return null;
  const seconds = Math.max(0, (Date.now() - then) / 1000);
  if (seconds < 90) return 'just now';
  if (seconds < 3600) return `${Math.round(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h ago`;
  const days = Math.round(seconds / 86400);
  if (days < 31) return `${days}d ago`;
  return `${Math.round(days / 30)}mo ago`;
}

function greeting(): string {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

/** Short, scannable issue text: the detail view keeps the citations and
 *  measurements, the dashboard card does not. Mirrors the web helper. */
function alertSummary(message?: string | null): string {
  let text = String(message || '').trim();
  if (!text) return '';

  text = text.replace(/^[^:.]{1,60}:\s+/, '');
  text = text
    .replace(/\bRA\s*9514\b/gi, ' ')
    .replace(/\bRIRR\s*20\d\d\b/gi, ' ')
    .replace(/\bNFPA\s*\d+\b/gi, ' ')
    .replace(/§\s*[\d.]+/g, ' ')
    .replace(/\bSection\s*[\d.]+\b/gi, ' ');
  text = text.replace(/\(\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*\)/g, ' ');
  text = text.replace(/\b-?\d+(?:\.\d+)?\s*(?:m|meters?|metres?|ft|feet)\b/gi, ' ');
  text = text.replace(
    /\b(?:immediate action required|your projects have been re-validated|view heatmap and analytics|click to view details?)\b\.?/gi,
    ' '
  );
  text = text.replace(/\b(?:between|near|at|around|beside|next to)\b[^.]+\.?\s*$/i, ' ');
  text = text
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,;:])/g, '$1')
    .replace(/[\s,;:—–-]+$/g, ' ')
    .trim();

  return text || String(message || '').trim();
}

export default function HomeScreen() {
  const dispatch = useAppDispatch();
  const navigation = useNavigation<NavigationProp<AppTabParamList>>();
  const { palette } = useTheme();
  const tabBarHeight = useBottomTabBarHeight();
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const { projects, status } = useAppSelector((state) => state.projects);
  const notifications = useAppSelector((state) => state.notifications.notifications);
  const [feedTab, setFeedTab] = useState<'activity' | 'alerts'>('activity');

  const load = useCallback(() => {
    dispatch(fetchProjects());
    dispatch(fetchNotifications());
  }, [dispatch]);

  useEffect(() => {
    load();
  }, [load]);

  const active = useMemo(
    () => projects.filter((p) => p.Proj_Status === 'active' || p.Proj_Status === 'draft'),
    [projects]
  );
  const checked = useMemo(
    () => active.filter((p) => p.Proj_ComplianceScore != null),
    [active]
  );
  const unchecked = useMemo(
    () => active.filter((p) => p.Proj_ComplianceScore == null),
    [active]
  );
  const avgCompliance = checked.length
    ? Math.round(checked.reduce((sum, p) => sum + (p.Proj_ComplianceScore ?? 0), 0) / checked.length)
    : null;
  const triaged = useMemo(() => [...active].sort((a, b) => risk(a) - risk(b)).slice(0, 3), [active]);
  const loading = status === 'loading' && projects.length === 0;

  const userNotifs = useMemo(
    () =>
      notifications
        .filter((notification) => !currentUser || notification.User_ID === currentUser.User_ID)
        .slice()
        .sort((a, b) => new Date(b.Notif_CreatedAt || 0).getTime() - new Date(a.Notif_CreatedAt || 0).getTime()),
    [notifications, currentUser]
  );
  const recentActivity = userNotifs.slice(0, 5);
  const openAlerts = userNotifs
    .filter(
      (notification) =>
        !notification.Notif_ReadFlag &&
        (notification.Notif_Type === 'critical' || notification.Notif_Type === 'warning')
    )
    .slice(0, 3);

  const openProject = (project: Project) => {
    navigation.navigate('ProjectsTab', {
      screen: 'FloorPlanViewer',
      params: { projectId: project.Proj_ID },
      initial: false,
    });
  };

  const openSettings = () => {
    navigation.getParent<NavigationProp<RootStackParamList>>()?.navigate('Settings');
  };

  const openNotifications = () => navigation.navigate('NotificationsTab');

  const avgTone =
    avgCompliance == null
      ? 'default'
      : avgCompliance >= CLEAR
        ? 'green'
        : avgCompliance >= WATCH
          ? 'amber'
          : 'red';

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
          <View className="min-w-0 flex-1">
            <AppText className="text-[14px]" style={{ color: TEXT_SECONDARY }}>
              {greeting()}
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

        {/* Overview — the same three figures, labels and order as the web dashboard. */}
        <View>
          <SectionHeader title="Overview" />
          <View style={{ gap: 12 }}>
            <MetricCard
              variant="dashboard"
              label="Active venues"
              value={String(active.length)}
              hint={`${projects.length} in total`}
              icon={<IconProjects size={15} color={palette.blue} />}
            />
            <MetricCard
              variant="dashboard"
              label="Avg. compliance"
              value={avgCompliance == null ? '—' : `${avgCompliance}%`}
              hint={
                checked.length
                  ? `across ${checked.length} of ${active.length} checked`
                  : 'no checks run yet'
              }
              tone={avgTone as 'default' | 'red' | 'green' | 'amber'}
              icon={<IconShield size={15} color={palette.blue} />}
            />
            <MetricCard
              variant="dashboard"
              label="Never checked"
              value={String(unchecked.length)}
              hint={unchecked.length ? 'run a violation check' : 'every venue is measured'}
              tone={unchecked.length ? 'amber' : 'green'}
              icon={<IconWarning size={15} color={palette.blue} />}
            />
          </View>
        </View>

        <View>
          <SectionHeader
            title="Venues · needing attention first"
            actionLabel="View all"
            actionPill
            onAction={() => navigation.navigate('ProjectsTab', { screen: 'ProjectList' })}
          />

          {triaged.length === 0 ? (
            <EmptyState
              title={loading ? 'Loading your venues…' : 'No active venues'}
              body={
                loading
                  ? undefined
                  : 'Create a project to draw a room, place its assets, and have every move measured against RA 9514.'
              }
            />
          ) : (
            <View style={{ gap: 12 }}>
              {triaged.map((project) => {
                const score = project.Proj_ComplianceScore;
                const measured = score != null;
                const pct = score == null ? 0 : Math.max(2, Math.min(100, Math.round(score)));
                const checkedAt = ago(project.Proj_LastCheckedAt);

                return (
                  <TouchableOpacity
                    key={project.Proj_ID}
                    activeOpacity={0.85}
                    onPress={() => openProject(project)}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${project.Proj_Name}`}
                    className="rounded-[20px] border border-venflo-border bg-white p-4"
                    style={{
                      shadowColor: '#0F285F',
                      shadowOpacity: 0.05,
                      shadowRadius: 16,
                      shadowOffset: { width: 0, height: 8 },
                      elevation: 2,
                    }}
                  >
                    <AppText
                      variant="body-semibold"
                      numberOfLines={1}
                      style={{ fontSize: 15, color: '#0E1740' }}
                    >
                      {project.Proj_Name}
                    </AppText>
                    <AppText numberOfLines={1} style={{ marginTop: 2, fontSize: 12.5, color: TEXT_SECONDARY }}>
                      {project.Proj_VenueName || 'No venue named'}
                    </AppText>

                    <View className="flex-row items-baseline justify-between" style={{ marginTop: 12, gap: 8 }}>
                      <AppText variant="mono" tone="soft" style={{ fontSize: 10, letterSpacing: 1.2, textTransform: 'uppercase' }}>
                        Compliance
                      </AppText>
                      <AppText
                        variant="body-bold"
                        style={{ fontSize: 12.5, color: measured ? '#B45309' : '#B45309' }}
                      >
                        {measured && score != null ? `${Math.round(score)}%` : 'Not measured'}
                      </AppText>
                    </View>

                    <View
                      style={{
                        marginTop: 6,
                        height: 6,
                        borderRadius: 3,
                        backgroundColor: palette.blueTint,
                        overflow: 'hidden',
                      }}
                    >
                      {measured ? (
                        <View
                          style={{
                            width: `${pct}%`,
                            height: 6,
                            borderRadius: 3,
                            backgroundColor: '#E8920C',
                          }}
                        />
                      ) : (
                        <View
                          style={{
                            flex: 1,
                            borderWidth: 1,
                            borderStyle: 'dashed',
                            borderColor: '#9DB2E8',
                            borderRadius: 3,
                          }}
                        />
                      )}
                    </View>

                    <AppText tone="soft" style={{ marginTop: 10, fontSize: 10.5 }}>
                      {project.Proj_Occupancy ? `${project.Proj_Occupancy} guests` : 'occupancy not set'}
                      {' · '}
                      {checkedAt ? `checked ${checkedAt}` : 'never checked'}
                    </AppText>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>

        {/* Activity and alerts — the same tabbed card the web dashboard uses. */}
        <View
          className="overflow-hidden rounded-[20px] border border-venflo-border bg-white"
          style={{
            shadowColor: '#0F285F',
            shadowOpacity: 0.05,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 8 },
            elevation: 2,
          }}
        >
          <View
            className="flex-row flex-wrap items-center justify-between border-b border-venflo-border"
            style={{ paddingHorizontal: 16, paddingVertical: 10, gap: 8 }}
          >
            <View className="flex-row items-center" style={{ gap: 6 }}>
              {(
                [
                  { key: 'activity' as const, label: 'Recent activity', count: recentActivity.length },
                  { key: 'alerts' as const, label: 'Alerts', count: openAlerts.length },
                ]
              ).map((tab) => {
                const selected = feedTab === tab.key;
                const isAlert = tab.key === 'alerts';
                return (
                  <Pressable
                    key={tab.key}
                    onPress={() => setFeedTab(tab.key)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                      borderRadius: 8,
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      backgroundColor: selected ? palette.blueTint : 'transparent',
                    }}
                  >
                    <AppText
                      variant="body-bold"
                      style={{ fontSize: 12, color: selected ? palette.blue : TEXT_SECONDARY }}
                    >
                      {tab.label}
                    </AppText>
                    <View
                      style={{
                        borderRadius: 999,
                        paddingHorizontal: 6,
                        paddingVertical: 1,
                        backgroundColor:
                          isAlert && tab.count > 0 ? '#FEF3F2' : '#F1F5F9',
                      }}
                    >
                      <AppText
                        variant="body-bold"
                        style={{
                          fontSize: 10,
                          color: isAlert && tab.count > 0 ? '#B42318' : TEXT_SECONDARY,
                        }}
                      >
                        {tab.count}
                      </AppText>
                    </View>
                  </Pressable>
                );
              })}
            </View>
            <TouchableOpacity onPress={openNotifications} hitSlop={8} accessibilityRole="button">
              <AppText variant="body-bold" tone="blue" style={{ fontSize: 11.5 }}>
                View all →
              </AppText>
            </TouchableOpacity>
          </View>

          <View style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
            {feedTab === 'activity' ? (
              recentActivity.length > 0 ? (
                recentActivity.map((notification) => (
                  <View
                    key={notification.Notif_ID}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'flex-start',
                      gap: 10,
                      borderBottomWidth: 1,
                      borderBottomColor: '#EEF1F6',
                      paddingVertical: 10,
                    }}
                  >
                    <View
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 4,
                        marginTop: 6,
                        backgroundColor:
                          notification.Notif_Type === 'critical'
                            ? '#B42318'
                            : notification.Notif_Type === 'warning'
                              ? '#F2A71B'
                              : palette.blue,
                      }}
                    />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <AppText variant="body-semibold" numberOfLines={1} style={{ fontSize: 12.5, color: '#0E1740' }}>
                        {notification.Notif_Title || 'Notification'}
                      </AppText>
                      <AppText numberOfLines={2} style={{ marginTop: 2, fontSize: 12, lineHeight: 18, color: TEXT_SECONDARY }}>
                        {alertSummary(notification.Notif_Message)}
                      </AppText>
                    </View>
                    <AppText tone="soft" style={{ fontSize: 10.5 }}>
                      {ago(notification.Notif_CreatedAt) || ''}
                    </AppText>
                  </View>
                ))
              ) : (
                <AppText style={{ paddingVertical: 18, textAlign: 'center', fontSize: 12.5, color: TEXT_SECONDARY }}>
                  Nothing yet. Activity appears here as you check and simulate your venues.
                </AppText>
              )
            ) : openAlerts.length > 0 ? (
              <View style={{ gap: 10 }}>
                {openAlerts.map((notification) => {
                  const critical = notification.Notif_Type === 'critical';
                  return (
                    <Pressable
                      key={notification.Notif_ID}
                      onPress={openNotifications}
                      accessibilityRole="button"
                      accessibilityLabel={`Open alert: ${notification.Notif_Title || 'Notification'}`}
                      style={{
                        borderRadius: 12,
                        padding: 14,
                        backgroundColor: critical ? '#FEF3F2' : palette.blueTint,
                      }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        {critical ? (
                          <IconAlertCircle size={13} color="#B42318" />
                        ) : (
                          <IconWarning size={13} color={palette.blue} />
                        )}
                        <AppText
                          variant="body-bold"
                          numberOfLines={1}
                          style={{ flex: 1, fontSize: 12.5, color: critical ? '#B42318' : palette.blue }}
                        >
                          {notification.Notif_Title || 'Alert'}
                        </AppText>
                      </View>
                      <AppText numberOfLines={2} style={{ marginTop: 4, fontSize: 12, lineHeight: 18, color: TEXT_SECONDARY }}>
                        {alertSummary(notification.Notif_Message)}
                      </AppText>
                      {notification.Notif_ActionLink ? (
                        <AppText
                          variant="body-bold"
                          style={{ marginTop: 8, fontSize: 12, color: critical ? '#B42318' : palette.blue }}
                        >
                          Review violations →
                        </AppText>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <View style={{ borderRadius: 12, padding: 14, backgroundColor: palette.blueTint }}>
                <AppText style={{ fontSize: 12, lineHeight: 18, color: palette.blue }}>
                  No open alerts. Run a compliance check on a venue and its findings land here.
                </AppText>
              </View>
            )}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
