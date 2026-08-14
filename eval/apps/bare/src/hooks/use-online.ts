import NetInfo from '@react-native-community/netinfo';
import { useEffect, useState } from 'react';

/**
 * `isOnline` starts `true` optimistically so we don't flash an offline banner
 * before NetInfo's first event arrives; it settles within a frame or two.
 */
export function useIsOnline() {
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      setIsOnline(state.isConnected !== false && state.isInternetReachable !== false);
    });
    return unsubscribe;
  }, []);

  return isOnline;
}

export function subscribeOnline(callback: (isOnline: boolean) => void) {
  return NetInfo.addEventListener((state) => {
    callback(state.isConnected !== false && state.isInternetReachable !== false);
  });
}
