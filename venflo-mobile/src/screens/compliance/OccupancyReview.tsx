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
import { IconCheck, IconChevronDown, IconChevronRight } from '../../components/icons/Icons';

export default function OccupancyReview({ project, summary, checking, onUpdated }: {
  project: Project; summary?: ComplianceCheckSummary; checking?: boolean; onUpdated: () => Promise<unknown>;
}) {
  const dispatch = useAppDispatch();
  const [classes, setClasses] = useState<OccupancyClass[]>([]);
  const [classError, setClassError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(project.Proj_OccupancyClassConfirmed === false);
  const [occupancy, setOccupancy] = useState(String(project.Proj_Occupancy ?? ''));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const generation = useRef(0);
  useEffect(() => {
    generation.current += 1;
    pending.current = false; setSaving(false); setError(''); setOpen(false);
    setExpanded(project.Proj_OccupancyClassConfirmed === false);
    return () => { generation.current += 1; };
  }, [project.Proj_ID, project.Proj_OccupancyClassConfirmed]);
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
  const needsVerification = project.Proj_OccupancyClassConfirmed === false;
  const classification = selected?.label || project.Proj_OccupancyClass || 'Not selected';
  const loadFactor = selected?.load_factor ?? summary?.load_factor;
  const loadUnit = selected?.unit ?? 'm²/person';
  const canSave = !locked && occupancy !== String(project.Proj_Occupancy ?? '');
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
    <Card className="mt-2 p-3">
      <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded((value) => !value)}>
        <View className="flex-row items-start justify-between gap-2">
          <View className="flex-1">
            <AppText variant="body-bold" className="text-[14px]">Occupancy and assessment</AppText>
            <AppText tone="soft" className="mt-0.5 text-[11px]" numberOfLines={1} ellipsizeMode="tail">
              {classification}{loadFactor != null ? ` · ${loadFactor} ${loadUnit}` : ''}
            </AppText>
          </View>
          {expanded ? <IconChevronDown size={16} color="#6B7280" /> : <IconChevronRight size={16} color="#6B7280" />}
        </View>
      </TouchableOpacity>

      {expanded ? (
        <View className="mt-2 gap-2">
          <View className="flex-row items-center gap-2">
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ expanded: open, disabled: locked }}
              disabled={locked}
              onPress={() => setOpen(!open)}
              className="min-h-12 flex-1 flex-row items-center justify-between rounded-xl border border-venflo-border bg-white px-3"
            >
              <AppText tone="blue" variant="body-semibold" numberOfLines={1} ellipsizeMode="tail" className="min-w-0 flex-1 text-[12.5px]">
                {classification}
              </AppText>
              {open ? <IconChevronDown size={15} color="#1A2B6D" /> : <IconChevronRight size={15} color="#1A2B6D" />}
            </TouchableOpacity>

            {needsVerification && !!project.Proj_OccupancyClass ? (
              <PrimaryButton
                label={saving ? 'Saving…' : 'Confirm classification'}
                disabled={locked}
                onPress={() => confirm(project.Proj_OccupancyClass!)}
              />
            ) : null}
          </View>

          {!!classError && (
            <View>
              <AppText tone="red" className="text-[12px]">{classError}</AppText>
              <PrimaryButton label="Retry classifications" variant="secondary" onPress={() => setAttempt((value) => value + 1)} className="mt-1" />
            </View>
          )}

          {open && (
            <View accessibilityRole="radiogroup" className="overflow-hidden rounded-xl border border-venflo-border bg-white">
              {classes.map((item, index) => {
                const selectedClass = item.code === project.Proj_OccupancyClass;
                return (
                  <TouchableOpacity
                    key={item.code}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selectedClass, disabled: locked }}
                    disabled={locked}
                    onPress={() => confirm(item.code)}
                    className={`flex-row items-center gap-2 px-3 py-2.5 ${
                      index < classes.length - 1 ? 'border-b border-venflo-border' : ''
                    } ${selectedClass ? 'bg-venflo-blue-tint' : ''}`}
                  >
                    <View className="min-w-0 flex-1">
                      <AppText variant="body-semibold" className="text-[12px]">{item.label}</AppText>
                      <AppText tone="soft" className="mt-0.5 text-[11px]">{item.load_factor} {item.unit}</AppText>
                    </View>
                    {selectedClass ? <IconCheck size={14} color="#1A2B6D" /> : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {summary?.load_factor != null && (
            <AppText tone="soft" className="text-[11.5px] leading-snug">
              Net usable area{summary.floor_area != null ? ` ${summary.floor_area} m²` : ''} ÷ {summary.load_factor} m²/person = calculated occupant load{summary.max_occupant_load != null ? `, up to ${summary.max_occupant_load} persons` : ''}. This area based calculation is separate from physical seats provided by tables and chairs.
            </AppText>
          )}

          <View className="flex-row items-end gap-2">
            <View className="min-w-0 flex-1">
              <FormField label="Expected occupancy" accessibilityLabel="Expected occupancy" keyboardType="number-pad" value={occupancy} onChangeText={setOccupancy} editable={!locked} />
            </View>
            <View style={{ marginBottom: 16 }}>
              <PrimaryButton
                label={saving ? 'Saving…' : 'Save occupancy'}
                variant="primary"
                disabled={!canSave}
                onPress={() => {
                  const value = Number(occupancy);
                  if (!occupancy.trim() || !Number.isSafeInteger(value) || value < 1) { setError('Enter a whole number of people greater than zero.'); return; }
                  void save({ Proj_Occupancy: value });
                }}
              />
            </View>
          </View>

          {!!error && <AppText accessibilityRole="alert" tone="red" className="text-[12px]">{error}</AppText>}
        </View>
      ) : null}
    </Card>
  );
}
