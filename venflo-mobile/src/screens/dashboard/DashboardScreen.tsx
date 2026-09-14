import { useCallback, useEffect, useMemo, useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { FlatList, RefreshControl, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ProjectStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchProjects, type Project } from '../../store/projectSlice';
import ScoreBadge from '../../components/ScoreBadge';
import StatusChip from '../../components/StatusChip';
import EmptyState from '../../components/EmptyState';

type Props = NativeStackScreenProps<ProjectStackParamList, 'ProjectList'>;

const STATUSES = [
  { value: '', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
  { value: 'archived', label: 'Archived' },
];

const CLEAR = 80;
const WATCH = 60;

export default function DashboardScreen({ navigation }: Props) {
  const dispatch = useAppDispatch();
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const { projects, status } = useAppSelector((state) => state.projects);
  const [filterStatus, setFilterStatus] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(() => {
    dispatch(fetchProjects());
  }, [dispatch]);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await dispatch(fetchProjects());
    setRefreshing(false);
  };

  const isFree = currentUser?.User_Tier === 'free';
  const atProjectLimit = isFree && projects.length >= 2;

  const counts = useMemo(() => {
    let active = 0;
    let critical = 0;
    let unchecked = 0;
    let compliant = 0;
    for (const p of projects) {
      if (p.Proj_Status === 'active') active += 1;
      if (p.Proj_ComplianceScore == null) unchecked += 1;
      else if (p.Proj_ComplianceScore < WATCH) critical += 1;
      else if (p.Proj_ComplianceScore >= CLEAR) compliant += 1;
    }
    return { active, critical, unchecked, compliant };
  }, [projects]);

  const visible = filterStatus ? projects.filter((p) => p.Proj_Status === filterStatus) : projects;
  const loading = status === 'loading' && projects.length === 0;

  return (
    <SafeAreaView className="flex-1 bg-venflo-bg" edges={['top', 'bottom']}>
      <View className="px-5 pt-4">
        <Text className="text-[20px] font-bold text-venflo-text">
          Hi, {currentUser?.User_FirstName || 'there'}
        </Text>
        <View className="mt-3 flex-row flex-wrap gap-2">
          <StatCard label="Active" value={counts.active} />
          <StatCard label="Below threshold" value={counts.critical} tone="fail" />
          <StatCard label="Not measured" value={counts.unchecked} tone="soft" />
          <StatCard label="Compliant" value={counts.compliant} tone="clear" />
        </View>

        {atProjectLimit ? (
          <View className="mt-4 rounded-lg bg-venflo-gray-200 px-3.5 py-2.5">
            <Text className="text-[12.5px] font-bold text-venflo-gray-700">🔒 2 of 2 projects used</Text>
            <Text className="mt-0.5 text-[11px] text-venflo-text-soft">
              Free tier is limited to 2 active projects. Create more on venflo-web after upgrading.
            </Text>
          </View>
        ) : null}

        <View className="mt-4 flex-row flex-wrap gap-1.5">
          {STATUSES.map((s) => (
            <TouchableOpacity
              key={s.value || 'all'}
              onPress={() => setFilterStatus(s.value)}
              className={`rounded-full px-3.5 py-1.5 ${filterStatus === s.value ? 'bg-venflo-blue' : 'bg-white border border-venflo-border'}`}
            >
              <Text className={`text-[12px] font-semibold ${filterStatus === s.value ? 'text-white' : 'text-venflo-text-soft'}`}>
                {s.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <FlatList
        data={visible}
        keyExtractor={(item) => String(item.Proj_ID)}
        contentContainerStyle={{ padding: 20, paddingTop: 14, gap: 10 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListEmptyComponent={
          loading ? null : (
            <EmptyState
              title={projects.length === 0 ? 'No projects yet' : 'Nothing matches this filter'}
              body={
                projects.length === 0
                  ? 'Create a project on venflo-web to draw a room and place its assets. It will show up here once it exists.'
                  : 'Try a different status filter.'
              }
            />
          )
        }
        renderItem={({ item }) => <ProjectCard project={item} onPress={() => navigation.navigate('ProjectDetail', { projectId: item.Proj_ID })} />}
      />
    </SafeAreaView>
  );
}

function StatCard({ label, value, tone }: { label: string; value: number; tone?: 'fail' | 'clear' | 'soft' }) {
  const color = tone === 'fail' ? '#D33B3B' : tone === 'clear' ? '#1E8E5A' : tone === 'soft' ? '#6B7280' : '#1B1D29';
  return (
    <View className="min-w-[47%] flex-1 rounded-xl border border-venflo-border bg-white p-3">
      <Text style={{ color }} className="text-[20px] font-bold">
        {value}
      </Text>
      <Text className="text-[11px] text-venflo-text-soft">{label}</Text>
    </View>
  );
}

function ProjectCard({ project, onPress }: { project: Project; onPress: () => void }) {
  return (
    <TouchableOpacity onPress={onPress} className="rounded-xl border border-venflo-border bg-white p-4" activeOpacity={0.8}>
      <View className="flex-row items-start justify-between gap-2">
        <View className="flex-1">
          <Text className="text-[14.5px] font-bold text-venflo-text" numberOfLines={1}>
            {project.Proj_Name}
          </Text>
          <Text className="mt-0.5 text-[12.5px] text-venflo-text-soft" numberOfLines={1}>
            {project.Proj_VenueName || 'No venue named'}
            {project.Proj_Occupancy ? ` · ${project.Proj_Occupancy} occupants` : ''}
          </Text>
        </View>
        <StatusChip status={project.Proj_Status} />
      </View>
      <View className="mt-3 border-t border-venflo-border pt-3">
        <ScoreBadge score={project.Proj_ComplianceScore} />
      </View>
    </TouchableOpacity>
  );
}
