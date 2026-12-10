import React, { useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  GraduationCap,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Course,
  DayAvailability,
  PlannedSession,
  RevisionMode,
  StudyPreferences,
  Subject,
} from '../types';
import {
  addDays,
  getFreeMinutesForDay,
  minutesToTime,
  parseDateKey,
  timeToMinutes,
  toDateKey,
} from '../lib/scheduler';

interface CalendarWeekViewProps {
  subjects: Subject[];
  courses: Course[];
  schedule: PlannedSession[];
  preferences: StudyPreferences;
  onUpdatePreferences: (prefs: StudyPreferences) => void;
  onOpenCourse: (courseId: string) => void;
  onMoveCourseToDate: (courseId: string, targetDate: string) => void;
  onEditCourseSlot: (
    courseId: string,
    targetDate: string,
    startTime: string,
    durationMinutes: number
  ) => void;
  onScheduleSubjectExam: (subjectId: string, examDate: string) => void;
  onRemoveSubjectExam: (subjectId: string) => void;
  onRemoveCourseFromCalendar: (courseId: string) => void;
  onDeleteCourse: (courseId: string) => void;
  onToggleCourseDoneOnDate: (courseId: string, dateKey: string) => void;
  onResetManualDate: (courseId: string) => void;
}

const WEEK_DAYS = [
  { day: 1, label: 'Lundi' },
  { day: 2, label: 'Mardi' },
  { day: 3, label: 'Mercredi' },
  { day: 4, label: 'Jeudi' },
  { day: 5, label: 'Vendredi' },
  { day: 6, label: 'Samedi' },
  { day: 0, label: 'Dimanche' },
];

const START_HOUR = 8;
const END_HOUR = 21;
const HOUR_HEIGHT = 46; // px par heure

