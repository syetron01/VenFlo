import { useEffect, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { AppState } from 'react-native';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { runCheck } from '../../store/complianceSlice';
import type { ComplianceCheckSummary } from '../../api/types';

/** Recheck a focused reference whenever the live project snapshot changes. */
export function useLiveCompliance(projectId?: number) {
  const dispatch = useAppDispatch();
  const focused = useIsFocused();
  const project = useAppSelector(state => state.projects.projects.find(p => p.Proj_ID === projectId));
  const placements = useAppSelector(state => projectId == null ? undefined : state.projects.placements[projectId]);
  const signature = JSON.stringify([project?.Proj_CustomDimensions, project?.Proj_Occupancy, project?.Proj_OccupancyClass, placements]);
  const [result, setResult] = useState<{ projectId: number; summary: ComplianceCheckSummary } | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [revision, refresh] = useState(0);
  const queue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refresh(value => value + 1);
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!focused || projectId == null) return;
    let cancelled = false;
    setChecking(true);
    setError('');
    setResult(null);
    const timer = setTimeout(() => {
      queue.current = queue.current.then(async () => {
        if (cancelled) return;
        try {
          const response = await dispatch(runCheck(projectId)).unwrap();
          if (!cancelled) setResult({ projectId, summary: response.summary });
        } catch (err) {
          if (!cancelled) setError(typeof err === 'string' ? err : 'Could not check this layout. Try again.');
        } finally {
          if (!cancelled) setChecking(false);
        }
      });
    }, 400);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [dispatch, projectId, focused, signature, revision]);

  return { summary: result?.projectId === projectId ? result?.summary : null,
    checking, error, focused, refresh: () => refresh(value => value + 1) };
}
