import { useCallback, useEffect, useMemo, useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { FlatList, RefreshControl, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ProjectStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchProjects, type Project } from '../../store/projectSlice';
import ScoreBadge from '../../components/ScoreBadge';
import StatusChip from '../../components/StatusChip';
import VersionBadge from '../../components/VersionBadge';
import EmptyState from '../../components/EmptyState';
import AppText from '../../components/AppText';
import SearchField from '../../components/SearchField';
import FilterChips, { type ChipOption } from '../../components/FilterChips';
import { useTheme } from '../../theme/ThemeProvider';

type Props = NativeStackScreenProps<ProjectStackParamList, 'ProjectList'>;

type StatusFilter = '' | 'draft' | 'active' | 'completed' | 'archived';
type SortKey = 'recent' | 'name' | 'score';

const STATUS_OPTIONS: ChipOption<StatusFilter>[] = [
  { value: '', label: 'All' },
  { value: 'draft', label: 'Draft' },
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
  { value: 'archived', label: 'Archived' },
];

const SORT_OPTIONS: ChipOption<SortKey>[] = [
  { value: 'recent', label: 'Recent' },
  { value: 'name', label: 'Name' },
  { value: 'score', label: 'Score' },
];

export default function ProjectListScreen({ navigation }: Props) {
  const dispatch = useAppDispatch();
  const { projects, status } = useAppSelector((state) => state.projects);
  const { palette } = useTheme();

  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<StatusFilter>('');
  const [sort, setSort] = useState<SortKey>('recent');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    (overrides?: { status?: StatusFilter; search?: string }) => {
      const nextStatus = overrides?.status ?? filterStatus;
      const nextSearch = overrides?.search ?? search;
      return dispatch(
        fetchProjects({
          status: nextStatus || undefined,
          search: nextSearch.trim() || undefined,
        })
      );
    },
    [dispatch, filterStatus, search]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      load();
    }, 300);
    return () => clearTimeout(timer);
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const visible = useMemo(() => {
    const list = [...projects];
    if (sort === 'name') list.sort((a, b) => a.Proj_Name.localeCompare(b.Proj_Name));
    if (sort === 'score') {
      // "Never checked" sorts last, not as 0%.
      list.sort((a, b) => (b.Proj_ComplianceScore ?? -1) - (a.Proj_ComplianceScore ?? -1));
    }
    return list;
  }, [projects, sort]);

  const loading = status === 'loading' && projects.length === 0;

  return (
    <SafeAreaView className="flex-1 bg-venflo-bg" edges={['top', 'bottom']}>
      <View className="px-5 pt-4">
        <AppText variant="display" className="text-[20px]">
          Projects
        </AppText>
        <AppText tone="soft" className="mb-4 mt-0.5 text-[12.5px]">
          Search, filter, and open any floor plan.
        </AppText>

        <SearchField value={search} onChangeText={setSearch} placeholder="Search projects" />

        <View className="mt-3">
          <FilterChips
            options={STATUS_OPTIONS}
            value={filterStatus}
            onChange={(value) => {
              setFilterStatus(value);
              load({ status: value });
            }}
          />
        </View>

        <View className="mt-2 flex-row items-center gap-2">
          <AppText variant="mono" tone="soft" className="text-[10px] uppercase tracking-[0.1em]">
            Sort
          </AppText>
          <FilterChips options={SORT_OPTIONS} value={sort} onChange={setSort} />
        </View>
      </View>

      <FlatList
        data={visible}
        keyExtractor={(item) => String(item.Proj_ID)}
        contentContainerStyle={{ padding: 20, paddingTop: 14, gap: 10 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={palette.blue} colors={[palette.blue]} />}
        ListEmptyComponent={
          loading ? null : (
            <EmptyState
              title={projects.length === 0 ? 'No projects yet' : 'Nothing matches these filters'}
              body={
                projects.length === 0
                  ? 'Create a project on venflo-web to draw a room and place its assets. It will show up here once it exists.'
                  : 'Try a different search or status filter.'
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
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} className="rounded-xl border border-venflo-border bg-white p-4">
      <View className="flex-row items-start justify-between gap-2">
        <View className="flex-1">
          <AppText variant="body-bold" className="text-[14.5px]" numberOfLines={1}>
            {project.Proj_Name}
          </AppText>
          <AppText tone="soft" className="mt-0.5 text-[12.5px]" numberOfLines={1}>
            {project.Proj_VenueName || 'No venue named'}
            {project.Proj_Occupancy ? ` · ${project.Proj_Occupancy} occupants` : ''}
          </AppText>
        </View>
        <StatusChip status={project.Proj_Status} />
      </View>
      <View className="mt-3 flex-row items-center justify-between border-t border-venflo-border pt-3">
        <View className="flex-row items-center gap-2">
          <ScoreBadge score={project.Proj_ComplianceScore} />
          <VersionBadge version={project.Proj_Version} onPress={onOpenVersions} />
        </View>
        <AppText variant="body-semibold" tone="blue" className="text-[12px]">
          Open plan →
        </AppText>
      </View>
    </TouchableOpacity>
  );
}