function getMondayOfWeek(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

export const CalendarWeekView: React.FC<CalendarWeekViewProps> = ({
  subjects,
  courses,
  schedule,
  preferences,
  onUpdatePreferences,
  onOpenCourse,
  onMoveCourseToDate,
  onEditCourseSlot,
  onScheduleSubjectExam,
  onRemoveSubjectExam,
  onRemoveCourseFromCalendar,
  onDeleteCourse,
  onToggleCourseDoneOnDate,
  onResetManualDate,
}) => {
  const todayKey = toDateKey(new Date());
  const [weekOffset, setWeekOffset] = useState(0);
  const [showConfig, setShowConfig] = useState(false);
  const [selectedConfigDay, setSelectedConfigDay] = useState<number>(1);
  const [draggedCourseId, setDraggedCourseId] = useState<string | null>(null);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);
  const [newBlockStart, setNewBlockStart] = useState('16:00');
  const [newBlockEnd, setNewBlockEnd] = useState('18:00');
  const [newBlockLabel, setNewBlockLabel] = useState('');

  // Modal édition d'un bloc cliqué
  const [editingSession, setEditingSession] = useState<PlannedSession | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('14:00');
  const [editDuration, setEditDuration] = useState(90);

  // Menu contextuel clic droit (jour vide, session de cours, ou examen)
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    dateKey: string;
    timeStr: string;
    session?: PlannedSession;
    examSubject?: Subject;
  } | null>(null);
  const [addSessionTarget, setAddSessionTarget] = useState<{
    dateKey: string;
    timeStr: string;
  } | null>(null);
  const [selectedCourseToAdd, setSelectedCourseToAdd] = useState(courses[0]?.id || '');
  const [addDuration, setAddDuration] = useState(90);
  const [addExamDate, setAddExamDate] = useState<string | null>(null);
  const [selectedSubjectForExam, setSelectedSubjectForExam] = useState(subjects[0]?.id || '');

  const baseMonday = getMondayOfWeek(new Date());
  const mondayKey = addDays(toDateKey(baseMonday), weekOffset * 7);
  const weekDates = Array.from({ length: 7 }, (_, i) => addDays(mondayKey, i));

  const getSubjectName = (id: string) => subjects.find((s) => s.id === id)?.name ?? 'Cours';

  const getDayAvail = (dayIdx: number): DayAvailability => {
    return (
      preferences.dayAvailability?.[dayIdx] ?? {
        enabled: preferences.freeDays.includes(dayIdx),
        startTime: '09:00',
        endTime: '20:00',
        blockedIntervals: [],
      }
    );
  };

  const updateDayAvail = (dayIdx: number, nextAvail: DayAvailability) => {
    const nextMap = { ...preferences.dayAvailability, [dayIdx]: nextAvail };
    const nextFreeDays = Object.entries(nextMap)
      .filter(([, v]) => v.enabled)
      .map(([k]) => Number(k));
    onUpdatePreferences({
      ...preferences,
      freeDays: nextFreeDays,
      dayAvailability: nextMap,
    });
  };

  const addBlockedInterval = (dayIdx: number) => {
    const avail = getDayAvail(dayIdx);
    updateDayAvail(dayIdx, {
      ...avail,
      blockedIntervals: [
        ...avail.blockedIntervals,
        {
          id: `blk_${Date.now()}`,
          start: newBlockStart,
          end: newBlockEnd,
          label: newBlockLabel.trim() || 'Indisponible',
        },
      ],
    });
    setNewBlockLabel('');
  };

  const removeBlockedInterval = (dayIdx: number, intervalId: string) => {
    const avail = getDayAvail(dayIdx);
    updateDayAvail(dayIdx, {
      ...avail,
      blockedIntervals: avail.blockedIntervals.filter((b) => b.id !== intervalId),
    });
  };

  const openEditModal = (session: PlannedSession) => {
    const startPart = session.timeSlot.split(' - ')[0]?.trim();
    const validTime = /^\d{2}:\d{2}$/.test(startPart) ? startPart : '09:00';
    setEditingSession(session);
    setEditDate(session.date);
    setEditTime(validTime);
    setEditDuration(session.durationMinutes);
  };

  const handleSaveSlotEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSession) return;
    onEditCourseSlot(editingSession.courseId, editDate, editTime, editDuration);
    setEditingSession(null);
  };

  const activeAvail = getDayAvail(selectedConfigDay);
  const weekRangeLabel = `${parseDateKey(weekDates[0]).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
  })} — ${parseDateKey(weekDates[6]).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })}`;

  const hours = Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, i) => START_HOUR + i);
  const totalGridHeight = (END_HOUR - START_HOUR) * HOUR_HEIGHT;

  return (
    <div className="max-w-7xl mx-auto px-5 py-6 space-y-5">
      {/* Header + Navigation semaine */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2.5">
            <CalendarDays className="w-6 h-6 text-emerald-600" />
            Calendrier Semaine
          </h1>
          <p className="text-xs text-[#787774] dark:text-zinc-400 mt-0.5">
            Clique sur un bloc pour modifier son heure/durée ou glisse-le sur un autre jour. Les autres cours
            s&apos;ajustent automatiquement.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-900 overflow-hidden">
            <button
              onClick={() => setWeekOffset((w) => w - 1)}
              className="p-2 hover:bg-[#f5f5f3] dark:hover:bg-zinc-800"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => setWeekOffset(0)}
              className="px-3 py-1.5 text-xs font-semibold hover:bg-[#f5f5f3] dark:hover:bg-zinc-800"
            >
              {weekOffset === 0 ? 'Cette semaine' : weekRangeLabel}
            </button>
            <button
              onClick={() => setWeekOffset((w) => w + 1)}
              className="p-2 hover:bg-[#f5f5f3] dark:hover:bg-zinc-800"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              courses
                .filter((c) => c.reviewState.manualScheduledDate && c.reviewState.manualScheduledDate < todayKey)
                .forEach((c) => onResetManualDate(c.id));
            }}
            title="Redistribuer automatiquement les chapitres en retard sur les prochains créneaux libres"
            className="px-3 py-2 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#F1EFE9] dark:hover:bg-zinc-800 text-xs font-medium flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#1E40AF]" />
            Rééquilibrer
          </button>

          <button
            onClick={() => setShowConfig((s) => !s)}
            className={`px-3.5 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 ${
              showConfig
                ? 'bg-[#1C1B18] dark:bg-zinc-100 text-white dark:text-zinc-900 border-[#1C1B18] dark:border-zinc-100'
                : 'bg-white dark:bg-zinc-900 border-[#E6E4DD] dark:border-zinc-700'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Jours libres &amp; Heures
          </button>
        </div>
      </div>

      {/* Config jours libres + heures à enlever */}
      {showConfig && (
        <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-800 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-medium">Type de révision</label>
              <select
                value={preferences.revisionMode}
                onChange={(e) =>
                  onUpdatePreferences({
                    ...preferences,
                    revisionMode: e.target.value as RevisionMode,
                  })
                }
                className="w-full px-3 py-2 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
              >
                <option value="balanced">Équilibré (SM-2 standard)</option>
                <option value="intensive">Intensif (rythme examen)</option>
                <option value="gentle">Consolidation douce</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Cours max / jour</label>
              <input
                type="number"
                min={1}
                max={10}
                value={preferences.maxSessionsPerDay}
                onChange={(e) =>
                  onUpdatePreferences({
                    ...preferences,
                    maxSessionsPerDay: Math.max(1, Number(e.target.value) || 1),
                  })
                }
                className="w-full px-3 py-2 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Date examen globale</label>
              <input
                type="date"
                value={preferences.targetExamDate || ''}
                onChange={(e) =>
                  onUpdatePreferences({
                    ...preferences,
                    targetExamDate: e.target.value || undefined,
                  })
                }
                className="w-full px-3 py-2 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
              />
            </div>
          </div>

          <div className="border-t border-[#E6E4DD] dark:border-zinc-800 pt-3 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {WEEK_DAYS.map(({ day, label }) => {
                const avail = getDayAvail(day);
                const freeMin = getFreeMinutesForDay(day, preferences);
                return (
                  <button
                    key={day}
                    onClick={() => setSelectedConfigDay(day)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                      selectedConfigDay === day
                        ? 'border-[#1E40AF] bg-[#DCE7F9]/50 dark:bg-blue-950/50 text-indigo-700'
                        : avail.enabled
                          ? 'border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-800'
                          : 'border-transparent bg-[#f1f1ef] dark:bg-zinc-800/40 text-[#787774]'
                    }`}
                  >
                    {label} ({avail.enabled ? `${Math.round((freeMin / 60) * 10) / 10}h` : 'Repos'})
                  </button>
                );
              })}
            </div>

            <div className="p-4 rounded-xl bg-[#f8f8f6] dark:bg-zinc-800/60 border border-[#E6E4DD] dark:border-zinc-700 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeAvail.enabled}
                    onChange={(e) =>
                      updateDayAvail(selectedConfigDay, {
                        ...activeAvail,
                        enabled: e.target.checked,
                      })
                    }
                  />
                  Jour libre ({WEEK_DAYS.find((d) => d.day === selectedConfigDay)?.label})
                </label>

                {activeAvail.enabled && (
                  <div className="flex items-center gap-2 text-xs">
                    <span>Plage :</span>
                    <input
                      type="time"
                      value={activeAvail.startTime}
                      onChange={(e) =>
                        updateDayAvail(selectedConfigDay, {
                          ...activeAvail,
                          startTime: e.target.value,
                        })
                      }
                      className="px-2 py-1 rounded border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-900"
                    />
                    <span>à</span>
                    <input
                      type="time"
                      value={activeAvail.endTime}
                      onChange={(e) =>
                        updateDayAvail(selectedConfigDay, {
                          ...activeAvail,
                          endTime: e.target.value,
                        })
                      }
                      className="px-2 py-1 rounded border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-900"
                    />
                  </div>
                )}
              </div>

              {activeAvail.enabled && (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold">Heures à enlever :</div>
                  {activeAvail.blockedIntervals.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {activeAvail.blockedIntervals.map((b) => (
                        <span
                          key={b.id}
                          className="px-2.5 py-1 rounded-md bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-700 text-xs flex items-center gap-2"
                        >
                          {b.start} - {b.end} ({b.label})
                          <button
                            onClick={() => removeBlockedInterval(selectedConfigDay, b.id)}
                            className="text-rose-500"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="time"
                      value={newBlockStart}
                      onChange={(e) => setNewBlockStart(e.target.value)}
                      className="px-2 py-1 rounded border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                    />
                    <span className="text-xs">-</span>
                    <input
                      type="time"
                      value={newBlockEnd}
                      onChange={(e) => setNewBlockEnd(e.target.value)}
                      className="px-2 py-1 rounded border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                    />
                    <input
                      type="text"
                      value={newBlockLabel}
                      onChange={(e) => setNewBlockLabel(e.target.value)}
                      placeholder="Raison (ex: Sport, TD...)"
                      className="px-2.5 py-1 rounded border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => addBlockedInterval(selectedConfigDay)}
                      className="px-2.5 py-1 rounded bg-[#1C1B18] dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      Enlever
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Vraie Grille Horaire Semaine */}
      <div className="rounded-2xl border border-[#E6E4DD] dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-x-auto">
        <div className="min-w-[880px]">
          {/* En-tête jours */}
          <div className="grid grid-cols-[56px_repeat(7,1fr)] border-b border-[#E6E4DD] dark:border-zinc-800 bg-[#f8f8f6] dark:bg-zinc-900/80">
            <div className="p-2 text-[10px] text-[#787774] flex items-center justify-center">
              Heure
            </div>
            {weekDates.map((dateKey) => {
              const d = parseDateKey(dateKey);
              const avail = getDayAvail(d.getDay());
              const isToday = dateKey === todayKey;
              return (
                <div
                  key={dateKey}
                  className={`p-2.5 border-l border-[#E6E4DD] dark:border-zinc-800 flex items-center justify-between ${
                    isToday ? 'bg-[#DCE7F9]/30 dark:bg-blue-950/20' : ''
                  }`}
                >
                  <div>
                    <div className="text-[10px] uppercase font-semibold text-[#787774]">
                      {d.toLocaleDateString('fr-FR', { weekday: 'short' })}
                    </div>
                    <div
                      className={`text-sm font-bold ${
                        isToday ? 'text-[#1E40AF] dark:text-blue-400' : ''
                      }`}
                    >
                      {d.getDate()}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-0.5">
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                        avail.enabled
                          ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                          : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500'
                      }`}
                    >
                      {avail.enabled ? 'Libre' : 'Repos'}
                    </span>
                    {subjects
                      .filter((s) => s.examDate === dateKey)
                      .map((examSub) => (
                        <span
                          key={examSub.id}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setContextMenu({
                              x: e.clientX,
                              y: e.clientY,
                              dateKey,
                              timeStr: '09:00',
                              examSubject: examSub,
                            });
                          }}
                          title="Clic droit pour supprimer l'examen"
                          className="text-[9px] px-1.5 py-0.5 rounded bg-rose-600 text-white font-semibold flex items-center gap-0.5 cursor-context-menu"
                        >
                          <GraduationCap className="w-2.5 h-2.5" />
                          {examSub.name}
                        </span>
                      ))}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Corps grille horaire */}
          <div className="grid grid-cols-[56px_repeat(7,1fr)] relative">
            {/* Colonne heures */}
            <div style={{ height: `${totalGridHeight}px` }} className="relative select-none">
              {hours.slice(0, -1).map((h, i) => (
                <div
                  key={h}
                  style={{ top: `${i * HOUR_HEIGHT}px`, height: `${HOUR_HEIGHT}px` }}
                  className="absolute inset-x-0 px-1.5 pt-0.5 text-[10px] text-[#787774] text-right border-b border-[#f1f1ef] dark:border-zinc-800/70"
                >
                  {String(h).padStart(2, '0')}:00
                </div>
              ))}
            </div>

            {/* 7 colonnes jours */}
            {weekDates.map((dateKey) => {
              const d = parseDateKey(dateKey);
              const avail = getDayAvail(d.getDay());
              const daySessions = schedule.filter((s) => s.date === dateKey);
              const isDropTarget = dragOverDate === dateKey;

              return (
                <div
                  key={dateKey}
                  style={{ height: `${totalGridHeight}px` }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    const rect = e.currentTarget.getBoundingClientRect();
                    const relY = Math.max(0, e.clientY - rect.top);
                    const totalMin = START_HOUR * 60 + Math.floor((relY / HOUR_HEIGHT) * 2) * 30;
                    setContextMenu({
                      x: e.clientX,
                      y: e.clientY,
                      dateKey,
                      timeStr: minutesToTime(Math.min((END_HOUR - 1) * 60, totalMin)),
                    });
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverDate(dateKey);
                  }}
                  onDragLeave={() => setDragOverDate(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverDate(null);
                    const courseId = e.dataTransfer.getData('text/plain') || draggedCourseId;
                    if (courseId) onMoveCourseToDate(courseId, dateKey);
                    setDraggedCourseId(null);
                  }}
                  className={`relative border-l border-[#E6E4DD] dark:border-zinc-800 transition-colors ${
                    isDropTarget
                      ? 'bg-[#DCE7F9]/40 dark:bg-blue-950/40'
                      : !avail.enabled
                        ? 'bg-[#f4f4f1]/70 dark:bg-zinc-950/60'
                        : ''
                  }`}
                >
                  {/* Lignes horaires */}
                  {hours.slice(0, -1).map((h, i) => (
                    <div
                      key={h}
                      style={{ top: `${i * HOUR_HEIGHT}px`, height: `${HOUR_HEIGHT}px` }}
                      className="absolute inset-x-0 border-b border-[#f3f3f0] dark:border-zinc-800/60 pointer-events-none"
                    />
                  ))}

                  {/* Créneaux bloqués ("heures à enlever") */}
                  {avail.enabled &&
                    avail.blockedIntervals.map((b) => {
                      const sMin = Math.max(START_HOUR * 60, timeToMinutes(b.start));
                      const eMin = Math.min(END_HOUR * 60, timeToMinutes(b.end));
                      if (eMin <= sMin) return null;
                      const topPx = ((sMin - START_HOUR * 60) / 60) * HOUR_HEIGHT;
                      const heightPx = ((eMin - sMin) / 60) * HOUR_HEIGHT;
                      return (
                        <div
                          key={b.id}
                          style={{ top: `${topPx}px`, height: `${heightPx}px` }}
                          className="absolute inset-x-1 rounded bg-zinc-200/70 dark:bg-zinc-800/70 border border-dashed border-zinc-300 dark:border-zinc-700 px-1.5 py-0.5 text-[10px] text-zinc-500 overflow-hidden pointer-events-none"
                        >
                          {b.label}
                        </div>
                      );
                    })}

                  {/* Blocs de cours */}
                  {daySessions.map((session) => {
                    const startStr = session.timeSlot.split(' - ')[0]?.trim();
                    const startMin = /^\d{2}:\d{2}$/.test(startStr)
                      ? timeToMinutes(startStr)
                      : 9 * 60;
                    const clampedStart = Math.max(START_HOUR * 60, Math.min((END_HOUR - 1) * 60, startMin));
                    const topPx = ((clampedStart - START_HOUR * 60) / 60) * HOUR_HEIGHT;
                    const heightPx = Math.max(38, (session.durationMinutes / 60) * HOUR_HEIGHT);
                    const course = courses.find((c) => c.id === session.courseId);

                    return (
                      <div
                        key={`${session.courseId}-${session.date}`}
                        draggable
                        onDragStart={(e) => {
                          setDraggedCourseId(session.courseId);
                          e.dataTransfer.setData('text/plain', session.courseId);
                        }}
                        onDragEnd={() => {
                          setDraggedCourseId(null);
                          setDragOverDate(null);
                        }}
                        onClick={() => openEditModal(session)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setContextMenu({
                            x: e.clientX,
                            y: e.clientY,
                            dateKey: session.date,
                            timeStr: session.timeSlot.split(' - ')[0]?.trim() || '09:00',
                            session,
                          });
                        }}
                        style={{ top: `${topPx}px`, height: `${heightPx}px` }}
                        className={`absolute inset-x-1 rounded-lg border p-1.5 cursor-pointer shadow-2xs overflow-hidden flex flex-col justify-between transition-all hover:ring-2 hover:ring-indigo-400 ${
                          session.isCompleted
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800'
                            : session.isOverdue
                              ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-700'
                              : 'bg-[#DCE7F9]/50 dark:bg-blue-950/50 border-[#1E40AF]/40 dark:border-indigo-700'
                        }`}
                      >
                        <div className="flex items-start gap-1">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleCourseDoneOnDate(session.courseId, session.date);
                            }}
                            className={`mt-0.5 w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                              session.isCompleted
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-[#1E40AF]/60 bg-white dark:bg-zinc-900'
                            }`}
                          >
                            {session.isCompleted && <Check className="w-2.5 h-2.5" />}
                          </button>
                          <div
                            className={`text-[11px] font-semibold leading-tight line-clamp-2 ${
                              session.isCompleted ? 'line-through opacity-70' : ''
                            }`}
                          >
                            {session.courseTitle}
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-[9px] text-[#5c5b57] dark:text-zinc-300">
                          <span className="truncate">{getSubjectName(session.subjectId)}</span>
                          <span className="font-semibold shrink-0 flex items-center gap-0.5">
                            <Clock className="w-2.5 h-2.5" />
                            {session.timeSlot}
                          </span>
                        </div>
                        {course?.estimatedDifficulty === 'hard' && !session.isCompleted && (
                          <span className="text-[9px] text-rose-600 dark:text-rose-300 font-medium flex items-center gap-0.5">
                            <AlertCircle className="w-2.5 h-2.5" />
                            Prioritaire
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Modal édition du bloc cliqué (place, heure, durée) */}
      {editingSession && (
        <div
          onClick={() => setEditingSession(null)}
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-700 p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold truncate pr-2">{editingSession.courseTitle}</h3>
              <button onClick={() => setEditingSession(null)} className="p-1 rounded hover:bg-[#f1f1ef]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSlotEdit} className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">Jour</label>
                <input
                  type="date"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Heure de début</label>
                  <input
                    type="time"
                    value={editTime}
                    onChange={(e) => setEditTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Durée (minutes)</label>
                  <select
                    value={editDuration}
                    onChange={(e) => setEditDuration(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
                  >
                    <option value={30}>30 min</option>
                    <option value={45}>45 min</option>
                    <option value={60}>1h</option>
                    <option value={90}>1h30</option>
                    <option value={120}>2h</option>
                    <option value={180}>3h</option>
                    <option value={240}>4h</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenCourse(editingSession.courseId);
                      setEditingSession(null);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 text-xs font-medium flex items-center gap-1"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Ouvrir le cours
                  </button>
                  {editingSession.isManual && (
                    <button
                      type="button"
                      onClick={() => {
                        onResetManualDate(editingSession.courseId);
                        setEditingSession(null);
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-xs text-[#1E40AF] hover:underline flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Auto
                    </button>
                  )}
                </div>

                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#1C1B18] dark:bg-zinc-100 hover:bg-[#32302B] dark:hover:bg-white text-white text-xs font-semibold"
                >
                  Enregistrer &amp; Réajuster
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Menu contextuel Clic Droit */}
      {contextMenu && (
        <div
          onClick={() => setContextMenu(null)}
          className="fixed inset-0 z-50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              left: Math.min(contextMenu.x, window.innerWidth - 250),
              top: Math.min(contextMenu.y, window.innerHeight - 210),
            }}
            className="fixed w-60 rounded-xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-700 shadow-xl p-1.5 space-y-1 text-xs"
          >
            {contextMenu.session ? (
              <>
                <div className="px-2.5 py-1 text-[10px] font-semibold text-[#787774] truncate">
                  {contextMenu.session.courseTitle}
                </div>
                <button
                  onClick={() => {
                    onOpenCourse(contextMenu.session!.courseId);
                    setContextMenu(null);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg hover:bg-[#DCE7F9]/50 dark:hover:bg-zinc-800 flex items-center gap-2 text-left font-medium"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#1E40AF]" />
                  Ouvrir le cours
                </button>
                <button
                  onClick={() => {
                    openEditModal(contextMenu.session!);
                    setContextMenu(null);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg hover:bg-[#f5f5f3] dark:hover:bg-zinc-800 flex items-center gap-2 text-left font-medium"
                >
                  <Clock className="w-3.5 h-3.5 text-[#787774]" />
                  Modifier l&apos;horaire / durée
                </button>
                <button
                  onClick={() => {
                    onRemoveCourseFromCalendar(contextMenu.session!.courseId);
                    setContextMenu(null);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg hover:bg-amber-50 dark:hover:bg-zinc-800 flex items-center gap-2 text-left font-medium text-amber-700 dark:text-amber-300"
                >
                  <X className="w-3.5 h-3.5" />
                  Retirer du calendrier
                </button>
                <button
                  onClick={() => {
                    onDeleteCourse(contextMenu.session!.courseId);
                    setContextMenu(null);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/60 flex items-center gap-2 text-left font-medium text-rose-700 dark:text-rose-300"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Supprimer le chapitre
                </button>
              </>
            ) : contextMenu.examSubject ? (
              <>
                <div className="px-2.5 py-1 text-[10px] font-semibold text-[#787774]">
                  Examen : {contextMenu.examSubject.name}
                </div>
                <button
                  onClick={() => {
                    onRemoveSubjectExam(contextMenu.examSubject!.id);
                    setContextMenu(null);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/60 flex items-center gap-2 text-left font-medium text-rose-700 dark:text-rose-300"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Supprimer l&apos;examen
                </button>
              </>
            ) : (
              <>
                <div className="px-2.5 py-1 text-[10px] font-semibold text-[#787774]">
                  {contextMenu.dateKey} à {contextMenu.timeStr}
                </div>
                <button
                  onClick={() => {
                    setSelectedCourseToAdd(courses[0]?.id || '');
                    setAddSessionTarget({
                      dateKey: contextMenu.dateKey,
                      timeStr: contextMenu.timeStr,
                    });
                    setContextMenu(null);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg hover:bg-[#DCE7F9]/50 dark:hover:bg-zinc-800 flex items-center gap-2 text-left font-medium"
                >
                  <Plus className="w-3.5 h-3.5 text-[#1E40AF]" />
                  Ajouter une session de cours
                </button>
                <button
                  onClick={() => {
                    setSelectedSubjectForExam(subjects[0]?.id || '');
                    setAddExamDate(contextMenu.dateKey);
                    setContextMenu(null);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg hover:bg-rose-50 dark:hover:bg-zinc-800 flex items-center gap-2 text-left font-medium text-rose-700 dark:text-rose-300"
                >
                  <GraduationCap className="w-3.5 h-3.5" />
                  Placer un Examen ce jour
                </button>
                {subjects
                  .filter((s) => s.examDate === contextMenu.dateKey)
                  .map((examSub) => (
                    <button
                      key={examSub.id}
                      onClick={() => {
                        onRemoveSubjectExam(examSub.id);
                        setContextMenu(null);
                      }}
                      className="w-full px-2.5 py-2 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/60 flex items-center gap-2 text-left font-medium text-rose-700 dark:text-rose-300"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Supprimer l&apos;examen ({examSub.name})
                    </button>
                  ))}
              </>
            )}
          </div>
        </div>
      )}

      {/* Modal Ajouter une session de cours */}
      {addSessionTarget && (
        <div
          onClick={() => setAddSessionTarget(null)}
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-700 p-5 space-y-4 shadow-xl"
          >
            <h3 className="text-sm font-bold">
              Ajouter une session ({addSessionTarget.dateKey} à {addSessionTarget.timeStr})
            </h3>
            {courses.length === 0 ? (
              <p className="text-xs text-[#787774]">Importe d&apos;abord un chapitre pour le planifier.</p>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Chapitre</label>
                  <select
                    value={selectedCourseToAdd}
                    onChange={(e) => setSelectedCourseToAdd(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
                  >
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title} ({getSubjectName(c.subjectId)})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Durée</label>
                  <select
                    value={addDuration}
                    onChange={(e) => setAddDuration(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
                  >
                    <option value={60}>1h</option>
                    <option value={90}>1h30</option>
                    <option value={120}>2h</option>
                    <option value={180}>3h</option>
                  </select>
                </div>
                <button
                  onClick={() => {
                    if (selectedCourseToAdd) {
                      onEditCourseSlot(
                        selectedCourseToAdd,
                        addSessionTarget.dateKey,
                        addSessionTarget.timeStr,
                        addDuration
                      );
                    }
                    setAddSessionTarget(null);
                  }}
                  className="w-full py-2 rounded-lg bg-[#1C1B18] dark:bg-zinc-100 hover:bg-[#32302B] dark:hover:bg-white text-white text-xs font-semibold"
                >
                  Placer dans le calendrier
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Placer un Examen */}
      {addExamDate && (
        <div
          onClick={() => setAddExamDate(null)}
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-700 p-5 space-y-4 shadow-xl"
          >
            <h3 className="text-sm font-bold flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-rose-600" />
              Placer un Examen le {addExamDate}
            </h3>
            {subjects.length === 0 ? (
              <p className="text-xs text-[#787774]">Crée d&apos;abord une matière.</p>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Matière concernée</label>
                  <select
                    value={selectedSubjectForExam}
                    onChange={(e) => setSelectedSubjectForExam(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-[11px] text-[#787774]">
                  Tous les chapitres de cette matière seront recalés avant l&apos;examen avec une durée adaptée à
                  leur difficulté.
                </p>
                <button
                  onClick={() => {
                    if (selectedSubjectForExam) {
                      onScheduleSubjectExam(selectedSubjectForExam, addExamDate);
                    }
                    setAddExamDate(null);
                  }}
                  className="w-full py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                >
                  Confirmer l&apos;examen &amp; Recaler les cours
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
