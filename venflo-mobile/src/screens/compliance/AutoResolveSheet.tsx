import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, TouchableOpacity, View } from 'react-native';
import { complianceApi } from '../../api/endpoints';
import AppText from '../../components/AppText';
import { IconAlertCircle, IconCheck } from '../../components/icons/Icons';
import { useTheme } from '../../theme/ThemeProvider';
import type { AutoResolveAction, AutoResolveApplyResult, AutoResolvePlan, AutoResolveTier } from '../../api/types';

const RULE_LABEL: Record<string, string> = {
  fr1: 'Exit width',
  fr2: 'Aisle width',
  fr3: 'Exit clearance',
  fr4: 'Occupant load',
  fr5: 'Travel distance',
  fr6: 'Extinguisher coverage',
  d1: 'Number of exits',
  d2: 'Exit separation',
  d3: 'Seating row spacing',
};

const TIER_META: Record<AutoResolveTier, { title: string; blurb: string }> = {
  layout: {
    title: 'Layout changes',
    blurb: 'Rearranging what you bring into the venue. Safe to apply — this is the plan, not the building.',
  },
  venue: {
    title: 'Changes to the venue',
    blurb: 'These edit the blueprint. Tick one only if it matches the real room — the preliminary RA 9514 report will describe it as fact.',
  },
  event: {
    title: 'Changes to the event',
    blurb: 'These change what you are running, not how it is laid out.',
  },
};

const TIER_ORDER: AutoResolveTier[] = ['layout', 'venue', 'event'];

interface AutoResolveSheetProps {
  projectId: number;
  visible: boolean;
  onClose: () => void;
  onApplied: (result: AutoResolveApplyResult) => void;
  /** A failed save: nothing moved, so the projected score must not be trusted. */
  onApplyFailed?: (message: string) => void;
}

/**
 * Auto-Resolve review sheet — mobile port of venflo-web's AutoResolveModal.
 * Nothing moves until Apply; the projected score is re-scored server-side on
 * every toggle, never estimated on-device.
 */
