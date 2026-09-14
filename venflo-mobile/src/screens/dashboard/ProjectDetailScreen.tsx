import { useEffect } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ProjectStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchProject } from '../../store/projectSlice';
import ScoreBadge from '../../components/ScoreBadge';
import StatusChip from '../../components/StatusChip';

type Props = NativeStackScreenProps<ProjectStackParamList, 'ProjectDetail'>;

/**
 * Small pragmatic addition beyond the KB's literal 9-screen list: the KB has
 * no single "project detail hub", and a Dashboard card shouldn't carry two
 * ambiguous tap targets (Floor Plan vs. Compliance Report). This is just a
 * router between them, plus the score summary.
 */
export default function ProjectDetailScreen({ route, navigation }: Props) {
  const { projectId } = route.params;
  const dispatch = useAppDispatch();
  const project = useAppSelector((state) => state.projects.projects.find((p) => p.Proj_ID === projectId));

  useEffect(() => {
    dispatch(fetchProject(projectId));
  }, [dispatch, projectId]);

  useEffect(() => {
    if (project) navigation.setOptions({ title: project.Proj_Name });
  }, [project, navigation]);

  if (!project) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-venflo-bg">
        <Text className="text-[13px] text-venflo-text-soft">Loading project…</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-venflo-bg px-5 pt-4" edges={['bottom']}>
      <View className="rounded-xl border border-venflo-border bg-white p-4">
        <View className="flex-row items-start justify-between gap-2">
          <View className="flex-1">
            <Text className="text-[16px] font-bold text-venflo-text">{project.Proj_Name}</Text>
            <Text className="mt-0.5 text-[12.5px] text-venflo-text-soft">
              {project.Proj_VenueName || 'No venue named'}
            </Text>
          </View>
          <StatusChip status={project.Proj_Status} />
        </View>
        <View className="mt-4 border-t border-venflo-border pt-3">
          <ScoreBadge score={project.Proj_ComplianceScore} />
          <Text className="mt-1 text-[11px] text-venflo-text-soft">
            {project.Proj_LastCheckedAt ? `Last checked ${new Date(project.Proj_LastCheckedAt).toLocaleString()}` : 'Never checked'}
          </Text>
        </View>
      </View>

      <TouchableOpacity
        className="mt-4 rounded-xl border border-venflo-border bg-white p-4"
        activeOpacity={0.8}
        onPress={() => navigation.navigate('FloorPlanViewer', { projectId })}
      >
        <Text className="text-[14.5px] font-bold text-venflo-text">View Floor Plan</Text>
        <Text className="mt-1 text-[12.5px] text-venflo-text-soft">
          Layout, placements, violation pins and — for Premium accounts — the crowd density heatmap.
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        className="mt-3 rounded-xl border border-venflo-border bg-white p-4"
        activeOpacity={0.8}
        onPress={() => navigation.navigate('ComplianceReport', { projectId })}
      >
        <Text className="text-[14.5px] font-bold text-venflo-text">View Compliance Report</Text>
        <Text className="mt-1 text-[12.5px] text-venflo-text-soft">
          Score breakdown, the full violations list, and a manual re-check.
        </Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}
