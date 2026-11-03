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
import SearchField from '../../components/SearchField';
import PrimaryButton from '../../components/PrimaryButton';
import { IconAlertCircle, IconCheck, IconFilter, IconInfo, IconTrash, IconWarning } from '../../components/icons/Icons';
import { dayGroup, formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { useTheme } from '../../theme/ThemeProvider';
import type { NotificationApplyResult, NotificationOut } from '../../api/types';

type Props = BottomTabScreenProps<AppTabParamList, 'NotificationsTab'>;

type FilterValue = 'all' | 'critical' | 'warning' | 'info' | 'simulation' | 'regulatory';

const FILTER_OPTIONS: { value: FilterValue; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'critical', label: 'Critical' },
  { value: 'warning', label: 'Warning' },
  { value: 'info', label: 'Info' },
  { value: 'simulation', label: 'Simulation' },
  { value: 'regulatory', label: 'Regulatory' },
];

/** Maps a web route (e.g. /planner/projects/12/flow-analytics) to a mobile destination. */
type ActionDestination =
  | { screen: 'FloorPlanViewer' | 'ComplianceReport'; projectId: number }
  | { screen: 'RegulationsHome'; focusRuleId?: number };

function routeForActionLink(link: string | null | undefined): ActionDestination | null {
  if (!link) return null;
  const regulation = link.match(/^\/planner\/regulations\/fire-codes(?:\?(.*))?$/);
  if (regulation) {
    // `?article=<Frcode_ID>` points at one rule; the Codes tab resolves it once
    // its articles load and opens the reference article.
    const ruleId = Number(new URLSearchParams(regulation[1] ?? '').get('article'));
    return { screen: 'RegulationsHome', focusRuleId: Number.isFinite(ruleId) && ruleId > 0 ? ruleId : undefined };
  }
  const match = link.match(/\/projects\/(\d+)\/(flow-analytics|compliance|editor)/);
  if (!match) return null;
  const projectId = Number(match[1]);
  const kind = match[2];
  if (kind === 'compliance') return { screen: 'ComplianceReport', projectId };
  return { screen: 'FloorPlanViewer', projectId };
}

function SeverityIcon({ severity, size = 16 }: { severity: string; size?: number }) {
  const { palette } = useTheme();
  const color = severity === 'critical' ? '#D33B3B' : severity === 'warning' ? '#B45309' : palette.blue;
  if (severity === 'critical') return <IconAlertCircle size={size} color={color} />;
  if (severity === 'warning') return <IconWarning size={size} color={color} />;
  return <IconInfo size={size} color={color} />;
}

