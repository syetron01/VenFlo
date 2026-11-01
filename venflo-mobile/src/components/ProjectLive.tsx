import { useEffect, useState, useRef } from 'react';
import { AppState, View } from 'react-native';
import { API_BASE } from '../api/config';
import { getToken } from '../api/client';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { fetchAnalytics } from '../store/simulationSlice';
import AppText from './AppText';

export default function ProjectLive({ projectId, focused }: { projectId: number; focused: boolean }) {
  const dispatch = useAppDispatch();
  const simulation = useAppSelector((state) => state.simulation);
  const simulationRef = useRef(simulation);
  simulationRef.current = simulation;
  const [status, setStatus] = useState('Connecting…');
  const [editor, setEditor] = useState('');
  useEffect(() => {
    if (!focused) return;
    let stopped = false, socket: WebSocket | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let previewExpiry: ReturnType<typeof setTimeout> | undefined;
    let lastSnapshot = '';
    const connect = async () => {
      const token = await getToken();
      if (stopped || !token || AppState.currentState !== 'active') return;
      if (socket && socket.readyState <= WebSocket.OPEN) return;
      const connection = new WebSocket(`${API_BASE.replace(/\/$/, '').replace(/^http/, 'ws')}/projects/${projectId}/events`);
      socket = connection;
      let revision = -1;
      connection.onopen = () => { connection.send(JSON.stringify({ type: 'auth', token })); setStatus('Live'); };
      connection.onmessage = ({ data }) => {
        try {
          const event = JSON.parse(data);
          if (event.revision <= revision) return;
          revision = event.revision;
          if (event.actor?.name) setEditor(event.actor.name);
          if (event.type === 'project.snapshot') {
            clearTimeout(previewExpiry);
            const fingerprint = JSON.stringify([event.project.Proj_CustomDimensions, event.project.Proj_Occupancy, event.placements]);
            if (event.layout_changed || (lastSnapshot && lastSnapshot !== fingerprint))
              dispatch({ type: 'simulation/layoutChanged', payload: projectId });
            lastSnapshot = fingerprint;
            dispatch({ type: 'projects/liveSnapshot', payload: event });
            for (const run of simulationRef.current.runsByProject[projectId] || []) {
              const cached = simulationRef.current.analyticsByRun[run.Sim_ID];
              if (cached) dispatch(fetchAnalytics({ runId: run.Sim_ID, includeTimesteps: Boolean(cached.timesteps), force: true }));
            }
          } else if (event.type === 'placement.preview' || event.type === 'project.preview') {
            dispatch({ type: event.type === 'placement.preview' ? 'projects/livePreview' : 'projects/liveGeometry', payload: event });
            clearTimeout(previewExpiry);
            previewExpiry = setTimeout(() => {
              if (connection.readyState === WebSocket.OPEN) connection.send(JSON.stringify({ type: 'refresh' }));
            }, 1500);
          }
        } catch { /* Reconnect always replaces local data with a complete snapshot. */ }
      };
      connection.onclose = () => {
        if (!stopped) { setStatus('Reconnecting…'); retry = setTimeout(connect, 2000); }
      };
      connection.onerror = () => connection.close();
    };
    connect();
    const subscription = AppState.addEventListener('change', (state) => {
      clearTimeout(retry);
      if (state === 'active') {
        if (!socket || socket.readyState > 1) connect();
      } else socket?.close();
    });
    return () => { stopped = true; clearTimeout(retry); clearTimeout(previewExpiry); subscription.remove(); socket?.close(); };
  }, [projectId, focused, dispatch]);
  return <View className="px-4 py-1"><AppText tone="soft" className="text-[11px]">
    {status}{editor ? ` · Updated by ${editor}` : ''}
  </AppText></View>;
}
