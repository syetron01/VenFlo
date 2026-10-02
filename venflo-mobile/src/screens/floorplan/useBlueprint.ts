import { useMemo } from 'react';
import { useAppSelector } from '../../store/hooks';
import { resolveBlueprint, type ResolvedBlueprint } from './blueprint';
import type { Project } from '../../store/projectSlice';

/**
 * Room size + openings for a project, resolved exactly like the compliance
 * engine and the web canvases: project custom geometry first, the venue
 * template's dimensions and structure second, the default room last.
 */
export function useBlueprint(project: Project | null | undefined): ResolvedBlueprint {
  const venueTypes = useAppSelector((state) => state.projects.venueTypes);

  return useMemo(() => {
    const venueType =
      project?.Vntyp_ID != null ? venueTypes.find((vt) => vt.Vntyp_ID === project.Vntyp_ID) : undefined;
    return resolveBlueprint(
      project?.Proj_CustomDimensions,
      venueType?.Vntyp_Dimensions,
      venueType?.Vntyp_StructuralData,
    );
  }, [project, venueTypes]);
}
