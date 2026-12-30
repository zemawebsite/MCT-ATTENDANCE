import React, { useState } from 'react';
import { Check, Edit3, Loader2, X } from 'lucide-react';
import { clampRadiusMeters } from '../lib/geo';
import type { Lecture, SavedVenue } from '../types';
import { GeofenceControlCard } from './GeofenceControlCard';

interface EditLectureModalProps {
  lecture: Lecture;
  savedVenues?: SavedVenue[];
  onClose: () => void;
  onSave: (
    lectureId: string,
    updates: {
      course_code: string;
      course_title: string;
      lecturer_name: string;
      venue_name: string;
      lecture_date: string;
      start_time: string;
      end_time: string;
      gps_lat: number;
      gps_lng: number;
      geofence_radius_m: number;
    }
  ) => Promise<boolean>;
  onSaveVenue?: (venue: {
    name: string;
    gps_lat: number;
    gps_lng: number;
    geofence_radius_m: number;
  }) => Promise<boolean>;
  onDeleteVenue?: (venueId: string) => Promise<void>;
  onInstantRadiusUpdate?: (lectureId: string, meters: number) => Promise<void>;
  onCaptureFeedback?: (msg: string, isWarning?: boolean) => void;
}

export const EditLectureModal: React.FC<EditLectureModalProps> = ({
  lecture,
  savedVenues = [],
  onClose,
  onSave,
  onSaveVenue,
  onDeleteVenue,
  onInstantRadiusUpdate,
  onCaptureFeedback,
}) => {
  const [courseCode, setCourseCode] = useState(lecture.course_code);
  const [courseTitle, setCourseTitle] = useState(lecture.course_title);
  const [lecturerName, setLecturerName] = useState(lecture.lecturer_name || '');
  const [venueName, setVenueName] = useState(lecture.venue_name || '');
  const [lectureDate, setLectureDate] = useState(lecture.lecture_date);
  const [startTime, setStartTime] = useState(lecture.start_time || '09:00');
  const [endTime, setEndTime] = useState(lecture.end_time || '11:00');
  const [gpsLat, setGpsLat] = useState(String(lecture.gps_lat));
  const [gpsLng, setGpsLng] = useState(String(lecture.gps_lng));
  const [radiusM, setRadiusM] = useState(String(lecture.geofence_radius_m));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const lat = parseFloat(gpsLat);
    const lng = parseFloat(gpsLng);
    if (!courseCode.trim() || !courseTitle.trim() || !lectureDate) {
      setError('Course code, title, and lecture date are required.');
      return;
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      setError('Please provide valid Latitude and Longitude coordinates.');
      return;
    }
    setSaving(true);
    try {
      const ok = await onSave(lecture.id, {
        course_code: courseCode.trim().toUpperCase(),
        course_title: courseTitle.trim(),
        lecturer_name: lecturerName.trim() || 'Departmental Lecturer',
        venue_name: venueName.trim() || 'MCT Lecture Hall',
        lecture_date: lectureDate,
        start_time: startTime,
        end_time: endTime,
        gps_lat: Number(lat.toFixed(6)),
        gps_lng: Number(lng.toFixed(6)),
        geofence_radius_m: clampRadiusMeters(radiusM, lecture.geofence_radius_m),
      });
      if (ok) onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-2.5 sm:p-4">
      <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl mct-surface p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Edit3 className="w-4 h-4 mct-text-primary shrink-0" />
              Edit Course Schedule &amp; Geofence
            </h3>
            <p className="text-xs text-slate-400 mt-0.5 truncate">
              Modify {lecture.course_code} course details, venue pin, or coverage radius — applies immediately to all students.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit modal"
            className="p-1.5 rounded-lg mct-btn-ghost shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-2.5 rounded-xl mct-badge-danger text-xs">{error}</div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="min-w-0">
              <label className="block text-[10px] text-slate-400 mb-1">Course Code</label>
              <input
                required
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
                className="w-full min-w-0 px-3 py-2 rounded-xl mct-input text-xs font-mono"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-[10px] text-slate-400 mb-1">Lecture Date</label>
              <input
                type="date"
                required
                value={lectureDate}
                onChange={(e) => setLectureDate(e.target.value)}
                className="w-full min-w-0 px-3 py-2 rounded-xl mct-input text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Course Title</label>
            <input
              required
              value={courseTitle}
              onChange={(e) => setCourseTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-xl mct-input text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="min-w-0">
              <label className="block text-[10px] text-slate-400 mb-1">Lecturer</label>
              <input
                value={lecturerName}
                onChange={(e) => setLecturerName(e.target.value)}
                className="w-full min-w-0 px-3 py-2 rounded-xl mct-input text-xs"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-[10px] text-slate-400 mb-1">Venue / Hall</label>
              <input
                value={venueName}
                onChange={(e) => setVenueName(e.target.value)}
                className="w-full min-w-0 px-3 py-2 rounded-xl mct-input text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="min-w-0">
              <label className="block text-[10px] text-slate-400 mb-1">Start Time</label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full min-w-0 px-3 py-2 rounded-xl mct-input text-xs"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-[10px] text-slate-400 mb-1">End Time</label>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full min-w-0 px-3 py-2 rounded-xl mct-input text-xs"
              />
            </div>
          </div>

          <GeofenceControlCard
            gpsLat={gpsLat}
            gpsLng={gpsLng}
            radiusM={radiusM}
            venueName={venueName}
            savedVenues={savedVenues}
            onChangeLat={setGpsLat}
            onChangeLng={setGpsLng}
            onChangeRadius={setRadiusM}
            onChangeVenueName={setVenueName}
            onSaveVenue={onSaveVenue}
            onDeleteVenue={onDeleteVenue}
            onInstantRadiusCommit={
              onInstantRadiusUpdate
                ? (meters) => onInstantRadiusUpdate(lecture.id, meters)
                : undefined
            }
            onCaptureFeedback={onCaptureFeedback}
          />

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl mct-btn-ghost text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl mct-btn-primary text-xs font-bold"
            >
              {saving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Save Course Schedule
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
