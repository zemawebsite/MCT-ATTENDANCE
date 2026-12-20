import React, { useCallback, useEffect, useState } from 'react';
import { AuthScreen } from './components/AuthScreen';
import { MandatoryInstallGate } from './components/MandatoryInstallGate';
import { SplashReveal } from './components/MorphingWaveHeader';
import { StaffDashboard } from './components/StaffDashboard';
import { StudentDashboard } from './components/StudentDashboard';
import {
  EMPTY_APP_STATE,
  fetchPortalSession,
  getAuthToken,
  loadOfflineQueue,
  saveOfflineQueue,
  setAuthToken,
  submitAttendanceCheckIn,
  type AppState,
  type PortalKind,
} from './lib/api';
import type { OfflinePendingCheckIn, UserProfile } from './types';

interface AppProps {
  portal?: PortalKind;
}

export const App: React.FC<AppProps> = ({ portal = 'student' }) => {
  const [state, setState] = useState<AppState>(EMPTY_APP_STATE);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [bootstrapping, setBootstrapping] = useState<boolean>(() =>
    Boolean(getAuthToken(portal))
  );
  const [showSplash, setShowSplash] = useState<boolean>(true);
  const [offlineQueue, setOfflineQueue] = useState<OfflinePendingCheckIn[]>(() =>
    loadOfflineQueue()
  );
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  // Auto-reload once when a newer Service Worker takes control
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    let refreshing = false;
    const onControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    };
  }, []);

  const refreshSession = useCallback(async () => {
    const token = getAuthToken(portal);
    if (!token) {
      setCurrentUser(null);
      setBootstrapping(false);
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setBootstrapping(false);
      return;
    }
    try {
      const res = await fetchPortalSession(portal);
      if (res.ok && res.user && res.state && res.user.role === portal) {
        setCurrentUser(res.user);
        setState(res.state);
      } else {
        setAuthToken(portal, null);
        setCurrentUser(null);
      }
    } catch {
      // Keep current in-memory state if temporarily offline
    } finally {
      setBootstrapping(false);
    }
  }, [portal]);

  // Initial session hydration + live 8s polling while signed in
  useEffect(() => {
    void refreshSession();
    const timer = window.setInterval(() => {
      if (getAuthToken(portal)) {
        void refreshSession();
      }
    }, 8000);
    return () => window.clearInterval(timer);
  }, [portal, refreshSession]);

  const syncOfflineCheckIns = useCallback(async () => {
    const queue = loadOfflineQueue();
    if (queue.length === 0 || portal !== 'student') return;
    const remaining: OfflinePendingCheckIn[] = [];
    for (const item of queue) {
      try {
        const res = await submitAttendanceCheckIn({
          lecture_id: item.lecture_id,
          session_token_used: item.session_token_used,
          device_fingerprint: item.device_fingerprint,
          gps_lat: item.gps_lat,
          gps_lng: item.gps_lng,
          gps_accuracy_m: item.gps_accuracy_m,
          distance_m: item.distance_m,
          client_captured_at: item.client_captured_at,
          mode: 'offline_synced',
        });
        if (!res.ok) remaining.push(item);
      } catch {
        remaining.push(item);
      }
    }
    saveOfflineQueue(remaining);
    setOfflineQueue(remaining);
    if (remaining.length < queue.length) {
      await refreshSession();
    }
  }, [portal, refreshSession]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void syncOfflineCheckIns();
      void refreshSession();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncOfflineCheckIns, refreshSession]);

  const handleQueueOffline = (item: OfflinePendingCheckIn) => {
    const next = [...offlineQueue, item];
    setOfflineQueue(next);
    saveOfflineQueue(next);
  };

  const handleLogout = () => {
    setAuthToken(portal, null);
    setCurrentUser(null);
    setState(EMPTY_APP_STATE);
  };

  return (
    <>
      {showSplash && (
        <SplashReveal
          portal={portal}
          holdOpen={bootstrapping}
          onFinished={() => setShowSplash(false)}
        />
      )}

      {!bootstrapping && (
        <MandatoryInstallGate portal={portal}>
          <div className="min-h-screen bg-slate-950 text-slate-100">
            {!currentUser ? (
              <AuthScreen
                portal={portal}
                onAuthenticated={(u) => {
                  setCurrentUser(u);
                  void refreshSession();
                }}
              />
            ) : portal === 'student' ? (
              <StudentDashboard
                user={currentUser}
                state={state}
                isOnline={isOnline}
                offlineQueue={offlineQueue}
                onRefresh={refreshSession}
                onQueueOffline={handleQueueOffline}
                onSyncOffline={() => void syncOfflineCheckIns()}
                onLogout={handleLogout}
              />
            ) : (
              <StaffDashboard
                portal={portal}
                user={currentUser}
                state={state}
                onRefresh={refreshSession}
                onLogout={handleLogout}
              />
            )}
          </div>
        </MandatoryInstallGate>
      )}
    </>
  );
};

export default App;
