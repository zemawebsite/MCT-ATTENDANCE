import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { AuthScreen } from './components/AuthScreen';
import { MandatoryInstallGate } from './components/MandatoryInstallGate';
import { SplashReveal } from './components/MorphingWaveHeader';
import { StudentLockdownScreen } from './components/StudentLockdownScreen';

const StudentDashboard = lazy(() =>
  import('./components/StudentDashboard').then((m) => ({ default: m.StudentDashboard }))
);
const StaffDashboard = lazy(() =>
  import('./components/StaffDashboard').then((m) => ({ default: m.StaffDashboard }))
);
import {
  EMPTY_APP_STATE,
  fetchPortalLockdownStatus,
  fetchPortalSession,
  getAuthToken,
  loadOfflineQueue,
  saveOfflineQueue,
  setAuthToken,
  submitAttendanceCheckIn,
  type AppState,
  type PortalKind,
} from './lib/api';
import type { OfflinePendingCheckIn, PortalLockdownStatus, UserProfile } from './types';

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
  const [lockdownStatus, setLockdownStatus] = useState<PortalLockdownStatus | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<OfflinePendingCheckIn[]>(() =>
    loadOfflineQueue()
  );
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const syncingRef = useRef(false);

  // Apply the portal's unique signature color theme token to the root HTML element
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.portal = portal;
    }
  }, [portal]);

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

  const checkStudentLockdown = useCallback(async () => {
    if (portal !== 'student') return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const res = await fetchPortalLockdownStatus();
    if (res.ok && res.status) {
      setLockdownStatus(res.status);
    }
  }, [portal]);

  const refreshSession = useCallback(async () => {
    const token = getAuthToken(portal);
    if (!token) {
      setCurrentUser(null);
      setBootstrapping(false);
      if (portal === 'student') {
        await checkStudentLockdown();
      }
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
        if (portal === 'student') {
          setLockdownStatus({
            student_portal_locked: Boolean(res.state.settings.student_portal_locked),
            student_lockdown_message: res.state.settings.student_lockdown_message || '',
            student_lockdown_until: res.state.settings.student_lockdown_until || null,
            student_lockdown_started_at: res.state.settings.student_lockdown_started_at || null,
          });
        }
      } else {
        setAuthToken(portal, null);
        setCurrentUser(null);
        if (portal === 'student') {
          await checkStudentLockdown();
        }
      }
    } catch {
      // Keep current in-memory state if temporarily offline
    } finally {
      setBootstrapping(false);
    }
  }, [portal, checkStudentLockdown]);

  // Live 3.5s polling so radius/GPS edits & active courses sync across ALL devices with zero refresh
  useEffect(() => {
    void refreshSession();
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (getAuthToken(portal)) {
        void refreshSession();
      } else if (portal === 'student') {
        void checkStudentLockdown();
      }
    }, 3500);

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        if (getAuthToken(portal)) void refreshSession();
        else if (portal === 'student') void checkStudentLockdown();
      }
    };
    document.addEventListener('visibilitychange', onFocusOrVisible);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [portal, refreshSession, checkStudentLockdown]);

  // Fallback drain engine: only runs when items are queued due to offline or server overload!
  const syncOfflineCheckIns = useCallback(
    async (forceAll = false) => {
      if (portal !== 'student' || syncingRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      const queue = loadOfflineQueue();
      if (queue.length === 0) return;

      syncingRef.current = true;
      setSyncingQueue(true);
      const now = Date.now();
      const remaining: OfflinePendingCheckIn[] = [];
      let delivered = 0;

      try {
        for (const item of queue) {
          // Wait until item's staggered jitter backoff window arrives (unless user tapped Sync Now)
          if (!forceAll && item.next_retry_at && item.next_retry_at > now) {
            remaining.push(item);
            continue;
          }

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

          if (res.ok) {
            delivered += 1;
            continue;
          }

          if (res.retryable || res.httpStatus === 401) {
            const nextCount = (item.retry_count || 0) + 1;
            // Randomized exponential backoff with jitter: ~2-4s, 5-8s, 10-15s, 20-30s, max 45s
            const baseMs = Math.min(30000, 2000 * Math.pow(2, Math.min(nextCount - 1, 4)));
            const jitterMs = Math.floor(Math.random() * 2500);
            remaining.push({
              ...item,
              retry_count: nextCount,
              next_retry_at: Date.now() + baseMs + jitterMs,
              last_error: res.error || 'Waiting for server capacity',
            });
          } else {
            // Definitive non-retryable rejection (e.g. session token replaced or invalid) — stop looping forever
            delivered += 0;
          }
        }

        saveOfflineQueue(remaining);
        setOfflineQueue(remaining);
        if (delivered > 0) {
          await refreshSession();
        }
      } finally {
        syncingRef.current = false;
        setSyncingQueue(false);
      }
    },
    [portal, refreshSession]
  );

  // Automatic gentle background drain ONLY when the fallback queue has items waiting
  useEffect(() => {
    if (portal !== 'student' || offlineQueue.length === 0) return;
    const drainTimer = window.setInterval(() => {
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        void syncOfflineCheckIns(false);
      }
    }, 2500);
    return () => window.clearInterval(drainTimer);
  }, [portal, offlineQueue.length, syncOfflineCheckIns]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void syncOfflineCheckIns(true);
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
    setOfflineQueue((prev) => {
      // Prevent stacking duplicate pending rows for the same student & lecture
      if (prev.some((q) => q.lecture_id === item.lecture_id && q.student_id === item.student_id)) {
        return prev;
      }
      const next = [...prev, item];
      saveOfflineQueue(next);
      return next;
    });
  };

  const handleLogout = () => {
    try {
      if (currentUser) {
        localStorage.removeItem(`mct_staff_tab_${portal}_${currentUser.id}`);
        localStorage.removeItem(`mct_student_tab_${currentUser.id}`);
        localStorage.removeItem(`mct_student_history_subtab_${currentUser.id}`);
      }
    } catch {
      // Ignore storage errors
    }
    setAuthToken(portal, null);
    setCurrentUser(null);
    setState(EMPTY_APP_STATE);
  };

  // Strictly sequential mount: while SplashReveal is playing, do NOT mount InstallGate or AuthScreen behind it
  if (showSplash) {
    return (
      <SplashReveal
        portal={portal}
        holdOpen={bootstrapping}
        onFinished={() => setShowSplash(false)}
      />
    );
  }

  const isStudentLockedDown =
    portal === 'student' && Boolean(lockdownStatus?.student_portal_locked);

  return (
    <MandatoryInstallGate portal={portal}>
      {isStudentLockedDown && lockdownStatus ? (
        <StudentLockdownScreen
          status={lockdownStatus}
          onRecheck={async () => {
            await checkStudentLockdown();
            if (getAuthToken('student')) {
              await refreshSession();
            }
          }}
        />
      ) : (
        <div className="min-h-screen mct-canvas text-slate-100">
          {!currentUser ? (
            <AuthScreen
              portal={portal}
              onAuthenticated={(u) => {
                setCurrentUser(u);
                void refreshSession();
              }}
            />
          ) : portal === 'student' ? (
            <Suspense
              fallback={
                <div className="min-h-screen flex items-center justify-center text-xs text-slate-400">
                  Loading Student Portal...
                </div>
              }
            >
              <StudentDashboard
                user={currentUser}
                state={state}
                isOnline={isOnline}
                offlineQueue={offlineQueue}
                onRefresh={refreshSession}
                onQueueOffline={handleQueueOffline}
                onSyncOffline={() => void syncOfflineCheckIns(true)}
                syncingQueue={syncingQueue}
                onLogout={handleLogout}
              />
            </Suspense>
          ) : (
            <Suspense
              fallback={
                <div className="min-h-screen flex items-center justify-center text-xs text-slate-400">
                  Loading Dashboard...
                </div>
              }
            >
              <StaffDashboard
                portal={portal}
                user={currentUser}
                state={state}
                onRefresh={refreshSession}
                onLogout={handleLogout}
              />
            </Suspense>
          )}
        </div>
      )}
    </MandatoryInstallGate>
  );
};

export default App;
