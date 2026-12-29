import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Calculator,
  CheckCircle2,
  FileText,
  Flame,
  RefreshCw,
} from 'lucide-react';
import {
  exportStudentEligibilityPdf,
  type CourseEligibilityRow,
} from '../lib/pdf';
import type { AttendanceRecord, Lecture, UserProfile } from '../types';

interface StudentAnalyticsPanelProps {
  user: UserProfile;
  lectures: Lecture[];
  myAttendance: AttendanceRecord[];
}

type CourseFilter = 'all' | 'eligible' | 'at_risk';

function computeNeededToReach75(attended: number, held: number): number {
  if (held <= 0 || attended / held >= 0.75) return 0;
  // Solve (attended + x) / (held + x) >= 0.75 => x >= 3*held - 4*attended
  return Math.max(0, Math.ceil(3 * held - 4 * attended));
}

function computeCanMiss(attended: number, held: number): number {
  if (held <= 0 || attended / held < 0.75) return 0;
  // Solve attended / (held + m) >= 0.75 => m <= (4*attended - 3*held) / 3
  return Math.max(0, Math.floor((4 * attended - 3 * held) / 3));
}

export const StudentAnalyticsPanel: React.FC<StudentAnalyticsPanelProps> = ({
  user,
  lectures,
  myAttendance,
}) => {
  const [hasCalculated, setHasCalculated] = useState(true);
  const [calculating, setCalculating] = useState(false);
  const [filter, setFilter] = useState<CourseFilter>('all');

  const analytics = useMemo(() => {
    const attendedLectureIds = new Set(myAttendance.map((a) => a.lecture_id));

    // Group held courses (count any session that has started/closed/opened or student attended)
    const courseMap = new Map<
      string,
      { courseCode: string; courseTitle: string; held: number; attended: number }
    >();

    for (const lec of lectures) {
      const code = lec.course_code.toUpperCase();
      const existing = courseMap.get(code) || {
        courseCode: code,
        courseTitle: lec.course_title,
        held: 0,
        attended: 0,
      };
      existing.held += 1;
      if (attendedLectureIds.has(lec.id)) {
        existing.attended += 1;
      }
      courseMap.set(code, existing);
    }

    const courses: CourseEligibilityRow[] = Array.from(courseMap.values())
      .map((c) => {
        const percentage = c.held > 0 ? Math.round((c.attended / c.held) * 100) : 0;
        const eligible = c.held > 0 && percentage >= 75;
        const needed = computeNeededToReach75(c.attended, c.held);
        const buffer = computeCanMiss(c.attended, c.held);
        const forecast = eligible
          ? buffer > 0
            ? `Can miss ${buffer} ${buffer === 1 ? 'class' : 'classes'}`
            : 'Right on 75% target'
          : `Attend next ${needed} straight`;
        return {
          courseCode: c.courseCode,
          courseTitle: c.courseTitle,
          held: c.held,
          attended: c.attended,
          percentage,
          eligible,
          forecast,
        };
      })
      .sort((a, b) => a.courseCode.localeCompare(b.courseCode));

    const totalHeld = courses.reduce((s, c) => s + c.held, 0);
    const totalAttended = courses.reduce((s, c) => s + c.attended, 0);
    const overallPct = totalHeld > 0 ? Math.round((totalAttended / totalHeld) * 100) : 0;
    const overallEligible = totalHeld > 0 && overallPct >= 75;

    // Streak across chronologically ordered lectures
    const ordered = [...lectures].sort((a, b) =>
      `${b.lecture_date} ${b.start_time}`.localeCompare(`${a.lecture_date} ${a.start_time}`)
    );
    let streak = 0;
    for (const l of ordered) {
      if (attendedLectureIds.has(l.id)) streak += 1;
      else break;
    }

    const modeCounts = {
      online: myAttendance.filter((r) => r.mode === 'online').length,
      offline: myAttendance.filter((r) => r.mode === 'offline_synced').length,
      manual: myAttendance.filter((r) => r.mode === 'manual_override').length,
    };

    const eligibleCount = courses.filter((c) => c.eligible).length;
    const atRiskCount = courses.filter((c) => !c.eligible).length;

    return {
      courses,
      totalHeld,
      totalAttended,
      overallPct,
      overallEligible,
      overallNeeded: computeNeededToReach75(totalAttended, totalHeld),
      overallBuffer: computeCanMiss(totalAttended, totalHeld),
      streak,
      modeCounts,
      eligibleCount,
      atRiskCount,
    };
  }, [lectures, myAttendance]);

  const filteredCourses = useMemo(() => {
    if (filter === 'eligible') return analytics.courses.filter((c) => c.eligible);
    if (filter === 'at_risk') return analytics.courses.filter((c) => !c.eligible);
    return analytics.courses;
  }, [analytics.courses, filter]);

  const handleRecalculate = () => {
    setCalculating(true);
    window.setTimeout(() => {
      setCalculating(false);
      setHasCalculated(true);
    }, 360);
  };

  // SVG Ring math
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference * (1 - Math.min(100, analytics.overallPct) / 100);

  return (
    <div className="space-y-4">
      {/* Header Action Strip */}
      <div className="rounded-2xl mct-surface-hero p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <Calculator className="w-4 h-4 mct-text-primary shrink-0" />
              Attendance Score &amp; 75% Exam Eligibility
            </h3>
            <p className="text-xs text-slate-400">
              Live calculation against the departmental 75% exam eligibility requirement.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleRecalculate}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl mct-btn-tinted text-xs font-semibold"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${calculating ? 'animate-spin' : ''}`} />
              Recalculate
            </button>
            {analytics.courses.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  exportStudentEligibilityPdf(user, analytics.courses, {
                    attended: analytics.totalAttended,
                    held: analytics.totalHeld,
                    percentage: analytics.overallPct,
                    eligible: analytics.overallEligible,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl mct-btn-primary text-xs font-semibold"
              >
                <FileText className="w-3.5 h-3.5" />
                Export PDF
              </button>
            )}
          </div>
        </div>

        {/* Score Ring + Key Metrics */}
        {hasCalculated && (
          <div className="flex flex-col sm:flex-row items-center gap-4 pt-1">
            <div className="relative w-28 h-28 shrink-0">
              <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90">
                <circle
                  cx="55"
                  cy="55"
                  r={radius}
                  fill="none"
                  stroke="rgba(255,255,255,0.1)"
                  strokeWidth="10"
                />
                <circle
                  cx="55"
                  cy="55"
                  r={radius}
                  fill="none"
                  stroke={analytics.overallEligible ? 'var(--mct-primary)' : '#f43f5e'}
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeOffset}
                  className="transition-all duration-700 ease-out"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-extrabold text-white leading-none">
                  {analytics.overallPct}%
                </span>
                <span className="text-[9.5px] uppercase tracking-wider text-slate-400 mt-1 font-semibold">
                  Score
                </span>
              </div>
            </div>

            <div className="flex-1 w-full space-y-2.5 text-center sm:text-left">
              <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap">
                {analytics.totalHeld === 0 ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full mct-badge-muted text-xs font-bold">
                    No lectures recorded yet
                  </span>
                ) : analytics.overallEligible ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full mct-badge-primary text-xs font-bold">
                    <Award className="w-3.5 h-3.5" />
                    Exam Eligible (≥ 75%)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full mct-badge-danger text-xs font-bold">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    At Risk (&lt; 75%)
                  </span>
                )}

                {analytics.streak > 0 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full mct-badge-muted text-[11px] font-semibold">
                    <Flame className="w-3.5 h-3.5 mct-text-primary" />
                    {analytics.streak} class streak
                  </span>
                )}
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">
                {analytics.totalHeld === 0
                  ? 'Once your Course Rep schedules and holds lectures, your score and forecast will appear here automatically.'
                  : analytics.overallEligible
                  ? `You attended ${analytics.totalAttended} of ${analytics.totalHeld} scheduled classes. ${
                      analytics.overallBuffer > 0
                        ? `Safe buffer: you can miss up to ${analytics.overallBuffer} more ${
                            analytics.overallBuffer === 1 ? 'class' : 'classes'
                          } and remain ≥75%.`
                        : 'Attend the next class to maintain your 75% buffer.'
                    }`
                  : `You attended ${analytics.totalAttended} of ${analytics.totalHeld} classes. Attend the next ${analytics.overallNeeded} consecutive ${
                      analytics.overallNeeded === 1 ? 'class' : 'classes'
                    } to reach the 75% threshold.`}
              </p>

              <div className="grid grid-cols-3 gap-2 pt-1">
                <div className="rounded-xl mct-inset px-2.5 py-2">
                  <div className="text-[10px] text-slate-400">Online GPS</div>
                  <div className="text-sm font-bold text-white">{analytics.modeCounts.online}</div>
                </div>
                <div className="rounded-xl mct-inset px-2.5 py-2">
                  <div className="text-[10px] text-slate-400">Offline Sync</div>
                  <div className="text-sm font-bold text-white">{analytics.modeCounts.offline}</div>
                </div>
                <div className="rounded-xl mct-inset px-2.5 py-2">
                  <div className="text-[10px] text-slate-400">CR Override</div>
                  <div className="text-sm font-bold text-white">{analytics.modeCounts.manual}</div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Per-Course Filter Pills */}
      {analytics.courses.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { id: 'all', label: `All Courses (${analytics.courses.length})` },
              { id: 'eligible', label: `Eligible (${analytics.eligibleCount})` },
              { id: 'at_risk', label: `At Risk (${analytics.atRiskCount})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold ${
                filter === f.id ? 'mct-btn-primary' : 'mct-btn-ghost text-slate-400'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      {/* Course Breakdown Cards */}
      {filteredCourses.length === 0 ? (
        <div className="rounded-2xl mct-surface py-10 px-4 text-center text-xs text-slate-400">
          {analytics.courses.length === 0
            ? 'No courses available yet to calculate analytics.'
            : 'No courses match this filter.'}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredCourses.map((c) => (
            <div key={c.courseCode} className="rounded-2xl mct-surface p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold mct-text-primary">
                      {c.courseCode}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {c.attended} / {c.held} {c.held === 1 ? 'class' : 'classes'}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-white break-words mt-0.5">
                    {c.courseTitle}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div
                    className={`text-base font-extrabold ${
                      c.eligible ? 'mct-text-primary' : 'text-rose-400'
                    }`}
                  >
                    {c.percentage}%
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                      c.eligible ? 'mct-badge-primary' : 'mct-badge-danger'
                    }`}
                  >
                    {c.eligible ? (
                      <CheckCircle2 className="w-2.5 h-2.5" />
                    ) : (
                      <AlertTriangle className="w-2.5 h-2.5" />
                    )}
                    {c.eligible ? 'Eligible' : 'At Risk'}
                  </span>
                </div>
              </div>

              {/* Progress Bar with 75% Target Marker */}
              <div className="relative h-2.5 rounded-full overflow-visible mct-inset">
                <div
                  className="h-full rounded-full transition-all duration-700 ease-out"
                  style={{
                    width: `${Math.min(100, c.percentage)}%`,
                    backgroundColor: c.eligible ? 'var(--mct-primary)' : '#f43f5e',
                  }}
                />
                <div
                  title="75% Eligibility Mark"
                  className="absolute top-[-3px] bottom-[-3px] w-[2px] bg-white/80 rounded-full"
                  style={{ left: '75%' }}
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                <span>{c.forecast}</span>
                <span className="font-mono text-[10px]">Target: 75%</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
