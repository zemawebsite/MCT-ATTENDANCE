import React, { useMemo, useState } from 'react';
import {
  Archive,
  ClipboardList,
  Clock,
  CopyPlus,
  Edit3,
  FileSpreadsheet,
  FileText,
  MapPin,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  exportCourseStorageCsv,
  exportLectureAttendanceCsv,
} from '../lib/csv';
import {
  exportCourseStoragePdf,
  exportLectureAttendancePdf,
} from '../lib/pdf';
import {
  ARCHIVE_AFTER_HOURS,
  formatArchiveAge,
  formatArchiveDateHeading,
  type LectureArchiveStatus,
} from '../lib/lectureArchive';
import type { AttendanceRecord, Lecture } from '../types';

type ReasonFilter = 'all' | 'auto_15h' | 'manual';
type SortMode = 'newest' | 'oldest' | 'attendance' | 'course';

interface PastCoursesPanelProps {
  pastLectures: Lecture[];
  allLectures: Lecture[];
  attendance: AttendanceRecord[];
  whitelistCount: number;
  archiveMeta: Map<string, LectureArchiveStatus>;
  nowTick: number;
  staffDisplayLabel: string;
  pdfAccentTheme: 'amber' | 'sky';
  onRestoreToLive: (lec: Lecture) => Promise<void>;
  onDeleteLecture: (lectureId: string) => Promise<void>;
  onCloneLecture: (lec: Lecture) => void;
  onOpenInAttendance: (lectureId: string) => void;
  onEditLecture?: (lec: Lecture) => void;
}

