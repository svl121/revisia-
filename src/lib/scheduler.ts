import type {
  Course,
  DayAvailability,
  PlannedSession,
  ReviewState,
  StudyPreferences,
  Subject,
} from '../types';

export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(dateKey: string, days: number): string {
  const d = parseDateKey(dateKey);
  d.setDate(d.getDate() + days);
  return toDateKey(d);
}

export function diffDays(fromKey: string, toKey: string): number {
  const a = parseDateKey(fromKey).getTime();
  const b = parseDateKey(toKey).getTime();
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMinutes));
  const h = String(Math.floor(clamped / 60)).padStart(2, '0');
  const m = String(clamped % 60).padStart(2, '0');
  return `${h}:${m}`;
}

/**
 * Retourne les plages horaires réellement libres (en minutes) pour un jour donné,
 * en soustrayant les heures bloquées ("heures à enlever").
 */
export function getFreeWindowsForDay(
  dayOfWeek: number,
  preferences: StudyPreferences
): Array<{ start: number; end: number }> {
  const avail: DayAvailability | undefined = preferences.dayAvailability?.[dayOfWeek];
  const isFree = avail ? avail.enabled : preferences.freeDays.includes(dayOfWeek);
  if (!isFree) return [];

  const dayStart = timeToMinutes(avail?.startTime || '09:00');
  const dayEnd = timeToMinutes(avail?.endTime || '20:00');
  if (dayEnd <= dayStart) return [];

  let windows: Array<{ start: number; end: number }> = [{ start: dayStart, end: dayEnd }];
  const blocked = avail?.blockedIntervals ?? [];

  for (const b of blocked) {
    const bStart = timeToMinutes(b.start);
    const bEnd = timeToMinutes(b.end);
    if (bEnd <= bStart) continue;

    const next: Array<{ start: number; end: number }> = [];
    for (const w of windows) {
      if (bEnd <= w.start || bStart >= w.end) {
        next.push(w);
      } else {
        if (bStart > w.start) next.push({ start: w.start, end: bStart });
        if (bEnd < w.end) next.push({ start: bEnd, end: w.end });
      }
    }
    windows = next;
  }

  return windows.filter((w) => w.end - w.start >= 30);
}

export function getFreeMinutesForDay(dayOfWeek: number, preferences: StudyPreferences): number {
  return getFreeWindowsForDay(dayOfWeek, preferences).reduce((acc, w) => acc + (w.end - w.start), 0);
}

