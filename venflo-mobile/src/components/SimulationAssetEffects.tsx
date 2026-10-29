import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { SimulationAssetEffect } from '../api/types';
import AppText from './AppText';

const ROLE_LABELS: Record<string, string> = {
  barrier: 'Obstacle only',
  seating: 'Seating',
  queue: 'Service queue',
  dwell: 'Browsing stop',
  attract: 'Gathering point',
};

interface Props {
  effects?: SimulationAssetEffect[];
  scenario?: string;
  overriddenZones: Set<string>;
}

export default function SimulationAssetEffects({ effects = [], scenario, overriddenZones }: Props) {
  const [expanded, setExpanded] = useState(false);
  if (!effects.length) return null;
  const relevant = effects.filter((effect) => effect.activity_scenarios.includes(scenario || '')
    && !overriddenZones.has(effect.zone || '')).length;
  return (
    <View className="mt-4 border-b border-venflo-border pb-4">
      <Pressable onPress={() => setExpanded((current) => !current)} accessibilityRole="button"
        accessibilityState={{ expanded }} className="py-2">
        <AppText variant="body-semibold" className="text-[14px]">
          Placed asset effects · {relevant} relevant / {effects.length} placed {expanded ? '−' : '+'}
        </AppText>
      </Pressable>
      {expanded && <View className="pt-1">
        <AppText tone="soft" className="mb-2 text-[12px] leading-relaxed">
          Every footprint blocks walking in every scenario. Visitor counts are set below when relevant.
        </AppText>
        {effects.map((effect, index) => {
          const applies = effect.activity_scenarios.includes(scenario || '');
          const overridden = applies && overriddenZones.has(effect.zone || '');
          return <View key={`${effect.id}-${index}`} className="border-t border-venflo-border py-2">
            <AppText variant="body-semibold" className="text-[12px]">{effect.name} · {ROLE_LABELS[effect.role] || effect.role}</AppText>
            <AppText tone="soft" className="mt-0.5 text-[12px] leading-relaxed">
              {overridden ? 'A manual activity anchor replaces this asset’s destination and timing for this run; its footprint still blocks walking.'
                : applies ? effect.activity_effect : 'Footprint only in this scenario.'}
            </AppText>
          </View>;
        })}
      </View>}
    </View>
  );
}
