import { useCallback, useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScrollView, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { ProjectStackParamList } from '../../navigation/types';
import type { ChipOption } from '../../components/FilterChips';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchProject } from '../../store/projectSlice';
import { fetchReports } from '../../store/reportsSlice';
import ProjectShell from '../../components/ProjectShell';
import SegmentedControl from '../../components/SegmentedControl';
import StatisticsTab from './StatisticsTab';
import ViolationsTab from './ViolationsTab';
import FlowTab from './FlowTab';
import GeneratedTab from './GeneratedTab';

type Props = NativeStackScreenProps<ProjectStackParamList, 'Reports'>;

type TabKey = 'statistics' | 'violations' | 'flow' | 'generated';

const TABS: ChipOption<TabKey>[] = [
  { label: 'Statistics', value: 'statistics' },
  { label: 'Violations', value: 'violations' },
  { label: 'Heat Map', value: 'flow' },
  { label: 'Generated', value: 'generated' },
];

export default function ReportsScreen({ route }: Props) {
  const { projectId } = route.params;
  const dispatch = useAppDispatch();
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const isPremium = currentUser?.User_Tier === 'premium';
  const [tab, setTab] = useState<TabKey>('statistics');

  // Refetch on focus so exports generated from the Violations, Flow, or
  // Compliance screens appear in the Generated history without a remount.
  useFocusEffect(
    useCallback(() => {
      dispatch(fetchProject(projectId));
      dispatch(fetchReports(projectId));
    }, [dispatch, projectId])
  );

  return (
    <ProjectShell projectId={projectId} active="reports">
      <ScrollView className="flex-1" contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <SegmentedControl options={TABS} value={tab} onChange={setTab} />
        <View className="mt-2">
          {tab === 'statistics' ? <StatisticsTab projectId={projectId} isPremium={isPremium} /> : null}
          {tab === 'violations' ? <ViolationsTab projectId={projectId} isPremium={isPremium} /> : null}
          {tab === 'flow' ? <FlowTab projectId={projectId} isPremium={isPremium} /> : null}
          {tab === 'generated' ? <GeneratedTab projectId={projectId} /> : null}
        </View>
      </ScrollView>
    </ProjectShell>
  );
}