export function findNextFreeDay(targetDateKey: string, freeDays: number[]): string {
  if (!freeDays.length) return targetDateKey;
  const cursor = parseDateKey(targetDateKey);
  for (let i = 0; i < 14; i++) {
    if (freeDays.includes(cursor.getDay())) {
      return toDateKey(cursor);
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return targetDateKey;
}

export function createInitialReviewState(
  preferences: StudyPreferences,
  todayKey = toDateKey(new Date())
): ReviewState {
  const nextReviewDate = findNextFreeDay(todayKey, preferences.freeDays);
  return {
    easeFactor: 2.5,
    intervalDays: 0,
    repetitions: 0,
    nextReviewDate,
    status: 'new',
    completedDates: [],
  };
}

export function computeNextReviewState(
  current: ReviewState,
  qualityScore: number,
  preferences: StudyPreferences,
  todayKey = toDateKey(new Date())
): ReviewState {
  const q =
    qualityScore >= 90 ? 5 : qualityScore >= 75 ? 4 : qualityScore >= 55 ? 3 : qualityScore >= 35 ? 2 : 1;

  let { easeFactor, intervalDays, repetitions } = current;
  const modeMultiplier =
    preferences.revisionMode === 'intensive' ? 0.65 : preferences.revisionMode === 'gentle' ? 1.3 : 1.0;

  if (q < 3) {
    repetitions = 0;
    intervalDays = 1;
  } else {
    if (repetitions === 0) intervalDays = 1;
    else if (repetitions === 1) intervalDays = 4;
    else intervalDays = Math.round(intervalDays * easeFactor * modeMultiplier);
    repetitions += 1;
  }

  easeFactor = Math.max(1.3, easeFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));

  if (preferences.targetExamDate) {
    const daysToExam = diffDays(todayKey, preferences.targetExamDate);
    if (daysToExam > 1 && intervalDays > Math.max(1, Math.floor(daysToExam / 2))) {
      intervalDays = Math.max(1, Math.floor(daysToExam / 2));
    }
  }

  intervalDays = Math.max(1, intervalDays);
  const idealDate = addDays(todayKey, intervalDays);
  const nextReviewDate = findNextFreeDay(idealDate, preferences.freeDays);

  const status: ReviewState['status'] =
    repetitions === 0 ? 'learning' : repetitions >= 4 && easeFactor >= 2.3 ? 'mastered' : 'review';

  const completed = new Set(current.completedDates ?? []);
  completed.add(todayKey);

  return {
    easeFactor: Number(easeFactor.toFixed(2)),
    intervalDays,
    repetitions,
    nextReviewDate,
    lastReviewDate: todayKey,
    lastScore: qualityScore,
    status,
    manualScheduledDate: undefined,
    manualTimeSlot: undefined,
    completedDates: Array.from(completed),
  };
}

/**
 * Construit le planning semaine par semaine sur `horizonDays` (défaut 28 jours) :
 * - Respecte les déplacements manuels (Drag & Drop)
 * - Reporte automatiquement les cours passés non cochés vers les prochains jours libres
 * - Alloue un créneau horaire adapté à la durée estimée par l'IA (ex: 3h l'aprem si difficile, 1h si facile)
 */
export function buildAutomaticSchedule(
  courses: Course[],
  preferences: StudyPreferences,
  horizonDays = 28,
  todayKey = toDateKey(new Date())
): PlannedSession[] {
  if (courses.length === 0) return [];

  const maxPerDay = Math.max(1, preferences.maxSessionsPerDay);
  const dayCounts = new Map<string, number>();
  // Fenêtres restantes par jour (YYYY-MM-DD -> Array<{start, end}>)
  const remainingWindows = new Map<string, Array<{ start: number; end: number }>>();

  const getWindows = (dateKey: string) => {
    if (!remainingWindows.has(dateKey)) {
      const dow = parseDateKey(dateKey).getDay();
      remainingWindows.set(
        dateKey,
        getFreeWindowsForDay(dow, preferences).map((w) => ({ ...w }))
      );
    }
    return remainingWindows.get(dateKey)!;
  };

  const reserveExactSlot = (dateKey: string, startMin: number, durationMin: number) => {
    const windows = getWindows(dateKey);
    const endMin = startMin + durationMin;
    const nextWindows: Array<{ start: number; end: number }> = [];
    for (const w of windows) {
      if (endMin <= w.start || startMin >= w.end) {
        nextWindows.push(w);
      } else {
        if (startMin > w.start) nextWindows.push({ start: w.start, end: startMin });
        if (endMin < w.end) nextWindows.push({ start: endMin, end: w.end });
      }
    }
    remainingWindows.set(dateKey, nextWindows.filter((w) => w.end - w.start >= 30));
  };

  const allocateSlot = (dateKey: string, durationMin: number): string | null => {
    const windows = getWindows(dateKey);
    // Pour les gros blocs (>= 120 min), privilégier l'après-midi si possible
    const sortedIndices = windows
      .map((w, idx) => ({ w, idx }))
      .sort((a, b) => {
        if (durationMin >= 120) {
          const aAfternoon = a.w.start >= 13 * 60 ? 0 : 1;
          const bAfternoon = b.w.start >= 13 * 60 ? 0 : 1;
          if (aAfternoon !== bAfternoon) return aAfternoon - bAfternoon;
        }
        return a.w.start - b.w.start;
      });

    for (const { w, idx } of sortedIndices) {
      if (w.end - w.start >= durationMin) {
        const slotStart = durationMin >= 120 && w.start < 14 * 60 && w.end >= 14 * 60 + durationMin
          ? 14 * 60
          : w.start;
        const slotEnd = slotStart + durationMin;

        // Mettre à jour les fenêtres disponibles
        const updated: Array<{ start: number; end: number }> = [];
        if (slotStart > w.start) updated.push({ start: w.start, end: slotStart });
        if (slotEnd < w.end) updated.push({ start: slotEnd, end: w.end });
        windows.splice(idx, 1, ...updated);

        return `${minutesToTime(slotStart)} - ${minutesToTime(slotEnd)}`;
      }
    }
    return null;
  };

  const prioritized = courses
    .filter((course) => !course.reviewState.unscheduled)
    .map((course) => {
      const manualDate = course.reviewState.manualScheduledDate;
      const baseDate = manualDate || course.reviewState.nextReviewDate;
      const completedOnBase = course.reviewState.completedDates?.includes(baseDate) ?? false;
      const isMissedPast = baseDate < todayKey && !completedOnBase;
      const overdueDays = diffDays(baseDate, todayKey);
      const difficultyBoost = (3.0 - course.reviewState.easeFactor) * 10;
      const durationMin =
        course.reviewState.manualDurationMinutes ??
        course.estimatedMinutes ??
        (course.estimatedDifficulty === 'hard' ? 180 : course.estimatedDifficulty === 'easy' ? 60 : 90);

      return {
        course,
        manualDate,
        baseDate,
        completedOnBase,
        isMissedPast,
        durationMin,
        priorityScore: overdueDays * 12 + difficultyBoost + (isMissedPast ? 25 : 0),
      };
    })
    .sort((a, b) => {
      // Les cours placés manuellement (non manqués) sont réservés en premier
      if (a.manualDate && !a.isMissedPast && !(b.manualDate && !b.isMissedPast)) return -1;
      if (b.manualDate && !b.isMissedPast && !(a.manualDate && !a.isMissedPast)) return 1;
      return b.priorityScore - a.priorityScore;
    });

  const sessions: PlannedSession[] = [];

  for (const item of prioritized) {
    const { course, durationMin } = item;

    // 1) Afficher les sessions cochées récemment + laisser la prochaine révision (nextReviewDate) se recaler plus tard
    const completedList = course.reviewState.completedDates ?? [];
    for (const doneDate of completedList) {
      if (diffDays(todayKey, doneDate) >= -14 && diffDays(todayKey, doneDate) < horizonDays) {
        const startMin = course.reviewState.manualTimeSlot
          ? timeToMinutes(course.reviewState.manualTimeSlot)
          : 9 * 60;
        sessions.push({
          date: doneDate,
          timeSlot: `${minutesToTime(startMin)} - ${minutesToTime(startMin + durationMin)}`,
          durationMinutes: durationMin,
          courseId: course.id,
          courseTitle: course.title,
          subjectId: course.subjectId,
          isOverdue: false,
          isCompleted: true,
          isManual: Boolean(item.manualDate),
          priorityScore: item.priorityScore,
        });
      }
    }
    if (item.completedOnBase && course.reviewState.nextReviewDate <= item.baseDate) {
      continue;
    }

    // 2) Si placé manuellement sur une date >= aujourd'hui, on respecte le choix de l'utilisateur
    if (item.manualDate && item.manualDate >= todayKey) {
      let slot: string;
      if (course.reviewState.manualTimeSlot) {
        const startMin = timeToMinutes(course.reviewState.manualTimeSlot);
        reserveExactSlot(item.manualDate, startMin, durationMin);
        slot = `${minutesToTime(startMin)} - ${minutesToTime(startMin + durationMin)}`;
      } else {
        slot = allocateSlot(item.manualDate, durationMin) || '09:00 - 10:30';
      }
      dayCounts.set(item.manualDate, (dayCounts.get(item.manualDate) ?? 0) + 1);
      sessions.push({
        date: item.manualDate,
        timeSlot: slot,
        durationMinutes: durationMin,
        courseId: course.id,
        courseTitle: course.title,
        subjectId: course.subjectId,
        isOverdue: false,
        isCompleted: false,
        isManual: true,
        priorityScore: item.priorityScore,
      });
      continue;
    }

    // 3) Sinon, planification automatique à partir de max(todayKey, baseDate)
    const searchStart = item.baseDate < todayKey ? todayKey : item.baseDate;
    const startObj = parseDateKey(searchStart);
    let placed = false;

    for (let offset = 0; offset < horizonDays; offset++) {
      const candidate = new Date(startObj);
      candidate.setDate(candidate.getDate() + offset);
      const candidateKey = toDateKey(candidate);

      const count = dayCounts.get(candidateKey) ?? 0;
      if (count >= maxPerDay) continue;

      const slot = allocateSlot(candidateKey, durationMin);
      if (!slot) continue;

      dayCounts.set(candidateKey, count + 1);
      sessions.push({
        date: candidateKey,
        timeSlot: slot,
        durationMinutes: durationMin,
        courseId: course.id,
        courseTitle: course.title,
        subjectId: course.subjectId,
        isOverdue: item.isMissedPast,
        isCompleted: false,
        isManual: false,
        priorityScore: item.priorityScore,
      });
      placed = true;
      break;
    }

    // Fallback garanti pour qu'aucun cours ne disparaisse du calendrier
    if (!placed) {
      const fallbackDay = findNextFreeDay(searchStart, preferences.freeDays);
      const countOnFallback = dayCounts.get(fallbackDay) ?? 0;
      const startMin = 9 * 60 + countOnFallback * 90;
      dayCounts.set(fallbackDay, countOnFallback + 1);
      sessions.push({
        date: fallbackDay,
        timeSlot: `${minutesToTime(startMin)} - ${minutesToTime(startMin + durationMin)}`,
        durationMinutes: durationMin,
        courseId: course.id,
        courseTitle: course.title,
        subjectId: course.subjectId,
        isOverdue: item.isMissedPast,
        isCompleted: false,
        isManual: false,
        priorityScore: item.priorityScore,
      });
    }
  }

  return sessions.sort((a, b) => a.date.localeCompare(b.date) || b.priorityScore - a.priorityScore);
}

/**
 * Recale automatiquement tous les chapitres d'une matière avant sa date d'examen,
 * en adaptant la proximité et la durée selon la difficulté / le score de chaque chapitre.
 */
export function rescheduleCoursesForExam(
  courses: Course[],
  subjectId: string,
  examDateKey: string,
  preferences: StudyPreferences,
  todayKey = toDateKey(new Date())
): Course[] {
  const daysUntilExam = Math.max(1, diffDays(todayKey, examDateKey));
  const subjectCourses = courses.filter((c) => c.subjectId === subjectId);
  if (subjectCourses.length === 0) return courses;

  // Trier du plus difficile / moins réussi au plus facile
  const ranked = [...subjectCourses].sort((a, b) => {
    const scoreA = a.reviewState.lastScore ?? (a.estimatedDifficulty === 'hard' ? 20 : a.estimatedDifficulty === 'easy' ? 75 : 50);
    const scoreB = b.reviewState.lastScore ?? (b.estimatedDifficulty === 'hard' ? 20 : b.estimatedDifficulty === 'easy' ? 75 : 50);
    return scoreA - scoreB;
  });

  const updates = new Map<string, Course>();

  ranked.forEach((course, idx) => {
    const score = course.reviewState.lastScore ?? 50;
    const isHard = course.estimatedDifficulty === 'hard' || score < 55;
    const isEasy = course.estimatedDifficulty === 'easy' || score >= 80;

    // Temps adapté : plus long si difficile, plus court si facile
    const adaptedMinutes = isHard ? 150 : isEasy ? 60 : 90;

    // Répartition stratégique juste avant l'examen (les plus durs plus proches de l'examen ou répétés vite)
    const maxOffset = Math.max(0, daysUntilExam - 1);
    const spreadOffset =
      maxOffset === 0
        ? 0
        : Math.max(0, maxOffset - Math.floor((idx / Math.max(1, ranked.length)) * Math.min(maxOffset + 1, 7)));
    const targetIdeal = addDays(todayKey, spreadOffset);
    const plannedFreeDay = findNextFreeDay(targetIdeal, preferences.freeDays);
    const finalDate = plannedFreeDay <= examDateKey ? plannedFreeDay : todayKey;

    updates.set(course.id, {
      ...course,
      estimatedMinutes: adaptedMinutes,
      reviewState: {
        ...course.reviewState,
        nextReviewDate: finalDate,
        manualScheduledDate: undefined,
        manualTimeSlot: undefined,
      },
      updatedAt: Date.now(),
    });
  });

  return courses.map((c) => updates.get(c.id) ?? c);
}

/**
 * Calcule un nouveau score de chapitre réaliste et progressif :
 * - Pondéré par le nombre de questions de l'évaluation (un petit test ne fait pas sauter le score de +20% par réponse)
 * - Progression lissée (EMA pondérée)
 */
export function computeRealisticChapterScore(
  previousScore: number | undefined,
  evaluationScore: number,
  questionCount: number
): number {
  const prev = previousScore ?? 0;
  // Un test de 4 questions pèse ~20%, 10 questions ~35%, 20+ questions ~50%
  const weight = Math.min(0.5, Math.max(0.15, questionCount / 30));
  return Math.max(0, Math.min(100, Math.round(prev * (1 - weight) + evaluationScore * weight)));
}

/**
 * Calcule le score moyen de réussite d'une matière (0..100) et le statut.
 */
export function computeSubjectProgress(
  subject: Subject,
  courses: Course[]
): {
  subjectId: string;
  averageScore: number | null;
  masteredCount: number;
  totalCount: number;
  progressPct: number;
} {
  const subCourses = courses.filter((c) => c.subjectId === subject.id);
  if (subCourses.length === 0) {
    return {
      subjectId: subject.id,
      averageScore: null,
      masteredCount: 0,
      totalCount: 0,
      progressPct: 0,
    };
  }

  const totalScoreSum = subCourses.reduce((acc, c) => acc + (c.reviewState.lastScore ?? 0), 0);
  const averageScore = Math.round(totalScoreSum / subCourses.length);
  const masteredCount = subCourses.filter((c) => c.reviewState.status === 'mastered').length;

  return {
    subjectId: subject.id,
    averageScore,
    masteredCount,
    totalCount: subCourses.length,
    progressPct: averageScore,
  };
}
