import { useEffect, useMemo, useState } from 'react';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { Modal, SectionList, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { AppTabParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  applyRegulatoryAsync,
  deleteNotificationAsync,
  fetchNotifications,
  markAllReadAsync,
  markReadAsync,
} from '../../store/notificationSlice';
import { fetchProjects } from '../../store/projectSlice';
import EmptyState from '../../components/EmptyState';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import FilterChips, { type ChipOption } from '../../components/FilterChips';
import PrimaryButton from '../../components/PrimaryButton';
import { IconAlertCircle, IconCheck, IconInfo, IconTrash, IconWarning } from '../../components/icons/Icons';
import { dayGroup, formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { useTheme } from '../../theme/ThemeProvider';
import type { NotificationApplyResult, NotificationOut } from '../../api/types';

type Props = BottomTabScreenProps<AppTabParamList, 'NotificationsTab'>;

type SeverityFilter = 'all' | 'critical' | 'warning' | 'info';
type TypeFilter = 'all' | 'simulation' | 'regulatory' | 'other';
type ReadFilter = 'all' | 'unread';

const SEVERITY_OPTIONS: ChipOption<SeverityFilter>[] = [
  { value: 'all', label: 'All' },
  { value: 'critical', label: 'Critical' },
  { value: 'warning', label: 'Warning' },
  { value: 'info', label: 'Info' },
];

const TYPE_OPTIONS: ChipOption<TypeFilter>[] = [
  { value: 'all', label: 'All' },
  { value: 'simulation', label: 'Simulation' },
  { value: 'regulatory', label: 'Regulatory' },
  { value: 'other', label: 'Other' },
];

/** Maps a web route (e.g. /planner/projects/12/flow-analytics) to a mobile destination. */
function routeForActionLink(link: string | null | undefined): { screen: 'FloorPlanViewer' | 'ComplianceReport'; projectId: number } | null {
  if (!link) return null;
  const match = link.match(/\/projects\/(\d+)\/(flow-analytics|compliance|editor)/);
  if (!match) return null;
  const projectId = Number(match[1]);
  const kind = match[2];
  if (kind === 'compliance') return { screen: 'ComplianceReport', projectId };
  return { screen: 'FloorPlanViewer', projectId };
}

function severityColor(severity: string): string {
  if (severity === 'critical') return '#D33B3B';
  if (severity === 'warning') return '#E0A82E';
  return '#6B7280';
}

function SeverityIcon({ severity, size = 16 }: { severity: string; size?: number }) {
  const color = severityColor(severity);
  if (severity === 'critical') return <IconAlertCircle size={size} color={color} />;
  if (severity === 'warning') return <IconWarning size={size} color={color} />;
  return <IconInfo size={size} color={color} />;
}

export default function NotificationsScreen({ navigation }: Props) {
  const dispatch = useAppDispatch();
  const { notifications, status } = useAppSelector((state) => state.notifications);
  const { palette } = useTheme();
  const prefs = useDateTimePrefs();

  const [severity, setSeverity] = useState<SeverityFilter>('all');
  const [type, setType] = useState<TypeFilter>('all');
  const [read, setRead] = useState<ReadFilter>('all');

  const [applyTarget, setApplyTarget] = useState<NotificationOut | null>(null);
  const [selectedProjectIds, setSelectedProjectIds] = useState<Set<number>>(new Set());
  const [applying, setApplying] = useState(false);
  const [applyResult, setApplyResult] = useState<NotificationApplyResult | null>(null);
  const [applyError, setApplyError] = useState('');

  const projects = useAppSelector((state) => state.projects.projects);

  useEffect(() => {
    const unsub = navigation.addListener('focus', () => {
      dispatch(fetchNotifications());
      dispatch(fetchProjects());
    });
    return unsub;
  }, [navigation, dispatch]);

  const openApply = (notification: NotificationOut) => {
    setApplyTarget(notification);
    setSelectedProjectIds(new Set(projects.map((p) => p.Proj_ID)));
    setApplyResult(null);
    setApplyError('');
  };

  const toggleProject = (projectId: number) => {
    setSelectedProjectIds((prev) => {
      const next = new Set(prev);
      if (next.has(projectId)) next.delete(projectId);
      else next.add(projectId);
      return next;
    });
  };

  const handleApply = async () => {
    if (!applyTarget || selectedProjectIds.size === 0) return;
    setApplying(true);
    setApplyError('');
    try {
      const result = await dispatch(
        applyRegulatoryAsync({ notifId: applyTarget.Notif_ID, projectIds: [...selectedProjectIds] })
      ).unwrap();
      setApplyResult(result);
      dispatch(fetchProjects());
    } catch (err) {
      setApplyError(typeof err === 'string' ? err : 'Could not apply the regulatory update.');
    } finally {
      setApplying(false);
    }
  };

  const visible = useMemo(() => {
    return notifications.filter((n) => {
      if (severity !== 'all' && n.Notif_Severity !== severity) return false;
      if (type === 'simulation' && n.Notif_Type !== 'simulation') return false;
      if (type === 'regulatory' && n.Notif_Type !== 'regulatory') return false;
      if (type === 'other' && (n.Notif_Type === 'simulation' || n.Notif_Type === 'regulatory')) return false;
      if (read === 'unread' && n.Notif_ReadFlag) return false;
      return true;
    });
  }, [notifications, severity, type, read]);

  const sections = useMemo(() => {
    const buckets: Record<string, NotificationOut[]> = { Today: [], Yesterday: [], Earlier: [] };
    for (const n of visible) {
      buckets[dayGroup(n.Notif_CreatedAt, prefs)].push(n);
    }
    return (['Today', 'Yesterday', 'Earlier'] as const)
      .filter((key) => buckets[key].length > 0)
      .map((key) => ({ title: key, data: buckets[key] }));
  }, [visible, prefs]);

  const unreadCount = notifications.filter((n) => !n.Notif_ReadFlag).length;

  const openNotification = (n: NotificationOut) => {
    if (!n.Notif_ReadFlag) dispatch(markReadAsync(n.Notif_ID));
    const dest = routeForActionLink(n.Notif_ActionLink);
    if (dest) {
      // `initial: false` keeps the project list in the stack beneath the target
      // screen so back navigation always lands somewhere.
      navigation.navigate('ProjectsTab', { screen: dest.screen, params: { projectId: dest.projectId }, initial: false });
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-venflo-bg" edges={['top', 'bottom']}>
      <View className="flex-row items-center justify-between px-5 pt-4">
        <AppText variant="display" className="text-[20px]">
          Notifications
        </AppText>
        <TouchableOpacity onPress={() => dispatch(markAllReadAsync())} disabled={unreadCount === 0} hitSlop={8}>
          <AppText variant="body-semibold" tone="blue" className="text-[12.5px]" style={unreadCount === 0 ? { opacity: 0.4 } : undefined}>
            Mark all read
          </AppText>
        </TouchableOpacity>
      </View>
      <AppText tone="soft" className="px-5 pt-0.5 text-[12px]">
        {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
      </AppText>

      <View className="mt-3 gap-2 px-5">
        <FilterChips options={SEVERITY_OPTIONS} value={severity} onChange={setSeverity} />
        <View className="flex-row items-center gap-2">
          <FilterChips options={TYPE_OPTIONS} value={type} onChange={setType} />
        </View>
        <TouchableOpacity
          onPress={() => setRead((prev) => (prev === 'unread' ? 'all' : 'unread'))}
          style={read === 'unread' ? { backgroundColor: palette.blue, borderColor: palette.blue } : undefined}
          className={`self-start rounded-full border px-3 py-1.5 ${read === 'unread' ? '' : 'border-venflo-border bg-white'}`}
        >
          <AppText variant="body-semibold" tone={read === 'unread' ? 'white' : 'soft'} className="text-[11.5px]">
            Unread only
          </AppText>
        </TouchableOpacity>
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(n) => String(n.Notif_ID)}
        contentContainerStyle={{ padding: 20, paddingTop: 14, gap: 8 }}
        refreshing={status === 'loading'}
        onRefresh={() => dispatch(fetchNotifications())}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <AppText variant="mono" tone="soft" className="mb-2 mt-3 text-[10px] uppercase tracking-[0.12em]">
            {section.title}
          </AppText>
        )}
        ListEmptyComponent={
          <EmptyState
            title="No notifications match"
            body={notifications.length === 0 ? 'All caught up!' : 'Try a different filter combination.'}
          />
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            onPress={() => openNotification(item)}
            activeOpacity={0.85}
            style={!item.Notif_ReadFlag ? { backgroundColor: palette.blueTint, borderColor: palette.blue } : undefined}
            className={`flex-row gap-3 rounded-xl border p-4 ${item.Notif_ReadFlag ? 'border-venflo-border bg-white' : ''}`}
          >
            <View className="mt-0.5">
              <SeverityIcon severity={item.Notif_Severity} />
            </View>
            <View className="flex-1">
              <View className="flex-row items-center justify-between gap-2">
                {item.Notif_Title ? (
                  <AppText variant="body-bold" className="flex-1 text-[13.5px]" numberOfLines={1}>
                    {item.Notif_Title}
                  </AppText>
                ) : (
                  <View className="flex-1" />
                )}
                <AppText variant="mono" tone="soft" className="text-[9.5px] uppercase tracking-[0.1em]">
                  {item.Notif_Type}
                </AppText>
              </View>
              <AppText className="mt-0.5 text-[12.5px] leading-relaxed">{item.Notif_Message}</AppText>
              {item.Notif_Type === 'regulatory' ? (
                <TouchableOpacity
                  onPress={() => openApply(item)}
                  style={{ backgroundColor: palette.blue }}
                  className="mt-2 self-start rounded-lg px-3 py-1.5"
                >
                  <AppText variant="body-bold" className="text-[11px] text-white">
                    Apply update to projects
                  </AppText>
                </TouchableOpacity>
              ) : null}
              <View className="mt-2 flex-row items-center justify-between">
                <AppText tone="soft" className="text-[10.5px]">
                  {item.Notif_CreatedAt ? formatDateTime(item.Notif_CreatedAt, prefs) : ''}
                </AppText>
                <TouchableOpacity
                  onPress={() => dispatch(deleteNotificationAsync(item.Notif_ID))}
                  hitSlop={6}
                  accessibilityLabel="Delete notification"
                >
                  <IconTrash size={13} color="#6B7280" />
                </TouchableOpacity>
              </View>
            </View>
          </TouchableOpacity>
        )}
      />

      <Modal
        visible={applyTarget != null}
        transparent
        animationType="slide"
        onRequestClose={() => !applying && setApplyTarget(null)}
      >
        <View className="flex-1 justify-end bg-black/40">
          <View className="max-h-[85%] rounded-t-2xl bg-white p-5">
            <AppText variant="display" className="text-[16px]">
              Apply regulatory update
            </AppText>
            <AppText tone="soft" className="mb-3 mt-0.5 text-[11.5px] leading-relaxed">
              Re-checks the selected projects against the updated fire-code rules and stores the fresh verdicts.
            </AppText>

            {applyError ? <Banner tone="error" message={applyError} onDismiss={() => setApplyError('')} /> : null}

            {applyResult ? (
              <>
                <Banner
                  tone={applyResult.new_critical > 0 ? 'error' : 'success'}
                  message={`Applied to ${applyResult.applied} project(s) — ${applyResult.new_critical} critical violation(s) found after the update.`}
                />
                {applyResult.results.map((result) => (
                  <View key={result.proj_id} className="flex-row items-center justify-between border-b border-venflo-border py-2.5">
                    <View className="mr-3 flex-1">
                      <AppText variant="body-semibold" className="text-[12.5px]" numberOfLines={1}>
                        {result.name}
                      </AppText>
                      {result.error ? (
                        <AppText tone="red" className="text-[10.5px]">
                          {result.error}
                        </AppText>
                      ) : (
                        <AppText tone="soft" className="text-[10.5px]">
                          score {result.score ?? '—'} · {result.violations ?? 0} violation(s), {result.critical ?? 0} critical
                        </AppText>
                      )}
                    </View>
                    {!result.error && (result.critical ?? 0) === 0 ? <IconCheck size={15} color="#1E8E5A" /> : null}
                  </View>
                ))}
                <View className="mt-4">
                  <PrimaryButton label="Done" onPress={() => setApplyTarget(null)} />
                </View>
              </>
            ) : (
              <>
                <View className="mb-1 flex-row items-center justify-between">
                  <AppText variant="mono" tone="soft" className="text-[10px] uppercase tracking-[0.1em]">
                    Projects ({selectedProjectIds.size} of {projects.length})
                  </AppText>
                  <TouchableOpacity
                    onPress={() =>
                      setSelectedProjectIds((prev) =>
                        prev.size === projects.length ? new Set() : new Set(projects.map((p) => p.Proj_ID))
                      )
                    }
                  >
                    <AppText variant="body-semibold" tone="blue" className="text-[11px]">
                      {selectedProjectIds.size === projects.length ? 'Clear all' : 'Select all'}
                    </AppText>
                  </TouchableOpacity>
                </View>
                {projects.map((project) => {
                  const checked = selectedProjectIds.has(project.Proj_ID);
                  return (
                    <TouchableOpacity
                      key={project.Proj_ID}
                      onPress={() => toggleProject(project.Proj_ID)}
                      className="flex-row items-center gap-2.5 border-b border-venflo-border py-2.5"
                    >
                      <View
                        style={checked ? { backgroundColor: palette.blue, borderColor: palette.blue } : undefined}
                        className={`h-5 w-5 items-center justify-center rounded border ${
                          checked ? '' : 'border-venflo-gray-300 bg-white'
                        }`}
                      >
                        {checked ? <IconCheck size={13} color="#FFFFFF" /> : null}
                      </View>
                      <View className="flex-1">
                        <AppText variant="body-semibold" className="text-[12.5px]" numberOfLines={1}>
                          {project.Proj_Name}
                        </AppText>
                        <AppText tone="soft" className="text-[10.5px]">
                          {project.Proj_VenueName || 'No venue named'}
                        </AppText>
                      </View>
                    </TouchableOpacity>
                  );
                })}
                {projects.length === 0 ? (
                  <AppText tone="soft" className="py-3 text-[12px]">
                    No projects to re-check yet.
                  </AppText>
                ) : null}
                <View className="mt-4 flex-row gap-2">
                  <View className="flex-1">
                    <PrimaryButton label="Cancel" variant="secondary" onPress={() => setApplyTarget(null)} disabled={applying} />
                  </View>
                  <View className="flex-1">
                    <PrimaryButton
                      label={applying ? 'Re-checking…' : `Apply to ${selectedProjectIds.size}`}
                      busy={applying}
                      disabled={selectedProjectIds.size === 0}
                      onPress={handleApply}
                    />
                  </View>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