export const PastCoursesPanel: React.FC<PastCoursesPanelProps> = ({
  pastLectures,
  allLectures,
  attendance,
  whitelistCount,
  archiveMeta,
  nowTick,
  staffDisplayLabel,
  pdfAccentTheme,
  onRestoreToLive,
  onDeleteLecture,
  onCloneLecture,
  onOpenInAttendance,
  onEditLecture,
}) => {
  const [search, setSearch] = useState('');
  const [courseFilter, setCourseFilter] = useState<string>('ALL');
  const [reasonFilter, setReasonFilter] = useState<ReasonFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Precompute record counts per lecture for snappy filtering & sorting
  const recordsByLecture = useMemo(() => {
    const map = new Map<string, AttendanceRecord[]>();
    for (const rec of attendance) {
      const list = map.get(rec.lecture_id);
      if (list) list.push(rec);
      else map.set(rec.lecture_id, [rec]);
    }
    return map;
  }, [attendance]);

  const courseOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const lec of pastLectures) {
      const code = lec.course_code.toUpperCase();
      counts.set(code, (counts.get(code) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [pastLectures]);

  const autoCount = useMemo(
    () => pastLectures.filter((l) => archiveMeta.get(l.id)?.reason === 'auto_15h').length,
    [pastLectures, archiveMeta]
  );
  const manualCount = useMemo(
    () => pastLectures.filter((l) => archiveMeta.get(l.id)?.reason === 'manual').length,
    [pastLectures, archiveMeta]
  );

  const totalPastCheckins = useMemo(
    () =>
      pastLectures.reduce(
        (sum, l) => sum + (recordsByLecture.get(l.id)?.length || 0),
        0
      ),
    [pastLectures, recordsByLecture]
  );

  const avgCheckins =
    pastLectures.length > 0
      ? Math.round((totalPastCheckins / pastLectures.length) * 10) / 10
      : 0;

  const filteredLectures = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = pastLectures.filter((lec) => {
      if (courseFilter !== 'ALL' && lec.course_code.toUpperCase() !== courseFilter) {
        return false;
      }
      if (reasonFilter !== 'all') {
        const meta = archiveMeta.get(lec.id);
        if (meta?.reason !== reasonFilter) return false;
      }
      if (!q) return true;
      return (
        lec.course_code.toLowerCase().includes(q) ||
        lec.course_title.toLowerCase().includes(q) ||
        (lec.lecturer_name || '').toLowerCase().includes(q) ||
        (lec.venue_name || '').toLowerCase().includes(q) ||
        lec.lecture_date.includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortMode === 'oldest') {
        return `${a.lecture_date} ${a.start_time}`.localeCompare(
          `${b.lecture_date} ${b.start_time}`
        );
      }
      if (sortMode === 'attendance') {
        return (
          (recordsByLecture.get(b.id)?.length || 0) -
          (recordsByLecture.get(a.id)?.length || 0)
        );
      }
      if (sortMode === 'course') {
        return a.course_code.localeCompare(b.course_code);
      }
      return `${b.lecture_date} ${b.start_time}`.localeCompare(
        `${a.lecture_date} ${a.start_time}`
      );
    });
  }, [pastLectures, search, courseFilter, reasonFilter, sortMode, archiveMeta, recordsByLecture]);

  // Group by lecture_date when sorting chronologically
  const dateGroups = useMemo(() => {
    if (sortMode === 'attendance' || sortMode === 'course') return null;
    const groups = new Map<string, Lecture[]>();
    for (const lec of filteredLectures) {
      const existing = groups.get(lec.lecture_date);
      if (existing) existing.push(lec);
      else groups.set(lec.lecture_date, [lec]);
    }
    return Array.from(groups.entries());
  }, [filteredLectures, sortMode]);

  const handleRestore = async (lec: Lecture) => {
    setBusyId(lec.id);
    try {
      await onRestoreToLive(lec);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (lectureId: string) => {
    setBusyId(lectureId);
    try {
      await onDeleteLecture(lectureId);
    } finally {
      setBusyId(null);
    }
  };

  const exportSelectedCourseBundle = (format: 'csv' | 'pdf') => {
    if (courseFilter === 'ALL') return;
    const courseLecs = allLectures.filter(
      (l) => l.course_code.toUpperCase() === courseFilter
    );
    const idSet = new Set(courseLecs.map((l) => l.id));
    const courseRecs = attendance.filter((a) => idSet.has(a.lecture_id));
    const title = courseLecs[0]?.course_title || courseFilter;
    if (format === 'csv') {
      exportCourseStorageCsv(courseFilter, title, courseLecs, courseRecs);
    } else {
      exportCourseStoragePdf(
        courseFilter,
        title,
        courseLecs,
        courseRecs,
        staffDisplayLabel,
        pdfAccentTheme
      );
    }
  };

  const hasActiveFilters =
    search.trim().length > 0 || courseFilter !== 'ALL' || reasonFilter !== 'all';

  const renderLectureCard = (lec: Lecture) => {
    const recs = recordsByLecture.get(lec.id) || [];
    const count = recs.length;
    const pct =
      whitelistCount > 0 ? Math.min(100, Math.round((count / whitelistCount) * 100)) : 0;
    const meta = archiveMeta.get(lec.id);
    const isManual = meta?.reason === 'manual';
    const isBusy = busyId === lec.id;

    return (
      <div
        key={lec.id}
        className="rounded-2xl mct-surface p-4 space-y-3 transition"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-mono text-xs font-bold mct-text-primary">
                {lec.course_code}
              </span>
              <span className="text-[11px] text-slate-400">
                {lec.lecture_date} • {lec.start_time}–{lec.end_time}
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full mct-badge-primary">
                {isManual ? <Archive className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                {isManual ? 'Manual' : `Auto • ${ARCHIVE_AFTER_HOURS}h`}
              </span>
            </div>

            <h3 className="text-sm font-semibold text-white break-words">
              {lec.course_title}
            </h3>

            <div className="flex items-center gap-x-3 gap-y-1 flex-wrap text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1 min-w-0">
                <MapPin className="w-3 h-3 shrink-0" />
                <span className="truncate">{lec.venue_name}</span>
              </span>
              {lec.lecturer_name && (
                <span className="truncate">{lec.lecturer_name}</span>
              )}
              <span className="text-slate-500">
                {formatArchiveAge(meta?.archivedSinceMs || 0, nowTick)}
              </span>
            </div>
          </div>

          <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 pt-0.5 sm:pt-0">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full mct-badge-muted text-xs font-semibold">
              <UserCheck className="w-3.5 h-3.5 mct-text-primary" />
              <span>{count}</span>
              {whitelistCount > 0 && (
                <span className="text-[10px] text-slate-400 font-normal">
                  / {whitelistCount} ({pct}%)
                </span>
              )}
            </div>
            {whitelistCount > 0 && (
              <div className="w-24 sm:w-28 h-1.5 rounded-full overflow-hidden mct-inset">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: 'var(--mct-primary)',
                  }}
                />
              </div>
            )}
          </div>
        </div>

        {/* Responsive Actions Grid (clean touch targets on mobile, inline on desktop) */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={() =>
              exportLectureAttendancePdf(lec, recs, staffDisplayLabel, pdfAccentTheme)
            }
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl mct-btn-primary text-[11px] font-semibold"
          >
            <FileText className="w-3.5 h-3.5" />
            PDF
          </button>

          <button
            type="button"
            onClick={() => exportLectureAttendanceCsv(lec, recs)}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl mct-btn-tinted text-[11px] font-semibold"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            CSV
          </button>

          <button
            type="button"
            onClick={() => onOpenInAttendance(lec.id)}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl mct-btn-ghost text-[11px] font-semibold"
          >
            <ClipboardList className="w-3.5 h-3.5" />
            View List
          </button>

          {onEditLecture && (
            <button
              type="button"
              onClick={() => onEditLecture(lec)}
              title="Edit lecture details, venue GPS, or radius"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl mct-btn-ghost text-[11px] font-semibold"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit
            </button>
          )}

          <button
            type="button"
            onClick={() => onCloneLecture(lec)}
            title="Duplicate this class into the Schedule form for a new date"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl mct-btn-tinted text-[11px] font-semibold"
          >
            <CopyPlus className="w-3.5 h-3.5" />
            Repeat Class
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleRestore(lec)}
            title="Restore back to Schedule & Live ON/OFF"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl mct-btn-ghost text-[11px] font-semibold"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restore
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleDelete(lec.id)}
            title="Delete lecture from Past Courses, Schedule & Export dropdowns"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl mct-btn-danger text-[11px] font-semibold sm:ml-auto"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header Explanation Banner */}
      <div className="rounded-2xl mct-surface-hero p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
            <Archive className="w-4 h-4 mct-text-primary shrink-0" />
            Past Courses Archive
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed max-w-2xl">
            Closed lectures automatically move here after <strong className="text-slate-200">{ARCHIVE_AFTER_HOURS} hours</strong> so
            your <strong className="text-slate-200">Schedule &amp; Live</strong> tab stays clean. Every class remains selectable in the{' '}
            <strong className="text-slate-200">Attendance &amp; Export</strong> dropdown and Course Storage — deleting a class here removes it everywhere.
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl mct-badge-primary text-[11px] font-semibold shrink-0 self-start sm:self-center">
          <Sparkles className="w-3.5 h-3.5" />
          Auto-Archive: {ARCHIVE_AFTER_HOURS}h
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
        <div className="rounded-2xl mct-surface p-3 sm:p-4 min-w-0">
          <div className="text-[11px] text-slate-400 truncate">Past Classes</div>
          <div className="text-xl sm:text-2xl font-bold text-white mt-0.5">{pastLectures.length}</div>
          <div className="text-[10px] text-slate-500 mt-0.5 truncate">
            {autoCount} auto • {manualCount} manual
          </div>
        </div>
        <div className="rounded-2xl mct-surface p-3 sm:p-4 min-w-0">
          <div className="text-[11px] text-slate-400 truncate">Unique Courses</div>
          <div className="text-xl sm:text-2xl font-bold mct-text-primary mt-0.5">
            {courseOptions.length}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5 truncate">Always export-ready</div>
        </div>
        <div className="rounded-2xl mct-surface p-3 sm:p-4 min-w-0">
          <div className="text-[11px] text-slate-400 truncate">Total Check-Ins</div>
          <div className="text-xl sm:text-2xl font-bold text-white mt-0.5">{totalPastCheckins}</div>
          <div className="text-[10px] text-slate-500 mt-0.5 truncate">Verified attendance rows</div>
        </div>
        <div className="rounded-2xl mct-surface p-3 sm:p-4 min-w-0">
          <div className="text-[11px] text-slate-400 truncate">Avg / Class</div>
          <div className="text-xl sm:text-2xl font-bold text-white mt-0.5">{avgCheckins}</div>
          <div className="text-[10px] text-slate-500 mt-0.5 truncate">
            {whitelistCount > 0 ? `Out of ${whitelistCount} students` : 'Students per session'}
          </div>
        </div>
      </div>

      {/* Search, Sort & Filter Toolbar */}
      <div className="rounded-2xl mct-surface p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search past courses by code, title, lecturer, venue, or date..."
              className="w-full pl-10 pr-9 py-2 rounded-xl mct-input text-xs"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            aria-label="Sort past courses"
            className="w-full sm:w-44 px-3 py-2 rounded-xl mct-input text-xs shrink-0"
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="attendance">Most Attended</option>
            <option value="course">Course Code (A–Z)</option>
          </select>
        </div>

        {/* Swipeable Course Pills */}
        {courseOptions.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto mct-no-scrollbar pb-0.5">
            <button
              type="button"
              onClick={() => setCourseFilter('ALL')}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                courseFilter === 'ALL' ? 'mct-btn-primary' : 'mct-btn-ghost text-slate-400'
              }`}
            >
              All Courses ({pastLectures.length})
            </button>
            {courseOptions.map(([code, cnt]) => (
              <button
                key={code}
                type="button"
                onClick={() => setCourseFilter(code)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-mono font-semibold whitespace-nowrap shrink-0 ${
                  courseFilter === code ? 'mct-btn-primary' : 'mct-btn-ghost text-slate-300'
                }`}
              >
                {code} ({cnt})
              </button>
            ))}
          </div>
        )}

        {/* Archive Reason Pills + Quick Full-Course Bundle Export */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                { id: 'all', label: `All (${pastLectures.length})` },
                { id: 'auto_15h', label: `Auto 15h (${autoCount})` },
                { id: 'manual', label: `Manual (${manualCount})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setReasonFilter(opt.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium ${
                  reasonFilter === opt.id ? 'mct-btn-tinted' : 'mct-btn-ghost text-slate-400'
                }`}
              >
                {opt.label}
              </button>
            ))}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setCourseFilter('ALL');
                  setReasonFilter('all');
                }}
                className="text-[11px] mct-text-primary hover:underline px-1.5 cursor-pointer"
              >
                Clear filters
              </button>
            )}
          </div>

          {courseFilter !== 'ALL' && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => exportSelectedCourseBundle('csv')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg mct-btn-tinted text-[11px] font-semibold"
              >
                <FileSpreadsheet className="w-3 h-3" />
                Full {courseFilter} CSV
              </button>
              <button
                type="button"
                onClick={() => exportSelectedCourseBundle('pdf')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg mct-btn-primary text-[11px] font-semibold"
              >
                <FileText className="w-3 h-3" />
                Full {courseFilter} PDF
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Results */}
      {filteredLectures.length === 0 ? (
        <div className="rounded-2xl mct-surface py-12 px-4 text-center space-y-2">
          <div className="w-11 h-11 rounded-2xl mct-badge-primary mx-auto flex items-center justify-center">
            <Archive className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-white">
            {pastLectures.length === 0
              ? 'No past courses archived yet'
              : 'No archived classes match your filter'}
          </h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {pastLectures.length === 0
              ? `Once a scheduled class closes, it automatically moves here after ${ARCHIVE_AFTER_HOURS} hours — or you can tap "Move to Past" on any closed lecture.`
              : 'Try adjusting your search query or clearing the course filter pills.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCourseFilter('ALL');
                setReasonFilter('all');
              }}
              className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl mct-btn-tinted text-xs font-semibold"
            >
              Clear Filters
            </button>
          )}
        </div>
      ) : dateGroups ? (
        <div className="space-y-5">
          {dateGroups.map(([dateStr, items]) => {
            const dayCheckins = items.reduce(
              (sum, l) => sum + (recordsByLecture.get(l.id)?.length || 0),
              0
            );
            return (
              <div key={dateStr} className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 px-1">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    {formatArchiveDateHeading(dateStr)}
                  </h3>
                  <span className="text-[11px] px-2 py-0.5 rounded-full mct-badge-muted shrink-0">
                    {items.length} {items.length === 1 ? 'class' : 'classes'} • {dayCheckins} check-ins
                  </span>
                </div>
                <div className="space-y-2.5">{items.map(renderLectureCard)}</div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2.5">{filteredLectures.map(renderLectureCard)}</div>
      )}
    </div>
  );
};
