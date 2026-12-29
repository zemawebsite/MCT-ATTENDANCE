import type { Lecture } from '../types';

export const ARCHIVE_AFTER_HOURS = 15;
export const ARCHIVE_AFTER_MS = ARCHIVE_AFTER_HOURS * 60 * 60 * 1000;

export type ArchiveReason = 'active' | 'manual' | 'auto_15h' | 'countdown';

export interface LectureArchiveStatus {
  isArchived: boolean;
  reason: ArchiveReason;
  remainingMs: number;
  countdownLabel: string;
  archivedSinceMs: number;
  anchorMs: number;
}

/** Parses ISO or SQLite UTC datetime strings cleanly into epoch ms. */
export function parseLectureTimestampMs(value?: string | null): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  // SQLite CURRENT_TIMESTAMP produces "YYYY-MM-DD HH:MM:SS" (UTC without Z)
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(trimmed)
    ? trimmed.replace(' ', 'T') + (/[zZ]|[+-]\d{2}:\d{2}$/.test(trimmed) ? '' : 'Z')
    : trimmed;
  const ms = Date.parse(normalized);
  return Number.isFinite(ms) ? ms : null;
}

/** Determines when the 15-hour countdown begins for a closed lecture. */
export function getArchiveAnchorMs(lec: Lecture): number {
  const closedMs = parseLectureTimestampMs(lec.closed_at);
  if (closedMs != null) return closedMs;

  const openedMs = parseLectureTimestampMs(lec.opened_at);
  if (openedMs != null) return openedMs;

  // Fallback to scheduled lecture date + end time (local time)
  const timePart = lec.end_time && /^\d{1,2}:\d{2}$/.test(lec.end_time) ? lec.end_time : '23:59';
  const [hh, mm] = timePart.split(':').map((n) => n.padStart(2, '0'));
  const schedMs = Date.parse(`${lec.lecture_date}T${hh}:${mm}:00`);
  if (Number.isFinite(schedMs)) return schedMs;

  return parseLectureTimestampMs(lec.created_at) ?? 0;
}

export function formatCountdownShort(ms: number): string {
  if (ms <= 0) return '0m';
  const totalMinutes = Math.ceil(ms / 60000);
  if (totalMinutes < 1) return '<1m';
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

export function formatArchiveAge(sinceMs: number, nowMs: number): string {
  if (!sinceMs) return 'Archived';
  const diffMs = Math.max(0, nowMs - sinceMs);
  const mins = Math.floor(diffMs / 60000);
  if (mins < 2) return 'Archived just now';
  if (mins < 60) return `Archived ${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Archived ${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `Archived ${days}d ago`;
  const months = Math.floor(days / 30);
  return `Archived ${months}mo ago`;
}

export function formatArchiveDateHeading(isoDate: string): string {
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const y = new Date(now.getTime() - 86400000);
  const yesterdayStr = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(
    y.getDate()
  ).padStart(2, '0')}`;

  const parsed = Date.parse(`${isoDate}T12:00:00`);
  const pretty = Number.isFinite(parsed)
    ? new Date(parsed).toLocaleDateString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : isoDate;

  if (isoDate === todayStr) return `Today — ${pretty}`;
  if (isoDate === yesterdayStr) return `Yesterday — ${pretty}`;
  return pretty;
}

export function getArchiveStatus(lec: Lecture, nowMs: number = Date.now()): LectureArchiveStatus {
  // Active live sessions ALWAYS stay in Schedule & Live
  if (lec.is_active) {
    return {
      isArchived: false,
      reason: 'active',
      remainingMs: ARCHIVE_AFTER_MS,
      countdownLabel: '',
      archivedSinceMs: 0,
      anchorMs: 0,
    };
  }

  // Manually moved to Past Courses (or restored explicitly clears archived_at)
  const manualMs = parseLectureTimestampMs(lec.archived_at);
  if (manualMs != null) {
    return {
      isArchived: true,
      reason: 'manual',
      remainingMs: 0,
      countdownLabel: 'Manually archived',
      archivedSinceMs: manualMs,
      anchorMs: manualMs,
    };
  }

  // Automatic 15-hour archival rule for closed courses
  const anchorMs = getArchiveAnchorMs(lec);
  const elapsedMs = anchorMs > 0 ? Math.max(0, nowMs - anchorMs) : 0;

  if (anchorMs > 0 && elapsedMs >= ARCHIVE_AFTER_MS) {
    return {
      isArchived: true,
      reason: 'auto_15h',
      remainingMs: 0,
      countdownLabel: `Auto-archived (${ARCHIVE_AFTER_HOURS}h)`,
      archivedSinceMs: anchorMs + ARCHIVE_AFTER_MS,
      anchorMs,
    };
  }

  const remainingMs = Math.max(0, ARCHIVE_AFTER_MS - elapsedMs);
  return {
    isArchived: false,
    reason: 'countdown',
    remainingMs,
    countdownLabel: formatCountdownShort(remainingMs),
    archivedSinceMs: 0,
    anchorMs,
  };
}
