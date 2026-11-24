export type SortKey = 'recent' | 'event_soon' | 'event_latest' | 'attention' | 'name';

export const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'recent', label: 'Recent first' },
  { value: 'event_soon', label: 'Event date, soonest' },
  { value: 'event_latest', label: 'Event date, newest' },
  { value: 'attention', label: 'Needs attention' },
  { value: 'name', label: 'Name, A to Z' },
];

export interface SortableProject {
  Proj_ID: number;
  Proj_Name: string;
  Proj_EventDate?: string | null;
  Proj_UpdatedAt?: string | null;
  Proj_CreatedAt?: string | null;
  Proj_SafetyScore?: number | null;
  Proj_ComplianceScore?: number | null;
}

function timeValue(iso: string | null | undefined, fallback: number): number {
  if (!iso) return fallback;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? fallback : parsed;
}

function updatedTime(project: SortableProject): number {
  return timeValue(project.Proj_UpdatedAt ?? project.Proj_CreatedAt, 0);
}

function riskScore(project: SortableProject): number {
  const score = project.Proj_ComplianceScore ?? project.Proj_SafetyScore;
  return score == null ? 70 : score;
}

export function sortProjects<T extends SortableProject>(projects: T[], sortKey: SortKey): T[] {
  const copy = [...projects];
  switch (sortKey) {
    case 'event_soon':
      return copy.sort((a, b) => {
        const diff = timeValue(a.Proj_EventDate, Infinity) - timeValue(b.Proj_EventDate, Infinity);
        return diff !== 0 ? diff : updatedTime(b) - updatedTime(a);
      });
    case 'event_latest':
      return copy.sort((a, b) => {
        const diff = timeValue(b.Proj_EventDate, -Infinity) - timeValue(a.Proj_EventDate, -Infinity);
        return diff !== 0 ? diff : updatedTime(b) - updatedTime(a);
      });
    case 'attention':
      return copy.sort((a, b) => {
        const diff = riskScore(a) - riskScore(b);
        return diff !== 0 ? diff : updatedTime(b) - updatedTime(a);
      });
    case 'name':
      return copy.sort((a, b) => (a.Proj_Name || '').localeCompare(b.Proj_Name || ''));
    case 'recent':
    default:
      return copy.sort((a, b) => updatedTime(b) - updatedTime(a) || b.Proj_ID - a.Proj_ID);
  }
}
