import { useCallback, useEffect, useState } from 'react';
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

const STATUS_OPTIONS: ChipOption<StatusFilter>[] = [
  { value: '', label: 'All' },
  { value: 'draft', label: 'Draft' },
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
  { value: 'archived', label: 'Archived' },
];

export default function ProjectListScreen({ navigation }: Props) {
  const dispatch = useAppDispatch();
  const { projects, status } = useAppSelector((state) => state.projects);
  const { palette } = useTheme();

  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<StatusFilter>('');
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

  const loading = status === 'loading' && projects.length === 0;

  return (
    <SafeAreaView className="flex-1 bg-white" edges={['top', 'bottom']}>
      <View className="px-5 pt-4">
        <AppText variant="display" className="text-[22px] leading-[27px] text-venflo-blue-dark">
          Projects
        </AppText>
        <AppText tone="soft" className="mb-4 mt-1 text-[13px]">
          Search, filter, and open any floor plan.
        </AppText>

        <FilterChips
          options={STATUS_OPTIONS}
          value={filterStatus}
          onChange={(value) => {
            setFilterStatus(value);
            load({ status: value });
          }}
          variant="pill"
        />

        <View className="mt-3">
          <SearchField value={search} onChangeText={setSearch} placeholder="Search projects" pill />
        </View>
      </View>

      <FlatList
        data={projects}
        keyExtractor={(item) => String(item.Proj_ID)}
        contentContainerStyle={{ padding: 20, paddingTop: 16, gap: 12, backgroundColor: '#FFFFFF' }}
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
  const { palette } = useTheme();

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      className="rounded-[20px] border border-venflo-border bg-white p-4"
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
        <View
          className="rounded-full border bg-white px-3 py-1.5"
          style={{ borderColor: palette.blueTint }}
        >
          <AppText variant="body-semibold" tone="blue" className="text-[11.5px]">
            Open plan →
          </AppText>
        </View>
      </View>
    </TouchableOpacity>
  );
}
