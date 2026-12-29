import { jsPDF, GState } from 'jspdf';
import autoTable, { type RowInput } from 'jspdf-autotable';
import { CR_SIGNATURE_ASPECT, CR_SIGNATURE_DATA_URL } from './crSignature';
import type {
  AttendanceRecord,
  Lecture,
  PaymentItem,
  PaymentSubmission,
  UserProfile,
  WhitelistStudent,
} from '../types';

export type PdfAccentTheme = 'emerald' | 'sky' | 'amber';

interface RGB {
  r: number;
  g: number;
  b: number;
}

const THEME_COLORS: Record<
  PdfAccentTheme,
  { dark: RGB; primary: RGB; soft: RGB; watermark: RGB }
> = {
  emerald: {
    dark: { r: 6, g: 78, b: 59 },
    primary: { r: 13, g: 148, b: 104 },
    soft: { r: 236, g: 253, b: 245 },
    watermark: { r: 6, g: 95, b: 70 },
  },
  sky: {
    dark: { r: 12, g: 74, b: 110 },
    primary: { r: 2, g: 132, b: 199 },
    soft: { r: 240, g: 249, b: 255 },
    watermark: { r: 7, g: 89, b: 133 },
  },
  amber: {
    dark: { r: 120, g: 53, b: 15 },
    primary: { r: 217, g: 119, b: 6 },
    soft: { r: 255, g: 251, b: 235 },
    watermark: { r: 146, g: 64, b: 14 },
  },
};

function formatExportTimestamp(now = new Date()): {
  fullDisplay: string;
  shortDate: string;
  fileDate: string;
  docRef: string;
} {
  const fullDisplay = now.toLocaleString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  const shortDate = now.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const fileDate = `${yyyy}-${mm}-${dd}`;
  const docRef = `MCT-${yyyy}${mm}${dd}-${String(now.getHours()).padStart(2, '0')}${String(
    now.getMinutes()
  ).padStart(2, '0')}`;
  return { fullDisplay, shortDate, fileDate, docRef };
}

function formatPdfNgn(amount: number): string {
  return `NGN ${Number(amount || 0).toLocaleString('en-NG')}`;
}

function sanitizeFilename(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48) || 'Report';
}

/**
 * Draws the official MCT Circle-with-Tick vector emblem natively in PDF coordinates.
 */
function drawVectorMctEmblem(
  doc: jsPDF,
  cx: number,
  cy: number,
  radius: number,
  accent: RGB
): void {
  // Outer rounded badge
  const boxSize = radius * 2.5;
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(cx - boxSize / 2, cy - boxSize / 2, boxSize, boxSize, radius * 0.55, radius * 0.55, 'F');

  // Circle ring
  doc.setDrawColor(accent.r, accent.g, accent.b);
  doc.setLineWidth(Math.max(0.7, radius * 0.24));
  doc.circle(cx, cy - radius * 0.12, radius * 0.68, 'S');

  // Checkmark tick inside circle
  const ty = cy - radius * 0.12;
  doc.setLineCap('round');
  doc.setLineJoin('round');
  doc.line(cx - radius * 0.3, ty + radius * 0.02, cx - radius * 0.06, ty + radius * 0.26);
  doc.line(cx - radius * 0.06, ty + radius * 0.26, cx + radius * 0.34, ty - radius * 0.22);
}

/**
 * Draws a custom vertically-bent (63° steep vertical-diagonal slant) security watermark
 * across every page without obscuring table legibility.
 */
