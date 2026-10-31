import { useEffect, useRef, useState } from 'react';
import { Image, View } from 'react-native';
import Svg from 'react-native-svg';
import FloorPlanCanvas, { type CanvasPlacement } from '../floorplan/FloorPlanCanvas';
import type { ResolvedBlueprint } from '../floorplan/blueprint';
import AppText from '../../components/AppText';
import PrimaryButton from '../../components/PrimaryButton';

export default function SimulationGatePreview({ blueprint, placements, width, onLayout, loading, error, onRetry, onSimulation }: {
  blueprint: ResolvedBlueprint; placements: CanvasPlacement[]; width: number;
  onLayout: (width: number) => void; loading: boolean; error?: string | null;
  onRetry: () => void; onSimulation: () => void;
}) {
  const svgRef = useRef<Svg>(null);
  const [laidOut, setLaidOut] = useState(false);
  const [bitmap, setBitmap] = useState<{ key: string; uri: string } | null>(null);
  const snapshotKey = JSON.stringify({ blueprint, placements, width });
  const scale = width > 0 ? Math.max(0.1, Math.min((width - 32) / blueprint.width, 280 / blueprint.height)) : 1;
  // Freeze the SVG as a bitmap, then use the native Image blur on both platforms.
  // SVG filters are deliberately avoided because of the existing Android crash.
  useEffect(() => {
    if (!laidOut || width <= 0) return;
    let active = true;
    const frame = requestAnimationFrame(() => {
      try {
        svgRef.current?.toDataURL((data) => {
          if (active) setBitmap({ key: snapshotKey, uri: `data:image/png;base64,${data}` });
        });
      } catch {
        // Keep the faint static plan visible if the native snapshot is unavailable.
      }
    });
    return () => { active = false; cancelAnimationFrame(frame); };
  }, [snapshotKey, laidOut, width]);
  return (
    <View className="relative min-h-[340px] overflow-hidden rounded-xl border border-venflo-border bg-white"
      onLayout={(event) => onLayout(event.nativeEvent.layout.width)}>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className="absolute inset-0 items-center justify-center opacity-60">
        {width > 0 && <View style={{ opacity: bitmap?.key === snapshotKey ? 0 : 0.15 }}><Svg ref={svgRef} onLayout={() => setLaidOut(true)} width={blueprint.width * scale + 20} height={blueprint.height * scale + 20} viewBox={`-10 -10 ${blueprint.width * scale + 20} ${blueprint.height * scale + 20}`}>
            <FloorPlanCanvas boundary={blueprint.boundary} width={blueprint.width} height={blueprint.height} doors={blueprint.doors} windows={blueprint.windows} scale={scale} placements={placements} showLabels={false} />
        </Svg></View>}
        {bitmap?.key === snapshotKey && <Image source={{ uri: bitmap.uri }} blurRadius={4} resizeMode="contain" style={{ position: 'absolute', width: blueprint.width * scale + 20, height: blueprint.height * scale + 20 }} />}
      </View>
      <View className="min-h-[340px] items-center justify-center bg-white/20 p-6">
        <View className="w-full max-w-md rounded-xl border border-venflo-border bg-white/95 p-5">
          <AppText variant="body-bold" accessibilityLiveRegion="polite" className="text-center text-[16px]">
            {loading ? 'Checking simulation runs…' : error ? 'Could not load simulation runs' : 'Run a simulation to see the Heat Map'}
          </AppText>
          {!loading && <>
            <AppText tone="soft" className="mt-2 text-center text-[12.5px] leading-relaxed">
              {error ? 'Try again to check whether this project has a completed run.' : 'This is a snapshot of your current venue. Run a simulation first to see crowd density and flow results.'}
            </AppText>
            <PrimaryButton label={error ? 'Retry' : 'Go to Simulation'} className="mt-4" onPress={error ? onRetry : onSimulation} />
          </>}
        </View>
      </View>
    </View>
  );
}
