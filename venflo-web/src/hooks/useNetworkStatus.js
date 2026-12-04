import { useCallback, useEffect, useState } from 'react';
import { getIsOffline, probeConnectivity, subscribeNetworkStatus } from '../api/client';

/**
 * Subscribe to browser + API connectivity state and expose a manual retry probe.
 * @returns {{ isOffline: boolean, checking: boolean, retry: () => Promise<boolean> }}
 */
export function useNetworkStatus() {
    const [isOffline, setIsOffline] = useState(() => getIsOffline());
    const [checking, setChecking] = useState(false);

    useEffect(() => {
        setIsOffline(getIsOffline());
        return subscribeNetworkStatus((offline) => {
            setIsOffline(offline);
        });
    }, []);

    const retry = useCallback(async () => {
        setChecking(true);
        try {
            const online = await probeConnectivity();
            setIsOffline(!online);
            return online;
        } finally {
            setChecking(false);
        }
    }, []);

    return { isOffline, checking, retry };
}
