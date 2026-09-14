import { useEffect, useMemo, useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { FlatList, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ProjectStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchProject } from '../../store/projectSlice';
import { fetchRules, fetchViolations, runCheck } from '../../store/complianceSlice';
import ScoreBadge from '../../components/ScoreBadge';
import EmptyState from '../../components/EmptyState';
import { colors } from '../../theme/colors';
import type { ViolationOut } from '../../api/types';

type Props = NativeStackScreenProps<ProjectStackParamList, 'ComplianceReport'>;

export default function ComplianceReportScreen({ route }: Props) {
  const { projectId } = route.params;
  const dispatch = useAppDispatch();

  const project = useAppSelector((state) => state.projects.projects.find((p) => p.Proj_ID === projectId) || state.projects.currentProject);
  const violations = useAppSelector((state) => state.compliance.violationsByProject[projectId] || []);
  const lastCheck = useAppSelector((state) => state.compliance.lastCheckByProject[projectId]);
  const rules = useAppSelector((state) => state.compliance.rules);
  const [rechecking, setRechecking] = useState(false);

  useEffect(() => {
    dispatch(fetchProject(projectId));
    dispatch(fetchViolations(projectId));
    dispatch(fetchRules());
  }, [dispatch, projectId]);

  const critical = violations.filter((v) => v.Vltn_Severity === 'critical').length;
  const moderate = violations.filter((v) => v.Vltn_Severity === 'warning').length;
  const passed = lastCheck ? lastCheck.checks.filter((c) => c.status === 'pass').length : null;
  const totalChecks = lastCheck?.checks.length ?? null;

  const handleRecheck = async () => {
    setRechecking(true);
    try {
      await dispatch(runCheck(projectId)).unwrap();
      await dispatch(fetchProject(projectId));
    } finally {
      setRechecking(false);
    }
  };

  const ruleFor = useMemo(() => new Map(rules.map((r) => [r.Frcode_ID, r])), [rules]);

  return (
    <SafeAreaView className="flex-1 bg-venflo-bg" edges={['bottom']}>
      <FlatList
        data={violations}
        keyExtractor={(v) => String(v.Vltn_ID)}
        contentContainerStyle={{ padding: 20, gap: 10 }}
        ListHeaderComponent={
          <View className="mb-4">
            <View className="rounded-xl border border-venflo-border bg-white p-4">
              <View className="flex-row items-center justify-between">
                <ScoreBadge score={project?.Proj_ComplianceScore} />
                <TouchableOpacity
                  onPress={handleRecheck}
                  disabled={rechecking}
                  className="rounded-lg bg-venflo-blue px-3.5 py-2"
                >
                  <Text className="text-[12.5px] font-bold text-white">{rechecking ? 'Checking…' : 'Re-check'}</Text>
                </TouchableOpacity>
              </View>
              <Text className="mt-1.5 text-[11px] text-venflo-text-soft">
                {project?.Proj_LastCheckedAt ? `Last checked ${new Date(project.Proj_LastCheckedAt).toLocaleString()}` : 'Never checked'}
              </Text>

              <View className="mt-4 flex-row gap-2">
                <Breakdown label="Critical" value={critical} color={colors.red} />
                <Breakdown label="Moderate" value={moderate} color={colors.accent} />
                <Breakdown label="Passed" value={passed} sub={totalChecks != null ? `of ${totalChecks}` : 'run re-check'} color={colors.green} />
              </View>
            </View>
            <Text className="mt-5 mb-1 text-[11px] font-semibold uppercase tracking-wide text-venflo-text-soft">
              Violations ({violations.length})
            </Text>
          </View>
        }
        ListEmptyComponent={<EmptyState title="No violations on record" body="Run a re-check to confirm this layout is still clean." />}
        renderItem={({ item }) => <ViolationRow violation={item} rule={item.Frcode_ID ? ruleFor.get(item.Frcode_ID) : undefined} />}
      />
    </SafeAreaView>
  );
}

function Breakdown({ label, value, sub, color }: { label: string; value: number | null; sub?: string; color: string }) {
  return (
    <View className="flex-1 rounded-lg bg-venflo-gray-50 p-3">
      <Text style={{ color }} className="text-[18px] font-bold">
        {value == null ? '—' : value}
      </Text>
      <Text className="text-[10.5px] text-venflo-text-soft">{label}</Text>
      {sub ? <Text className="text-[9.5px] text-venflo-text-soft">{sub}</Text> : null}
    </View>
  );
}

function ViolationRow({ violation, rule }: { violation: ViolationOut; rule?: { Frcode_Section?: string | null; Frcode_Title: string } }) {
  const isCritical = violation.Vltn_Severity === 'critical';
  return (
    <View className="rounded-xl border border-venflo-border bg-white p-4">
      <Text className={`text-[10.5px] font-bold uppercase tracking-wide ${isCritical ? 'text-venflo-red' : 'text-venflo-accent'}`}>
        {violation.Vltn_Severity}
      </Text>
      <Text className="mt-1 text-[13.5px] leading-relaxed text-venflo-text">{violation.Vltn_Description}</Text>
      {rule ? (
        <Text className="mt-1.5 text-[11px] text-venflo-text-soft">
          {rule.Frcode_Section ? `${rule.Frcode_Section} · ` : ''}
          {rule.Frcode_Title}
        </Text>
      ) : null}
    </View>
  );
}
