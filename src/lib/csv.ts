import type { AttendanceRecord, Lecture } from '../types';

function escapeCell(value: unknown): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCsv(filename: string, headers: string[], rows: unknown[][]): void {
  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportLectureAttendanceCsv(
  lecture: Lecture,
  records: AttendanceRecord[]
): void {
  const sorted = [...records].sort((a, b) => a.full_name.localeCompare(b.full_name));
  const headers = [
    'S/N',
    'Registration Number',
    'Full Name',
    'Course Code',
    'Course Title',
    'Date',
    'Check-In Time',
    'Mode',
    'Distance (m)',
    'Notes',
  ];
  const rows = sorted.map((r, idx) => [
    idx + 1,
    r.reg_no,
    r.full_name,
    lecture.course_code,
    lecture.course_title,
    lecture.lecture_date,
    new Date(r.checked_in_at).toLocaleString(),
    r.mode,
    r.distance_m ?? '',
    r.notes ?? '',
  ]);
  const safeCode = lecture.course_code.replace(/[^a-zA-Z0-9_-]/g, '_');
  downloadCsv(`MCT_${safeCode}_${lecture.lecture_date}_Attendance.csv`, headers, rows);
}

export function exportDailyCombinedAttendanceCsv(
  date: string,
  lectures: Lecture[],
  records: AttendanceRecord[]
): void {
  const dayLectures = lectures.filter((l) => l.lecture_date === date);
  const lectureIds = new Set(dayLectures.map((l) => l.id));
  const dayRecords = records.filter((r) => lectureIds.has(r.lecture_id));

  // Group by student
  const byStudent = new Map<
    string,
    { reg_no: string; full_name: string; attended: Set<string> }
  >();
  for (const rec of dayRecords) {
    const existing = byStudent.get(rec.reg_no) || {
      reg_no: rec.reg_no,
      full_name: rec.full_name,
      attended: new Set<string>(),
    };
    existing.attended.add(rec.lecture_id);
    byStudent.set(rec.reg_no, existing);
  }

  const headers = [
    'S/N',
    'Registration Number',
    'Full Name',
    ...dayLectures.map((l) => `${l.course_code} (${l.start_time})`),
    'Total Attended',
  ];

  const sortedStudents = Array.from(byStudent.values()).sort((a, b) =>
    a.full_name.localeCompare(b.full_name)
  );

  const rows = sortedStudents.map((s, idx) => [
    idx + 1,
    s.reg_no,
    s.full_name,
    ...dayLectures.map((l) => (s.attended.has(l.id) ? 'PRESENT' : 'ABSENT')),
    `${s.attended.size}/${dayLectures.length}`,
  ]);

  downloadCsv(`MCT_Combined_Daily_${date}_Attendance.csv`, headers, rows);
}

export function parseWhitelistCsv(text: string): Array<{ reg_no: string; full_name: string }> {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const results: Array<{ reg_no: string; full_name: string }> = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(',').map((p) => p.replace(/^"|"$/g, '').trim());
    if (parts.length < 2) continue;
    // Skip header row
    if (i === 0 && /reg/i.test(parts.join(' ')) && /name/i.test(parts.join(' '))) {
      continue;
    }
    // Auto-detect which column is reg_no (mostly digits)
    const firstIsReg = /^\d{6,}/.test(parts[0].replace(/[\s/-]/g, ''));
    const reg_no = firstIsReg ? parts[0] : parts[1];
    const full_name = firstIsReg ? parts[1] : parts[0];
    if (reg_no && full_name) {
      results.push({ reg_no, full_name });
    }
  }
  return results;
}


export function exportPaymentSubmissionsCsv(
  title: string,
  submissions: Array<{
    reg_no: string;
    full_name: string;
    student_phone?: string | null;
    amount_paid: number;
    sender_name: string;
    transaction_ref: string;
    status: string;
    reviewer_name?: string | null;
    review_note?: string | null;
    submitted_at: string;
  }>
): void {
  const sorted = [...submissions].sort((a, b) => a.full_name.localeCompare(b.full_name));
  const headers = [
    'S/N',
    'Registration Number',
    'Full Name',
    'Phone / WhatsApp',
    'Item',
    'Amount (NGN)',
    'Sender Account Name',
    'Transaction Ref / Session ID',
    'Verification Status',
    'Reviewed By',
    'Review Note',
    'Submitted At',
  ];
  const rows = sorted.map((s, idx) => [
    idx + 1,
    s.reg_no,
    s.full_name,
    s.student_phone ?? '',
    title,
    s.amount_paid,
    s.sender_name,
    s.transaction_ref,
    s.status.toUpperCase(),
    s.reviewer_name ?? '',
    s.review_note ?? '',
    new Date(s.submitted_at).toLocaleString(),
  ]);
  const safeName = title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 42);
  downloadCsv(`MCT_Payments_${safeName}.csv`, headers, rows);
}


export function exportCourseStorageCsv(
  courseCode: string,
  courseTitle: string,
  courseLectures: Lecture[],
  courseRecords: AttendanceRecord[]
): void {
  const lecMap = new Map(courseLectures.map((l) => [l.id, l]));
  const sorted = [...courseRecords].sort((a, b) =>
    b.checked_in_at.localeCompare(a.checked_in_at)
  );
  const headers = [
    'S/N',
    'Registration Number',
    'Full Name',
    'Course Code',
    'Course Title',
    'Lecture Date',
    'Check-In Timestamp',
    'Mode',
    'Distance (m)',
    'Notes',
  ];
  const rows = sorted.map((r, idx) => {
    const lec = lecMap.get(r.lecture_id);
    return [
      idx + 1,
      r.reg_no,
      r.full_name,
      courseCode,
      courseTitle,
      lec?.lecture_date ?? '',
      new Date(r.checked_in_at).toLocaleString(),
      r.mode,
      r.distance_m ?? '',
      r.notes ?? '',
    ];
  });
  const safeCode = courseCode.replace(/[^a-zA-Z0-9_-]/g, '_');
  downloadCsv(`MCT_${safeCode}_Course_Storage_Attendance.csv`, headers, rows);
}

export function exportWhitelistRosterCsv(
  students: Array<{
    sn: number;
    reg_no: string;
    full_name: string;
    needs_reg_update?: boolean;
    flag_reason?: string;
    claimed_by?: string | null;
  }>,
  filterLabel = 'All'
): void {
  const sorted = [...students].sort((a, b) => a.sn - b.sn);
  const headers = ['S/N', 'Registration Number', 'Official Full Name', 'Portal Status', 'Flag / Notes'];
  const rows = sorted.map((s) => [
    s.sn,
    s.reg_no,
    s.full_name,
    s.needs_reg_update ? 'FLAGGED' : s.claimed_by ? 'REGISTERED' : 'WHITELISTED',
    s.flag_reason ?? '',
  ]);
  const safeFilter = filterLabel.replace(/[^a-zA-Z0-9_-]/g, '_');
  downloadCsv(`MCT_Master_Whitelist_${safeFilter}.csv`, headers, rows);
}
