import { runCaveats } from '../../utils/runCaveats';

export default function RunLimitations({ analytics }) {
  if (!analytics) return null;
  const lines = [...new Set([...runCaveats(analytics),
    ...(analytics.quality?.warnings || []), ...(analytics.quality?.limitations || [])])];
  if (analytics.report?.Far_Aset != null) {
    lines.push('ASET uses a placeholder function of floor area, not a fire model.');
  }
  if (lines.length === 0) {
    return (
      <p className="text-[11px] text-venflo-text-soft leading-relaxed">
        No integrity caveats were recorded for this run.
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-1.5 text-[11px] text-venflo-text-soft leading-relaxed list-disc pl-4">
      {lines.map((line) => <li key={line}>{line}</li>)}
    </ul>
  );
}
