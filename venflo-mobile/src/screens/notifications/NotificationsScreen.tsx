import { useEffect, useMemo, useState } from 'react';
import { useBottomTabBarHeight, type BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { Modal, ScrollView, SectionList, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { AppTabParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  applyRegulatoryAsync,
  clearReadNotificationsAsync,
  deleteNotificationAsync,
  fetchNotifications,
  markAllReadAsync,
  markReadAsync,
} from '../../store/notificationSlice';
import { fetchProjects } from '../../store/projectSlice';
import { fetchRules } from '../../store/complianceSlice';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import PrimaryButton from '../../components/PrimaryButton';
import {
  IconAlertCircle,
  IconBell,
  IconBook,
  IconCheck,
  IconChevronDown,
  IconInfo,
  IconSearch,
  IconTrash,
  IconX,
} from '../../components/icons/Icons';
import { dayGroup, formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { useTheme } from '../../theme/ThemeProvider';
import type { NotificationApplyResult, NotificationOut } from '../../api/types';

type Props = BottomTabScreenProps<AppTabParamList, 'NotificationsTab'>;

type ReadFilter = 'unread' | 'read' | 'all';
type SeverityFilter = 'all' | 'critical' | 'warning' | 'info';
type CategoryFilter = 'all' | 'critical' | 'simulation' | 'regulatory' | 'other';
type DateFilter = 'all' | 'today' | '7d' | '30d';

/* The four dropdowns the web notification bar carries, with the same wording. */
const READ_OPTIONS: { value: ReadFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
  { value: 'read', label: 'Read' },
];

const SEVERITY_OPTIONS: { value: SeverityFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'critical', label: 'Critical' },
  { value: 'warning', label: 'Warning' },
  { value: 'info', label: 'Info' },
];

const CATEGORY_OPTIONS: { value: CategoryFilter; label: string }[] = [
  { value: 'all', label: 'All Kinds' },
  { value: 'critical', label: 'Critical Violation' },
  { value: 'simulation', label: 'Simulations' },
  { value: 'regulatory', label: 'Regulatory Updates' },
  { value: 'other', label: 'Other Alerts' },
];

const DATE_OPTIONS: { value: DateFilter; label: string }[] = [
  { value: 'all', label: 'All Time' },
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
];

/** Cutoff instant for a date-range filter, matching the web notification bar. */
function dateCutoff(range: DateFilter): number | null {
  if (range === 'all') return null;
  const now = new Date();
  if (range === 'today') {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    return start.getTime();
  }
  return now.getTime() - (range === '7d' ? 7 : 30) * 24 * 60 * 60 * 1000;
}

const PAGE_BG = '#F3F5FA';
const TEXT_PRIMARY = '#0F172A';
const TEXT_SECONDARY = '#475569';
const BORDER = '#E2E8F0';
const NEUTRAL_TILE = '#E2E8F0';
const SIMULATION_TILE = '#E4E9FA';
const DIVIDER = '#EEF1F6';

/** Maps a web route (e.g. /planner/projects/12/flow-analytics) to a mobile destination. */
type ActionDestination =
  | { screen: 'FloorPlanViewer' | 'ComplianceReport' | 'FlowAnalytics'; projectId: number }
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
  const match = link.match(/\/projects\/(\d+)\/(flow-analytics|heatmap|compliance|editor)/);
  if (!match) return null;
  const projectId = Number(match[1]);
  const kind = match[2];
  if (kind === 'compliance') return { screen: 'ComplianceReport', projectId };
  if (kind === 'flow-analytics' || kind === 'heatmap') return { screen: 'FlowAnalytics', projectId };
  return { screen: 'FloorPlanViewer', projectId };
}

function notificationVisual(type: string | null | undefined, navy: string) {
  switch ((type || '').toLowerCase()) {
    case 'critical':
      return {
        tileBg: '#FEE2E2',
        iconColor: '#B91C1C',
        tagBg: '#FEE2E2',
        tagColor: '#B91C1C',
        label: 'Critical',
        Icon: IconAlertCircle,
      };
    case 'simulation':
      return {
        tileBg: SIMULATION_TILE,
        iconColor: navy,
        tagBg: SIMULATION_TILE,
        tagColor: navy,
        label: 'Simulation',
        Icon: IconInfo,
      };
    case 'regulatory':
      return {
        tileBg: NEUTRAL_TILE,
        iconColor: '#334155',
        tagBg: NEUTRAL_TILE,
        tagColor: '#334155',
        label: 'Regulatory',
        Icon: IconBook,
      };
    default:
      return {
        tileBg: NEUTRAL_TILE,
        iconColor: '#334155',
        tagBg: NEUTRAL_TILE,
        tagColor: '#334155',
        label: type || 'Update',
        Icon: IconInfo,
      };
  }
}

export default function NotificationsScreen({ navigation }: Props) {
  const dispatch = useAppDispatch();
  const { notifications, status } = useAppSelector((state) => state.notifications);
  const { palette } = useTheme();
  const tabBarHeight = useBottomTabBarHeight();
  const prefs = useDateTimePrefs();

  const [readStatus, setReadStatus] = useState<ReadFilter>('unread');
  const [severity, setSeverity] = useState<SeverityFilter>('all');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [dateRange, setDateRange] = useState<DateFilter>('all');
  const [openMenu, setOpenMenu] = useState<'read' | 'severity' | 'category' | 'date' | null>(null);
  const [clearingRead, setClearingRead] = useState(false);
  const [search, setSearch] = useState('');

  const [applyTarget, setApplyTarget] = useState<NotificationOut | null>(null);
  const [selectedProjectIds, setSelectedProjectIds] = useState<Set<number>>(new Set());
  const [applying, setApplying] = useState(false);
  const [applyResult, setApplyResult] = useState<NotificationApplyResult | null>(null);
  const [applyError, setApplyError] = useState('');
  const [acknowledgingId, setAcknowledgingId] = useState<number | null>(null);
  const [ackBanner, setAckBanner] = useState<{ tone: 'success' | 'error' | 'info'; message: string } | null>(null);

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

  const handleAcknowledge = async (item: NotificationOut) => {
    if (acknowledgingId === item.Notif_ID) return;
    setAcknowledgingId(item.Notif_ID);
    setAckBanner(null);
    try {
      await dispatch(markReadAsync(item.Notif_ID)).unwrap();
      dispatch(fetchRules({ force: true }));
      setAckBanner({ tone: 'success', message: 'Regulatory update acknowledged.' });
    } catch (err) {
      const msg = typeof err === 'string' ? err : '';
      if (/not found|404/i.test(msg)) {
        setAckBanner({ tone: 'info', message: 'This notification is no longer available — refreshing list.' });
        dispatch(fetchNotifications());
      } else {
        setAckBanner({
          tone: 'error',
          message: msg || 'Could not acknowledge notification.',
        });
      }
    } finally {
      setAcknowledgingId(null);
    }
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
      dispatch(fetchRules({ force: true }));
    } catch (err) {
      setApplyError(typeof err === 'string' ? err : 'Could not apply the regulatory update.');
    } finally {
      setApplying(false);
    }
  };

  const unreadCount = notifications.filter((n) => !n.Notif_ReadFlag).length;
  const readCount = notifications.length - unreadCount;

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const cutoff = dateCutoff(dateRange);
    return notifications.filter((n) => {
      if (readStatus === 'unread' && n.Notif_ReadFlag) return false;
      if (readStatus === 'read' && !n.Notif_ReadFlag) return false;
      if (needle && !`${n.Notif_Title || ''} ${n.Notif_Message || ''}`.toLowerCase().includes(needle)) return false;
      if (severity !== 'all' && n.Notif_Severity !== severity) return false;
      if (category === 'other') {
        if (['critical', 'simulation', 'regulatory'].includes(n.Notif_Type)) return false;
      } else if (category !== 'all' && n.Notif_Type !== category) {
        return false;
      }
      if (cutoff != null && new Date(n.Notif_CreatedAt || 0).getTime() < cutoff) return false;
      return true;
    });
  }, [notifications, readStatus, severity, category, dateRange, search]);

  const sections = useMemo(() => {
    const buckets: Record<string, NotificationOut[]> = { Today: [], Yesterday: [], Earlier: [] };
    for (const n of visible) {
      buckets[dayGroup(n.Notif_CreatedAt, prefs)].push(n);
    }
    return (['Today', 'Yesterday', 'Earlier'] as const)
      .filter((key) => buckets[key].length > 0)
      .map((key) => ({ title: key, data: buckets[key] }));
  }, [visible, prefs]);

  const handleClearRead = async () => {
    if (clearingRead || readCount === 0) return;
    setClearingRead(true);
    try {
      const deleted = await dispatch(clearReadNotificationsAsync()).unwrap();
      setAckBanner({
        tone: 'success',
        message: deleted > 0 ? `Cleared ${deleted} read notification${deleted === 1 ? '' : 's'}.` : 'Read notifications cleared.',
      });
    } catch (err) {
      setAckBanner({
        tone: 'error',
        message: typeof err === 'string' ? err : 'Could not clear read notifications.',
      });
    } finally {
      setClearingRead(false);
    }
  };

  const openNotification = (n: NotificationOut) => {
    if (!n.Notif_ReadFlag && n.Notif_Type !== 'regulatory') dispatch(markReadAsync(n.Notif_ID));
    const dest = routeForActionLink(n.Notif_ActionLink);
    if (!dest) {
      if (n.Notif_ActionLink?.startsWith('/admin/') && n.Notif_ActionLink.includes('fire-code-rules')) {
        navigation.navigate('RegulationsTab', { screen: 'RegulationsHome' });
        return;
      }
      setAckBanner({ tone: 'info', message: 'This notification has no linked page to open.' });
      return;
    }
    if (dest.screen === 'RegulationsHome') {
      navigation.navigate('RegulationsTab', {
        screen: 'RegulationsHome',
        params: dest.focusRuleId != null ? { focusRuleId: dest.focusRuleId } : undefined,
      });
      return;
    }
    if (projects.length > 0 && !projects.some((p) => p.Proj_ID === dest.projectId)) {
      setAckBanner({ tone: 'error', message: 'That project could not be found — it may have been deleted.' });
      return;
    }
    // `initial: false` keeps the project list in the stack beneath the target
    // screen so back navigation always lands somewhere.
    navigation.navigate('ProjectsTab', { screen: dest.screen, params: { projectId: dest.projectId }, initial: false });
  };

  return (
    <SafeAreaView className="flex-1" style={{ backgroundColor: PAGE_BG }} edges={['top']}>
      <View style={{ paddingHorizontal: 20, paddingTop: 8, gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <AppText variant="display" style={{ fontSize: 28, lineHeight: 32, color: TEXT_PRIMARY }}>
              Notifications
            </AppText>
            <AppText style={{ marginTop: 2, fontSize: 14, color: TEXT_SECONDARY }}>
              {unreadCount} unread
            </AppText>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            {readCount > 0 ? (
              <TouchableOpacity
                onPress={handleClearRead}
                disabled={clearingRead}
                accessibilityRole="button"
                accessibilityLabel="Clear read notifications"
                style={{
                  minHeight: 40,
                  paddingHorizontal: 12,
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: BORDER,
                  backgroundColor: '#FFFFFF',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: clearingRead ? 0.5 : 1,
                }}
              >
                <AppText variant="body-semibold" style={{ fontSize: 12, color: TEXT_SECONDARY }} numberOfLines={1}>
                  {clearingRead ? 'Clearing…' : `Clear read (${readCount})`}
                </AppText>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              onPress={() => dispatch(markAllReadAsync())}
              disabled={unreadCount === 0}
              accessibilityRole="button"
              accessibilityLabel="Mark all notifications as read"
              accessibilityState={{ disabled: unreadCount === 0 }}
              style={{
                minHeight: 40,
                paddingHorizontal: 12,
                borderRadius: 999,
                backgroundColor: palette.blue,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
                flexShrink: 0,
                opacity: unreadCount === 0 ? 0.4 : 1,
              }}
            >
              <IconCheck size={15} color="#FFFFFF" />
              <AppText variant="body-semibold" style={{ fontSize: 12, color: '#FFFFFF' }} numberOfLines={1}>
                Mark all read
              </AppText>
            </TouchableOpacity>
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 8 }}>
          {([
            { id: 'unread', label: `Unread (${unreadCount})` },
            { id: 'all', label: `All (${notifications.length})` },
          ] as const).map((tab) => {
            const active = readStatus === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                onPress={() => setReadStatus(tab.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: active ? palette.blue : BORDER,
                  backgroundColor: active ? palette.blue : '#FFFFFF',
                }}
              >
                <AppText
                  variant="body-semibold"
                  style={{ fontSize: 12.5, color: active ? '#FFFFFF' : TEXT_SECONDARY }}
                >
                  {tab.label}
                </AppText>
              </TouchableOpacity>
            );
          })}
        </View>

        {ackBanner ? (
          <Banner tone={ackBanner.tone} message={ackBanner.message} onDismiss={() => setAckBanner(null)} />
        ) : null}

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View
            style={{
              flex: 1,
              height: 48,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: BORDER,
              backgroundColor: '#FFFFFF',
              paddingHorizontal: 14,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <IconSearch size={20} color={TEXT_SECONDARY} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search notifications"
              placeholderTextColor="#94A3B8"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              accessibilityLabel="Search notifications"
              style={{ flex: 1, marginLeft: 10, fontFamily: 'Inter_400Regular', fontSize: 14, color: TEXT_PRIMARY }}
            />
            {search ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Clear search"
                onPress={() => setSearch('')}
                hitSlop={8}
              >
                <IconX size={16} color={TEXT_SECONDARY} />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {/* Read status, severity, category and date range — the same four
            filters the web notification bar carries. */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingRight: 4 }}
        >
          {([
            {
              key: 'read' as const,
              label: 'Read status',
              value:
                readStatus === 'read'
                  ? 'Read'
                  : readStatus === 'all'
                    ? 'All'
                    : 'Unread',
              options: READ_OPTIONS,
            },
            {
              key: 'severity' as const,
              label: 'Severity',
              value: SEVERITY_OPTIONS.find((o) => o.value === severity)?.label ?? 'All',
              options: SEVERITY_OPTIONS,
            },
            {
              key: 'category' as const,
              label: 'Category',
              value: CATEGORY_OPTIONS.find((o) => o.value === category)?.label ?? 'All Kinds',
              options: CATEGORY_OPTIONS,
            },
            {
              key: 'date' as const,
              label: 'Date range',
              value: DATE_OPTIONS.find((o) => o.value === dateRange)?.label ?? 'All Time',
              options: DATE_OPTIONS,
            },
          ]).map((dropdown) => {
            const open = openMenu === dropdown.key;
            return (
              <TouchableOpacity
                key={dropdown.key}
                onPress={() => setOpenMenu(open ? null : dropdown.key)}
                accessibilityRole="button"
                accessibilityLabel={`${dropdown.label}: ${dropdown.value}`}
                accessibilityState={{ expanded: open }}
                style={{
                  minHeight: 40,
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: open ? palette.blue : BORDER,
                  backgroundColor: open ? '#EEF1FB' : '#FFFFFF',
                  paddingHorizontal: 12,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <AppText variant="body-semibold" style={{ fontSize: 12, color: TEXT_SECONDARY }}>
                  {dropdown.label}
                </AppText>
                <AppText variant="body-semibold" style={{ fontSize: 12, color: palette.blue }}>
                  {dropdown.value}
                </AppText>
                <IconChevronDown size={12} color={open ? palette.blue : TEXT_SECONDARY} />
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {openMenu ? (
          <View
            style={{
              borderRadius: 14,
              borderWidth: 1,
              borderColor: BORDER,
              backgroundColor: '#FFFFFF',
              overflow: 'hidden',
              shadowColor: '#0F172A',
              shadowOpacity: 0.06,
              shadowRadius: 2,
              shadowOffset: { width: 0, height: 1 },
              elevation: 1,
            }}
          >
            {(() => {
              if (openMenu === 'read') {
                return READ_OPTIONS.map((option, index) => {
                  const selected = readStatus === option.value;
                  return (
                    <TouchableOpacity
                      key={option.value}
                      onPress={() => {
                        setReadStatus(option.value);
                        setOpenMenu(null);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      style={{
                        minHeight: 44,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        paddingHorizontal: 14,
                        borderTopWidth: index === 0 ? 0 : 1,
                        borderTopColor: DIVIDER,
                        backgroundColor: selected ? '#EEF1FB' : undefined,
                      }}
                    >
                      <AppText
                        variant={selected ? 'body-semibold' : 'body'}
                        style={{ flex: 1, fontSize: 14, color: selected ? palette.blue : TEXT_PRIMARY }}
                      >
                        {option.label}
                      </AppText>
                      {selected ? <IconCheck size={16} color={palette.blue} /> : null}
                    </TouchableOpacity>
                  );
                });
              }
              const options =
                openMenu === 'severity' ? SEVERITY_OPTIONS : openMenu === 'category' ? CATEGORY_OPTIONS : DATE_OPTIONS;
              const current = openMenu === 'severity' ? severity : openMenu === 'category' ? category : dateRange;
              const select = (value: string) => {
                if (openMenu === 'severity') setSeverity(value as SeverityFilter);
                else if (openMenu === 'category') setCategory(value as CategoryFilter);
                else setDateRange(value as DateFilter);
                setOpenMenu(null);
              };
              return options.map((option, index) => {
                const selected = current === option.value;
                return (
                  <TouchableOpacity
                    key={option.value}
                    onPress={() => select(option.value)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={{
                      minHeight: 44,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingHorizontal: 14,
                      borderTopWidth: index === 0 ? 0 : 1,
                      borderTopColor: DIVIDER,
                      backgroundColor: selected ? '#EEF1FB' : undefined,
                    }}
                  >
                    <AppText
                      variant={selected ? 'body-semibold' : 'body'}
                      style={{ flex: 1, fontSize: 14, color: selected ? palette.blue : TEXT_PRIMARY }}
                    >
                      {option.label}
                    </AppText>
                    {selected ? <IconCheck size={16} color={palette.blue} /> : null}
                  </TouchableOpacity>
                );
              });
            })()}
          </View>
        ) : null}
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(n) => String(n.Notif_ID)}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 14,
          paddingBottom: tabBarHeight + 16,
          backgroundColor: PAGE_BG,
        }}
        refreshing={status === 'loading'}
        onRefresh={() => dispatch(fetchNotifications())}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <AppText
            variant="body-semibold"
            style={{
              marginTop: 4,
              marginBottom: 8,
              fontSize: 12,
              letterSpacing: 0.96,
              color: TEXT_SECONDARY,
              textTransform: 'uppercase',
            }}
          >
            {section.title}
          </AppText>
        )}
        ListEmptyComponent={
          <View style={{ alignItems: 'center', paddingVertical: 48, paddingHorizontal: 24 }}>
            <View
              style={{
                width: 56,
                height: 56,
                borderRadius: 16,
                backgroundColor: SIMULATION_TILE,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <IconBell size={26} color={palette.blue} />
            </View>
            <AppText variant="body-semibold" style={{ marginTop: 12, fontSize: 16, color: TEXT_PRIMARY }}>
              No notifications match
            </AppText>
            <AppText style={{ marginTop: 4, fontSize: 13, lineHeight: 20, color: TEXT_SECONDARY, textAlign: 'center' }}>
              {notifications.length === 0 ? 'All caught up!' : 'Try a different filter combination.'}
            </AppText>
          </View>
        }
        renderItem={({ item }) => {
          const unread = !item.Notif_ReadFlag;
          const visual = notificationVisual(item.Notif_Type, palette.blue);
          const TypeIcon = visual.Icon;

          return (
            <View
              style={{
                marginBottom: 12,
                borderRadius: 18,
                paddingVertical: 14,
                paddingHorizontal: 16,
                flexDirection: 'row',
                gap: 12,
                backgroundColor: unread ? '#FFFFFF' : 'transparent',
                borderWidth: unread ? 0 : 1,
                borderColor: unread ? undefined : BORDER,
                ...(unread
                  ? {
                      shadowColor: '#0F172A',
                      shadowOpacity: 0.08,
                      shadowRadius: 2,
                      shadowOffset: { width: 0, height: 1 },
                      elevation: 1,
                    }
                  : {}),
              }}
            >
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 12,
                  backgroundColor: visual.tileBg,
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginTop: 1,
                }}
              >
                <TypeIcon size={22} color={visual.iconColor} />
              </View>

              <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
                <TouchableOpacity
                  onPress={() => openNotification(item)}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel={item.Notif_Title || item.Notif_Message}
                  style={{ gap: 6 }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <AppText
                      variant={unread ? 'body-semibold' : 'body-medium'}
                      numberOfLines={1}
                      style={{ flex: 1, minWidth: 0, fontSize: 15, color: TEXT_PRIMARY }}
                    >
                      {item.Notif_Title || 'Notification'}
                    </AppText>
                    {unread ? (
                      <View
                        accessible
                        accessibilityLabel="Unread"
                        style={{ width: 9, height: 9, borderRadius: 4.5, backgroundColor: palette.blue }}
                      />
                    ) : null}
                  </View>

                  <View style={{ flexDirection: 'row' }}>
                    <View style={{ backgroundColor: visual.tagBg, paddingVertical: 3, paddingHorizontal: 10, borderRadius: 999 }}>
                      <AppText
                        variant="body-bold"
                        style={{ fontSize: 11, letterSpacing: 0.55, color: visual.tagColor, textTransform: 'uppercase' }}
                      >
                        {item.Notif_Type || 'Update'}
                      </AppText>
                    </View>
                  </View>

                  <AppText style={{ fontSize: 13, lineHeight: 20, color: TEXT_SECONDARY }} numberOfLines={3}>
                    {item.Notif_Message}
                  </AppText>
                </TouchableOpacity>

                {item.Notif_Type === 'regulatory' ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <TouchableOpacity
                      onPress={() => openApply(item)}
                      accessibilityRole="button"
                      style={{ backgroundColor: '#EEF1FB', borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12 }}
                    >
                      <AppText variant="body-semibold" style={{ fontSize: 12, color: palette.blue }}>
                        Apply update to projects
                      </AppText>
                    </TouchableOpacity>
                    {unread ? (
                      <TouchableOpacity
                        onPress={() => handleAcknowledge(item)}
                        disabled={acknowledgingId === item.Notif_ID}
                        accessibilityRole="button"
                        style={{
                          borderWidth: 1,
                          borderColor: BORDER,
                          backgroundColor: '#FFFFFF',
                          borderRadius: 999,
                          paddingVertical: 6,
                          paddingHorizontal: 12,
                          opacity: acknowledgingId === item.Notif_ID ? 0.55 : 1,
                        }}
                      >
                        <AppText variant="body-semibold" style={{ fontSize: 12, color: TEXT_PRIMARY }}>
                          {acknowledgingId === item.Notif_ID ? 'Acknowledging…' : 'Acknowledge'}
                        </AppText>
                      </TouchableOpacity>
                    ) : (
                      <AppText variant="body-semibold" style={{ fontSize: 12, color: '#0F6B43' }}>
                        ✓ Acknowledged
                      </AppText>
                    )}
                  </View>
                ) : null}

                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <AppText style={{ fontSize: 12, color: TEXT_SECONDARY }}>
                    {item.Notif_CreatedAt ? formatDateTime(item.Notif_CreatedAt, prefs) : ''}
                  </AppText>
                  <TouchableOpacity
                    onPress={() => dispatch(deleteNotificationAsync(item.Notif_ID))}
                    accessibilityRole="button"
                    accessibilityLabel="Delete notification"
                    hitSlop={6}
                    style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center', marginVertical: -13, marginRight: -8 }}
                  >
                    <IconTrash size={18} color={TEXT_SECONDARY} />
                  </TouchableOpacity>
                </View>
              </View>
            </View>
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
            <AppText tone="soft" className="mb-3 mt-0.5 text-[12px] leading-relaxed">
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
                      <AppText variant="body-semibold" className="text-[13px]" numberOfLines={1}>
                        {result.name}
                      </AppText>
                      {result.error ? (
                        <AppText tone="red" className="text-[11px]">
                          {result.error}
                        </AppText>
                      ) : (
                        <AppText tone="soft" className="text-[11px]">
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
                  <AppText variant="body-semibold" className="text-[11px]" style={{ letterSpacing: 0.88, color: TEXT_SECONDARY, textTransform: 'uppercase' }}>
                    Projects ({selectedProjectIds.size} of {projects.length})
                  </AppText>
                  <TouchableOpacity
                    onPress={() =>
                      setSelectedProjectIds((prev) =>
                        prev.size === projects.length ? new Set() : new Set(projects.map((p) => p.Proj_ID))
                      )
                    }
                  >
                    <AppText variant="body-semibold" tone="blue" className="text-[12px]">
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
                        <AppText variant="body-semibold" className="text-[13px]" numberOfLines={1}>
                          {project.Proj_Name}
                        </AppText>
                        <AppText tone="soft" className="text-[11px]">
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
