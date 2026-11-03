import { useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { fetchAnalyticsAsync } from '../store/simulationSlice';
import { connectProject } from '../utils/projectLive';

export default function ProjectLive({ projectId, editing }) {
  const dispatch = useDispatch();
  const simulation = useSelector((state) => state.simulation);
  const simulationRef = useRef(simulation);
  simulationRef.current = simulation;

  useEffect(() => {
    if (!projectId) return undefined;
    return connectProject(projectId, (event) => {
      if (event.type === 'project.snapshot') {
        if (!editing) dispatch({ type: 'projects/liveSnapshot', payload: event });
        for (const run of simulationRef.current.runs[projectId] || []) {
          const cached = simulationRef.current.analytics[run.Sim_ID];
          if (cached) dispatch(fetchAnalyticsAsync({ runId: run.Sim_ID, includeTimesteps: Boolean(cached.timesteps) }));
        }
        if (event.layout_changed) {
          dispatch({ type: 'simulation/layoutChanged', payload: Number(projectId) });
        }
      }
    }, () => {});
  }, [projectId, editing, dispatch]);

  return null;
}