export default function NotificationsScreen({ navigation }: Props) {
  const dispatch = useAppDispatch();
  const { notifications, status } = useAppSelector((state) => state.notifications);
  const { palette } = useTheme();
  const prefs = useDateTimePrefs();

  const [filter, setFilter] = useState<FilterValue>('all');
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [search, setSearch] = useState('');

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
    const needle = search.trim().toLowerCase();
    return notifications.filter((n) => {
      if (needle && !`${n.Notif_Title || ''} ${n.Notif_Message || ''}`.toLowerCase().includes(needle)) return false;
      if (filter === 'critical' || filter === 'warning' || filter === 'info') return n.Notif_Severity === filter;
      if (filter === 'simulation' || filter === 'regulatory') return n.Notif_Type === filter;
      return true;
    });
  }, [notifications, filter, search]);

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
    if (!dest) return;
    if (dest.screen === 'RegulationsHome') {
      navigation.navigate('RegulationsTab', {
        screen: 'RegulationsHome',
        params: dest.focusRuleId != null ? { focusRuleId: dest.focusRuleId } : undefined,
      });
      return;
    }
    // `initial: false` keeps the project list in the stack beneath the target
    // screen so back navigation always lands somewhere.
    navigation.navigate('ProjectsTab', { screen: dest.screen, params: { projectId: dest.projectId }, initial: false });
  };

  return (
    <SafeAreaView className="flex-1 bg-white" edges={['top', 'bottom']}>
      <View className="flex-row items-center justify-between px-5 pt-4">
        <AppText variant="display" className="text-[22px] leading-[27px] text-venflo-blue-dark">
          Notifications
        </AppText>
        <TouchableOpacity
          onPress={() => dispatch(markAllReadAsync())}
          disabled={unreadCount === 0}
          hitSlop={8}
          style={{ backgroundColor: palette.blue }}
          className={`rounded-full px-3.5 py-2 ${unreadCount === 0 ? 'opacity-40' : ''}`}
        >
          <AppText variant="body-semibold" className="text-[11.5px] text-white">
            Mark all read
          </AppText>
        </TouchableOpacity>
      </View>
      <AppText tone="soft" className="px-5 pt-1 text-[13px]">
        {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
      </AppText>

      <View className="mt-3 flex-row items-center gap-2 px-5">
        <View className="flex-1">
          <SearchField value={search} onChangeText={setSearch} placeholder="Search notifications" pill />
        </View>
        <TouchableOpacity
          onPress={() => setFilterMenuOpen((open) => !open)}
          accessibilityRole="button"
          accessibilityLabel="Filter notifications"
          accessibilityState={{ expanded: filterMenuOpen }}
          style={filter !== 'all' || filterMenuOpen ? {
            backgroundColor: palette.blue,
            borderColor: palette.blue,
            shadowColor: '#0F285F',
            shadowOpacity: 0.16,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 3 },
            elevation: 2,
          } : { borderColor: '#E2E5EE', backgroundColor: '#FFFFFF' }}
          className="h-11 w-11 items-center justify-center rounded-full border"
        >
          <IconFilter size={17} color={filter !== 'all' || filterMenuOpen ? '#FFFFFF' : '#4B5160'} />
        </TouchableOpacity>
      </View>

      {filterMenuOpen && (
        <View
          className="mx-5 mt-2 overflow-hidden rounded-2xl border border-venflo-border bg-white"
          style={{
            shadowColor: '#0F285F',
            shadowOpacity: 0.08,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 8 },
            elevation: 4,
          }}
        >
          {FILTER_OPTIONS.map((option, index) => {
            const selected = filter === option.value;
            return (
              <TouchableOpacity
                key={option.value}
                onPress={() => {
                  setFilter(option.value);
                  setFilterMenuOpen(false);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                className={`flex-row items-center justify-between px-4 py-3 ${
                  index === FILTER_OPTIONS.length - 1 ? '' : 'border-b border-venflo-border'
                }`}
                style={selected ? { backgroundColor: palette.blueTint } : undefined}
              >
                <AppText
                  variant={selected ? 'body-semibold' : 'body'}
                  className="flex-1 text-[12.5px]"
                  style={selected ? { color: palette.blue } : undefined}
                >
                  {option.label}
                </AppText>
                {selected ? <IconCheck size={14} color={palette.blue} /> : null}
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      <SectionList
        sections={sections}
        keyExtractor={(n) => String(n.Notif_ID)}
        contentContainerStyle={{ padding: 20, paddingTop: 14, gap: 10, backgroundColor: '#FFFFFF' }}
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
        renderItem={({ item }) => {
          const unread = !item.Notif_ReadFlag;
          const bar = item.Notif_Severity === 'critical' ? '#D33B3B'
            : item.Notif_Severity === 'warning' ? '#E0A82E' : palette.blue;
          const tile = item.Notif_Severity === 'critical' ? '#FDECEC'
            : item.Notif_Severity === 'warning' ? '#FFF3D6' : palette.blueTint;

          return (
            <TouchableOpacity
              onPress={() => openNotification(item)}
              activeOpacity={0.85}
              style={[
                {
                  shadowColor: '#0F285F',
                  shadowOpacity: 0.05,
                  shadowRadius: 16,
                  shadowOffset: { width: 0, height: 8 },
                  elevation: 2,
                  backgroundColor: unread ? palette.blueTint : '#FFFFFF',
                  borderColor: unread ? palette.blue : '#DCE6F7',
                },
              ]}
              className="relative flex-row gap-3 overflow-hidden rounded-[20px] border p-4"
            >
              {unread && (
                <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, backgroundColor: bar }} />
              )}
              <View
                style={{ backgroundColor: tile }}
                className="mt-0.5 h-9 w-9 items-center justify-center rounded-[10px]"
              >
                <SeverityIcon severity={item.Notif_Severity} size={17} />
              </View>
              <View className="flex-1">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="min-w-0 flex-1 flex-row items-center gap-2">
                    {item.Notif_Title ? (
                      <AppText
                        variant={unread ? 'body-bold' : 'body-semibold'}
                        className="flex-1 text-[14px] text-venflo-blue-dark"
                        numberOfLines={1}
                      >
                        {item.Notif_Title}
                      </AppText>
                    ) : (
                      <View className="flex-1" />
                    )}
                    {unread && <View className="h-2 w-2 rounded-full" style={{ backgroundColor: palette.blue }} />}
                  </View>
                  <AppText variant="mono" tone="soft" className="text-[9.5px] uppercase tracking-[0.1em]">
                    {item.Notif_Type}
                  </AppText>
                </View>
                <AppText className="mt-1 text-[12.5px] leading-relaxed text-[#3B4C70]">{item.Notif_Message}</AppText>
                {item.Notif_Type === 'regulatory' ? (
                  <View className="mt-2.5 flex-row items-center gap-2">
                    <TouchableOpacity
                      onPress={() => openApply(item)}
                      style={{ backgroundColor: palette.blueTint }}
                      className="self-start rounded-full px-3 py-1.5"
                    >
                      <AppText variant="body-semibold" tone="blue" className="text-[11px]">
                        Apply update to projects
                      </AppText>
                    </TouchableOpacity>
                    {/* Tapping the card acknowledges; say so, or the row looks
                        like nothing happened after coming back to this screen. */}
                    {!unread ? (
                      <AppText variant="body-semibold" className="text-[11px]" style={{ color: '#0F6B43' }}>
                        Acknowledged
                      </AppText>
                    ) : null}
                  </View>
                ) : null}
                <View className="mt-2.5 flex-row items-center justify-between">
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
          );
        }}
      />

      <Modal
        visible={applyTarget != null}
        transparent
        animationType="slide"
        onRequestClose={() => !applying && setApplyTarget(null)}
      >
        <View className="flex-1 justify-end bg-black/40">
          <View className="max-h-[85%] rounded-t-[24px] bg-white p-5">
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
                        className={`h-5 w-5 items-center justify-center rounded-full border ${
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
