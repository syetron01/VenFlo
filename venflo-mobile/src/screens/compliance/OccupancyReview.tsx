import { useEffect, useRef, useState } from 'react';
import { TouchableOpacity, View } from 'react-native';
import { complianceApi } from '../../api/endpoints';
import type { ComplianceCheckSummary, OccupancyClass } from '../../api/types';
import { useAppDispatch } from '../../store/hooks';
import { updateProject, type Project } from '../../store/projectSlice';
import AppText from '../../components/AppText';
import Card from '../../components/Card';
import FormField from '../../components/FormField';
import PrimaryButton from '../../components/PrimaryButton';

export default function OccupancyReview({ project, summary, checking, onUpdated }: {
  project: Project; summary?: ComplianceCheckSummary; checking?: boolean; onUpdated: () => Promise<unknown>;
}) {
  const dispatch = useAppDispatch();
  const [classes, setClasses] = useState<OccupancyClass[]>([]);
  const [classError, setClassError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState(false);
  const [occupancy, setOccupancy] = useState(String(project.Proj_Occupancy ?? ''));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const generation = useRef(0);
  useEffect(() => {
    generation.current += 1;
    pending.current = false; setSaving(false); setError(''); setOpen(false);
    return () => { generation.current += 1; };
  }, [project.Proj_ID]);
  useEffect(() => setOccupancy(String(project.Proj_Occupancy ?? '')), [project.Proj_ID, project.Proj_Occupancy]);
  useEffect(() => {
    let active = true;
    setClassError('');
    complianceApi.listOccupancyClasses().then((items) => { if (active) setClasses(items); })
      .catch(() => { if (active) setClassError('Could not load occupancy classifications.'); });
    return () => { active = false; };
  }, [attempt]);
  const selected = classes.find((item) => item.code === project.Proj_OccupancyClass);
  const locked = saving || checking;
  async function save(updates: Parameters<typeof updateProject>[0]['updates']) {
    if (pending.current || checking) return;
    pending.current = true; setSaving(true); setError('');
    const request = generation.current;
    try {
      await dispatch(updateProject({ projectId: project.Proj_ID, updates })).unwrap();
      if (generation.current !== request) return;
      setOpen(false);
      await onUpdated();
    } catch (err) {
      if (generation.current === request) setError(typeof err === 'string' ? err : 'Could not save the occupancy settings. Try again.');
    } finally {
      if (generation.current === request) { pending.current = false; setSaving(false); }
    }
  }
  const confirm = (code: string) => save({ Proj_OccupancyClass: code, Proj_OccupancyClassConfirmed: true,
    ...(project.Proj_Status === 'draft' ? { Proj_Status: 'active' } : {}) });
  return (
    <Card className="mt-4 p-4">
      <AppText variant="body-bold" className="text-[14px]">Occupancy and assessment</AppText>
      <AppText tone="soft" className="mt-1 text-[11.5px] leading-relaxed">Preliminary checks use the selected occupancy classification and the expected number of people.</AppText>
      {project.Proj_OccupancyClassConfirmed === false && <AppText accessibilityLiveRegion="polite" className="mt-3 rounded-lg bg-venflo-accent-light p-3 text-[12px]" style={{ color: '#9A6B00' }}>Requires verification — confirm the inherited occupancy classification or choose the venue’s actual use.</AppText>}
      <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: open, disabled: locked }} disabled={locked}
        onPress={() => setOpen(!open)} className="mt-3 min-h-11 justify-center rounded-xl border border-venflo-border p-3">
        <AppText tone="blue" variant="body-semibold" className="text-[12.5px]">{selected?.label || project.Proj_OccupancyClass || 'Select an occupancy classification'} {open ? '▾' : '▸'}</AppText>
      </TouchableOpacity>
      {!!classError && <View><AppText tone="red" className="mt-2 text-[12px]">{classError}</AppText><PrimaryButton label="Retry classifications" variant="secondary" onPress={() => setAttempt((value) => value + 1)} className="mt-2" /></View>}
      {open && <View accessibilityRole="radiogroup" className="mt-2 gap-2">
        {classes.map((item) => <TouchableOpacity key={item.code} accessibilityRole="radio" accessibilityState={{ checked: item.code === project.Proj_OccupancyClass, disabled: locked }} disabled={locked} onPress={() => confirm(item.code)} className="min-h-11 rounded-lg border border-venflo-border p-3">
          <AppText variant="body-semibold" className="text-[12px]">{item.label}</AppText>
          <AppText tone="soft" className="mt-1 text-[11.5px]">{item.load_factor} {item.unit}</AppText>
        </TouchableOpacity>)}
      </View>}
      {project.Proj_OccupancyClassConfirmed === false && !!project.Proj_OccupancyClass && <PrimaryButton label={saving ? 'Saving…' : 'Confirm occupancy classification'} disabled={locked} onPress={() => confirm(project.Proj_OccupancyClass!)} className="mt-3" />}
      {summary?.load_factor != null && <AppText tone="soft" className="mt-3 text-[12px] leading-relaxed">Net usable area{summary.floor_area != null ? ` ${summary.floor_area} m²` : ''} ÷ {summary.load_factor} m²/person = calculated occupant load{summary.max_occupant_load != null ? `, up to ${summary.max_occupant_load} persons` : ''}. This area based calculation is separate from physical seats provided by tables and chairs.</AppText>}
      <View className="mt-4">
        <FormField label="Expected occupancy" accessibilityLabel="Expected occupancy" keyboardType="number-pad" value={occupancy} onChangeText={setOccupancy} editable={!locked} />
        <PrimaryButton label={saving ? 'Saving…' : 'Save expected occupancy'} variant="secondary" disabled={locked || occupancy === String(project.Proj_Occupancy ?? '')}
          onPress={() => {
            const value = Number(occupancy);
            if (!occupancy.trim() || !Number.isSafeInteger(value) || value < 1) { setError('Enter a whole number of people greater than zero.'); return; }
            void save({ Proj_Occupancy: value });
          }} />
      </View>
      {!!error && <AppText accessibilityRole="alert" tone="red" className="mt-3 text-[12px]">{error}</AppText>}
    </Card>
  );
}
