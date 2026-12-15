import React, { useCallback, useEffect, useState } from 'react';
import { Database } from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { StaffDashboard } from './components/StaffDashboard';
import { StudentDashboard } from './components/StudentDashboard';
import {
  getSavedSessionUserId,
  loadLocalState,
  loadOfflineQueue,
  saveLocalState,
  saveOfflineQueue,
  setSavedSessionUserId,
  type AppState,
} from './lib/store';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import type { AttendanceRecord, OfflinePendingCheckIn, UserProfile } from './types';

export const App: React.FC = () => {
  const [state, setState] = useState<AppState>(() => loadLocalState());
  const [offlineQueue, setOfflineQueue] = useState<OfflinePendingCheckIn[]>(() =>
    loadOfflineQueue()
  );
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [currentUserId, setCurrentUserId] = useState<string | null>(() =>
    getSavedSessionUserId()
  );

  const currentUser: UserProfile | null =
    state.users.find((u) => u.id === currentUserId) || null;

  const syncOfflineCheckIns = useCallback(() => {
    setOfflineQueue((prevQueue) => {
      if (prevQueue.length === 0) return prevQueue;
      setState((prevState) => {
        const newRecords: AttendanceRecord[] = [];
        for (const item of prevQueue) {
          const lec = prevState.lectures.find((l) => l.id === item.lecture_id);
          // Validate cryptographic session token captured during active window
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
    setSavedSessionUserId(null);
    setCurrentUserId(null);
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {!isSupabaseConfigured && (
        <div className="bg-amber-500/10 border-b border-amber-500/20 px-4 py-1.5 text-center text-[11px] text-amber-300 flex items-center justify-center gap-1.5">
          <Database className="w-3.5 h-3.5 shrink-0" />
          <span>
            <strong>Local Mode Active</strong> — All 170 ESUT MCT students pre-loaded. Connect
            Supabase anytime via GitHub Secrets (<code className="font-mono">VITE_SUPABASE_URL</code>).
          </span>
        </div>
      )}

      {!currentUser ? (
        <AuthScreen
          state={state}
          onStateChange={setState}
          onAuthenticated={(u) => setCurrentUserId(u.id)}
        />
      ) : currentUser.role === 'student' ? (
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
