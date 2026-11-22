import { useEffect } from 'react';
import { useDispatch } from 'react-redux';
import { connectProject } from '../utils/projectLive';

export default function ProjectLive({ projectId, editing }) {
  const dispatch = useDispatch();

  useEffect(() => {
    if (!projectId) return undefined;
    return connectProject(projectId, (event) => {
      if (event.type === 'project.snapshot') {
        if (!editing) dispatch({ type: 'projects/liveSnapshot', payload: event });
        if (event.layout_changed) {
          dispatch({ type: 'simulation/layoutChanged', payload: Number(projectId) });
        }
      }
    }, () => {});
  }, [projectId, editing, dispatch]);

  return null;
}
