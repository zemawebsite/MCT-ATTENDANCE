import React, { useCallback, useEffect, useState } from 'react';
import { AuthScreen } from './components/AuthScreen';
import { InstallAppBanner } from './components/InstallAppBanner';
import { StaffDashboard } from './components/StaffDashboard';
import { StudentDashboard } from './components/StudentDashboard';
import { fetchCloudState } from './lib/cloudSync';
import {
  getSavedSessionUserId,
  loadLocalState,
  loadOfflineQueue,
  saveLocalState,
  saveOfflineQueue,
  setSavedSessionUserId,
  type AppState,
  type PortalKind,
} from './lib/store';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import type { AttendanceRecord, OfflinePendingCheckIn, UserProfile } from './types';

interface AppProps {
  portal?: PortalKind;
}

export const App: React.FC<AppProps> = ({ portal = 'student' }) => {
  const [state, setState] = useState<AppState>(() => loadLocalState());
  const [offlineQueue, setOfflineQueue] = useState<OfflinePendingCheckIn[]>(() =>
    loadOfflineQueue()
  );
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [currentUserId, setCurrentUserId] = useState<string | null>(() =>
    getSavedSessionUserId(portal)
  );

  // Validate that saved session matches this portal's required role
  const rawUser: UserProfile | null =
    state.users.find((u) => u.id === currentUserId) || null;
  const currentUser: UserProfile | null =
    rawUser && rawUser.role === portal ? rawUser : null;

  // Auto-reload once when a newer Service Worker takes control so users never see stale cached UI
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

  // Pull live state from Cloudflare D1 (Database: MCT) on mount and every 15s while online
  useEffect(() => {
    let active = true;
    const pull = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      const remote = await fetchCloudState();
      if (!active || !remote || !remote.whitelist || remote.whitelist.length === 0) return;
      saveLocalState(remote, false);
      setState(remote);
    };
    void pull();
    const timer = window.setInterval(() => {
      void pull();
    }, 8000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  // Keep MCT AS, MCT CR, and MCT AD in real-time sync across tabs
  useEffect(() => {
    const onStorage = () => {
      setState(loadLocalState());
      setOfflineQueue(loadOfflineQueue());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const syncOfflineCheckIns = useCallback(() => {
    setOfflineQueue((prevQueue) => {
      if (prevQueue.length === 0) return prevQueue;
      setState((prevState) => {
        const newRecords: AttendanceRecord[] = [];
        for (const item of prevQueue) {
          const lec = prevState.lectures.find((l) => l.id === item.lecture_id);
          const alreadyMarked = prevState.attendance.some(
            (a) => a.lecture_id === item.lecture_id && a.student_id === item.student_id
          );
          if (lec && lec.session_token === item.session_token_used && !alreadyMarked) {
            newRecords.push({
              id: `att-sync-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              lecture_id: item.lecture_id,
              student_id: item.student_id,
              reg_no: item.reg_no,
              full_name: item.full_name,
              checked_in_at: new Date().toISOString(),
              client_captured_at: item.client_captured_at,
              session_token_used: item.session_token_used,
              device_fingerprint: item.device_fingerprint,
              gps_lat: item.gps_lat,
              gps_lng: item.gps_lng,
              gps_accuracy_m: item.gps_accuracy_m,
              distance_m: item.distance_m,
              mode: 'offline_synced',
            });
          }
        }
        const nextState: AppState = {
          ...prevState,
          attendance: [...newRecords, ...prevState.attendance],
        };
        saveLocalState(nextState);
        return nextState;
      });
      saveOfflineQueue([]);
      return [];
    });
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      syncOfflineCheckIns();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncOfflineCheckIns]);

  const handleQueueOffline = (item: OfflinePendingCheckIn) => {
    const next = [...offlineQueue, item];
    setOfflineQueue(next);
    saveOfflineQueue(next);
  };

  const handleLogout = async () => {
    setSavedSessionUserId(null, portal);
    setCurrentUserId(null);
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {portal === 'student' && <InstallAppBanner portal={portal} />}

      {!currentUser ? (
        <AuthScreen
          portal={portal}
          state={state}
          onStateChange={setState}
          onAuthenticated={(u) => setCurrentUserId(u.id)}
        />
      ) : portal === 'student' ? (
        <StudentDashboard
          user={currentUser}
          state={state}
          isOnline={isOnline}
          offlineQueue={offlineQueue}
          onStateChange={setState}
          onQueueOffline={handleQueueOffline}
          onSyncOffline={syncOfflineCheckIns}
          onLogout={handleLogout}
        />
      ) : (
        <StaffDashboard
          user={currentUser}
          state={state}
          onStateChange={setState}
          onLogout={handleLogout}
        />
      )}
    </div>
  );
};

export default App;
