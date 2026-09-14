import { useEffect, useState } from 'react';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { FlatList, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { AppTabParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { deleteNotificationAsync, fetchNotifications, markAllReadAsync, markReadAsync } from '../../store/notificationSlice';
import EmptyState from '../../components/EmptyState';
import type { NotificationOut } from '../../api/types';

type Props = BottomTabScreenProps<AppTabParamList, 'NotificationsTab'>;

type Tab = 'all' | 'critical' | 'other';
const TABS: { value: Tab; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'critical', label: 'Critical' },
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

export default function NotificationsScreen({ navigation }: Props) {
  const dispatch = useAppDispatch();
  const { notifications, status } = useAppSelector((state) => state.notifications);
  const [tab, setTab] = useState<Tab>('all');

  useEffect(() => {
    const unsub = navigation.addListener('focus', () => {
      dispatch(fetchNotifications());
    });
    return unsub;
  }, [navigation, dispatch]);

  const visible = notifications.filter((n) => {
    if (tab === 'critical') return n.Notif_Severity === 'critical';
    if (tab === 'other') return n.Notif_Severity !== 'critical';
    return true;
  });

  const openNotification = (n: NotificationOut) => {
    if (!n.Notif_ReadFlag) dispatch(markReadAsync(n.Notif_ID));
    const dest = routeForActionLink(n.Notif_ActionLink);
    if (dest) {
      navigation.navigate('DashboardTab', { screen: dest.screen, params: { projectId: dest.projectId } });
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-venflo-bg" edges={['top', 'bottom']}>
      <View className="flex-row items-center justify-between px-5 pt-4">
        <Text className="text-[20px] font-bold text-venflo-text">Notifications</Text>
        <TouchableOpacity onPress={() => dispatch(markAllReadAsync())}>
          <Text className="text-[12.5px] font-semibold text-venflo-blue">Mark all read</Text>
        </TouchableOpacity>
      </View>

      <View className="mt-3 flex-row gap-1.5 px-5">
        {TABS.map((t) => (
          <TouchableOpacity
            key={t.value}
            onPress={() => setTab(t.value)}
            className={`rounded-full px-3.5 py-1.5 ${tab === t.value ? 'bg-venflo-blue' : 'border border-venflo-border bg-white'}`}
          >
            <Text className={`text-[12px] font-semibold ${tab === t.value ? 'text-white' : 'text-venflo-text-soft'}`}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <FlatList
        data={visible}
        keyExtractor={(n) => String(n.Notif_ID)}
        contentContainerStyle={{ padding: 20, gap: 8 }}
        refreshing={status === 'loading'}
        onRefresh={() => dispatch(fetchNotifications())}
        ListEmptyComponent={<EmptyState title="No notifications" body="All caught up!" />}
        renderItem={({ item }) => (
          <TouchableOpacity
            onPress={() => openNotification(item)}
            className={`flex-row gap-3 rounded-xl border p-4 ${
              item.Notif_ReadFlag ? 'border-venflo-border bg-white' : 'border-venflo-blue/30 bg-venflo-blue-tint'
            }`}
          >
            <View
              className="mt-1 h-2 w-2 rounded-full"
              style={{
                backgroundColor: item.Notif_Severity === 'critical' ? '#D33B3B' : item.Notif_Severity === 'warning' ? '#E0A82E' : '#CDD1DC',
              }}
            />
            <View className="flex-1">
              {item.Notif_Title ? <Text className="text-[13.5px] font-bold text-venflo-text">{item.Notif_Title}</Text> : null}
              <Text className="mt-0.5 text-[12.5px] leading-relaxed text-venflo-text">{item.Notif_Message}</Text>
              <View className="mt-2 flex-row items-center justify-between">
                <Text className="text-[10.5px] text-venflo-text-soft">
                  {item.Notif_CreatedAt ? new Date(item.Notif_CreatedAt).toLocaleString() : ''}
                </Text>
                <TouchableOpacity onPress={() => dispatch(deleteNotificationAsync(item.Notif_ID))}>
                  <Text className="text-[11px] text-venflo-text-soft">Remove</Text>
                </TouchableOpacity>
              </View>
            </View>
          </TouchableOpacity>
        )}
      />
    </SafeAreaView>
  );
}
