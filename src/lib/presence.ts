export const ONLINE_WINDOW_MS = 5 * 60 * 1000; // 5 minutes live online window

export interface PresenceStatus {
  isOnline: boolean;
  minutesAgo: number | null;
  label: string;
  shortLabel: string;
}

export function getPresenceStatus(
  lastSeenIso: string | null | undefined,
  nowMs: number = Date.now()
): PresenceStatus {
  if (!lastSeenIso) {
    return {
      isOnline: false,
      minutesAgo: null,
      label: 'Never seen',
      shortLabel: 'Never',
    };
  }

  const parsed = Date.parse(lastSeenIso);
  if (Number.isNaN(parsed)) {
    return {
      isOnline: false,
      minutesAgo: null,
      label: 'Never seen',
      shortLabel: 'Never',
    };
  }

  const diffMs = Math.max(0, nowMs - parsed);
  const mins = Math.floor(diffMs / 60000);
  const isOnline = diffMs <= ONLINE_WINDOW_MS;

  if (mins < 1) {
    return {
      isOnline: true,
      minutesAgo: 0,
      label: 'Active now',
      shortLabel: 'Now',
    };
  }
  if (mins <= 5) {
    return {
      isOnline: true,
      minutesAgo: mins,
      label: `${mins}m ago`,
      shortLabel: `${mins}m`,
    };
  }
  if (mins < 60) {
    return {
      isOnline: false,
      minutesAgo: mins,
      label: `${mins}m ago`,
      shortLabel: `${mins}m`,
    };
  }
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    return {
      isOnline: false,
      minutesAgo: mins,
      label: `${hours}h ago`,
      shortLabel: `${hours}h`,
    };
  }
  const days = Math.floor(hours / 24);
  return {
    isOnline: false,
    minutesAgo: mins,
    label: `${days}d ago`,
    shortLabel: `${days}d`,
  };
}
