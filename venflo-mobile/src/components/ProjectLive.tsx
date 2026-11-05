import { useEffect, useState, useRef } from 'react';
import { AppState, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { API_BASE } from '../api/config';
import { getToken } from '../api/client';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { fetchAnalytics } from '../store/simulationSlice';
import AppText from './AppText';

export default function ProjectLive({
  projectId,
  focused,
  color,
  fontSize = 11,
  showDot,
  className,
}: {
  projectId: number;
  focused: boolean;
  color?: string;
  fontSize?: number;
  showDot?: boolean;
  className?: string;
}) {
  const dispatch = useAppDispatch();
  const simulation = useAppSelector((state) => state.simulation);
  const simulationRef = useRef(simulation);
  simulationRef.current = simulation;
  const [status, setStatus] = useState('Connecting…');
  const [editor, setEditor] = useState('');
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (!showDot) return undefined;
    pulse.value = withRepeat(
      withTiming(0.35, { duration: 900, easing: Easing.inOut(Easing.ease) }),
      -1,
      true
    );
    return () => {
      cancelAnimation(pulse);
      pulse.value = 1;
    };
  }, [showDot, pulse]);

  const dotStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
    transform: [{ scale: 0.8 + pulse.value * 0.2 }],
  }));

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
  return (
    <View
      className={className ?? 'px-4 py-1'}
      style={showDot ? { flexDirection: 'row', alignItems: 'center', gap: 6 } : undefined}
    >
      {showDot ? (
        <Animated.View style={[{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#1E8E5A' }, dotStyle]} />
      ) : null}
      <AppText
        variant={showDot ? 'body-semibold' : 'body'}
        tone={color ? undefined : 'soft'}
        numberOfLines={showDot ? 1 : undefined}
        className={showDot ? 'text-[12px] uppercase tracking-[0.08em]' : 'text-[11px]'}
        style={{ color, fontSize }}
      >
        {status}{editor ? ` · Updated by ${editor}` : ''}
      </AppText>
    </View>
  );
}
