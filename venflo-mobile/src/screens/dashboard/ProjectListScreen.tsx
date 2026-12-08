import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { FlatList, Modal, Pressable, RefreshControl, ScrollView, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import type { ProjectStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchProjects, type Project } from '../../store/projectSlice';
import EmptyState from '../../components/EmptyState';
import AppText from '../../components/AppText';
import { IconCalendar, IconChart, IconCheck, IconChevronDown, IconChevronRight, IconSearch, IconUser, IconX } from '../../components/icons/Icons';
import { useTheme } from '../../theme/ThemeProvider';
import { formatDate } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { SORT_OPTIONS, sortProjects, type SortKey } from './projectSort';

type Props = NativeStackScreenProps<ProjectStackParamList, 'ProjectList'>;

type StatusFilter = '' | 'draft' | 'active' | 'completed' | 'archived';

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'draft', label: 'Draft' },
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
  { value: 'archived', label: 'Archived' },
];

const PAGE_BG = '#F3F5FA';
const TEXT_PRIMARY = '#0F172A';
const TEXT_SECONDARY = '#475569';
const BORDER = '#E2E8F0';
const CLEAR = 80;
const WATCH = 60;

export default function ProjectListScreen({ navigation }: Props) {
  const dispatch = useAppDispatch();
  const { projects, status } = useAppSelector((state) => state.projects);
  const { palette } = useTheme();
  const tabBarHeight = useBottomTabBarHeight();

  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<StatusFilter>('');
  const [sort, setSort] = useState<SortKey>('recent');
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    (overrides?: { status?: StatusFilter; search?: string; sort?: SortKey }) => {
      const nextStatus = overrides?.status ?? filterStatus;
      const nextSearch = overrides?.search ?? search;
      const nextSort = overrides?.sort ?? sort;
      return dispatch(
        fetchProjects({
          status: nextStatus || undefined,
          search: nextSearch.trim() || undefined,
          sort: nextSort,
        })
      );
    },
    [dispatch, filterStatus, search, sort]
  );

  const sortedProjects = useMemo(() => sortProjects(projects, sort), [projects, sort]);
  const activeSortLabel = SORT_OPTIONS.find((opt) => opt.value === sort)?.label ?? 'Recently checked';
  const hasFilters = Boolean(search.trim() || filterStatus);

  const isFocused = useIsFocused();
  const mountedRef = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      load();
    }, 300);
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    if (isFocused) load();
  }, [isFocused, load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const loading = status === 'loading' && projects.length === 0;

  return (
    <SafeAreaView className="flex-1" style={{ backgroundColor: PAGE_BG }} edges={['top']}>
      <View style={{ paddingHorizontal: 20, paddingTop: 8, gap: 14 }}>
        <View>
          <AppText variant="display" className="text-[28px] leading-[32px]" style={{ color: TEXT_PRIMARY }}>
            Projects
          </AppText>
          <AppText className="mt-1 text-[14px]" style={{ color: TEXT_SECONDARY }}>
            Search, filter, and open any floor plan.
          </AppText>
        </View>

        <View
          className="flex-row items-center"
          style={{
            height: 48,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: BORDER,
            backgroundColor: '#FFFFFF',
            paddingHorizontal: 14,
          }}
        >
          <IconSearch size={20} color={TEXT_SECONDARY} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search projects"
            placeholderTextColor="#94A3B8"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Search projects"
            style={{ flex: 1, marginLeft: 10, fontFamily: 'Inter_400Regular', fontSize: 15, color: TEXT_PRIMARY }}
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

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -20 }}
          contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}
        >
          {STATUS_OPTIONS.map((option) => {
            const active = option.value === filterStatus;
            return (
              <TouchableOpacity
                key={option.value || 'all'}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Filter: ${option.label}`}
                onPress={() => {
                  setFilterStatus(option.value);
                  load({ status: option.value });
                }}
                style={{
                  minHeight: 40,
                  borderRadius: 999,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: active ? 18 : 16,
                  backgroundColor: active ? palette.blue : '#FFFFFF',
                  borderWidth: active ? 0 : 1,
                  borderColor: active ? 'transparent' : BORDER,
                }}
              >
                <AppText
                  variant={active ? 'body-semibold' : 'body-medium'}
                  style={{ fontSize: 14, color: active ? '#FFFFFF' : '#334155' }}
                >
                  {option.label}
                </AppText>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View className="flex-row items-center justify-between">
          <AppText variant="body-medium" className="text-[13px]" style={{ color: TEXT_SECONDARY }}>
            {sortedProjects.length} project{sortedProjects.length === 1 ? '' : 's'}
          </AppText>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Sort projects: ${activeSortLabel}`}
            onPress={() => setSortMenuOpen(true)}
            hitSlop={8}
            className="flex-row items-center gap-1 py-1"
          >
            <AppText variant="body-semibold" className="text-[13px]" style={{ color: palette.blue }}>
              {activeSortLabel}
            </AppText>
            <IconChevronDown size={14} color={palette.blue} />
          </TouchableOpacity>
        </View>
      </View>

      <FlatList
        data={sortedProjects}
        keyExtractor={(item) => String(item.Proj_ID)}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 14,
          paddingBottom: tabBarHeight + 16,
          gap: 12,
          backgroundColor: PAGE_BG,
        }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={palette.blue} colors={[palette.blue]} />}
        ListEmptyComponent={
          loading ? null : (
            <EmptyState
              title={hasFilters ? 'Nothing matches these filters' : 'No projects yet'}
              body={
                hasFilters
                  ? 'Try a different search or status filter.'
                  : 'Create a project on venflo-web to draw a room and place its assets. It will show up here once it exists.'
              }
            />
          )
        }
        renderItem={({ item }) => (
          <ProjectCard
            project={item}
            onPress={() => navigation.navigate('FloorPlanViewer', { projectId: item.Proj_ID })}
            onOpenVersions={() => navigation.navigate('Reports', { projectId: item.Proj_ID })}
          />
        )}
      />

      <Modal
        visible={sortMenuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSortMenuOpen(false)}
      >
        <Pressable
          onPress={() => setSortMenuOpen(false)}
          style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.45)', justifyContent: 'flex-end', padding: 16 }}
        >
          <Pressable
            onPress={() => {}}
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: 20,
              padding: 16,
              gap: 4,
              borderWidth: 1,
              borderColor: BORDER,
            }}
          >
            <AppText variant="display-semibold" style={{ fontSize: 16, color: TEXT_PRIMARY, marginBottom: 8 }}>
              Sort projects
            </AppText>
            {SORT_OPTIONS.map((option) => {
              const active = option.value === sort;
              return (
                <TouchableOpacity
                  key={option.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    setSort(option.value);
                    setSortMenuOpen(false);
                    load({ sort: option.value });
                  }}
                  style={{
                    minHeight: 46,
                    borderRadius: 12,
                    paddingHorizontal: 12,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    backgroundColor: active ? '#EEF1FB' : 'transparent',
                  }}
                >
                  <AppText
                    variant={active ? 'body-semibold' : 'body-medium'}
                    style={{ fontSize: 14, color: active ? palette.blue : TEXT_PRIMARY }}
                  >
                    {option.label}
                  </AppText>
                  {active ? <IconCheck size={16} color={palette.blue} /> : null}
                </TouchableOpacity>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

function ProjectCard({
  project,
  onPress,
  onOpenVersions,
}: {
  project: Project;
  onPress: () => void;
  onOpenVersions: () => void;
}) {
  const { palette } = useTheme();
  const prefs = useDateTimePrefs();

  const rawStatus = (project.Proj_Status || '').toLowerCase();
  const isDraft = rawStatus === 'draft';
  const isActive = rawStatus === 'active';
  const statusLabel = rawStatus ? rawStatus.charAt(0).toUpperCase() + rawStatus.slice(1) : 'Project';
  const pillBg = isDraft ? '#FEF3C7' : isActive ? '#E4E9FA' : '#E2E8F0';
  const pillColor = isDraft ? '#92400E' : isActive ? palette.blue : TEXT_SECONDARY;

  const formattedEventDate = project.Proj_EventDate ? formatDate(project.Proj_EventDate, prefs) : null;
  const eventDateLabel = formattedEventDate && formattedEventDate !== '—' ? formattedEventDate : 'No date set';

  const score = project.Proj_ComplianceScore;
  const measured = score != null;
  const pct = measured ? Math.max(0, Math.min(100, Math.round(score))) : 0;
  const band = !measured ? null : score >= CLEAR ? 'clear' : score < WATCH ? 'fail' : 'watch';
  const fill = band === 'clear' ? '#16A34A' : band === 'watch' ? '#D97706' : '#DC2626';
  const tone = band === 'clear' ? '#166534' : band === 'watch' ? '#92400E' : '#B91C1C';
  const bandLabel = band === 'clear' ? 'Clear' : band === 'watch' ? 'Watch' : 'Violations';

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      className="bg-white"
      style={{
        borderRadius: 18,
        paddingVertical: 14,
        paddingHorizontal: 16,
        shadowColor: '#0F172A',
        shadowOpacity: 0.06,
        shadowRadius: 2,
        shadowOffset: { width: 0, height: 1 },
        elevation: 1,
      }}
    >
      <View className="flex-row items-start justify-between" style={{ gap: 8 }}>
        <AppText
          variant="body-semibold"
          numberOfLines={1}
          style={{ flex: 1, minWidth: 0, fontSize: 16, color: TEXT_PRIMARY }}
        >
          {project.Proj_Name}
        </AppText>
        <View
          style={{
            flexShrink: 0,
            backgroundColor: pillBg,
            paddingVertical: 3,
            paddingHorizontal: 10,
            borderRadius: 999,
          }}
        >
          <AppText variant="body-semibold" style={{ fontSize: 12, color: pillColor }}>
            {statusLabel}
          </AppText>
        </View>
      </View>

      <AppText className="mt-0.5 text-[13px]" style={{ color: TEXT_SECONDARY }}>
        {project.Proj_VenueName || 'No venue named'}
      </AppText>

      <View className="mt-1.5 flex-row flex-wrap items-center" style={{ columnGap: 14, rowGap: 4 }}>
        {project.Proj_Occupancy != null ? (
          <View className="flex-row items-center gap-1.5">
            <IconUser size={14} color={TEXT_SECONDARY} />
            <AppText className="text-[12px]" style={{ color: TEXT_SECONDARY }}>
              {project.Proj_Occupancy} occupants
            </AppText>
          </View>
        ) : null}
        <View className="flex-row items-center gap-1.5">
          <IconCalendar size={14} color={TEXT_SECONDARY} />
          <AppText className="text-[12px]" style={{ color: TEXT_SECONDARY }}>
            {eventDateLabel}
          </AppText>
        </View>
      </View>

      <View style={{ height: 1, backgroundColor: '#EEF1F6', marginTop: 8, marginBottom: 2 }} />

      <View className="mt-2 flex-row items-center justify-between" style={{ gap: 8 }}>
        <View className="flex-row items-center" style={{ gap: 8, flexShrink: 1 }}>
          {measured ? (
            <>
              <AppText variant="display" style={{ fontSize: 20, color: tone }}>
                {pct}%
              </AppText>
              <View style={{ width: 44, height: 6, borderRadius: 3, backgroundColor: '#E2E8F0', overflow: 'hidden' }}>
                <View style={{ width: `${pct}%`, height: 6, backgroundColor: fill }} />
              </View>
              <AppText variant="body-semibold" style={{ fontSize: 12, color: tone }}>
                {bandLabel}
              </AppText>
            </>
          ) : (
            <AppText className="text-[13px]" style={{ color: TEXT_SECONDARY }}>
              Not measured
            </AppText>
          )}
        </View>

        <AppText className="text-[12px]" style={{ color: TEXT_SECONDARY }}>
          v{project.Proj_Version}
        </AppText>
      </View>

      <View className="mt-2.5 flex-row items-center" style={{ gap: 8 }}>
        <TouchableOpacity
          onPress={onOpenVersions}
          accessibilityRole="button"
          accessibilityLabel={`View statistics for ${project.Proj_Name}`}
          className="flex-1 flex-row items-center justify-center"
          style={{
            minHeight: 40,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: '#CBD5E1',
            backgroundColor: '#F8FAFC',
            paddingHorizontal: 12,
            gap: 6,
          }}
        >
          <IconChart size={15} color={palette.blue} />
          <AppText variant="body-semibold" style={{ fontSize: 13, color: palette.blue }}>
            Statistics
          </AppText>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={`Open plan for ${project.Proj_Name}`}
          className="flex-1 flex-row items-center justify-center"
          style={{
            minHeight: 40,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: '#CBD5E1',
            backgroundColor: '#FFFFFF',
            paddingHorizontal: 12,
            gap: 4,
          }}
        >
          <AppText variant="body-semibold" style={{ fontSize: 13, color: palette.blue }}>
            Open plan
          </AppText>
          <IconChevronRight size={14} color={palette.blue} />
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );
}