export default function AutoResolveSheet({ projectId, visible, onClose, onApplied, onApplyFailed }: AutoResolveSheetProps) {
  const { palette } = useTheme();
  const [plan, setPlan] = useState<AutoResolvePlan | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [scoring, setScoring] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');
  const reqSeq = useRef(0);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    setPlan(null);
    setSelected(new Set());
    setError('');
    reqSeq.current += 1;
    complianceApi
      .previewAutoResolve(projectId)
      .then((result) => {
        if (cancelled) return;
        setPlan(result);
        setSelected(new Set(result.default_selected));
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message || 'Could not build a resolution plan.');
      });
    return () => {
      cancelled = true;
    };
  }, [visible, projectId]);

  const rescore = useCallback(
    async (ids: Set<string>) => {
      const seq = ++reqSeq.current;
      setScoring(true);
      try {
        const next = await complianceApi.previewAutoResolve(projectId, [...ids]);
        if (seq === reqSeq.current) setPlan(next);
      } catch {
        /* keep the last good score rather than blanking the panel */
      } finally {
        if (seq === reqSeq.current) setScoring(false);
      }
    },
    [projectId]
  );

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
    rescore(next);
  };

  const setAll = (ids: string[]) => {
    const next = new Set(ids);
    setSelected(next);
    rescore(next);
  };

  const handleApply = async () => {
    setApplying(true);
    setError('');
    setFailed(false);
    try {
      const result = await complianceApi.applyAutoResolve(projectId, [...selected]);
      onApplied(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not apply the plan.';
      setError(message);
      // Nothing was written, so the projected score is not what the layout
      // now holds. Mark the plan unapplied so the header stops advertising it.
      setFailed(true);
      onApplyFailed?.(message);
      setApplying(false);
    }
  };

  const actions = plan?.actions ?? [];
  const allIds = actions.map((a) => a.id);
  const everythingOn = plan != null && allIds.length > 0 && allIds.every((id) => selected.has(id));
  const nothingToDo = plan != null && actions.length === 0;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => !applying && onClose()}>
      <View className="flex-1 justify-end bg-black/40">
        <View className="max-h-[88%] rounded-t-2xl bg-white">
          {/* Header */}
          <View className="flex-row items-start justify-between gap-3 border-b border-venflo-border px-5 py-4">
            <View className="flex-1">
              <AppText variant="display" className="text-[16px]">
                Auto-Resolve
              </AppText>
              <AppText tone="soft" className="mt-0.5 text-[11.5px]">
                Review every change before anything moves.
              </AppText>
            </View>
            {plan ? (
              failed ? (
                <View className="rounded-lg bg-venflo-red-tint px-2.5 py-1">
                  <AppText variant="body-semibold" tone="red" className="text-[11px]">
                    Not saved
                  </AppText>
                </View>
              ) : (
              <View className={`flex-row items-center gap-2 ${scoring ? 'opacity-40' : ''}`}>
                <AppText variant="display-medium" tone="soft" className="text-[20px]">
                  {plan.current_score}
                </AppText>
                <AppText tone="soft" className="text-[14px]">
                  →
                </AppText>
                <AppText
                  variant="display"
                  className="text-[20px]"
                  style={{ color: plan.projected_score === 100 ? '#1E8E5A' : palette.blue }}
                >
                  {plan.projected_score}
                </AppText>
              </View>
              )
            ) : null}
          </View>

          <ScrollView className="px-5 py-4" contentContainerStyle={{ paddingBottom: 20 }}>
            {!plan && !error ? (
              <View className="items-center gap-3 py-12">
                <ActivityIndicator size="large" color={palette.blue} />
                <AppText tone="soft" className="text-[12.5px]">
                  Checking the layout and planning fixes…
                </AppText>
              </View>
            ) : null}

            {error ? (
              <View className="mb-3 rounded-lg border border-venflo-red/30 bg-venflo-red-tint p-3">
                <AppText tone="red" className="text-[12px]">
                  {failed ? 'The plan was not saved — nothing moved. ' : ''}
                  {error}
                </AppText>
                {failed ? (
                  <AppText tone="soft" className="mt-1 text-[11px] leading-relaxed">
                    The layout still holds the old positions, so the projected score above does not apply. Retry, or close and
                    validate clearances to see what is actually saved.
                  </AppText>
                ) : null}
              </View>
            ) : null}

            {nothingToDo ? (
              <View className="items-center py-10">
                <IconCheck size={26} color="#1E8E5A" />
                <AppText variant="body-bold" tone="green" className="mt-2 text-[13px]">
                  Nothing to resolve.
                </AppText>
                <AppText tone="soft" className="mt-1 text-center text-[11.5px]">
                  This layout already passes every active fire code rule.
                </AppText>
              </View>
            ) : null}

            {plan && actions.length > 0 ? (
              <View
                style={
                  plan.full_compliance_possible
                    ? { backgroundColor: palette.navyTint }
                    : { backgroundColor: '#FBF2E1' }
                }
                className="mb-4 rounded-xl p-3"
              >
                {plan.full_compliance_possible ? (
                  <>
                    <AppText variant="body-bold" tone="blue" className="text-[12px]">
                      100% is reachable on this layout.
                    </AppText>
                    <AppText tone="soft" className="mt-1 text-[11.5px] leading-relaxed">
                      It needs every change below, including the ones that edit the venue or the event. Read what each one
                      asserts before you commit.
                    </AppText>
                    <TouchableOpacity
                      onPress={() => setAll(everythingOn ? plan.default_selected : allIds)}
                      style={{ backgroundColor: palette.blue }}
                      className="mt-2 self-start rounded-lg px-3 py-1.5"
                    >
                      <AppText variant="body-bold" className="text-[11px] text-white">
                        {everythingOn ? 'Layout only' : 'Select all → 100%'}
                      </AppText>
                    </TouchableOpacity>
                  </>
                ) : (
                  <>
                    <AppText variant="body-bold" className="text-[12px] text-[#8A6413]">
                      {plan.max_achievable_score}% is the most auto-resolve can reach here.
                    </AppText>
                    <AppText className="mt-1 text-[11.5px] leading-relaxed text-[#8A6413]">
                      Even with every change applied, {plan.remaining_rules.map((r) => RULE_LABEL[r] || r).join(', ')} would
                      still fail. That needs a bigger room or a different venue.
                    </AppText>
                  </>
                )}
              </View>
            ) : null}

            {TIER_ORDER.map((tier) => {
              const rows = actions.filter((a) => a.tier === tier);
              if (rows.length === 0) return null;
              const ids = rows.map((r) => r.id);
              const allOn = ids.every((id) => selected.has(id));
              return (
                <View key={tier} className="mb-4">
                  <View className="mb-1 flex-row items-center justify-between">
                    <AppText variant="mono" tone="soft" className="text-[10px] uppercase tracking-[0.1em]">
                      {TIER_META[tier].title} ({rows.length})
                    </AppText>
                    <TouchableOpacity
                      onPress={() => {
                        const next = new Set(selected);
                        ids.forEach((id) => (allOn ? next.delete(id) : next.add(id)));
                        setSelected(next);
                        rescore(next);
                      }}
                    >
                      <AppText variant="body-semibold" tone="blue" className="text-[10.5px]">
                        {allOn ? 'Clear' : 'Select all'}
                      </AppText>
                    </TouchableOpacity>
                  </View>
                  <AppText tone="soft" className="mb-2 text-[11px] leading-relaxed">
                    {TIER_META[tier].blurb}
                  </AppText>
                  <View className="overflow-hidden rounded-xl border border-venflo-border">
                    {rows.map((action, index) => (
                      <ActionRow
                        key={action.id}
                        action={action}
                        checked={selected.has(action.id)}
                        onToggle={() => toggle(action.id)}
                        accent={palette.blue}
                        last={index === rows.length - 1}
                      />
                    ))}
                  </View>
                </View>
              );
            })}

            {plan && plan.unplaceable.length > 0 ? (
              <View>
                <AppText variant="mono" tone="soft" className="mb-2 text-[10px] uppercase tracking-[0.1em]">
                  Could not be placed
                </AppText>
                <View className="rounded-xl border border-venflo-border p-3">
                  <AppText tone="soft" className="text-[11.5px] leading-relaxed">
                    Could not be placed: {plan.unplaceable.join(', ')}. The current aisle and clearance minimums leave
                    no legal position — remove an item or enlarge the space.
                  </AppText>
                </View>
              </View>
            ) : null}
          </ScrollView>

          {/* Footer */}
          <View className="flex-row items-center justify-between gap-3 border-t border-venflo-border px-5 py-3.5">
            <AppText tone="soft" className="flex-1 text-[10.5px]">
              {selected.size > 0 ? 'You can undo immediately after applying.' : ''}
            </AppText>
            <View className="flex-row gap-2">
              <TouchableOpacity
                onPress={onClose}
                disabled={applying}
                className={`rounded-xl border border-venflo-border bg-white px-3.5 py-2.5 ${applying ? 'opacity-60' : ''}`}
              >
                <AppText variant="body-semibold" className="text-[12px]">
                  Cancel
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleApply}
                disabled={!plan || applying || scoring || selected.size === 0}
                style={{ backgroundColor: palette.blue }}
                className={`rounded-xl px-3.5 py-2.5 ${!plan || applying || scoring || selected.size === 0 ? 'opacity-40' : ''}`}
              >
                <AppText variant="body-bold" className="text-[12px] text-white">
                  {applying ? 'Applying…' : `Apply ${selected.size} change${selected.size === 1 ? '' : 's'}`}
                </AppText>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function ActionRow({
  action,
  checked,
  onToggle,
  accent,
  last,
}: {
  action: AutoResolveAction;
  checked: boolean;
  onToggle: () => void;
  accent: string;
  last: boolean;
}) {
  const isMove = action.kind === 'move_placement';
  const from = Array.isArray(action.from) ? action.from : null;
  const to = Array.isArray(action.to) ? action.to : null;

  return (
    <TouchableOpacity
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      className={`flex-row items-start gap-3 p-3 ${last ? '' : 'border-b border-venflo-border'}`}
    >
      <View
        style={checked ? { backgroundColor: accent, borderColor: accent } : undefined}
        className={`mt-0.5 h-5 w-5 items-center justify-center rounded border ${checked ? '' : 'border-venflo-gray-300 bg-white'}`}
      >
        {checked ? <IconCheck size={13} color="#FFFFFF" /> : null}
      </View>
      <View className="flex-1">
        <AppText variant="body-semibold" className="text-[12.5px]">
          {isMove ? `Move ${action.label}` : action.label}
        </AppText>
        {isMove && from && to ? (
          <AppText variant="mono" tone="soft" className="mt-0.5 text-[10px]">
            ({from[0]}, {from[1]}) → ({to[0]}, {to[1]}) · {action.distance ?? 0} m
          </AppText>
        ) : null}
        {action.kind === 'add_placement' && to ? (
          <AppText variant="mono" tone="soft" className="mt-0.5 text-[10px]">
            mounted at ({to[0]}, {to[1]})
          </AppText>
        ) : null}
        {action.asserts ? (
          <View className="mt-1 flex-row items-start gap-1.5">
            <IconAlertCircle size={11} color="#8A6413" />
            <AppText className="flex-1 text-[10.5px] leading-relaxed text-[#8A6413]">
              Applying this asserts: {action.asserts}
            </AppText>
          </View>
        ) : null}
      </View>
      <View className="items-end gap-1">
        {(action.rules || []).map((rule) => (
          <View key={rule} style={{ backgroundColor: accent }} className="rounded px-1.5 py-0.5 opacity-90">
            <AppText variant="body-bold" className="text-[8.5px] text-white">
              {RULE_LABEL[rule] || rule}
            </AppText>
          </View>
        ))}
      </View>
    </TouchableOpacity>
  );
}