function drawVerticallyBentWatermark(
  doc: jsPDF,
  watermarkLabel: string,
  exportShortDate: string,
  theme: PdfAccentTheme
): void {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const cx = pageW / 2;
  const cy = pageH / 2;
  const col = THEME_COLORS[theme].watermark;

  doc.saveGraphicsState();
  try {
    doc.setGState(new GState({ opacity: 0.075, 'stroke-opacity': 0.075 }));
    doc.setTextColor(col.r, col.g, col.b);
    doc.setDrawColor(col.r, col.g, col.b);
  } catch {
    // Fallback ultra-faint tint if viewer ignores GState
    doc.setTextColor(232, 238, 245);
    doc.setDrawColor(232, 238, 245);
  }

  // Subtle central vector circle-and-tick watermark seal
  const sealR = Math.min(pageW, pageH) * 0.18;
  doc.setLineWidth(2.2);
  doc.circle(cx, cy, sealR, 'S');
  doc.setLineWidth(2.6);
  doc.line(cx - sealR * 0.42, cy + sealR * 0.04, cx - sealR * 0.1, cy + sealR * 0.36);
  doc.line(cx - sealR * 0.1, cy + sealR * 0.36, cx + sealR * 0.48, cy - sealR * 0.32);

  // Steeply vertically-bent (64°) primary watermark band across center
  const steepAngle = 64;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(34);
  doc.text(watermarkLabel.toUpperCase(), cx + 4, cy + 36, {
    angle: steepAngle,
    align: 'center',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(
    `MECHATRONICS ENGINEERING (MCT)  •  EXPORTED ${exportShortDate.toUpperCase()}`,
    cx + 15,
    cy + 41,
    {
      angle: steepAngle,
      align: 'center',
    }
  );

  // Flanking secondary vertically-bent micro-watermarks for full-sheet authenticity
  doc.setFontSize(15);
  doc.text('MCT OFFICIAL VERIFIED DOCUMENT', cx - pageW * 0.28, cy + 32, {
    angle: steepAngle,
    align: 'center',
  });
  doc.text('MCT OFFICIAL VERIFIED DOCUMENT', cx + pageW * 0.28, cy + 32, {
    angle: steepAngle,
    align: 'center',
  });

  doc.restoreGraphicsState();
}

interface KpiMetric {
  label: string;
  value: string;
}

interface MctPdfReportConfig {
  filename: string;
  orientation?: 'portrait' | 'landscape';
  theme?: PdfAccentTheme;
  portalBadge: string;
  reportTitle: string;
  reportSubtitle: string;
  watermarkText?: string;
  exportedBy?: string;
  metrics: KpiMetric[];
  headers: string[];
  rows: RowInput[];
  columnWidthsMm?: Record<number, number>;
  centerCols?: number[];
  rightCols?: number[];
  monoCols?: number[];
  baseFontSize?: number;
  includeSignatureBlock?: boolean;
}

/**
 * Core Zero-Cutoff Multi-Page MCT PDF Engine:
 * - Exact margin & column width budgeting so text wraps cleanly and NEVER clips horizontally
 * - rowPageBreak: 'avoid' so rows are never sliced across page breaks
 * - Page 1 Executive Header + KPI strip + Export Date
 * - Continuation headers, bottom page numbers + Export Timestamp, and Vertically-Bent Watermark on every page
 */
function buildAndSaveMctPdf(cfg: MctPdfReportConfig): void {
  const orientation = cfg.orientation || 'portrait';
  const theme = cfg.theme || 'emerald';
  const pal = THEME_COLORS[theme];
  const ts = formatExportTimestamp(new Date());

  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const usableW = pageW - marginX * 2;

  // ==================== PAGE 1 EXECUTIVE HEADER BANNER ====================
  const bannerY = 12;
  const bannerH = 30;
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(marginX, bannerY, usableW, bannerH, 3.5, 3.5, 'F');

  // Bottom accent stripe inside banner
  doc.setFillColor(pal.primary.r, pal.primary.g, pal.primary.b);
  doc.rect(marginX, bannerY + bannerH - 2, usableW, 2, 'F');

  // Vector MCT Circle-with-Tick Logo on left of banner
  drawVectorMctEmblem(doc, marginX + 11, bannerY + 14.5, 5.8, pal.primary);

  // Department & Report Title (auto-wrapped to prevent header cutoff)
  const titleMaxW = usableW - 88;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(pal.primary.r === 5 ? 52 : pal.primary.r === 2 ? 56 : 251, pal.primary.g === 150 ? 211 : pal.primary.g === 132 ? 189 : 191, pal.primary.b === 105 ? 153 : pal.primary.b === 199 ? 248 : 36);
  doc.text(`${cfg.portalBadge}  •  MECHATRONICS ENGINEERING (MCT)`, marginX + 21, bannerY + 8.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(255, 255, 255);
  const splitTitle = doc.splitTextToSize(cfg.reportTitle, titleMaxW);
  doc.text(splitTitle[0] || cfg.reportTitle, marginX + 21, bannerY + 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  const splitSub = doc.splitTextToSize(cfg.reportSubtitle, titleMaxW);
  doc.text(splitSub[0] || cfg.reportSubtitle, marginX + 21, bannerY + 22.5);

  // Right-side Export Date & Reference Metadata Box inside Banner
  const metaRightX = pageW - marginX - 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text('DATE EXPORTED', metaRightX, bannerY + 8.5, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.text(ts.fullDisplay, metaRightX, bannerY + 14, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(203, 213, 225);
  const exporterLine = cfg.exportedBy
    ? `By: ${cfg.exportedBy.slice(0, 32)}`
    : `Ref: ${ts.docRef}`;
  doc.text(exporterLine, metaRightX, bannerY + 19.5, { align: 'right' });
  doc.text(`Doc ID: ${ts.docRef}`, metaRightX, bannerY + 24.5, { align: 'right' });

  // ==================== KPI SUMMARY CARDS STRIP ====================
  let tableStartY = bannerY + bannerH + 5;
  if (cfg.metrics.length > 0) {
    const count = cfg.metrics.length;
    const gap = 3;
    const cardW = (usableW - gap * (count - 1)) / count;
    const cardH = 15.5;

    cfg.metrics.forEach((m, idx) => {
      const x = marginX + idx * (cardW + gap);
      doc.setFillColor(pal.soft.r, pal.soft.g, pal.soft.b);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.25);
      doc.roundedRect(x, tableStartY, cardW, cardH, 2, 2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(100, 116, 139);
      doc.text(m.label.toUpperCase(), x + 3, tableStartY + 5.2);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      const valLines = doc.splitTextToSize(String(m.value), cardW - 6);
      doc.text(valLines[0] || '', x + 3, tableStartY + 11.6);
    });

    tableStartY += cardH + 5;
  }

  // ==================== COLUMN STYLES (ZERO HORIZONTAL CUTOFF) ====================
  const colStyles: Record<
    number,
    {
      cellWidth?: number | 'auto' | 'wrap';
      halign?: 'left' | 'center' | 'right';
      font?: 'helvetica' | 'courier';
      fontStyle?: 'normal' | 'bold';
    }
  > = {};

  if (cfg.columnWidthsMm) {
    for (const [colIdxStr, widthMm] of Object.entries(cfg.columnWidthsMm)) {
      const idx = Number(colIdxStr);
      colStyles[idx] = { ...(colStyles[idx] || {}), cellWidth: widthMm };
    }
  }
  for (const idx of cfg.centerCols || []) {
    colStyles[idx] = { ...(colStyles[idx] || {}), halign: 'center' };
  }
  for (const idx of cfg.rightCols || []) {
    colStyles[idx] = { ...(colStyles[idx] || {}), halign: 'right' };
  }
  for (const idx of cfg.monoCols || []) {
    colStyles[idx] = { ...(colStyles[idx] || {}), font: 'courier', fontStyle: 'bold' };
  }

  const fontSize = cfg.baseFontSize || 8.5;

  // ==================== MULTI-PAGE AUTOTABLE RENDER ====================
  autoTable(doc, {
    startY: tableStartY,
    head: [cfg.headers],
    body:
      cfg.rows.length > 0
        ? cfg.rows
        : [[{ content: 'No records available for this selection.', colSpan: cfg.headers.length, styles: { halign: 'center', textColor: [100, 116, 139], fontStyle: 'italic', cellPadding: 6 } }]],
    tableWidth: usableW,
    margin: { top: 22, right: marginX, bottom: 20, left: marginX },
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    styles: {
      font: 'helvetica',
      fontSize,
      cellPadding: fontSize < 7.8 ? 1.8 : 2.5,
      overflow: 'linebreak',
      valign: 'middle',
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [pal.dark.r, pal.dark.g, pal.dark.b],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: Math.max(7, fontSize),
      cellPadding: fontSize < 7.8 ? 2.2 : 3,
      valign: 'middle',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: colStyles,
  });

  // ==================== OPTIONAL VERIFICATION SIGNATURE BLOCK ON FINAL PAGE ====================
  if (cfg.includeSignatureBlock) {
    const finalY = (doc as jsPDF & { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || tableStartY + 20;
    let sigY = finalY + 10;
    // Never let the signature block get cut off at the bottom! Add a fresh page if < 34mm left
    if (sigY + 28 > pageH - 18) {
      doc.addPage();
      sigY = 26;
    }
    const lineY = sigY + 15.5;
    const sigW = Math.min(72, usableW * 0.38);

    // Transparent Course Representative ink signature resting neatly above the signature line
    const sigImgH = 14.2;
    const sigImgW = Math.min(sigW - 18, sigImgH * CR_SIGNATURE_ASPECT);
    try {
      doc.addImage(
        CR_SIGNATURE_DATA_URL,
        'PNG',
        marginX + 1,
        lineY - sigImgH + 2.0,
        sigImgW,
        sigImgH,
        'mct_cr_sig',
        'FAST'
      );
    } catch {
      // Fallback gracefully if image stamping fails
    }

    // Export date tucked neatly on the right side of the CR signature line
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(ts.shortDate, marginX + sigW, lineY - 1.5, { align: 'right' });

    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.35);

    doc.line(marginX, lineY, marginX + sigW, lineY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(51, 65, 85);
    doc.text('Course Representative Signature & Date', marginX, lineY + 4.5);

    const rightSigX = pageW - marginX - sigW;
    doc.line(rightSigX, lineY, pageW - marginX, lineY);
    doc.text('Course Lecturer / Departmental Verification', rightSigX, lineY + 4.5);
  }

  // ==================== RUNNING HEADERS, FOOTERS & VERTICALLY-BENT WATERMARK ON EVERY PAGE ====================
  const totalPages = doc.getNumberOfPages();
  const wmLabel = cfg.watermarkText || `${cfg.portalBadge} OFFICIAL`;

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);

    // Continuation header on Page 2..N
    if (p > 1) {
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.3);
      doc.line(marginX, 15.5, pageW - marginX, 15.5);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      const contTitle = doc.splitTextToSize(
        `${cfg.portalBadge} • ${cfg.reportTitle}`,
        usableW * 0.62
      );
      doc.text(contTitle[0] || cfg.reportTitle, marginX, 12.8);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`Exported: ${ts.fullDisplay}`, pageW - marginX, 12.8, { align: 'right' });
    }

    // Bottom Footer Bar on EVERY page (with Export Date + Page X of Y)
    const footerLineY = pageH - 13;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(marginX, footerLineY, pageW - marginX, footerLineY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Official MCT Record  •  Exported on ${ts.fullDisplay}  •  Ref: ${ts.docRef}`,
      marginX,
      pageH - 8.5
    );

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(51, 65, 85);
    doc.text(`Page ${p} of ${totalPages}`, pageW - marginX, pageH - 8.5, { align: 'right' });

    // Custom Vertically-Bent Security Watermark across the page
    drawVerticallyBentWatermark(doc, wmLabel, ts.shortDate, theme);
  }

  doc.save(`${sanitizeFilename(cfg.filename)}_Exported_${ts.fileDate}.pdf`);
}

// ============================================================================
// 1. INDIVIDUAL LECTURE ATTENDANCE PDF (A4 Portrait — Zero Cutoff)
// ============================================================================
export function exportLectureAttendancePdf(
  lecture: Lecture,
  records: AttendanceRecord[],
  exportedBy?: string,
  theme: PdfAccentTheme = 'emerald'
): void {
  const sorted = [...records].sort((a, b) => a.full_name.localeCompare(b.full_name));
  // Usable width on A4 Portrait = 182mm: 10 + 34 + 54 + 24 + 22 + 16 + 22 = 182mm exact!
  buildAndSaveMctPdf({
    filename: `MCT_${lecture.course_code}_${lecture.lecture_date}_Attendance`,
    orientation: 'portrait',
    theme,
    portalBadge: theme === 'amber' ? 'MCT AD' : 'MCT CR',
    reportTitle: `${lecture.course_code} — Lecture Attendance Register`,
    reportSubtitle: `${lecture.course_title}  •  Lecturer: ${lecture.lecturer_name || 'Departmental Lecturer'}`,
    watermarkText: 'MCT ATTENDANCE',
    exportedBy,
    includeSignatureBlock: true,
    metrics: [
      { label: 'Course Code', value: lecture.course_code },
      { label: 'Lecture Date & Time', value: `${lecture.lecture_date} (${lecture.start_time}-${lecture.end_time})` },
      { label: 'Venue', value: lecture.venue_name },
      { label: 'Students Present', value: `${sorted.length} Verified` },
    ],
    headers: ['S/N', 'Reg Number', 'Student Full Name', 'Check-In Time', 'Mode', 'Dist.', 'Notes'],
    rows: sorted.map((r, idx) => [
      String(idx + 1),
      r.reg_no,
      r.full_name,
      new Date(r.checked_in_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      r.mode.replace('_', ' ').toUpperCase(),
      r.distance_m != null ? `${r.distance_m}m` : '-',
      r.notes || '-',
    ]),
    columnWidthsMm: {
      0: 10,
      1: 34,
      2: 54,
      3: 24,
      4: 22,
      5: 15,
      6: 23,
    },
    centerCols: [0, 4, 5],
    monoCols: [1],
  });
}

// ============================================================================
// 2. COMBINED DAILY MULTI-LECTURE ATTENDANCE MATRIX PDF (A4 Landscape — Dynamic Fit)
// ============================================================================
export function exportDailyCombinedAttendancePdf(
  date: string,
  lectures: Lecture[],
  records: AttendanceRecord[],
  exportedBy?: string,
  theme: PdfAccentTheme = 'sky'
): void {
  const dayLectures = lectures
    .filter((l) => l.lecture_date === date)
    .sort((a, b) => a.start_time.localeCompare(b.start_time));
  const lectureIds = new Set(dayLectures.map((l) => l.id));
  const dayRecords = records.filter((r) => lectureIds.has(r.lecture_id));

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

  const sortedStudents = Array.from(byStudent.values()).sort((a, b) =>
    a.full_name.localeCompare(b.full_name)
  );

  // Dynamic column budgeting for A4 Landscape (269mm usable width) so even 10+ classes in one day NEVER cut off!
  const numClasses = dayLectures.length;
  const snW = 11;
  const regW = 35;
  const totalColW = 20;
  const minNameW = numClasses > 6 ? 52 : 68;
  const remainingForClasses = Math.max(40, 269 - snW - regW - minNameW - totalColW);
  const perClassW = numClasses > 0 ? Math.floor((remainingForClasses / numClasses) * 10) / 10 : remainingForClasses;
  const finalNameW = Math.max(minNameW, 269 - snW - regW - totalColW - perClassW * numClasses);

  const colWidths: Record<number, number> = {
    0: snW,
    1: regW,
    2: finalNameW,
  };
  const centerCols = [0];
  dayLectures.forEach((_, i) => {
    colWidths[3 + i] = perClassW;
    centerCols.push(3 + i);
  });
  if (numClasses > 0) {
    colWidths[3 + numClasses] = totalColW;
    centerCols.push(3 + numClasses);
  }

  const dynamicFont = numClasses >= 8 ? 6.8 : numClasses >= 5 ? 7.5 : 8.5;

  const headers =
    numClasses > 0
      ? [
          'S/N',
          'Reg Number',
          'Student Full Name',
          ...dayLectures.map((l) => `${l.course_code}\n${l.start_time}`),
          'Total',
        ]
      : ['S/N', 'Reg Number', 'Student Full Name', 'Status'];

  const rows: RowInput[] =
    numClasses > 0
      ? sortedStudents.map((s, idx) => [
          String(idx + 1),
          s.reg_no,
          s.full_name,
          ...dayLectures.map((l) => (s.attended.has(l.id) ? 'PRESENT' : 'ABSENT')),
          `${s.attended.size} / ${numClasses}`,
        ])
      : [];

  buildAndSaveMctPdf({
    filename: `MCT_Combined_Daily_${date}_Attendance`,
    orientation: 'landscape',
    theme,
    portalBadge: theme === 'amber' ? 'MCT AD' : 'MCT CR',
    reportTitle: `Combined Daily Attendance Matrix — ${date}`,
    reportSubtitle:
      numClasses > 0
        ? `Courses Covered: ${dayLectures.map((l) => l.course_code).join(', ')}`
        : `No lectures were scheduled on ${date}`,
    watermarkText: 'MCT DAILY REGISTER',
    exportedBy,
    includeSignatureBlock: true,
    baseFontSize: dynamicFont,
    metrics: [
      { label: 'Target Date', value: date },
      { label: 'Lectures Held', value: `${numClasses} Session(s)` },
      { label: 'Unique Students Present', value: `${sortedStudents.length}` },
      { label: 'Total Check-Ins', value: `${dayRecords.length}` },
    ],
    headers,
    rows,
    columnWidthsMm: numClasses > 0 ? colWidths : undefined,
    centerCols,
    monoCols: [1],
  });
}

// ============================================================================
// 3. PER-COURSE COMPLETE ATTENDANCE STORAGE PDF (A4 Landscape — Multi-Session Summary)
// ============================================================================
export function exportCourseStoragePdf(
  courseCode: string,
  courseTitle: string,
  courseLectures: Lecture[],
  courseRecords: AttendanceRecord[],
  exportedBy?: string,
  theme: PdfAccentTheme = 'emerald'
): void {
  const sortedLectures = [...courseLectures].sort((a, b) =>
    `${a.lecture_date} ${a.start_time}`.localeCompare(`${b.lecture_date} ${b.start_time}`)
  );
  const lecMap = new Map(sortedLectures.map((l) => [l.id, l]));
  const sortedRecords = [...courseRecords].sort((a, b) =>
    b.checked_in_at.localeCompare(a.checked_in_at)
  );

  const uniqueStudents = new Set(sortedRecords.map((r) => r.reg_no)).size;

  // A4 Landscape usable width = 269mm: 12 + 36 + 64 + 34 + 36 + 26 + 20 + 41 = 269mm
  buildAndSaveMctPdf({
    filename: `MCT_${courseCode}_Course_Storage_Register`,
    orientation: 'landscape',
    theme,
    portalBadge: theme === 'amber' ? 'MCT AD' : 'MCT CR',
    reportTitle: `${courseCode} — Cumulative Course Attendance Register`,
    reportSubtitle: `${courseTitle}  •  All Stored Sessions & Verified Check-Ins`,
    watermarkText: `${courseCode} OFFICIAL`,
    exportedBy,
    includeSignatureBlock: true,
    metrics: [
      { label: 'Course Code', value: courseCode },
      { label: 'Total Sessions Held', value: `${sortedLectures.length}` },
      { label: 'Unique Students Attended', value: `${uniqueStudents}` },
      { label: 'Total Stored Check-Ins', value: `${sortedRecords.length}` },
    ],
    headers: [
      'S/N',
      'Reg Number',
      'Student Full Name',
      'Session Date',
      'Check-In Timestamp',
      'Mode',
      'Dist.',
      'Venue / Notes',
    ],
    rows: sortedRecords.map((r, idx) => {
      const lec = lecMap.get(r.lecture_id);
      return [
        String(idx + 1),
        r.reg_no,
        r.full_name,
        lec ? `${lec.lecture_date} (${lec.start_time})` : '-',
        new Date(r.checked_in_at).toLocaleString('en-GB', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        }),
        r.mode.replace('_', ' ').toUpperCase(),
        r.distance_m != null ? `${r.distance_m}m` : '-',
        r.notes || lec?.venue_name || '-',
      ];
    }),
    columnWidthsMm: {
      0: 12,
      1: 36,
      2: 64,
      3: 34,
      4: 36,
      5: 26,
      6: 18,
      7: 43,
    },
    centerCols: [0, 5, 6],
    monoCols: [1],
  });
}

// ============================================================================
// 4. PAYMENTS & TEXTBOOK VERIFICATION REGISTER PDF (A4 Landscape — Zero Cutoff)
// ============================================================================
export function exportPaymentSubmissionsPdf(
  title: string,
  submissions: PaymentSubmission[],
  exportedBy?: string,
  itemMeta?: PaymentItem | null,
  theme: PdfAccentTheme = 'sky'
): void {
  const sorted = [...submissions].sort((a, b) => a.full_name.localeCompare(b.full_name));
  const approved = sorted.filter((s) => s.status === 'approved');
  const pending = sorted.filter((s) => s.status === 'pending' || s.status === 'under_review');
  const approvedSum = approved.reduce((acc, s) => acc + (Number(s.amount_paid) || 0), 0);

  // A4 Landscape usable width = 269mm: 10 + 32 + 48 + 26 + 24 + 38 + 38 + 21 + 32 = 269mm exact!
  buildAndSaveMctPdf({
    filename: `MCT_Payments_${title}`,
    orientation: 'landscape',
    theme,
    portalBadge: theme === 'amber' ? 'MCT AD' : 'MCT CR',
    reportTitle: `Payment & Textbook Verification Register`,
    reportSubtitle: itemMeta
      ? `${itemMeta.course_code ? `[${itemMeta.course_code}] ` : ''}${itemMeta.title}  •  Bank: ${itemMeta.bank_name} (${itemMeta.account_number})`
      : `Selection: ${title}`,
    watermarkText: 'MCT PAYMENT VERIFIED',
    exportedBy,
    includeSignatureBlock: true,
    baseFontSize: 8,
    metrics: [
      { label: 'Item / Scope', value: title },
      { label: 'Verified Students', value: `${approved.length} Approved` },
      { label: 'Awaiting Review', value: `${pending.length} Pending` },
      { label: 'Approved Value', value: formatPdfNgn(approvedSum) },
    ],
    headers: [
      'S/N',
      'Reg Number',
      'Student Full Name',
      'Phone',
      'Amount',
      'Sender Account Name',
      'Transaction Ref / Session ID',
      'Status',
      'Submitted / Note',
    ],
    rows: sorted.map((s, idx) => [
      String(idx + 1),
      s.reg_no,
      s.full_name,
      s.student_phone || '-',
      formatPdfNgn(s.amount_paid),
      s.sender_name,
      s.transaction_ref,
      s.status.replace('_', ' ').toUpperCase(),
      `${new Date(s.submitted_at).toLocaleDateString('en-GB')}${s.review_note ? ` — ${s.review_note}` : ''}`,
    ]),
    columnWidthsMm: {
      0: 10,
      1: 32,
      2: 48,
      3: 26,
      4: 24,
      5: 38,
      6: 38,
      7: 21,
      8: 32,
    },
    centerCols: [0, 7],
    rightCols: [4],
    monoCols: [1, 6],
  });
}

// ============================================================================
// 5. MASTER WHITELIST ROSTER PDF (A4 Portrait — All 170+ Students Cleanly Paginated)
// ============================================================================
export function exportWhitelistRosterPdf(
  students: WhitelistStudent[],
  filterLabel: string,
  exportedBy?: string,
  theme: PdfAccentTheme = 'emerald'
): void {
  const sorted = [...students].sort((a, b) => a.sn - b.sn);
  const claimedCount = sorted.filter((s) => Boolean(s.claimed_by)).length;
  const flaggedCount = sorted.filter((s) => Boolean(s.needs_reg_update)).length;

  // A4 Portrait usable width = 182mm: 12 + 38 + 76 + 26 + 30 = 182mm exact!
  buildAndSaveMctPdf({
    filename: `MCT_Master_Student_Whitelist_${filterLabel}`,
    orientation: 'portrait',
    theme,
    portalBadge: theme === 'amber' ? 'MCT AD' : 'MCT CR',
    reportTitle: 'Official MCT Master Student Whitelist',
    reportSubtitle: `Filter: ${filterLabel}  •  Department of Mechatronics Engineering (MCT)`,
    watermarkText: 'MCT MASTER ROSTER',
    exportedBy,
    includeSignatureBlock: true,
    metrics: [
      { label: 'Total Listed', value: `${sorted.length} Students` },
      { label: 'Portal Registered', value: `${claimedCount} Activated` },
      { label: 'Unclaimed', value: `${Math.max(0, sorted.length - claimedCount)}` },
      { label: 'Flagged Reg Nos', value: `${flaggedCount}` },
    ],
    headers: ['S/N', 'Reg Number', 'Official Full Name', 'Portal Status', 'Notes / Flag'],
    rows: sorted.map((s) => [
      String(s.sn),
      s.reg_no,
      s.full_name,
      s.needs_reg_update ? 'FLAGGED' : s.claimed_by ? 'REGISTERED' : 'WHITELISTED',
      s.flag_reason || '-',
    ]),
    columnWidthsMm: {
      0: 12,
      1: 38,
      2: 76,
      3: 26,
      4: 30,
    },
    centerCols: [0, 3],
    monoCols: [1],
  });
}

// ============================================================================
// 6. STUDENT PERSONAL ATTENDANCE TRANSCRIPT PDF (MCT AS — History Tab)
// ============================================================================
export function exportStudentAttendanceTranscriptPdf(
  user: UserProfile,
  lectures: Lecture[],
  myAttendance: AttendanceRecord[]
): void {
  const lecMap = new Map(lectures.map((l) => [l.id, l]));
  const sorted = [...myAttendance].sort((a, b) =>
    b.checked_in_at.localeCompare(a.checked_in_at)
  );
  const uniqueCourses = new Set(
    sorted.map((r) => lecMap.get(r.lecture_id)?.course_code).filter(Boolean)
  ).size;

  // A4 Portrait usable width = 182mm: 10 + 24 + 58 + 26 + 32 + 32 = 182mm exact!
  buildAndSaveMctPdf({
    filename: `MCT_Attendance_Summary_${user.reg_no || user.full_name}`,
    orientation: 'portrait',
    theme: 'emerald',
    portalBadge: 'MCT AS',
    reportTitle: 'Personal Student Attendance Record',
    reportSubtitle: `${user.full_name}  •  Reg No: ${user.reg_no || 'N/A'}`,
    watermarkText: 'MCT STUDENT RECORD',
    exportedBy: `${user.full_name} (${user.reg_no || 'Student'})`,
    includeSignatureBlock: true,
    metrics: [
      { label: 'Student Name', value: user.full_name },
      { label: 'Reg Number', value: user.reg_no || 'N/A' },
      { label: 'Lectures Attended', value: `${sorted.length}` },
      { label: 'Courses Covered', value: `${uniqueCourses}` },
    ],
    headers: ['S/N', 'Course', 'Course Title', 'Lecture Date', 'Checked-In At', 'Verification Mode'],
    rows: sorted.map((r, idx) => {
      const lec = lecMap.get(r.lecture_id);
      return [
        String(idx + 1),
        lec?.course_code || 'CLASS',
        lec?.course_title || 'Recorded Session',
        lec?.lecture_date || new Date(r.checked_in_at).toISOString().slice(0, 10),
        new Date(r.checked_in_at).toLocaleString('en-GB', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        }),
        r.mode.replace('_', ' ').toUpperCase(),
      ];
    }),
    columnWidthsMm: {
      0: 10,
      1: 24,
      2: 58,
      3: 26,
      4: 34,
      5: 30,
    },
    centerCols: [0, 3, 5],
    monoCols: [1],
  });
}

// ============================================================================
// 7. STUDENT PAYMENT & TEXTBOOK CLEARANCE SUMMARY PDF (MCT AS — Payments Tab)
// ============================================================================
export function exportStudentPaymentsClearancePdf(
  user: UserProfile,
  items: PaymentItem[],
  mySubmissions: PaymentSubmission[]
): void {
  const itemMap = new Map(items.map((i) => [i.id, i]));
  const sorted = [...mySubmissions].sort((a, b) =>
    b.submitted_at.localeCompare(a.submitted_at)
  );
  const approved = sorted.filter((s) => s.status === 'approved');
  const approvedTotal = approved.reduce((sum, s) => sum + (Number(s.amount_paid) || 0), 0);

  // A4 Portrait usable width = 182mm: 10 + 52 + 26 + 34 + 34 + 26 = 182mm exact!
  buildAndSaveMctPdf({
    filename: `MCT_Payment_Clearance_${user.reg_no || user.full_name}`,
    orientation: 'portrait',
    theme: 'emerald',
    portalBadge: 'MCT AS',
    reportTitle: 'Student Payment & Textbook Clearance Summary',
    reportSubtitle: `${user.full_name}  •  Reg No: ${user.reg_no || 'N/A'}`,
    watermarkText: 'MCT PAYMENT SUMMARY',
    exportedBy: `${user.full_name} (${user.reg_no || 'Student'})`,
    includeSignatureBlock: true,
    metrics: [
      { label: 'Student Name', value: user.full_name },
      { label: 'Reg Number', value: user.reg_no || 'N/A' },
      { label: 'Verified Items', value: `${approved.length} of ${sorted.length}` },
      { label: 'Total Verified', value: formatPdfNgn(approvedTotal) },
    ],
    headers: ['S/N', 'Item / Textbook', 'Amount', 'Sender Name', 'Transaction Ref', 'Status'],
    rows: sorted.map((s, idx) => {
      const it = itemMap.get(s.item_id);
      return [
        String(idx + 1),
        it ? `${it.course_code ? `[${it.course_code}] ` : ''}${it.title}` : 'Payment Item',
        formatPdfNgn(s.amount_paid),
        s.sender_name,
        s.transaction_ref,
        s.status.replace('_', ' ').toUpperCase(),
      ];
    }),
    columnWidthsMm: {
      0: 10,
      1: 52,
      2: 26,
      3: 34,
      4: 34,
      5: 26,
    },
    centerCols: [0, 5],
    rightCols: [2],
    monoCols: [4],
  });
}

// ============================================================================
// 8. STUDENT 75% EXAM ELIGIBILITY & ANALYTICS REPORT PDF (MCT AS)
// ============================================================================
export interface CourseEligibilityRow {
  courseCode: string;
  courseTitle: string;
  held: number;
  attended: number;
  percentage: number;
  eligible: boolean;
  forecast: string;
}

export function exportStudentEligibilityPdf(
  user: UserProfile,
  rows: CourseEligibilityRow[],
  overall: { attended: number; held: number; percentage: number; eligible: boolean }
): void {
  const verdict = overall.eligible ? 'ELIGIBLE (>= 75%)' : 'AT RISK (< 75%)';

  // A4 Portrait usable width = 182mm: 10 + 24 + 54 + 18 + 20 + 18 + 38 = 182mm exact!
  buildAndSaveMctPdf({
    filename: `MCT_Exam_Eligibility_${user.reg_no || user.full_name}`,
    orientation: 'portrait',
    theme: 'emerald',
    portalBadge: 'MCT AS',
    reportTitle: 'Attendance Score & Exam Eligibility Report',
    reportSubtitle: `${user.full_name}  •  Reg No: ${user.reg_no || 'N/A'}  •  75% Departmental Rule`,
    watermarkText: 'MCT ELIGIBILITY REPORT',
    exportedBy: `${user.full_name} (${user.reg_no || 'Student'})`,
    includeSignatureBlock: true,
    metrics: [
      { label: 'Student Name', value: user.full_name },
      { label: 'Reg Number', value: user.reg_no || 'N/A' },
      { label: 'Overall Score', value: `${overall.percentage}% (${overall.attended}/${overall.held})` },
      { label: 'Exam Verdict', value: verdict },
    ],
    headers: ['S/N', 'Course', 'Course Title', 'Held', 'Attended', 'Score', 'Status / Target'],
    rows: rows.map((r, idx) => [
      String(idx + 1),
      r.courseCode,
      r.courseTitle,
      String(r.held),
      String(r.attended),
      `${r.percentage}%`,
      `${r.eligible ? 'ELIGIBLE' : 'AT RISK'} — ${r.forecast}`,
    ]),
    columnWidthsMm: {
      0: 10,
      1: 24,
      2: 54,
      3: 18,
      4: 20,
      5: 18,
      6: 38,
    },
    centerCols: [0, 3, 4, 5],
    monoCols: [1],
  });
}
